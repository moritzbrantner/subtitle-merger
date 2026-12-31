use std::{collections::HashMap, env, path::PathBuf, process::Command, sync::Arc};

use axum::{
    Json,
    extract::{Multipart, Path, State},
    http::StatusCode,
    response::sse::{Event, KeepAlive, Sse},
};
use serde::Serialize;
use tokio::sync::{Mutex, broadcast};
use uuid::Uuid;

use native_whisperx::{
    CancellationHandle, CuratedLanguage, FiniteTranscriptionOutcome, InputSource,
    NativeOpusMtTranslationProvider, NativeOpusMtTranslationProviderConfig, NativeWhisperxConfig,
    OutputConfig, TranscriptionContract, TranscriptionProgressEvent, TranscriptionProgressObserver,
    TranscriptionProgressTask, TranslatedTranscriptionOutcome, TranslationPlan,
    TranslationPlanProvenance, run_with_control, translate_timed_text_with_control,
};

use crate::{AppError, AppState, RegisteredFileKind};

mod contracts;
mod lines;

use contracts::{JobPhase, JobState, phase_for_event, phase_for_task};

const DEFAULT_MAX_UPLOAD_BYTES: u64 = 20 * 1024 * 1024 * 1024;
fn env_flag(name: &str) -> bool {
    env::var(name).is_ok_and(|value| {
        matches!(
            value.trim().to_ascii_lowercase().as_str(),
            "1" | "true" | "yes" | "on"
        )
    })
}

fn recoverable_alignment_error(message: &str) -> bool {
    message.contains("model_output_mismatch") && message.contains("CTC path is impossible")
}

fn completion_message(base: &str, alignment_warning: Option<&str>) -> String {
    alignment_warning.map_or_else(
        || base.to_string(),
        |warning| format!("{base}; word alignment was skipped after a recoverable native alignment failure: {warning}"),
    )
}

#[derive(Clone)]
pub struct GenerationState {
    inner: Arc<Mutex<Inner>>,
    cache_dir: PathBuf,
    pub(crate) max_upload_bytes: u64,
    model_cache_only: bool,
    events: Arc<Mutex<HashMap<String, broadcast::Sender<Job>>>>,
}

