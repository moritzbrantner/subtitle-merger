# ADR 0007: Publish the editor on GitHub Pages

## Status

Accepted — 2026-12-28. Amends ADR 0004.

## Context

GitHub Pages published only the merge tool in `site/`. The editor in `frontend/` needed the local backend to open media, draw the waveform and generate subtitles, so visitors never saw it.

## Decision

Build `frontend/` for two hosts from the same UI. `frontend/src/platform.ts` defines what the editor needs from its host: opening and releasing media, reading its waveform, and running generation jobs.

- The local host calls the Rust backend and Native WhisperX. Its behavior is unchanged.
- The browser host, in `frontend/src/browser/`, runs without a server. `vite build --mode pages` selects it and removes the backend calls from the bundle.

`scripts/build-pages.mjs` publishes the editor at the site root and the merge tool at `merge/`. Both use the WebAssembly module and workers that ship with the merge tool.

The browser host follows ADR 0004 for transcription, with these changes:

- The user must choose the spoken language. The pinned runtime passes it to Whisper, which otherwise assumes English.
- One worker decodes audio for both transcription and the waveform. MP4/MOV with AAC and WebM/MKV with Opus are read in bounded ranges.
- Other formats, such as WAV, MP3 and FLAC, are decoded by the page with Web Audio. That holds the whole recording in memory, so it is limited to files of 512 MB.
- Translation uses the browser's built-in, on-device Translator API. The repository still contains no translation model. Browsers without the API keep every other feature.

Word alignment, speaker detection and opening by path remain local-only.

## Consequences

An editor change reaches Pages when it merges to `main`. A feature that needs the host must be added to the platform contract and handled by both hosts.

Browser transcription needs WebGPU. Without it, the page explains why and still supports importing, editing, styling and exporting. Media that the browser cannot play cannot be opened, even though the local application may support it.
