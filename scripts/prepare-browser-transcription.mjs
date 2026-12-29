// Vendors the pinned browser speech and translation runtimes into site/public.
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const repositoryRoot = resolve(import.meta.dirname, "..");
const audioAnalysis = {
  repository: "https://github.com/moritzbrantner/audio-analysis.git",
  revision: "69140d135f38707c48b38bf020d855d9ba7db1ef",
};
const platformPackages = {
  repository: "https://github.com/moritzbrantner/platform-packages.git",
  revision: "7828efad631cef54d27ea21d42d5aa6ad70f7442",
};
const publicDirectory = resolve(repositoryRoot, "site", "public");
const vendorDirectory = resolve(publicDirectory, "vendor");

// Text each vendored module must still contain. A missing marker means the pin changed its contract.
const contracts = {
  "audio-analysis-transcription.js": [
    "export function browserTranscriptionModels()",
    "export function browserTranscriptionCapabilities()",
    "export function browserTranscriptionLanguages()",
    "export async function supportsBrowserTranscription()",
    "export async function transcribeAudioBlob",
    "export function createBrowserDecodedAudioTranscriptionSession",
    "export function createBrowserPcmResampler",
    '"WebCodecs AudioData stream"',
    "decodedAudioAdapter: true",
    'id: "onnx-community/whisper-tiny"',
    'id: "onnx-community/whisper-base"',
    'id: "onnx-community/whisper-small"',
    "models: browserTranscriptionModels()",
    "maxIdleResidentModels: 1",
    'eviction: "dispose-superseded"',
    'requiredAcceleration: "webgpu"',
    "translation: false",
    "server: false",
    "python: false",
    "cpu: false",
  ],
  "audio-analysis-speakers.js": ["export function assignBrowserSpeakersToSegments"],
  "pkg/audio_analysis_transcription_wasm.js": ["export function alignCtcEmissions"],
  "pyannote-resources.js": ["loadCommunityDiarizationResources", 'credentials: "omit"'],
  "pyannote-community.js": [
    "createBrowserCommunityDiarizationAdapter",
    "supportsBrowserCommunityDiarization",
    "./pkg/audio_analysis_speakers_wasm.js",
  ],
  "browser-translation.js": [
    "translateBrowserSegments",
    "browserTranslationPairs",
    'requiredAcceleration: "webgpu"',
  ],
};

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed with exit code ${result.status ?? "unknown"}`);
  }
}

function checkout({ repository, revision }, directory) {
  run("git", ["init", "-q", directory]);
  run("git", ["fetch", "--quiet", "--depth=1", repository, revision], directory);
  run("git", ["checkout", "--quiet", "--detach", "FETCH_HEAD"], directory);
}

function bundle(entry, name) {
  const output = resolve(vendorDirectory, name);
  run("bun", ["build", entry, "--target=browser", "--format=esm", "--outfile", output]);
}

const workspace = await mkdtemp(join(tmpdir(), "subtitle-merger-browser-runtimes-"));

try {
  const audio = resolve(workspace, "audio-analysis");
  const platform = resolve(workspace, "platform-packages");
  checkout(audioAnalysis, audio);
  checkout(platformPackages, platform);

  await rm(vendorDirectory, { recursive: true, force: true });
  await mkdir(vendorDirectory, { recursive: true });

  await cp(
    resolve(audio, "packages/audio-analysis-transcription-wasm/index.js"),
    resolve(vendorDirectory, "audio-analysis-transcription.js"),
  );

  const speakers = resolve(audio, "packages/audio-analysis-speakers-wasm");
  await cp(resolve(speakers, "index.js"), resolve(vendorDirectory, "audio-analysis-speakers.js"));
  run("bun", ["install", "--frozen-lockfile", "--ignore-scripts"], audio);
  bundle(resolve(speakers, "resources.ts"), "pyannote-resources.js");
  bundle(resolve(speakers, "community.ts"), "pyannote-community.js");
  if (spawnSync("wasm-pack", ["--version"]).status !== 0) {
    throw new Error(
      "wasm-pack is required. Install it with: cargo install wasm-pack --version 0.14.0 --locked",
    );
  }
  for (const binding of ["speakers", "transcription"]) {
    run(
      "wasm-pack",
      [
        "build",
        resolve(audio, `crates/bindings/audio-analysis-${binding}-wasm`),
        "--target",
        "web",
        "--out-name",
        `audio_analysis_${binding}_wasm`,
        "--out-dir",
        resolve(vendorDirectory, "pkg"),
      ],
      audio,
    );
  }
  // wasm-pack ignores its own output, which would also hide it from the published site.
  await rm(resolve(vendorDirectory, "pkg", ".gitignore"), { force: true });

  bundle(resolve(platform, "packages/browser-translation/src/browser.ts"), "browser-translation.js");

  for (const [name, markers] of Object.entries(contracts)) {
    const source = await readFile(resolve(vendorDirectory, name), "utf8");
    for (const marker of markers) {
      if (!source.includes(marker)) {
        throw new Error(`Pinned browser runtime ${name} is missing required contract marker: ${marker}`);
      }
    }
  }

  await writeFile(
    resolve(publicDirectory, "browser-transcription-bridge.js"),
    [
      'import * as runtime from "./vendor/audio-analysis-transcription.js";',
      "globalThis.__subtitleMergerBrowserTranscription = runtime;",
      "",
    ].join("\n"),
  );

  console.log(
    `Prepared browser transcription and speaker runtimes from audio-analysis ${audioAnalysis.revision} and translation from platform-packages ${platformPackages.revision}.`,
  );
} finally {
  await rm(workspace, { recursive: true, force: true });
}
