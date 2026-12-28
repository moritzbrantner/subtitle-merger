export type BrowserTranscriptionProgress = {
  stage?: string;
  message?: string;
  detail?: unknown;
};

export type BrowserTranscriptionModel = {
  id: string;
  label: string;
  description: string;
};

export type BrowserTranscriptionSegment = {
  index?: number;
  startSeconds?: number | null;
  endSeconds?: number | null;
  text?: string | null;
};

export type BrowserTranscriptionResult = {
  text?: string;
  language?: string | null;
  segments?: BrowserTranscriptionSegment[];
  source?: string;
  attributes?: Record<string, unknown>;
};

type BrowserTranscriptionCapabilities = {
  runtime: string;
  requiredAcceleration: string;
  modelId: string;
  models: BrowserTranscriptionModel[];
  modelProvisioning: string;
  features: {
    transcription: boolean;
    timedSegments: boolean;
    boundedPcmStreaming?: boolean;
    decodedAudioAdapter?: boolean;
    mediaStreamAdapter?: boolean;
  };
  fallbacks: {
    server: boolean;
    python: boolean;
    cpu: boolean;
  };
};

type BrowserTranscriptionRuntime = {
  browserTranscriptionCapabilities: () => BrowserTranscriptionCapabilities;
  browserTranscriptionModels: () => BrowserTranscriptionModel[];
  supportsBrowserTranscription: () => Promise<boolean>;
};

type RuntimeWindow = typeof window & {
  __subtitleMergerBrowserTranscription?: BrowserTranscriptionRuntime;
};

export type BrowserTranscriptionSupport =
  | {
      available: true;
      modelId: string;
      models: BrowserTranscriptionModel[];
      runtime: string;
    }
  | {
      available: false;
      reason: string;
    };

let runtimePromise: Promise<BrowserTranscriptionRuntime> | undefined;

function basePath() {
  return process.env.NEXT_PUBLIC_BASE_PATH ?? "";
}

function validateModelCatalog(capabilities: BrowserTranscriptionCapabilities) {
  if (!Array.isArray(capabilities.models) || capabilities.models.length === 0) {
    throw new Error("The browser transcription runtime exposed no selectable models.");
  }

  const ids = new Set<string>();
  const models = capabilities.models.map((model) => {
    if (
      !model
      || typeof model.id !== "string"
      || model.id.trim().length === 0
      || typeof model.label !== "string"
      || model.label.trim().length === 0
      || typeof model.description !== "string"
      || model.description.trim().length === 0
    ) {
      throw new Error("The browser transcription runtime exposed an invalid model catalog.");
    }
    if (ids.has(model.id)) {
      throw new Error(`The browser transcription runtime exposed duplicate model id "${model.id}".`);
    }
    ids.add(model.id);
    return { ...model };
  });

  if (!ids.has(capabilities.modelId)) {
    throw new Error("The browser transcription runtime default model is not present in its catalog.");
  }

  return models;
}

function validateRuntime(runtime: BrowserTranscriptionRuntime | undefined) {
  if (
    !runtime
    || typeof runtime.browserTranscriptionCapabilities !== "function"
    || typeof runtime.browserTranscriptionModels !== "function"
    || typeof runtime.supportsBrowserTranscription !== "function"
  ) {
    throw new Error("The browser transcription runtime did not expose its expected capability surface.");
  }

  const capabilities = runtime.browserTranscriptionCapabilities();
  if (
    capabilities.requiredAcceleration !== "webgpu"
    || capabilities.features.transcription !== true
    || capabilities.features.timedSegments !== true
    || capabilities.features.decodedAudioAdapter !== true
    || capabilities.fallbacks.server !== false
    || capabilities.fallbacks.python !== false
    || capabilities.fallbacks.cpu !== false
  ) {
    throw new Error("The browser transcription runtime no longer matches the reviewed local-only WebGPU contract.");
  }

  validateModelCatalog(capabilities);
  return runtime;
}

