# Subtitle Editor

Edit subtitles against a local audio or video recording, generate and translate timed speech, and export the selected track. 

**[Open the editor in your browser](https://moritzbrantner.github.io/subtitle-merger/)**. It needs no installation and your media stays on your device. Generating subtitles there needs WebGPU, which current desktop Chrome and Edge usually offer.

Run the local application below for larger models, word alignment and more file formats. It uses Rust, React and Native WhisperX. See [static browser site](#static-browser-site) for how the online version is built.

## Start the local application

From a checkout, with **the latest Bun, Git, Rust/Cargo and the platform's native build toolchain** installed:

```sh
bun start
```

This installs the pinned frontend dependencies, reuses working FFmpeg/ffprobe from PATH or downloads an app-local pair, builds/starts the backend, waits for its health endpoint, and opens the editor. Both processes stop together on Ctrl+C or a startup failure. No administrator access, Python environment, model CLI, account token, or manual model download is required for the standard transcription/translation workflow. This is a source launcher, not a packaged application: Rust and native build prerequisites still need to be installed once.

### Edit a recording

1. Drop a recording anywhere in the window, use **Choose file** (Ctrl/⌘ O), or choose **Open by path**. The path option also finds matching SRT, WebVTT, ASS and SSA files alongside your media.
2. Check **Spoken language**. The initial setting follows the editor language. Choose one or more languages from **Translate to**. Click a selected language to remove it. **Generate subtitles** transcribes the recording once and creates a separate editable track for each successful translation. An unspecified source produces an unlabelled transcript and disables translation. The editor offers English, German, French, Spanish, Italian, Portuguese, Dutch and Polish. Model availability varies by language pair.
3. You can also **Start manually**, **Import subtitles**, or drop one or more subtitle files onto an open recording. New tracks keep your existing edits. Silent media supports manual editing and import.
4. Drag either divider or focus it and use the arrow keys. Use the monitor selector to compare all tracks, isolate the selected track, or hide subtitles. Search the cue list and disable **Follow playhead** when inspecting another section.
5. Edit text and timing directly. Type `mm:ss.sss` or `hh:mm:ss.sss`, press Enter to commit, or Escape to discard. Up and Down nudge by 1 ms, or 100 ms with Shift. Comma and period step backward and forward at the average video frame rate, or by 10 ms without frame-rate data. Variable-rate footage can land between actual frame boundaries. The buttons beside the cue times set its start or end at the playhead.
6. Use **Undo** and **Redo** for edits. Set timeline zoom in pixels per second or use **Fit timeline**. **Export** downloads one track as SRT, WebVTT or ASS. The file is named after the media with the track’s language, such as `movie.de.srt`. Put it in the same folder as the video and media players load it automatically. Export each track you want to keep before replacing the media or closing the tab. Edits live in memory.

### History and subtitle styles in both editors

Press **Ctrl/⌘ Z** to undo and **Ctrl/⌘ Shift Z** or **Ctrl Y** to redo. The local cue list and timeline share the same history. Typing in a cue is grouped until you leave the field. The browser-only editor records saved changes, including splits, merges, track shifts and placement. Save pending source drafts before using document history. Unsaved fields use the browser’s own text undo. A new edit after undo clears redo. History lives in the current session, with up to 200 local edits or 20 browser-only edits subject to a source memory budget.

Open **Subtitle style** (the T beside search in the local editor). **Master style** sets the font, size, colors, outline, emphasis and alignment for all tracks. Select a line and switch **Apply to** to its cue number to override individual properties. The remaining properties follow the master. **Use master style** clears the cue’s overrides. Both actions support undo.

Choose **ASS** to keep styling. The first imported ASS style named Default, or the first style if Default is absent, provides the initial master for a new document. Export uses a 1920 × 1080 reference canvas, centisecond timestamps and the fonts available on the playback device. The preview approximates the player. The editor supports cue-level styling, positions, timed word highlighting, linear motion and fades. Complex inline runs, vector drawings, other animation tags and arbitrary script metadata can change on export. In the browser version, **Download source** keeps the original format with saved text and timing edits. Use **Download as ASS** or a merged ASS export for the style and placement changes.

The shared style controls, preview rules and ASS conversions live in site/shared. Extend the style type, defaults and ASS reader and writer together. Check both editors with the shared Playwright style flow.

### Editing a track

The bar above the timeline lists every subtitle track. Click a name to edit that track and the eye to hide it from the preview. Hidden tracks stay in the timeline and can still be exported. While the lock is on, the timeline changes only the track you are editing: the first press on a clip of another track chooses that track. Turn the lock off to move several tracks together.

Use **Edit cues** (scissors in the local editor). Press **Ctrl/⌘ F** to find text, **Ctrl/⌘ H** to open replacement, or **Alt ↑ / ↓** to jump between cues. The previous and next buttons cycle through matching lines when a query is active. The cue number is editable. Search uses literal text and has a case toggle. Replace one cue or all matching cues in the selected track. You can undo the entire operation at once.

Place the playhead inside a cue and set the text cursor where you want the new line to begin. **Split at playhead** uses the nearest word break when the cursor is at an edge. **Merge next** keeps the first cue’s presentation. In the local text box, **Ctrl/⌘ Enter** splits and **Ctrl/⌘ Shift Enter** merges inside the same timeline clip. For a merged line with two speakers, check the speaker label afterwards.

**Shift track** changes every source time on that track by a signed number of milliseconds. In the browser version the separate preview offset still applies on top. **Fix overlaps** trims each earlier line to the next distinct start. Review that count before applying it to intentional overlaps. Both commands affect the entire selected track, even with a search active. Browser document edits require a subtitle source and saved drafts.

Whisper can get stuck and repeat itself. The subtitle editor marks wording that comes back at least three times in a row, including loops of up to four lines, in generated and imported tracks. **Keep first** removes the later copies in one undoable step, together with the lines that have exactly the same times in other unlocked tracks, such as translations. **Keep all** hides the mark for real repetition such as a chorus. Each track is checked separately. Repetition inside a single line is not detected, and the merge tool does not show this notice. The detection lives in `repeatedRuns` in `site/shared/cue-tools.ts`.

### Cue effects

Open **Cue effects** (ƒx) and scrub the selected cue to check its timing. Fades and motion times use milliseconds from the cue start. Movement uses X and Y percentages of the picture. **Karaoke** highlights a segment at its start with **Step**, or paints the segment progressively with **Sweep**. Set the pending color and edit individual durations in 10 ms increments. **Fit words** redistributes the cue duration across whitespace-separated words. Check the duration total after retiming or splitting. Existing ASS syllables keep their boundaries while the text stays unchanged.

Export **ASS** to retain these effects. The shared effect reader and writer support the ASS tags `fad`, `move`, `k`, `K`, `kf` and `2c`. Plain text formats omit effects. Use the main playback preview to check movement. The browser’s merge layout shows line order.

### Media and models

MP4, WebM, WAV, MP3, FLAC and M4A with compatible codecs can open directly. For many other formats, including MOV, MKV and AIFF, FFmpeg prepares a local WebM preview first. Large conversions need time and temporary disk space. Support depends on the local FFmpeg build and browser codecs. Protected, damaged or unreadable files can fail. The [local import design](docs/adr/0006-local-media-import.md) describes the format checks and storage lifetime.

Native WhisperX downloads missing models on demand. The default uses the multilingual `small` model with word alignment. Choose Tiny, Base, Small, Medium or Large-v3 under **Model**. For a quick draft, choose Tiny and turn off **Word alignment**. This can miss words or produce less precise boundaries. Larger models need more memory and take longer. Translation downloads the requested language route. The first run needs internet access and free disk space. Subsequent runs reuse cached models. Manual edits and subtitle import work without AI model downloads.

The model cache defaults to the OS cache directory under `subtitle-merger/models`; the generation panel displays its exact location. Set `SUBTITLE_MODEL_CACHE_DIR` to override it. ASR, alignment and translation use this same root. Downloads and inference remain owned by Native WhisperX; the editor does not implement a second model cache or downloader. `SUBTITLE_MODEL_CACHE_ONLY=1` requires all AI models to resolve from that application cache and disables model downloads, which is useful for offline/cache validation. Failure messages retain the native cause, release the generation controls for retry, and preserve source subtitles if only translation fails. If native forced word alignment reaches the known content-specific `CTC path is impossible` mismatch after ASR succeeds, Subtitle Merger retries the transcription without word alignment instead of discarding the usable transcript; the completed job message makes that degradation visible.

The browser streams each dropped file once to the local backend. The default limit is 20 GiB, configurable with `SUBTITLE_MAX_UPLOAD_BYTES`. Opening by path avoids this transfer. Playback uses byte ranges and generation uses an opaque media ID. The legacy multipart API remains available for small external clients.

Enable **Identify speakers** for local diarization. Leave **Speaker count** on Auto or choose an expected count from 1 to 32. The native spectral detector estimates which voice is speaking. It can split one person into multiple labels or group different people together. It does not identify people by name or save a voice library.

Open **Speaker index** beside the cue search field to see cue counts, assign a name to an unlabelled cue or rename a speaker across the selected track. Press Enter to apply or Escape to discard. Clear a cue’s speaker field to remove its label. Each track can be edited independently. WebVTT and ASS exports store names apart from the text. SRT has no place for them, so names appear in front of the text only when you select **Write speaker names in front of the text** while exporting.

API clients can submit `model`, `alignment`, `diarize`, optional `speakerCount` and repeated `targetLanguage` fields with the existing media ID. The first successful translation remains in `translationTrack` and any others appear in `additionalTranslationTracks`, in request order. Add supported choices to the generation form and backend validation together, then exercise the same generation and export flow.

The online editor generates subtitles with Whisper Tiny, Base or Small through the pinned browser WebGPU adapter also consumed by Native WhisperX. It has no server, Python or CPU fallback. Use `bun start` for larger models and the full host-native generation workflow.

Online translation uses Helsinki-NLP OPUS-MT models between English, German, French, Spanish and Dutch. Desktop Chrome adds the other languages with its built-in translator. OPUS-MT can invent text for one- or two-word lines, so review those.

While subtitles are generated, the panel lists the steps with their elapsed time. Transcription, alignment, speaker detection and translation also show how much is done and estimate the time left. Loading models and reading the media cannot be measured. Model downloads show a percentage only online.

**Word alignment** moves every line to its spoken words. Online it is off by default, because the model for English is a download of up to 0.4 GB and the one for another language up to 1.3 GB. It supports every spoken language in the list. After a run, the editor names lines whose words barely match the sound. Whisper may have misheard or invented those. To add a language, add a character-based wav2vec2 ONNX model to `site/public/alignment-worker.js`.

The local application aligns every language with the English model, which also placed German test speech within a tenth of a second. With word alignment, it divides long passages into lines of at most 84 characters or seven seconds, at pauses, sentence ends and speaker changes. The rules live in `backend/src/generation/lines.rs`. It does not list doubtful lines.

To identify speakers online, enable **Identify speakers** and choose a **Speaker model**. **pyannote 3.1** works right away. For **pyannote community-1**, accept its [terms](https://huggingface.co/pyannote/speaker-diarization-community-1) and paste a Hugging Face token with read access. The token goes only to Hugging Face and is not saved. The browser keeps the model, so you need the token once. That model accepts recordings of up to one hour. A line without a speaker means that no voice was found there, which often reveals text that Whisper invented during silence.

### Startup options and troubleshooting

- `SERVER_ADDR=127.0.0.1:3000` changes the backend address; the launcher wires the frontend proxy to it. The launcher accepts loopback only because this API accesses local files.
- `SUBTITLE_OPEN_BROWSER=0` starts without opening a browser.
- `SUBTITLE_TOOLS_CACHE_DIR` overrides the FFmpeg tool cache; `SUBTITLE_AUTO_DOWNLOAD_TOOLS=0` disables missing-tool downloads while still allowing installed/cached tools.

Automatic FFmpeg setup supports Windows x64, Linux x64/arm64 and macOS x64/arm64. Other platforms need working `ffmpeg` and `ffprobe` on PATH. Working system tools always take precedence. The fallback uses the fixed `descriptinc/ffmpeg-ffprobe-static` release `b6.1.2-rc.1`, pinned GitHub asset IDs and expected sizes, with provenance retained in `SOURCE.json`. It verifies both executables before publishing the staged cache directory; interrupted downloads are discarded and retried on the next start. These checks are not cryptographic checksum verification. The release source/build and licensing information is linked in `scripts/runtime-tools.mjs` and the cache provenance.

For a failed download, fix the reported network, permissions or disk-space issue and retry. Do not delete a complete cache merely to retry a failed job. For a missing backend/tool error, restart with `bun start`. An occupied backend port or native build failure is reported in the launcher terminal instead of leaving an apparently ready editor. A dropped progress stream falls back to repeated job polling; a vanished job after a backend restart produces a retry message.

## Project layout

```text
backend/    Rust API service and generation integration
frontend/   React + TypeScript Vite editor, for the local app and GitHub Pages
site/       Static Next.js merge tool, published at merge/
web-wasm/   Dependency-free Rust browser core compiled to WebAssembly
e2e/        Browser acceptance workflows
docs/       ADRs and development notes
```

## Development

The split development loop remains available after installing dependencies and making FFmpeg/ffprobe available on PATH:

```sh
bun install
cargo fetch --manifest-path backend/Cargo.toml
bun run dev:backend
```

Run the frontend in another terminal:

```sh
bun run dev:frontend
```

The frontend runs at `http://localhost:5173` and proxies `/api/*` requests to the backend at `http://127.0.0.1:3000` by default. The launcher supplies `VITE_BACKEND_URL` for a custom backend port. Copy `.env.example` to `.env` only when overriding defaults; `bun start` loads Bun's environment files.

Host-native development is intentional because the application uses a native file picker, local media/model caches, and may use local GPU resources. Containers are optional verification tools rather than the canonical development topology.

### Static browser site

GitHub Pages serves the editor from `frontend/` at the root and the merge tool from `site/` at `merge/`. `frontend/src/platform.ts` selects the local backend or the browser implementation in `frontend/src/browser/`. A new host-dependent feature goes into that contract and both implementations. The [publishing decision](docs/adr/0007-publish-the-editor-on-pages.md) lists the differences.

The merge tool has its own dependency install. Install the browser target once, then build the Rust WebAssembly asset and start Next.js:

```sh
bun install --cwd site
rustup target add wasm32-unknown-unknown
bun run build:web-wasm
bun run prepare:browser-transcription
bun run --cwd site dev
```

The static site accepts one Reference Video plus multiple SRT, WebVTT, ASS, or SSA files. It can also generate a timed source Subtitle Track from the Reference Video when WebGPU and browser media decoding are available. The generation path pins the same `audio-analysis-transcription-wasm` browser capability currently consumed by Native WhisperX, while Rust/WASM remains authoritative for subtitle serialization, parsing, editing, merging, and embedded-track extraction. Supported embedded text codecs are extracted into ordinary browser-local Subtitle Tracks; bitmap codecs such as PGS and VobSub are reported explicitly rather than silently ignored.

The browser transcription path is fully browser-local without rereading the whole video into one buffer. Rust/WASM owns container demux planning and requests bounded `File.slice()` ranges; the dedicated browser worker currently emits MP4/MOV AAC or Matroska/WebM Opus packets to WebCodecs `AudioDecoder`. Decoded `AudioData` is passed to `audio-analysis`, which owns continuous downmix/resampling to 16 kHz mono, bounded Whisper backpressure, the reviewed Tiny/Base/Small model catalog, browser model caching, WebGPU pipeline lifecycle, and inference. Range acquisition pauses while decode/inference drains, so slow inference cannot create the old real-time capture backlog. Other formats the browser can decode, such as WAV, MP3 and FLAC, are decoded in memory by the page, up to 512 MB. There is no application-server, Python, CPU-inference or MediaStream fallback on the Pages surface; unsupported containers/codecs and owning-layer failures are reported explicitly.

Uploaded subtitle files retain their source document in the browser. Cue timing and source-text edits are applied by Rust and reserialized through the lossless subtitle document model before the browser replaces the track, preserving supported SRT identifiers/settings, WebVTT metadata blocks/settings, and ASS/SSA script/style/event metadata. Failed edits leave the previous document intact. Embedded tracks remain read-only until their extracted rich source document is retained by a later slice.

No application API is called by the Pages build and there is no upload fallback: the selected media bytes remain in the browser. Video inspection runs in a Web Worker through a Rust-owned pull protocol. The browser services only exact `File.slice()` ranges requested by Rust, so large media payloads are not copied wholesale into WebAssembly memory. MP4 metadata reads are capped at 64 MiB, coalesced subtitle-sample reads at 4 MiB, and Matroska subtitle-block reads at 16 MiB.

Build and test the exact site used by GitHub Pages with:

```sh
export PAGES_BASE=/subtitle-merger/
bun run build:pages
node scripts/check-pages.mjs
bun run test:pages
```

Set `PAGES_URL=https://moritzbrantner.github.io/subtitle-merger/` to run the same tests against the deployment.

## Validation

The canonical broad application gate is:

```sh
bun run check
```

It runs deterministic startup/download tests, frontend lint and unit tests, builds the frontend, checks and tests the Rust backend, and tests the dependency-free browser Rust core. CI also verifies that the root `Cargo.lock` does not drift.

Focused commands include:

```sh
bun run test:startup
bun run --cwd frontend test
bun run test:backend
bun run test:web-wasm
bun run build
```

Startup tests use injected tool downloads and temporary caches; they cover cold setup, cache reuse with downloads disabled, partial cleanup, retry and invalid responses without downloading large binaries in ordinary CI. Generation tests cover automatic-download configuration, retained/replayed progress, terminal state, polling recovery, failure/retry and registered media IDs. Browser acceptance simulates model lifecycle events rather than downloading real AI models. These tests do not substitute for a real cold-cache native inference run on a supported host.

The `Pages` workflow separately compiles `web-wasm/` to `wasm32-unknown-unknown`, prepares and contract-checks the exact pinned browser transcription adapter, runs the Pages helper tests, typechecks and builds the editor and merge tool, verifies the generated assets, and deploys only from `main`.

## End-to-end tests

The E2E suite exercises user-visible video and timeline workflows in Chromium and retains Playwright failure evidence.

Install Chromium once:

```sh
bunx playwright install chromium
```

The current real-media fixture requires `yt-dlp`. On first run it downloads and caches the configured video under `e2e/fixtures/`; the media file is ignored by Git and reused subsequently.

```sh
bun run test:e2e
```

## Dependency development

Ordinary application work is source-first. See `docs/adr/0003-released-native-whisperx-boundary.md` for the Native WhisperX development/release boundary. Package publication is not required to prove feature work.

The frontend pins Timeline Editor to an exact Git revision and resolves the Timeline Editor entry points it consumes directly from that revision's `src/` tree. Its transitive dependencies continue to use their normal package exports. Update the pin only when a concrete Subtitle Merger workflow requires reviewed upstream behavior; do not patch compiled `node_modules` output.