struct Inner {
    sessions: HashMap<String, PathBuf>,
    jobs: HashMap<String, Job>,
    active_job: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    job_id: String,
    session_id: String,
    state: JobState,
    phase: JobPhase,
    progress: u8,
    /// Finished share of the current phase, when that phase can measure it.
    #[serde(skip_serializing_if = "Option::is_none")]
    percent: Option<f64>,
    message: String,
    source_track: Option<Track>,
    // Keep the first translation in the original single-target API field.
    translation_track: Option<Track>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    additional_translation_tracks: Vec<Track>,
    #[serde(skip)]
    cancellation: CancellationHandle,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Track {
    language: String,
    pivoted: bool,
    cues: Vec<Cue>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Cue {
    start_ms: u64,
    end_ms: u64,
    text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    actor: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionResponse {
    session_id: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreflightResponse {
    ready: bool,
    ffmpeg_available: bool,
    ffprobe_available: bool,
    cache_dir: String,
    max_upload_bytes: u64,
    native_whisperx_version: &'static str,
    model_downloads_automatic: bool,
    diarization_available: bool,
}

enum NativeJobResult {
    Completed {
        source_track: Track,
        translations: Vec<Track>,
        message: String,
    },
    Cancelled {
        source_track: Option<Track>,
    },
    Failed {
        source_track: Option<Track>,
        message: String,
    },
}

enum TranslationAttempt {
    Completed(Track),
    SkippedSameLanguage,
    Cancelled,
    Failed(String),
}

impl GenerationState {
    pub fn new() -> Self {
        let cache_dir = env::var_os("SUBTITLE_MODEL_CACHE_DIR")
            .map(PathBuf::from)
            .or_else(|| dirs::cache_dir().map(|path| path.join("subtitle-merger/models")))
            .unwrap_or_else(|| PathBuf::from(".subtitle-merger/models"));
        let max_upload_bytes = env::var("SUBTITLE_MAX_UPLOAD_BYTES")
            .ok()
            .and_then(|value| value.parse().ok())
            .unwrap_or(DEFAULT_MAX_UPLOAD_BYTES);
        let model_cache_only = env_flag("SUBTITLE_MODEL_CACHE_ONLY");
        Self {
            inner: Arc::new(Mutex::new(Inner {
                sessions: HashMap::new(),
                jobs: HashMap::new(),
                active_job: None,
            })),
            cache_dir,
            max_upload_bytes,
            model_cache_only,
            events: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    async fn publish_phase(
        &self,
        id: &str,
        sender: &broadcast::Sender<Job>,
        phase: JobPhase,
        percent: Option<f64>,
    ) {
        let mut inner = self.inner.lock().await;
        if let Some(job) = inner.jobs.get_mut(id) {
            if job.state.is_terminal() {
                return;
            }
            job.state = JobState::Running;
            job.phase = phase;
            // Never invented: Native WhisperX measures finished work, but not downloads.
            job.percent = percent;
            job.message = format!("{phase:?}");
            let _ = sender.send(job.clone());
        }
    }
}

pub async fn create_session(
    State(app): State<AppState>,
) -> Result<Json<SessionResponse>, AppError> {
    let state = app.generation;
    let id = Uuid::new_v4().to_string();
    let workspace = env::temp_dir().join("subtitle-merger").join(&id);
    tokio::fs::create_dir_all(&workspace)
        .await
        .map_err(|_| AppError::internal("could not create session workspace"))?;
    state
        .inner
        .lock()
        .await
        .sessions
        .insert(id.clone(), workspace);
    Ok(Json(SessionResponse { session_id: id }))
}

pub async fn delete_session(
    State(app): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    let state = app.generation;
    let mut inner = state.inner.lock().await;
    if inner
        .jobs
        .values()
        .any(|job| job.session_id == id && !job.state.is_terminal())
    {
        return Err(AppError::bad_request(
            "wait for the active job to finish cancelling before deleting its session",
        ));
    }
    let workspace = inner
        .sessions
        .remove(&id)
        .ok_or_else(|| AppError::not_found("subtitle session not found"))?;
    drop(inner);
    let _ = tokio::fs::remove_dir_all(workspace).await;
    Ok(StatusCode::NO_CONTENT)
}

fn command_available(name: &str) -> bool {
    Command::new(name)
        .arg("-version")
        .output()
        .is_ok_and(|output| output.status.success())
}

pub async fn preflight(State(app): State<AppState>) -> Json<PreflightResponse> {
    let state = app.generation;
    let (ffmpeg_available, ffprobe_available) =
        tokio::task::spawn_blocking(|| (command_available("ffmpeg"), command_available("ffprobe")))
            .await
            .unwrap_or((false, false));
    Json(PreflightResponse {
        ready: ffmpeg_available && ffprobe_available,
        ffmpeg_available,
        ffprobe_available,
        cache_dir: state.cache_dir.display().to_string(),
        max_upload_bytes: state.max_upload_bytes,
        native_whisperx_version: "0.1.14",
        model_downloads_automatic: !state.model_cache_only,
        diarization_available: true,
    })
}

fn registered_media(app: &AppState, id: &str) -> Result<crate::RegisteredFile, AppError> {
    let file = app.get_file(id)?;
    if file.kind != RegisteredFileKind::Video {
        return Err(AppError::bad_request(
            "mediaId must identify an opened reference video",
        ));
    }
    Ok(file)
}

#[derive(Clone, Copy, Default)]
enum Quality {
    #[default]
    Balanced,
    Draft,
}

#[derive(Default)]
struct GenerationOptions {
    quality: Quality,
    model: Option<String>,
    alignment: Option<bool>,
    diarize: bool,
    speaker_count: Option<usize>,
    targets: Vec<CuratedLanguage>,
}

impl GenerationOptions {
    fn add_target(&mut self, language: String) -> Result<(), AppError> {
        let language = language
            .parse::<CuratedLanguage>()
            .map_err(|_| AppError::bad_request("Unsupported target language."))?;
        if !self.targets.contains(&language) {
            self.targets.push(language);
        }
        Ok(())
    }
}

fn parse_toggle(value: &str) -> Result<bool, AppError> {
    value
        .parse()
        .map_err(|_| AppError::bad_request("Expected true or false."))
}

pub async fn create_job(
    State(app): State<AppState>,
    mut multipart: Multipart,
) -> Result<Json<Job>, AppError> {
    let state = app.generation.clone();
    let mut session_id = None;
    let mut media_id = None;
    let mut filename = None;
    let mut video = None;
    let mut source_language = None;
    let mut options = GenerationOptions::default();
    while let Some(field) = multipart
        .next_field()
        .await
        .map_err(|_| AppError::bad_request("invalid multipart upload"))?
    {
        match field.name() {
            Some("sessionId") => {
                session_id = Some(
                    field
                        .text()
                        .await
                        .map_err(|_| AppError::bad_request("invalid session id"))?,
                )
            }
            Some("mediaId") => {
                media_id = Some(
                    field
                        .text()
                        .await
                        .map_err(|_| AppError::bad_request("invalid media id"))?,
                )
            }
            Some("sourceLanguage") => {
                source_language = Some(
                    field
                        .text()
                        .await
                        .map_err(|_| AppError::bad_request("invalid source language"))?,
                )
            }
            Some("targetLanguage") => {
                options.add_target(field.text().await.unwrap_or_default())?;
            }
            Some("model") => {
                let model = field.text().await.unwrap_or_default();
                if !matches!(
                    model.as_str(),
                    "tiny" | "base" | "small" | "medium" | "large-v3"
                ) {
                    return Err(AppError::bad_request("Unknown Whisper model."));
                }
                options.model = Some(model);
            }
            Some("alignment") => {
                options.alignment = Some(parse_toggle(&field.text().await.unwrap_or_default())?)
            }
            Some("diarize") => {
                options.diarize = parse_toggle(&field.text().await.unwrap_or_default())?
            }
            Some("speakerCount") => {
                let count = field
                    .text()
                    .await
                    .unwrap_or_default()
                    .parse::<usize>()
                    .ok()
                    .filter(|value| (1..=32).contains(value))
                    .ok_or_else(|| AppError::bad_request("Expected 1 to 32 speakers."))?;
                options.speaker_count = Some(count);
            }
            Some("qualityProfile") => {
                options.quality = match field.text().await.as_deref() {
                    Ok("balanced") => Quality::Balanced,
                    Ok("draft") => Quality::Draft,
                    _ => return Err(AppError::bad_request("Unknown transcription quality.")),
                };
            }
            Some("video") => {
                filename = field.file_name().map(ToOwned::to_owned);
                let bytes = field
                    .bytes()
                    .await
                    .map_err(|_| AppError::bad_request("video upload failed"))?;
                if bytes.len() as u64 > state.max_upload_bytes {
                    return Err(AppError::bad_request(
                        "video exceeds configured upload limit",
                    ));
                }
                video = Some(bytes);
            }
            _ => {}
        }
    }
    if options.speaker_count.is_some() && !options.diarize {
        return Err(AppError::bad_request("Speaker count requires diarization."));
    }
    let session_id = session_id.ok_or_else(|| AppError::bad_request("sessionId is required"))?;
    let registered_path = media_id
        .as_deref()
        .map(|id| registered_media(&app, id))
        .transpose()?;
    if registered_path.is_none() && video.is_none() {
        return Err(AppError::bad_request("mediaId or video is required"));
    }
    if registered_path.is_some() && video.is_some() {
        return Err(AppError::bad_request("provide mediaId or video, not both"));
    }
    let mut inner = state.inner.lock().await;
    if inner.active_job.is_some() {
        return Err(AppError::bad_request(
            "a subtitle generation job is already active",
        ));
    }
    let workspace = inner
        .sessions
        .get(&session_id)
        .cloned()
        .ok_or_else(|| AppError::not_found("subtitle session not found"))?;
    // The local editor sends an opaque registered media ID. No complete browser-side
    // copy or re-upload is necessary, and ordinary videos do not hit Multipart's limit.
    let mut workspace_guard = None;
    let video_path = if let Some(file) = registered_path {
        workspace_guard = file.workspace;
        file.path
    } else {
        let safe_name = filename
            .unwrap_or_else(|| "video.mp4".to_string())
            .replace(['/', '\\'], "_");
        let path = workspace.join(safe_name);
        let video = video.ok_or_else(|| AppError::bad_request("mediaId or video is required"))?;
        tokio::fs::write(&path, video)
            .await
            .map_err(|_| AppError::internal("could not store uploaded video"))?;
        path
    };
    let id = Uuid::new_v4().to_string();
    let (sender, _) = broadcast::channel(64);
    state.events.lock().await.insert(id.clone(), sender.clone());
    let cancellation = CancellationHandle::new();
    let job = Job {
        job_id: id.clone(),
        session_id,
        state: JobState::Queued,
        phase: JobPhase::Queued,
        progress: 0,
        percent: None,
        message: "subtitle generation queued".to_string(),
        source_track: None,
        translation_track: None,
        additional_translation_tracks: vec![],
        cancellation: cancellation.clone(),
    };
    inner.jobs.insert(id.clone(), job.clone());
    inner.active_job = Some(id.clone());
    drop(inner);
    tokio::task::spawn_blocking(move || {
        let _keep_media_alive = workspace_guard;
        run_native_job(
            state,
            id,
            video_path,
            options,
            source_language,
            cancellation,
            sender,
        )
    });
    Ok(Json(job))
}

pub async fn get_job(
    State(app): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Job>, AppError> {
    app.generation
        .inner
        .lock()
        .await
        .jobs
        .get(&id)
        .cloned()
        .map(Json)
        .ok_or_else(|| AppError::not_found("subtitle job not found"))
}

pub async fn cancel_job(
    State(app): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Job>, AppError> {
    let state = app.generation;
    let mut inner = state.inner.lock().await;
    let job = inner
        .jobs
        .get_mut(&id)
        .ok_or_else(|| AppError::not_found("subtitle job not found"))?;
    if !job.state.is_terminal() {
        job.cancellation.cancel();
        job.message = "cancellation requested".to_string();
        if let Some(sender) = state.events.lock().await.get(&id) {
            let _ = sender.send(job.clone());
        }
    }
    Ok(Json(job.clone()))
}

pub async fn events(
    State(app): State<AppState>,
    Path(id): Path<String>,
) -> Result<Sse<impl futures_util::Stream<Item = Result<Event, std::convert::Infallible>>>, AppError>
{
    let state = app.generation;
    // Subscribe and snapshot under the same lock used by publishers: no initial
    // event gap and no older queued event can follow the initial snapshot.
    let inner = state.inner.lock().await;
    let mut snapshot = inner
        .jobs
        .get(&id)
        .cloned()
        .ok_or_else(|| AppError::not_found("subtitle job not found"))?;
    let mut receiver = state
        .events
        .lock()
        .await
        .get(&id)
        .ok_or_else(|| AppError::not_found("subtitle job not found"))?
        .subscribe();
    drop(inner);
    Ok(Sse::new(async_stream::stream! {
        loop {
            if let Ok(data) = serde_json::to_string(&snapshot) {
                yield Ok(Event::default().event("progress").data(data));
            }
            if snapshot.state.is_terminal() { break; }
            snapshot = match receiver.recv().await {
                Ok(job) => job,
                Err(broadcast::error::RecvError::Closed) => break,
                Err(broadcast::error::RecvError::Lagged(_)) => {
                    let inner = state.inner.lock().await;
                    while let Ok(_) | Err(broadcast::error::TryRecvError::Lagged(_)) =
                        receiver.try_recv()
                    {}
                    let Some(job) = inner.jobs.get(&id).cloned() else { break; };
                    job
                }
            };
        }
    })
    .keep_alive(KeepAlive::default()))
}

fn native_config(
    video_path: PathBuf,
    cache_dir: PathBuf,
    language: Option<String>,
    options: &GenerationOptions,
    model_cache_only: bool,
) -> NativeWhisperxConfig {
    let mut config = NativeWhisperxConfig {
        input: InputSource::Path { path: video_path },
        asr: Default::default(),
        translation: Default::default(),
        vad: Default::default(),
        alignment: Default::default(),
        diarization: Default::default(),
        output: OutputConfig::default(),
    };
    // Native WhisperX owns model resolution, downloads and cache reuse. These are
    // application policy, not a second model installer or a prerequisite setup step.
    config.asr.model_dir = Some(cache_dir.clone());
    config.asr.model_cache_only = model_cache_only;
    config.asr.language = language;
    let draft = matches!(options.quality, Quality::Draft);
    config.asr.model_id = options
        .model
        .as_deref()
        .unwrap_or(if draft { "tiny" } else { "small" })
        .into();
    // One chunk at a time gives the same text on the CPU with half the memory, and progress after
    // every chunk instead of every fourth.
    config.asr.max_batch_size = Some(1);
    config.alignment.enabled = options.alignment.unwrap_or(!draft);
    config.alignment.model_dir = Some(cache_dir);
    config.alignment.model_cache_only = model_cache_only;
    // Use the native spectral baseline. Speaker identities stay local to this job.
    config.diarization.enabled = options.diarize;
    config.diarization.disable_speaker_library = true;
    config.diarization.save_draft_speakers = false;
    config.diarization.min_speakers = options.speaker_count;
    config.diarization.max_speakers = options.speaker_count;
    // Keep the native format contract valid. output_dir=None already disables
    // file writes; clearing formats instead rejects every job before model setup.
    config.output.output_dir = None;
    config
}

fn translate_targets(
    source_track: Track,
    targets: &[CuratedLanguage],
    alignment_warning: Option<&str>,
    mut translate: impl FnMut(&str) -> TranslationAttempt,
) -> NativeJobResult {
    let mut translations = Vec::new();
    let mut notices = Vec::new();
    for target in targets {
        match translate(target.code()) {
            TranslationAttempt::Completed(track) => translations.push(track),
            TranslationAttempt::SkippedSameLanguage => {
                notices.push(format!("{target} matches the source language"))
            }
            TranslationAttempt::Cancelled => {
                return NativeJobResult::Cancelled {
                    source_track: Some(source_track),
                };
            }
            TranslationAttempt::Failed(message) => {
                notices.push(format!("{target} translation failed: {message}"))
            }
        }
    }
    let base = if translations.is_empty() {
        "source subtitles generated"
    } else {
        "source and translated subtitles generated"
    };
    let mut message = completion_message(base, alignment_warning);
    for notice in notices {
        message.push_str("; ");
        message.push_str(&notice);
    }
    NativeJobResult::Completed {
        source_track,
        translations,
        message,
    }
}

fn run_native_job(
    state: GenerationState,
    job_id: String,
    video_path: PathBuf,
    options: GenerationOptions,
    source_language: Option<String>,
    cancellation: CancellationHandle,
    sender: broadcast::Sender<Job>,
) {
    let cache_dir = state.cache_dir.clone();
    let model_cache_only = state.model_cache_only;
    let config = native_config(
        video_path.clone(),
        cache_dir.clone(),
        source_language.clone(),
        &options,
        model_cache_only,
    );
    let mut observer = SseObserver {
        state: state.clone(),
        job_id: job_id.clone(),
        sender: sender.clone(),
        alignment_attempted: false,
        finished_targets: 0,
        targets: options.targets.len(),
    };
    observer.publish(JobPhase::CheckingModels);

    let result = if let Err(error) = std::fs::create_dir_all(&cache_dir) {
        NativeJobResult::Failed {
            source_track: None,
            message: format!(
                "Could not create model cache {}: {error}. Set SUBTITLE_MODEL_CACHE_DIR to a writable directory and retry.",
                cache_dir.display()
            ),
        }
    } else {
        let initial = run_with_control(config, &mut observer, &cancellation);
        let mut alignment_warning = None;
        let transcription = match initial {
            Err(error)
                if observer.alignment_attempted
                    && recoverable_alignment_error(&error.to_string()) =>
            {
                let warning = error.to_string();
                tracing::warn!(%warning, "native word alignment failed; retrying transcription without alignment");
                alignment_warning = Some(warning);
                let mut fallback = native_config(
                    video_path.clone(),
                    cache_dir.clone(),
                    source_language.clone(),
                    &options,
                    model_cache_only,
                );
                fallback.alignment.enabled = false;
                observer.publish(JobPhase::Transcribing);
                run_with_control(fallback, &mut observer, &cancellation)
            }
            other => other,
        };
        match transcription {
            Ok(FiniteTranscriptionOutcome::Completed(report)) => {
                let transcript = lines::split_long_lines(&report.transcript);
                let source_track = track_from_transcript(&transcript, false);
                translate_targets(
                    source_track,
                    &options.targets,
                    alignment_warning.as_deref(),
                    |target| {
                        let attempt = translate_track(
                            &transcript,
                            source_language.as_deref(),
                            target,
                            translation_config(cache_dir.clone(), model_cache_only),
                            &video_path,
                            &mut observer,
                            &cancellation,
                        );
                        observer.finished_targets += 1;
                        attempt
                    },
                )
            }
            Ok(FiniteTranscriptionOutcome::Cancelled(_)) => {
                NativeJobResult::Cancelled { source_track: None }
            }
            Err(error) => NativeJobResult::Failed {
                source_track: None,
                message: format!(
                    "{error}. On first use, check network access and free space in {}. Retry generation after correcting the problem.",
                    cache_dir.display()
                ),
            },
        }
    };

    tokio::runtime::Handle::current().block_on(async move {
        let mut inner = state.inner.lock().await;
        let Some(job) = inner.jobs.get_mut(&job_id) else {
            return;
        };
        match result {
            NativeJobResult::Completed {
                source_track,
                translations,
                message,
            } => {
                job.state = JobState::Completed;
                job.phase = JobPhase::Completed;
                job.progress = 100;
                job.message = message;
                job.source_track = Some(source_track);
                let mut translations = translations.into_iter();
                job.translation_track = translations.next();
                job.additional_translation_tracks = translations.collect();
            }
            NativeJobResult::Cancelled { source_track } => {
                job.state = JobState::Cancelled;
                job.phase = JobPhase::Cancelled;
                job.message = "generation cancelled".to_string();
                job.source_track = source_track;
            }
            NativeJobResult::Failed {
                source_track,
                message,
            } => {
                job.state = JobState::Failed;
                job.phase = JobPhase::Failed;
                job.message = message;
                job.source_track = source_track;
            }
        }
        let _ = sender.send(job.clone());
        inner.active_job = None;
    });
}

fn translation_config(
    cache_dir: PathBuf,
    model_cache_only: bool,
) -> NativeOpusMtTranslationProviderConfig {
    NativeOpusMtTranslationProviderConfig {
        model_dir: Some(cache_dir),
        model_cache_only,
        ..Default::default()
    }
}

fn translate_track(
    transcript: &TranscriptionContract,
    explicit_source_language: Option<&str>,
    target_language: &str,
    provider_config: NativeOpusMtTranslationProviderConfig,
    video_path: &std::path::Path,
    observer: &mut dyn TranscriptionProgressObserver,
    cancellation: &CancellationHandle,
) -> TranslationAttempt {
    let Some(source_language) = explicit_source_language.or(transcript.language.as_deref()) else {
        return TranslationAttempt::Failed(
            "Native WhisperX did not report a source language".to_string(),
        );
    };
    if source_language.eq_ignore_ascii_case(target_language) {
        return TranslationAttempt::SkippedSameLanguage;
    }
    let plan = match TranslationPlan::from_language_codes(source_language, target_language) {
        Ok(plan) => plan,
        Err(error) => return TranslationAttempt::Failed(error.to_string()),
    };
    let mut provider = NativeOpusMtTranslationProvider::new(provider_config);
    match translate_timed_text_with_control(
        transcript,
        &plan,
        &mut provider,
        0,
        video_path.to_path_buf(),
        observer,
        cancellation,
    ) {
        Ok(TranslatedTranscriptionOutcome::Completed(translated)) => {
            let pivoted = matches!(
                translated.provenance(),
                TranslationPlanProvenance::PivotTranslation { .. }
            );
            TranslationAttempt::Completed(track_from_transcript(translated.transcript(), pivoted))
        }
        Ok(TranslatedTranscriptionOutcome::Cancelled(_)) => TranslationAttempt::Cancelled,
        Err(error) => TranslationAttempt::Failed(error.to_string()),
    }
}

fn track_from_transcript(transcript: &TranscriptionContract, pivoted: bool) -> Track {
    Track {
        language: transcript
            .language
            .clone()
            .unwrap_or_else(|| "und".to_string()),
        pivoted,
        cues: transcript
            .segments
            .iter()
            .map(|segment| Cue {
                start_ms: (segment.start_seconds().unwrap_or(0.0).max(0.0) * 1000.0).round() as u64,
                end_ms: (segment
                    .end_seconds()
                    .unwrap_or(segment.start_seconds().unwrap_or(0.0))
                    .max(0.0)
                    * 1000.0)
                    .round() as u64,
                text: segment.text.clone(),
                actor: segment.speaker.clone(),
            })
            .collect(),
    }
}

struct SseObserver {
    state: GenerationState,
    job_id: String,
    sender: broadcast::Sender<Job>,
    alignment_attempted: bool,
    finished_targets: usize,
    targets: usize,
}

impl SseObserver {
    fn publish(&self, phase: JobPhase) {
        self.publish_percent(phase, None);
    }

    fn publish_percent(&self, phase: JobPhase, percent: Option<f64>) {
        tokio::runtime::Handle::current().block_on(self.state.publish_phase(
            &self.job_id,
            &self.sender,
            phase,
            percent,
        ));
    }

    /// Each translation is a task of its own, but the user sees one step for all of them.
    fn percent_of(&self, task: TranscriptionProgressTask, fraction: f64) -> f64 {
        if task == TranscriptionProgressTask::Translation && self.targets > 0 {
            (self.finished_targets as f64 + fraction) / self.targets as f64 * 100.0
        } else {
            fraction * 100.0
        }
    }
}

impl TranscriptionProgressObserver for SseObserver {
    fn observe(&mut self, event: TranscriptionProgressEvent) {
        if let TranscriptionProgressEvent::TaskProgress { task, fraction, .. } = event {
            let percent = self.percent_of(task, fraction);
            self.publish_percent(phase_for_task(task), Some(percent));
            return;
        }
        if let Some(phase) = phase_for_event(&event) {
            if phase == JobPhase::Aligning {
                self.alignment_attempted = true;
            }
            self.publish(phase);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use native_whisperx::{TranscriptSegmentContract, TranscriptionContract};

    /// Runs the real native validator without loading models. Missing model files do not matter.
    fn passes_native_validation(config: &NativeWhisperxConfig) -> bool {
        native_whisperx::preflight_workbench(config)
            .checks
            .iter()
            .all(|check| check.resource != "configuration")
    }

    fn job() -> Job {
        Job {
            job_id: "job".into(),
            session_id: "session".into(),
            state: JobState::Queued,
            phase: JobPhase::Queued,
            progress: 0,
            percent: None,
            message: "queued".into(),
            source_track: None,
            translation_track: None,
            additional_translation_tracks: vec![],
            cancellation: CancellationHandle::new(),
        }
    }

    #[test]
    fn first_use_config_allows_downloads_and_shares_the_application_cache() {
        let root = PathBuf::from("unused-test-cache");
        let config = native_config(
            "video.mp4".into(),
            root.clone(),
            None,
            &GenerationOptions::default(),
            false,
        );
        assert_eq!(config.asr.model_dir.as_ref(), Some(&root));
        assert_eq!(config.alignment.model_dir.as_ref(), Some(&root));
        assert!(!config.asr.model_cache_only);
        assert!(!config.alignment.model_cache_only);
        let translation = translation_config(root.clone(), false);
        assert_eq!(translation.model_dir.as_ref(), Some(&root));
        assert!(!translation.model_cache_only);
        assert!(!config.diarization.enabled);
        assert!(config.output.output_dir.is_none());
        assert!(passes_native_validation(&config));
        assert_eq!(config.asr.max_batch_size, Some(1));
    }

    #[test]
    fn draft_uses_the_multilingual_tiny_model_without_forced_alignment() {
        let config = native_config(
            "audio.wav".into(),
            "cache".into(),
            Some("en".into()),
            &GenerationOptions {
                quality: Quality::Draft,
                ..Default::default()
            },
            false,
        );
        assert_eq!(config.asr.model_id, "tiny");
        assert!(!config.alignment.enabled);
        assert!(passes_native_validation(&config));
    }

    #[test]
    fn one_failed_language_keeps_the_source_and_other_translations() {
        let track = |language: &str| Track {
            language: language.into(),
            pivoted: false,
            cues: vec![],
        };
        let result = translate_targets(
            track("en"),
            &[
                CuratedLanguage::German,
                CuratedLanguage::French,
                CuratedLanguage::Dutch,
            ],
            None,
            |target| {
                if target == "fr" {
                    TranslationAttempt::Failed("offline".into())
                } else {
                    TranslationAttempt::Completed(track(target))
                }
            },
        );
        let NativeJobResult::Completed {
            source_track,
            translations,
            message,
        } = result
        else {
            panic!("expected successful partial output");
        };
        assert_eq!(source_track.language, "en");
        assert_eq!(
            translations
                .iter()
                .map(|t| t.language.as_str())
                .collect::<Vec<_>>(),
            ["de", "nl"]
        );
        assert!(message.contains("fr translation failed: offline"));
    }

    #[test]
    fn independent_generation_options_reach_the_native_pipeline() {
        let mut options = GenerationOptions {
            model: Some("base".into()),
            alignment: Some(false),
            diarize: true,
            speaker_count: Some(2),
            ..Default::default()
        };
        for lang in ["fr", "de", "fr"] {
            assert!(options.add_target(lang.into()).is_ok());
        }
        assert_eq!(
            options.targets,
            [CuratedLanguage::French, CuratedLanguage::German]
        );
        assert!(options.add_target("unknown".into()).is_err());
        let config = native_config(
            "talk.wav".into(),
            "cache".into(),
            Some("en".into()),
            &options,
            false,
        );
        assert_eq!(config.asr.model_id, "base");
        assert!(!config.alignment.enabled);
        assert!(config.diarization.enabled);
        assert_eq!(config.diarization.min_speakers, Some(2));
        assert_eq!(config.diarization.max_speakers, Some(2));
        assert!(passes_native_validation(&config));
    }

    #[test]
    fn cache_only_policy_applies_to_asr_alignment_and_translation() {
        let root = PathBuf::from("existing-model-cache");
        let config = native_config(
            "video.mp4".into(),
            root.clone(),
            None,
            &GenerationOptions::default(),
            true,
        );
        let translation = translation_config(root, true);
        assert!(config.asr.model_cache_only);
        assert!(config.alignment.model_cache_only);
        assert!(translation.model_cache_only);
    }

    #[test]
    fn only_the_observed_ctc_impossible_alignment_failure_is_recoverable() {
        assert!(recoverable_alignment_error(
            "transcription failed: invalid argument: model_output_mismatch: CTC path is impossible"
        ));
        assert!(!recoverable_alignment_error(
            "failed to resolve alignment model: cache-only=true"
        ));
        assert!(!recoverable_alignment_error(
            "transcription model failed to load"
        ));
    }

    #[test]
    fn completion_message_keeps_the_alignment_degradation_visible() {
        let message =
            completion_message("source subtitles generated", Some("CTC path is impossible"));
        assert!(message.contains("source subtitles generated"));
        assert!(message.contains("word alignment was skipped"));
        assert!(message.contains("CTC path is impossible"));
    }

    #[test]
    fn native_output_config_does_not_write_files_and_empty_formats_reproduce_the_old_failure() {
        let mut config = native_config(
            "video.mp4".into(),
            "unused-test-cache".into(),
            None,
            &GenerationOptions::default(),
            false,
        );
        assert!(config.output.output_dir.is_none());
        assert!(passes_native_validation(&config));
        config.output.formats.clear();
        assert!(!passes_native_validation(&config));
    }

    #[tokio::test]
    async fn model_progress_is_retained_and_cannot_overwrite_a_terminal_job() {
        let state = GenerationState::new();
        state.inner.lock().await.jobs.insert("job".into(), job());
        let (sender, mut receiver) = broadcast::channel(4);
        state
            .publish_phase("job", &sender, JobPhase::Transcribing, Some(12.5))
            .await;
        let event = receiver.recv().await.ok().unwrap();
        assert_eq!(event.state, JobState::Running);
        assert_eq!(event.phase, JobPhase::Transcribing);
        assert_eq!(serde_json::to_value(&event).unwrap()["percent"], 12.5);
        assert_eq!(state.inner.lock().await.jobs["job"].phase, event.phase);
        state.inner.lock().await.jobs.get_mut("job").unwrap().state = JobState::Failed;
        state
            .publish_phase("job", &sender, JobPhase::LoadingModels, None)
            .await;
        assert_eq!(state.inner.lock().await.jobs["job"].state, JobState::Failed);
        assert!(receiver.try_recv().is_err());
    }

    #[test]
    fn several_translations_share_one_percentage() {
        let (sender, _) = broadcast::channel(4);
        let observer = SseObserver {
            state: GenerationState::new(),
            job_id: "job".into(),
            sender,
            alignment_attempted: false,
            finished_targets: 1,
            targets: 2,
        };
        assert_eq!(
            observer.percent_of(TranscriptionProgressTask::Translation, 0.5),
            75.0
        );
        assert_eq!(
            observer.percent_of(TranscriptionProgressTask::Asr, 0.5),
            50.0
        );
    }

    #[tokio::test]
    async fn completed_job_is_replayed_to_a_late_event_subscriber() {
        use axum::response::IntoResponse;
        use http_body_util::BodyExt;
        let app = AppState::new();
        let mut completed = job();
        completed.state = JobState::Completed;
        completed.phase = JobPhase::Completed;
        app.generation
            .inner
            .lock()
            .await
            .jobs
            .insert("job".into(), completed);
        let (sender, _) = broadcast::channel(4);
        app.generation
            .events
            .lock()
            .await
            .insert("job".into(), sender);
        let response = events(State(app), Path("job".into()))
            .await
            .ok()
            .unwrap()
            .into_response();
        let body = response.into_body().collect().await.unwrap().to_bytes();
        let text = String::from_utf8(body.to_vec()).unwrap();
        assert!(text.contains("event: progress"));
        assert!(text.contains("\"state\":\"completed\""));
    }

    #[test]
    fn registered_video_lookup_does_not_accept_subtitles_or_paths_as_ids() {
        let app = AppState::new();
        let id = app
            .register_file(crate::RegisteredFile {
                workspace: None,
                path: "movie.mp4".into(),
                mime_type: "video/mp4".into(),
                kind: RegisteredFileKind::Video,
            })
            .ok()
            .unwrap();
        assert_eq!(
            registered_media(&app, &id).ok().unwrap().path,
            PathBuf::from("movie.mp4")
        );
        assert!(registered_media(&app, "/etc/passwd").is_err());
        let subtitle = app
            .register_file(crate::RegisteredFile {
                workspace: None,
                path: "captions.srt".into(),
                mime_type: "text/plain".into(),
                kind: RegisteredFileKind::Subtitle,
            })
            .ok()
            .unwrap();
        assert!(registered_media(&app, &subtitle).is_err());
    }

    #[test]
    fn missing_transcript_language_stays_unknown_instead_of_being_guessed() {
        let segment = TranscriptSegmentContract::new(0, "Hello")
            .with_time_range(Some(0.0), Some(1.0))
            .unwrap();
        let transcript = TranscriptionContract::new(vec![segment]);

        let track = track_from_transcript(&transcript, false);

        assert_eq!(track.language, "und");
    }

    #[test]
    fn transcript_track_preserves_speaker_as_cue_actor() {
        let mut spoken = TranscriptSegmentContract::new(0, "Hello there")
            .with_time_range(Some(1.25), Some(2.5))
            .unwrap();
        spoken.speaker = Some("Speaker 1".to_string());
        let silent_actor = TranscriptSegmentContract::new(1, "No speaker label")
            .with_time_range(Some(2.5), Some(3.0))
            .unwrap();
        let mut transcript = TranscriptionContract::new(vec![spoken, silent_actor]);
        transcript.language = Some("en".to_string());
        let track = track_from_transcript(&transcript, false);
        assert_eq!(track.cues[0].actor.as_deref(), Some("Speaker 1"));
        assert_eq!(track.cues[0].text, "Hello there");
        assert_eq!(track.cues[1].actor, None);
        let json = serde_json::to_value(&track).unwrap();
        assert_eq!(json["cues"][0]["actor"], "Speaker 1");
        assert!(json["cues"][1].get("actor").is_none());
    }
}