async function loadRuntime() {
  if (!runtimePromise) {
    runtimePromise = new Promise<BrowserTranscriptionRuntime>((resolve, reject) => {
      const runtimeWindow = window as RuntimeWindow;
      if (runtimeWindow.__subtitleMergerBrowserTranscription) {
        resolve(validateRuntime(runtimeWindow.__subtitleMergerBrowserTranscription));
        return;
      }

      const script = document.createElement("script");
      script.type = "module";
      script.src = `${basePath()}/browser-transcription-bridge.js`;
      script.dataset.subtitleMergerBrowserTranscription = "true";
      script.onload = () => {
        try {
          resolve(validateRuntime(runtimeWindow.__subtitleMergerBrowserTranscription));
        } catch (error) {
          reject(error);
        }
      };
      script.onerror = () => {
        reject(new Error("The browser transcription runtime could not be loaded."));
      };
      document.head.append(script);
    }).catch((error) => {
      runtimePromise = undefined;
      throw error;
    });
  }

  return runtimePromise;
}

function localFileReadError() {
  return new Error(
    "The browser could not read the selected Reference Video for local Whisper transcription. Re-select the Reference Video and retry.",
  );
}

export async function inspectBrowserTranscriptionSupport(): Promise<BrowserTranscriptionSupport> {
  try {
    const runtime = await loadRuntime();
    const capabilities = runtime.browserTranscriptionCapabilities();
    const models = validateModelCatalog(capabilities);
    if (
      typeof AudioDecoder !== "function"
      || typeof EncodedAudioChunk !== "function"
      || typeof Worker !== "function"
    ) {
      return {
        available: false,
        reason: "This browser cannot decode a video's sound (WebCodecs is missing). A current Chrome or Edge can. Everything else on this page works without it.",
      };
    }
    const available = await runtime.supportsBrowserTranscription();
    if (!available) {
      return {
        available: false,
        reason: "It needs WebGPU, which this browser or graphics card does not offer. A current Chrome or Edge on a computer usually does. Everything else on this page works without it.",
      };
    }
    return {
      available: true,
      modelId: capabilities.modelId,
      models,
      runtime: capabilities.runtime,
    };
  } catch (error) {
    return {
      available: false,
      reason: error instanceof Error ? error.message : "Browser transcription is unavailable.",
    };
  }
}

type WorkerMessage<Result> =
  | { type: "result"; result: Result }
  | { type: "progress"; progress: BrowserTranscriptionProgress }
  | { type: "error"; message: string; name?: string; undecodable?: boolean };

class UndecodableAudioError extends Error {}

type BrowserWorkerOptions = {
  onProgress?: ((progress: BrowserTranscriptionProgress) => void) | undefined;
  signal?: AbortSignal | undefined;
};

export function runBrowserWorker<Result>(
  script: string,
  request: Record<string, unknown>,
  { onProgress, signal }: BrowserWorkerOptions,
): Promise<Result> {
  signal?.throwIfAborted();
  return new Promise<Result>((resolve, reject) => {
    const worker = new Worker(
      `${basePath()}/${script}`,
      { type: "module" },
    );
    let settled = false;

    const finish = () => {
      if (settled) {
        return;
      }
      settled = true;
      signal?.removeEventListener("abort", abort);
      worker.terminate();
    };
    const abort = () => {
      finish();
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", abort, { once: true });

    worker.onmessage = (event: MessageEvent<WorkerMessage<Result>>) => {
      const message = event.data;
      if (message.type === "progress") {
        onProgress?.(message.progress);
        return;
      }
      if (message.type === "result") {
        finish();
        resolve(message.result);
        return;
      }
      if (message.type === "error") {
        finish();
        if (message.name === "NotReadableError" || message.name === "NotFoundError") {
          reject(localFileReadError());
        } else {
          const text = message.message || "Browser subtitle generation failed.";
          reject(message.undecodable ? new UndecodableAudioError(text) : new Error(text));
        }
      }
    };
    worker.onerror = (event) => {
      finish();
      reject(new Error(event.message || "The browser transcription worker failed."));
    };
    worker.postMessage({ ...request, wasmUrl: `${basePath()}/subtitle_merger_web_wasm.wasm` });
  });
}

function runAudioWorker<Result>(request: Record<string, unknown>, options: BrowserWorkerOptions) {
  return runBrowserWorker<Result>("audio-transcription-worker.js", request, options);
}

// decodeAudioData holds the whole recording in memory, unlike the range demuxer.
const pageDecodeByteLimit = 512 * 1024 * 1024;

async function decodeInPage(file: File, sampleRate: number, cause: Error): Promise<AudioBuffer> {
  if (file.size > pageDecodeByteLimit) {
    throw new Error(
      `${cause.message} Files over 512 MB must be MP4/MOV with AAC sound or WebM/MKV with Opus sound.`,
    );
  }
  try {
    const context = new OfflineAudioContext(1, 1, sampleRate);
    return await context.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error(`This browser could not read any sound from ${file.name}.`);
  }
}

function mixToMono(buffer: AudioBuffer): Float32Array {
  const mono = new Float32Array(buffer.length);
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const samples = buffer.getChannelData(channel);
    for (let index = 0; index < mono.length; index += 1) {
      mono[index] = mono[index]! + samples[index]! / buffer.numberOfChannels;
    }
  }
  return mono;
}

