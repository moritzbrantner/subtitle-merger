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
- Translation uses the Helsinki-NLP OPUS-MT models through the pinned `browser-translation` package from `platform-packages`. It covers English, German, French, Spanish and Dutch. Pairs without English pass through it. Other languages use Chrome's built-in translator when it is present.
- Speaker detection offers two models. pyannote 3.1 is the default and needs no account. pyannote community-1 runs through the pinned `audio-analysis` speaker package.
- Word alignment runs a wav2vec2 model per language on WebGPU and the CTC alignment from `audio-analysis`.

Opening by path remains local-only.

### Word alignment

Whisper can misplace lines by seconds, for example after silence at the start. `site/public/alignment-worker.js` therefore matches all words of about 30 seconds at once instead of searching near each line's own time. Punctuation is removed first, because the aligner matches unknown characters to any sound. Silent final letters are trimmed by loudness.

On a 30-second telephone conversation, line starts landed within about 0.1 seconds of the human-labelled turns while Whisper was up to 7 seconds off. Synthetic speech in all eight languages gave line starts within 0.1 seconds. The confidence of spoken lines was above 0.6 and that of invented lines below 0.2, so the editor names the lines below 0.2 for review.

The browser package in `audio-analysis` aligns each line separately on the CPU and covers only English and German, so its adapter is not used. Without 16-bit float support in WebGPU, the model for a language other than English is a download of 1.3 GB. The 4-bit variants misplaced lines by up to 1.3 seconds and the 8-bit variants ran on the CPU at about the length of the recording.

### Speaker model access

`site/public/speaker-pipeline.js` implements pyannote 3.1 with public ONNX copies of its two models, segmentation-3.0 and WeSpeaker, and its published clustering settings. On the first five minutes of the AMI meeting EN2002c its diarization error was 15.6%, against 16.6% for community-1, in about half the time. That is one meeting, not a general ranking. The built-in spectral detector of `audio-analysis` is not offered, because it found five speakers in a recording of one voice.

The community-1 model is gated. The user accepts its terms and enters a Hugging Face token. The token is sent only to Hugging Face, for the two gated files, and is never stored. The verified model is kept in the browser's cache storage, so the token is needed once per browser. The user can remove the model.

### Speaker model speed

The exported embedding model selects audio frames with about 1,000 separate Slice operations and joins them with one Concat. WebGPU cannot compile that Concat and then returns wrong embeddings without failing. `site/public/pyannote-inference.js` replaces those operations with one equivalent Gather before loading the model. It rejects any graph with a different structure.

On an RTX 3060 Ti, a 30-second conversation took 7 seconds instead of 84 on the CPU. The speaker turns were identical and the lowest cosine similarity between CPU and GPU embeddings was above 0.99999. This rewrite belongs in `audio-analysis` and should move there when its adapter offers WebGPU.

## Consequences

An editor change reaches Pages when it merges to `main`. A feature that needs the host must be added to the platform contract and handled by both hosts.

Browser transcription needs WebGPU. Without it, the page explains why and still supports importing, editing, styling and exporting. Media that the browser cannot play cannot be opened, even though the local application may support it.
