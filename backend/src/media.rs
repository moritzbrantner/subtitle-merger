use std::{process::Stdio, sync::Arc, time::Duration};

use axum::{
    Json,
    body::Body,
    extract::{Path, Query, State},
    http::StatusCode,
};
use futures_util::StreamExt;
use serde::Deserialize;
use tokio::{io::AsyncWriteExt, process::Command, time::timeout};

use crate::{
    AppError, AppState, LoadedVideo, RegisteredFile, RegisteredFileKind, VideoLoadResponse,
    file_stem, media_url, video_mime_type,
};

#[derive(Deserialize)]
pub struct Import {
    filename: String,
}

fn workspace() -> Result<Arc<tempfile::TempDir>, AppError> {
    tempfile::Builder::new()
        .prefix("subtitle-editor-")
        .tempdir()
        .map(Arc::new)
        .map_err(|_| AppError::internal("Cannot create temporary media storage. Check disk space."))
}

pub async fn import(
    State(state): State<AppState>,
    Query(input): Query<Import>,
    body: Body,
) -> Result<Json<VideoLoadResponse>, AppError> {
    let filename = input.filename;
    if filename.is_empty() || filename.contains(['/', '\\', '\0']) || filename.len() > 1024 {
        return Err(AppError::bad_request("Invalid media filename."));
    }
    let stem = file_stem(filename.as_ref())?;
    let extension = crate::file_extension(filename.as_ref())
        .filter(|ext| ext.len() <= 12 && ext.chars().all(|c| c.is_ascii_alphanumeric()))
        .unwrap_or_else(|| "media".into());
    let dir = workspace()?;
    let path = dir.path().join(format!("source.{extension}"));
    let io_error = |_| AppError::internal("Cannot store media. Check temporary disk space.");
    let mut output = tokio::fs::File::create(&path).await.map_err(io_error)?;
    let mut stream = body.into_data_stream();
    let mut remaining = state.generation.max_upload_bytes;
    while let Some(chunk) = timeout(Duration::from_secs(60), stream.next())
        .await
        .map_err(|_| AppError::bad_request("Timed out receiving media."))?
    {
        let bytes = chunk.map_err(|_| AppError::bad_request("Media transfer interrupted."))?;
        remaining = remaining
            .checked_sub(bytes.len() as u64)
            .ok_or_else(|| AppError::bad_request("Media exceeds the configured upload limit."))?;
        output.write_all(&bytes).await.map_err(io_error)?;
    }
    output.flush().await.map_err(io_error)?;
    drop(output);

    let file = RegisteredFile {
        path,
        kind: RegisteredFileKind::Video,
        mime_type: video_mime_type(&extension),
        workspace: Some(dir),
    };
    let (file, frame_rate, has_audio) = prepare(file, &extension).await?;
    let mime_type = file.mime_type.clone();
    let id = state.register_file(file)?;
    Ok(Json(VideoLoadResponse {
        load_id: id.clone(),
        video: LoadedVideo {
            frame_rate,
            has_audio,
            media_url: media_url(&id),
            audio_url: format!("/api/media/{id}/audio"),
            id,
            filename,
            stem,
            mime_type,
        },
        subtitles: vec![],
        warnings: vec![],
    }))
}

pub(super) async fn prepare(
    mut file: RegisteredFile,
    extension: &str,
) -> Result<(RegisteredFile, Option<f64>, bool), AppError> {
    let probe = timeout(
        Duration::from_secs(30),
        media_command("ffprobe", &file, None)
            .args([
                "-show_entries",
                "stream=codec_type,codec_name,avg_frame_rate:stream_disposition=attached_pic",
                "-of",
                "json",
            ])
            .output(),
    )
    .await
    .map_err(|_| AppError::bad_request("Media inspection timed out."))?
    .map_err(|_| AppError::internal("Cannot run ffprobe. Restart with bun start."))?;
    let streams: Streams = serde_json::from_slice(&probe.stdout).map_err(|_| invalid_media())?;
    let audio = streams.streams.iter().find(|s| s.codec_type == "audio");
    let video = streams
        .streams
        .iter()
        .find(|s| s.codec_type == "video" && s.disposition.attached_pic == 0);
    if !probe.status.success() || (audio.is_none() && video.is_none()) {
        return Err(invalid_media());
    }
    let frame_rate = video.and_then(|stream| {
        let (num, den) = stream.avg_frame_rate.split_once('/')?;
        let fps = num.parse::<f64>().ok()? / den.parse::<f64>().ok()?;
        (0.0 < fps && fps <= 1000.0).then_some(fps)
    });
    let supported_audio = audio.is_none_or(|s| {
        matches!(
            s.codec_name.as_str(),
            "aac" | "flac" | "mp3" | "opus" | "vorbis" | "pcm_s16le" | "pcm_f32le" | "pcm_s24le"
        )
    });
    let supported_video =
        video.is_none_or(|s| matches!(s.codec_name.as_str(), "h264" | "vp8" | "vp9" | "av1"));
    if !supported_audio
        || !supported_video
        || !matches!(
            extension,
            "webm" | "mp4" | "m4v" | "wav" | "mp3" | "m4a" | "flac" | "ogg" | "opus"
        )
    {
        file = convert(&file).await?;
    }
    if video.is_none() && file.mime_type.starts_with("video/") {
        file.mime_type = file.mime_type.replacen("video/", "audio/", 1);
    }
    Ok((file, frame_rate, audio.is_some()))
}

