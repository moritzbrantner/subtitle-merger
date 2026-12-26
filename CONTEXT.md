# Subtitle Editor

Subtitle Editor creates, imports, translates and edits timed subtitle tracks against local media.

## Language

**Video Stem**:
The selected video filename without its extension. It is the prefix used to find subtitle siblings.
_Avoid_: basename when referring specifically to matching behavior

**Subtitle Sibling**:
A subtitle file in the same directory as the selected video whose filename stem matches the video stem rules.
_Avoid_: sidecar when the matching rule matters

**Infix Title**:
The cleaned suffix between the video stem and subtitle extension. It becomes the subtitle track and item label.
_Avoid_: language code, suffix, raw suffix

**Reference Media**:
The audio or video recording used for playback, timing and speech generation. Audio-only recordings use a waveform in the monitor.

**Reference Video**:
The selected video used for preview and timeline duration but not represented as a timeline track, item, asset, or inspector target.
_Avoid_: video item, video track

**Subtitle Track**:
The editable timeline representation of an imported, generated or manually created cue sequence.
_Avoid_: video track, cue track

**Subtitle Generation Job**:
A session-scoped request that references registered media and produces source and optional translated subtitle tracks.

**Browser Subtitle Generation**:
A browser-local transcription of the selected Reference Video into one editable, timed Subtitle Track. Rust/WASM range-demuxes supported container audio, WebCodecs decodes bounded encoded packets, and the reviewed `audio-analysis` WebGPU capability consumes decoded audio with backpressure. It does not upload media, materialize the whole video, or depend on real-time playback.
_Avoid_: Subtitle Generation Job, server generation, browser alignment

**Source Subtitle Track**:
The editable, time-aligned transcript in the spoken language.

**Translated Subtitle Track**:
A separately editable, time-aligned rendering of a Source Subtitle Track in one target language.

**Translation Pair**:
The source and target language combination used to select a translation model.

**Pivot Translation**:
A translation that passes through English because no validated direct Translation Pair exists.

**Model Cache**:
Persistent application-managed storage for downloaded ASR, alignment, translation, and diarization models.

**Session Workspace**:
Temporary server storage for a browser session's uploaded video and generation artifacts.