export async function transcribeReferenceVideo(
  file: File,
  modelId: string,
  onProgress?: (progress: BrowserTranscriptionProgress) => void,
  signal?: AbortSignal,
  language?: string,
) {
  if (!modelId) {
    throw new Error("Select a browser transcription model before generating subtitles.");
  }

  const runtime = await loadRuntime();
  if (!(await runtime.supportsBrowserTranscription())) {
    throw new Error("WebGPU is required for browser subtitle generation.");
  }
  if (
    typeof AudioDecoder !== "function"
    || typeof EncodedAudioChunk !== "function"
    || typeof Worker !== "function"
  ) {
    throw new Error("Browser subtitle generation requires WebCodecs audio decoding.");
  }

  const request = { type: "transcribe", file, modelId, language };
  const options = { onProgress, signal };
  try {
    return await runAudioWorker<BrowserTranscriptionResult>(request, options);
  } catch (error) {
    if (!(error instanceof UndecodableAudioError)) {
      throw error;
    }
    const sampleRate = 16_000;
    const samples = mixToMono(await decodeInPage(file, sampleRate, error));
    return runAudioWorker<BrowserTranscriptionResult>(
      { ...request, pcm: { samples, sampleRate } },
      options,
    );
  }
}

/** Decodes the whole recording to 16 kHz mono. */
export async function readSpeechSamples(file: File, signal?: AbortSignal): Promise<Float32Array> {
  try {
    return await runAudioWorker<Float32Array>({ type: "samples", file }, { signal });
  } catch (error) {
    if (!(error instanceof UndecodableAudioError)) {
      throw error;
    }
    return mixToMono(await decodeInPage(file, 16_000, error));
  }
}

export type BrowserWaveform = {
  waveform: number[];
  channels?: number;
  sampleRate?: number;
};

export async function readWaveform(
  file: File,
  options: { durationMs: number; sampleCount: number; signal?: AbortSignal | undefined },
): Promise<BrowserWaveform> {
  const { durationMs, sampleCount, signal } = options;
  try {
    return await runAudioWorker<BrowserWaveform>(
      { type: "waveform", file, durationMs, sampleCount },
      { signal },
    );
  } catch (error) {
    if (!(error instanceof UndecodableAudioError)) {
      throw error;
    }
    const buffer = await decodeInPage(file, 8_000, error);
    const samples = mixToMono(buffer);
    const waveform = Array.from({ length: sampleCount }, (_, bucket) => {
      const end = Math.floor(((bucket + 1) * samples.length) / sampleCount);
      let peak = 0;
      for (let index = Math.floor((bucket * samples.length) / sampleCount); index < end; index += 1) {
        peak = Math.max(peak, Math.abs(samples[index]!));
      }
      return peak;
    });
    const peak = Math.max(...waveform);
    return {
      waveform: peak > 0 ? waveform.map((value) => value / peak) : waveform,
      channels: buffer.numberOfChannels,
      sampleRate: buffer.sampleRate,
    };
  }
}
