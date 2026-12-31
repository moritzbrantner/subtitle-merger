# Local audio and video import

Accepted. Extends ADR 0005 for native media transfer and retains its waveform ownership boundary.

A dropped audio recording and a video opened by path need identical playback, cue editing and native generation. Browser files have no usable sibling directory. The path workflow keeps sibling discovery and avoids copying the input.

## Decision

Stream the body of `POST /api/media-imports?filename=…` into a temporary directory, counting bytes against the configured limit. Use a generated name and a restricted extension. Both paths use `media::prepare` to inspect streams and select direct playback or FFmpeg conversion. Use only a local file protocol and a restricted list of demuxers. Embedded album art does not count as a video stream. Unsupported streams may require a WebM conversion using VP8 and Opus before playback or transcription.

The existing registry supplies opaque media IDs, byte ranges, and the path used by Native WhisperX. A reference-counted temporary directory keeps the file alive while a job is running. The editor releases the registration on replacement and makes a best-effort request on page exit. An interrupted backend or lost cleanup request may leave temporary files. Original path-based sources remain untouched.

For the native editor, the audio endpoint extracts mono WAV windows up to 120 seconds each. Timeline Editor still decodes the WAV, computes waveform peaks and renders the locked audio lane. Playback and generation can proceed before waveform analysis finishes. Older backends without a window URL use the original full-resource analysis. The separate static site has no dependency on this endpoint.

## Extension and verification

For another container, check the deployed FFmpeg demuxer name, the path extension list and picker filter. Add a direct-play MIME mapping only for browser-compatible combinations. Other supported streams use the existing conversion path. Exercise an audio-only input, a video with speech, and a silent video when changing detection. Keep editing and generation keyed to the returned media ID. Browser coverage includes dropping a file, precise cue edits, undo and export. Backend tests cover bounded writes, invalid inputs, waveform windows and storage lifetime.
