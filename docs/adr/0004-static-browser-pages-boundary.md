# ADR 0004: Static browser Pages boundary

## Status

Accepted — 2026-09-07. Amended by [ADR 0007](0007-publish-the-editor-on-pages.md).

## Context

Subtitle Merger has a host-native application whose backend owns local file-path loading and the full Native WhisperX generation workflow. GitHub Pages cannot provide every host-native capability, but it can provide a useful analyzer/editor slice for explicitly selected browser files and consume the reviewed browser-local transcription capability already used by Native WhisperX.

The hosted surface must not weaken the existing Native WhisperX boundary, duplicate reusable ASR implementation, or turn GitHub Pages into an upload service. It also needs reusable Rust authority for subtitle parsing and embedded-track extraction rather than a second JavaScript-only implementation.

## Decision

Add `site/` as a separate statically exported Next.js application and `web-wasm/` as a dependency-free Rust browser core compiled directly to `wasm32-unknown-unknown`.

The Pages surface:

- accepts exactly one Reference Video and zero or more explicitly selected subtitle files;
- keeps every selected byte in the browser and has no application-server or upload fallback;
- uses Rust/WASM to parse SRT, WebVTT, ASS, and SSA files;
- uses Rust/WASM to inspect MP4/MOV and Matroska/WebM containers and extract supported embedded text subtitle tracks;
- reports unsupported embedded bitmap/non-text subtitle tracks rather than dropping them silently;
- consumes an exact reviewed `audio-analysis-transcription-wasm` revision for WebGPU transcription, matching the reusable browser capability consumed by Native WhisperX instead of copying Native WhisperX product logic or implementing another Whisper runtime;
- keeps the user-selected Reference Video attached to its file input while the file-backed workflow is active;
- never requires a whole-video `File.arrayBuffer()` for browser transcription; a Rust/WASM audio-demux session requests bounded ranges from the selected file, currently producing MP4/MOV AAC or Matroska/WebM Opus packets;
- decodes those packets with WebCodecs `AudioDecoder` in a dedicated module worker, then passes decoded `AudioData` to the reviewed `audio-analysis` adapter, which owns continuous downmix/resampling to 16 kHz mono and bounded Whisper backpressure;
- pauses range acquisition whenever decode/transcription work is being drained, so inference can run slower than media duration without an ever-growing capture backlog;
- exposes the reviewed upstream WebGPU Whisper model catalog to the user, defaults to Whisper Tiny, and passes the selected model ID back to `audio-analysis`; the upstream adapter validates IDs and disposes superseded idle WebGPU pipelines;
- converts only validated timed browser transcription segments into a generated Subtitle Track, then uses the existing Rust/WASM subtitle serialization path to create its editable SRT source document;
- projects Rust-owned cue timing/text into React for preview, timeline navigation, and downloads;
- keeps browser alignment, diarization, and the full Native WhisperX translation/workflow surface outside Pages; those capabilities continue to use the native/backend boundary documented in ADR 0003.

The Rust browser core intentionally has no third-party dependencies. Small subtitle files use the explicit allocate/call/deallocate ABI and exchange UTF-8 JSON. Reference-video inspection uses a stateful Rust-owned pull protocol instead: Rust exposes the next exact byte range it needs, a dedicated browser Web Worker services that request with `File.slice()`, and the bytes are supplied back to the same Rust inspection session. JavaScript does not infer container structure or choose media ranges.

For bounded browser memory and deterministic failure behavior:

- initial container detection reads 32 bytes;
- MP4/MOV top-level box headers are scanned without reading skipped media payloads;
- a complete MP4 `moov` metadata range may be read up to 64 MiB;
- nearby MP4 subtitle samples are coalesced into reads of at most 4 MiB;
- Matroska/WebM element headers are scanned incrementally and text-subtitle blocks are read up to 16 MiB;
- starting a newer Reference Video inspection or unmounting the workbench cancels the superseded Worker/session.

## Consequences

Reference-video **inspection and embedded-subtitle extraction** memory use is no longer proportional to the full media file. Large video payloads remain browser-local `File` data and are copied into WebAssembly only for bounded metadata or subtitle ranges requested by Rust. Container scanning can therefore handle multi-gigabyte media without requiring a same-sized WebAssembly allocation, subject to the explicit per-range bounds above. Browser transcription follows the same bounded-source principle: Rust/WASM reads only container metadata and planned encoded-audio ranges, WebCodecs releases decoded frames after they are resampled, and the upstream Whisper session bounds queued 16 kHz PCM. It does not materialize the entire video or tie acquisition to real-time playback.

Embedded extraction is text-first. MP4 tx3g/wvtt/stpp and Matroska UTF-8/WebVTT/ASS/SSA/USF are decoded; bitmap formats such as PGS and VobSub remain visible as unsupported tracks until an explicit OCR/rendering slice owns them.

Browser generation is intentionally narrower than the host-native generation workflow: it requires WebGPU, WebCodecs, and a supported browser-demux combination (currently MP4/MOV AAC or Matroska/WebM Opus). It exposes only the curated Whisper Tiny/Base/Small catalog owned by the reviewed upstream browser adapter, downloads/caches the selected model there, and fails closed rather than accepting arbitrary remote models or falling back to a server, Python, CPU inference, whole-file decode, or live MediaStream path. File-range, demux, codec, model, WebGPU, and memory failures retain their owning-layer diagnostics. Static build validation proves the pinned integration contract; Chromium acceptance separately proves real WASM range demux plus WebCodecs decode without downloading AI weights.

The existing Vite/native application remains intact and continues to be the canonical surface for alignment, diarization, translation, native model/runtime selection, and other host-native generation capabilities.