#[derive(Deserialize)]
struct Streams {
    streams: Vec<Stream>,
}
#[derive(Deserialize)]
struct Stream {
    codec_type: String,
    #[serde(default)]
    codec_name: String,
    #[serde(default)]
    avg_frame_rate: String,
    #[serde(default)]
    disposition: Disposition,
}
#[derive(Default, Deserialize)]
struct Disposition {
    attached_pic: u8,
}

fn invalid_media() -> AppError {
    AppError::unsupported_media_type("No readable audio or video. Try a different file.")
}

fn media_command(program: &str, file: &RegisteredFile, start_ms: Option<u64>) -> Command {
    let mut command = Command::new(program);
    command.stdin(Stdio::null()).kill_on_drop(true)
        .args(["-v", "error", "-protocol_whitelist", "file", "-format_whitelist",
            "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,ogg,wav,flac,mp3,mp2,avi,aac,ac3,eac3,asf,aiff,ape,flv,mpeg,mpegts,mpegvideo,amr,caf,wv,au,mpc,opus,pcm_s16le,dts,mxf,rm,tta",
        ]);
    if let Some(ms) = start_ms {
        command.args(["-ss", &format!("{}.{:03}", ms / 1000, ms % 1000)]);
    }
    command.arg("-i").arg(&file.path);
    command
}

async fn convert(input: &RegisteredFile) -> Result<RegisteredFile, AppError> {
    let dir = workspace()?;
    let path = dir.path().join("preview.webm");
    let result = timeout(
        Duration::from_secs(7200),
        media_command("ffmpeg", input, None)
            .args([
                "-map",
                "0:V:0?",
                "-map",
                "0:a:0?",
                "-vf",
                "scale=w='min(1280,iw)':h=-2",
                "-c:v",
                "libvpx",
                "-deadline",
                "realtime",
                "-cpu-used",
                "8",
                "-crf",
                "23",
                "-b:v",
                "1600k",
                "-c:a",
                "libopus",
                "-b:a",
                "128k",
                "-ac",
                "2",
            ])
            .arg(&path)
            .stderr(Stdio::null())
            .status(),
    )
    .await
    .map_err(|_| AppError::bad_request("Media conversion timed out."))?
    .map_err(|_| AppError::internal("Cannot start FFmpeg. Restart with bun start."))?;
    if !result.success() {
        return Err(invalid_media());
    }
    Ok(RegisteredFile {
        path,
        mime_type: "video/webm".into(),
        kind: RegisteredFileKind::Video,
        workspace: Some(dir),
    })
}

pub async fn release(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<StatusCode, AppError> {
    state
        .registry
        .write()
        .map_err(|_| AppError::internal("Media registry unavailable."))?
        .remove(&id);
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
pub struct AudioWindow {
    start: u64,
    length: u64,
}

// Supply a bounded mono proxy. Timeline Editor owns decoding, peak reduction and display.
pub async fn audio_window(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(query): Query<AudioWindow>,
) -> Result<impl axum::response::IntoResponse, AppError> {
    let file = state.get_file(&id)?;
    if file.kind != RegisteredFileKind::Video || !(1..=120_000).contains(&query.length) {
        return Err(AppError::bad_request("Invalid audio window."));
    }
    let duration = format!("{}.{:03}", query.length / 1000, query.length % 1000);
    let output = timeout(
        Duration::from_secs(90),
        media_command("ffmpeg", &file, Some(query.start))
            .args([
                "-t", &duration, "-map", "0:a:0", "-ac", "1", "-ar", "8000", "-f", "wav", "pipe:1",
            ])
            .output(),
    )
    .await
    .map_err(|_| AppError::internal("Audio extraction timed out."))?
    .map_err(|_| AppError::internal("Cannot start FFmpeg."))?;
    if !output.status.success() {
        return Err(invalid_media());
    }
    Ok((
        [(axum::http::header::CONTENT_TYPE, "audio/wav")],
        output.stdout,
    ))
}
