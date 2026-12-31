import { assStyle, assDialogueText, defaultStyle, type SubtitleStyle } from "../shared/subtitle-style";
import type { ExportFormat } from "./track-summary";
import type {
  ParsedSubtitle,
  SubtitleQualityReport,
  Track,
  VideoInspection,
} from "./types";

type WasmExports = {
  memory: WebAssembly.Memory;
  allocate: (len: number) => number;
  deallocate: (ptr: number, len: number) => void;
  parse_subtitle_document: (ptr: number, len: number) => bigint;
  analyze_subtitle_quality: (ptr: number, len: number) => bigint;
  edit_subtitle_document: (ptr: number, len: number) => bigint;
  correct_subtitle_drift: (ptr: number, len: number) => bigint;
  split_subtitle_cue: (ptr: number, len: number) => bigint;
  merge_subtitle_cues: (ptr: number, len: number) => bigint;
  merge_tracks: (ptr: number, len: number, format: number) => bigint;
};

export type VideoInspectionProgress = {
  phase: string;
  transferred: number;
  fileSize: number;
};

export type MergeFormat = ExportFormat;

export type MergeResult = {
  content: string;
  extension: string;
  mimeType: string;
};

export type CueEdit = {
  cueIndex: number;
  startMs: number;
  endMs: number;
  rawText: string;
};

export type CueSplit = {
  cueIndex: number;
  splitMs: number;
  textOffsetUtf16: number;
};

export type DriftCorrection = {
  sourceStartMs: number;
  expectedStartMs: number;
  sourceEndMs: number;
  expectedEndMs: number;
};

export type CueEditResult = ParsedSubtitle & {
  content: string;
};

type MergePayload = Partial<MergeResult> & { error?: string };
type CueEditPayload = { content?: string; error?: string };
type QualityPayload = Partial<SubtitleQualityReport> & { error?: string };

type WorkerMessage =
  | { type: "result"; inspection: VideoInspection }
  | { type: "error"; message: string }
  | ({ type: "progress" } & VideoInspectionProgress);

let exportsPromise: Promise<WasmExports> | undefined;

function basePath() {
  return process.env.NEXT_PUBLIC_BASE_PATH ?? "";
}

function wasmUrl() {
  return `${basePath()}/subtitle_merger_web_wasm.wasm`;
}

async function loadWasm(): Promise<WasmExports> {
  if (!exportsPromise) {
    exportsPromise = (async () => {
      const response = await fetch(wasmUrl());
      if (!response.ok) {
        throw new Error(`Could not load the Rust WebAssembly module (${response.status}).`);
      }
      const bytes = await response.arrayBuffer();
      const { instance } = await WebAssembly.instantiate(bytes, {});
      return instance.exports as unknown as WasmExports;
    })();
  }
  return exportsPromise;
}

function decodePackedJson<T>(wasm: WasmExports, packed: bigint): T {
  const outputPtr = Number(packed & 0xffff_ffffn);
  const outputLen = Number(packed >> 32n);
  if (outputLen === 0) {
    throw new Error("Rust returned an empty response.");
  }
  try {
    const jsonBytes = new Uint8Array(wasm.memory.buffer, outputPtr, outputLen);
    return JSON.parse(new TextDecoder().decode(jsonBytes)) as T;
  } finally {
    wasm.deallocate(outputPtr, outputLen);
  }
}

async function invokeSubtitle(bytes: Uint8Array): Promise<ParsedSubtitle> {
  const wasm = await loadWasm();
  if (bytes.byteLength > 0xffff_ffff) {
    throw new Error("This subtitle file is too large for the current WebAssembly memory interface.");
  }

  const inputPtr = wasm.allocate(bytes.byteLength);
  if (bytes.byteLength > 0 && inputPtr === 0) {
    throw new Error("WebAssembly could not allocate memory for this subtitle file.");
  }

  try {
    new Uint8Array(wasm.memory.buffer, inputPtr, bytes.byteLength).set(bytes);
    return decodePackedJson<ParsedSubtitle>(
      wasm,
      wasm.parse_subtitle_document(inputPtr, bytes.byteLength),
    );
  } finally {
    wasm.deallocate(inputPtr, bytes.byteLength);
  }
}

function validateCueIndex(cueIndex: number) {
  if (!Number.isSafeInteger(cueIndex) || cueIndex < 0 || cueIndex > 0xffff_ffff) {
    throw new Error("Cue index must be a non-negative 32-bit integer.");
  }
}

function validateSource(source: Uint8Array, label: string) {
  if (source.byteLength > 0xffff_ffff) {
    throw new Error(`This subtitle document is too large for the current ${label} interface.`);
  }
}

function validateMilliseconds(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative safe integer number of milliseconds.`);
  }
}

export async function analyzeSubtitleQuality(
  source: Uint8Array,
): Promise<SubtitleQualityReport> {
  validateSource(source, "quality analysis");
  const wasm = await loadWasm();
  const inputPtr = wasm.allocate(source.byteLength);
  if (source.byteLength > 0 && inputPtr === 0) {
    throw new Error("WebAssembly could not allocate memory for subtitle quality analysis.");
  }

  try {
    new Uint8Array(wasm.memory.buffer, inputPtr, source.byteLength).set(source);
    const payload = decodePackedJson<QualityPayload>(
      wasm,
      wasm.analyze_subtitle_quality(inputPtr, source.byteLength),
    );
    if (payload.error) {
      throw new Error(payload.error);
    }
    if (!payload.profile || payload.analyzedCueCount === undefined || !payload.diagnostics) {
      throw new Error("Rust returned an incomplete subtitle quality report.");
    }
    return payload as SubtitleQualityReport;
  } finally {
    wasm.deallocate(inputPtr, source.byteLength);
  }
}

function encodeEditRecord(edit: CueEdit): Uint8Array {
  validateCueIndex(edit.cueIndex);
  if (!Number.isSafeInteger(edit.startMs) || edit.startMs < 0) {
    throw new Error("Cue start time must be a non-negative integer number of milliseconds.");
  }
  if (!Number.isSafeInteger(edit.endMs) || edit.endMs < edit.startMs) {
    throw new Error("Cue end time must be an integer at or after the cue start time.");
  }

  const text = new TextEncoder().encode(edit.rawText);
  if (text.byteLength > 0xffff_ffff) {
    throw new Error("Cue text is too large for the current edit interface.");
  }
  const length = 4 + 8 + 8 + 4 + text.byteLength;
  if (length > 0xffff_ffff) {
    throw new Error("This cue edit is too large for the current WebAssembly memory interface.");
  }

  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  let offset = 0;
  const u32 = (value: number) => {
    view.setUint32(offset, value, true);
    offset += 4;
  };
  const u64 = (value: number) => {
    view.setBigUint64(offset, BigInt(value), true);
    offset += 8;
  };
  const buffer = (value: Uint8Array) => {
    u32(value.byteLength);
    bytes.set(value, offset);
    offset += value.byteLength;
  };

  u32(edit.cueIndex);
  u64(edit.startMs);
  u64(edit.endMs);
  buffer(text);
  return bytes;
}

async function invokeDocumentTransform(
  bytes: Uint8Array,
  invoke: (wasm: WasmExports, ptr: number, len: number) => bigint,
  allocationLabel: string,
): Promise<CueEditResult> {
  const wasm = await loadWasm();
  const inputPtr = wasm.allocate(bytes.byteLength);
  if (bytes.byteLength > 0 && inputPtr === 0) {
    throw new Error(`WebAssembly could not allocate memory for the ${allocationLabel} request.`);
  }

  try {
    new Uint8Array(wasm.memory.buffer, inputPtr, bytes.byteLength).set(bytes);
    const payload = decodePackedJson<CueEditPayload>(
      wasm,
      invoke(wasm, inputPtr, bytes.byteLength),
    );
    if (payload.error) {
      throw new Error(payload.error);
    }
    if (payload.content === undefined) {
      throw new Error(`Rust returned an incomplete ${allocationLabel} result.`);
    }
    const content = payload.content;
    const parsed = await invokeSubtitle(new TextEncoder().encode(content));
    return { ...parsed, content };
  } finally {
    wasm.deallocate(inputPtr, bytes.byteLength);
  }
}

export async function editSubtitleCue(source: Uint8Array, edit: CueEdit): Promise<CueEditResult> {
  return editSubtitleCues(source, [edit]);
}

export async function editSubtitleCues(source: Uint8Array, edits: CueEdit[]): Promise<CueEditResult> {
  validateSource(source, "edit");
  if (!edits.length) throw new Error("Select at least one cue.");
  const records = edits.map(encodeEditRecord);
  const bytes = new Uint8Array(records.reduce((sum, r) => sum + r.byteLength, 4 + source.byteLength));
  new DataView(bytes.buffer).setUint32(0, source.byteLength, true);
  bytes.set(source, 4);
  let offset = 4 + source.byteLength;
  for (const record of records) {
    bytes.set(record, offset);
    offset += record.byteLength;
  }
  return invokeDocumentTransform(
    bytes,
    (wasm, ptr, len) => wasm.edit_subtitle_document(ptr, len),
    "cue edit",
  );
}

function encodeDriftCorrection(
  source: Uint8Array,
  correction: DriftCorrection,
): Uint8Array {
  validateSource(source, "drift correction");
  validateMilliseconds(correction.sourceStartMs, "First source anchor");
  validateMilliseconds(correction.expectedStartMs, "First expected anchor");
  validateMilliseconds(correction.sourceEndMs, "Second source anchor");
  validateMilliseconds(correction.expectedEndMs, "Second expected anchor");

  const length = 4 + source.byteLength + 8 * 4;
  if (length > 0xffff_ffff) {
    throw new Error("This drift-correction request is too large for the current WebAssembly memory interface.");
  }
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  let offset = 0;
  view.setUint32(offset, source.byteLength, true);
  offset += 4;
  bytes.set(source, offset);
  offset += source.byteLength;
  for (const value of [
    correction.sourceStartMs,
    correction.expectedStartMs,
    correction.sourceEndMs,
    correction.expectedEndMs,
  ]) {
    view.setBigUint64(offset, BigInt(value), true);
    offset += 8;
  }
  return bytes;
}

export async function correctSubtitleDrift(
  source: Uint8Array,
  correction: DriftCorrection,
): Promise<CueEditResult> {
  const bytes = encodeDriftCorrection(source, correction);
  return invokeDocumentTransform(
    bytes,
    (wasm, ptr, len) => wasm.correct_subtitle_drift(ptr, len),
    "drift correction",
  );
}

function encodeCueSplit(source: Uint8Array, split: CueSplit): Uint8Array {
  validateSource(source, "split");
  validateCueIndex(split.cueIndex);
  if (!Number.isSafeInteger(split.splitMs) || split.splitMs < 0) {
    throw new Error("Cue split time must be a non-negative integer number of milliseconds.");
  }
  if (
    !Number.isSafeInteger(split.textOffsetUtf16)
    || split.textOffsetUtf16 < 0
    || split.textOffsetUtf16 > 0xffff_ffff
  ) {
    throw new Error("Cue split text offset must be a non-negative 32-bit UTF-16 offset.");
  }

  const length = 4 + source.byteLength + 4 + 8 + 4;
  if (length > 0xffff_ffff) {
    throw new Error("This cue split is too large for the current WebAssembly memory interface.");
  }
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  let offset = 0;
  view.setUint32(offset, source.byteLength, true);
  offset += 4;
  bytes.set(source, offset);
  offset += source.byteLength;
  view.setUint32(offset, split.cueIndex, true);
  offset += 4;
  view.setBigUint64(offset, BigInt(split.splitMs), true);
  offset += 8;
  view.setUint32(offset, split.textOffsetUtf16, true);
  return bytes;
}

export async function splitSubtitleCue(
  source: Uint8Array,
  split: CueSplit,
): Promise<CueEditResult> {
  const bytes = encodeCueSplit(source, split);
  return invokeDocumentTransform(
    bytes,
    (wasm, ptr, len) => wasm.split_subtitle_cue(ptr, len),
    "cue split",
  );
}

function encodeCueMerge(source: Uint8Array, cueIndex: number): Uint8Array {
  validateSource(source, "merge");
  validateCueIndex(cueIndex);
  const length = 4 + source.byteLength + 4;
  if (length > 0xffff_ffff) {
    throw new Error("This cue merge is too large for the current WebAssembly memory interface.");
  }
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, source.byteLength, true);
  bytes.set(source, 4);
  view.setUint32(4 + source.byteLength, cueIndex, true);
  return bytes;
}

export async function mergeSubtitleCues(
  source: Uint8Array,
  cueIndex: number,
): Promise<CueEditResult> {
  const bytes = encodeCueMerge(source, cueIndex);
  return invokeDocumentTransform(
    bytes,
    (wasm, ptr, len) => wasm.merge_subtitle_cues(ptr, len),
    "cue merge",
  );
}

function encodeMergeTracks(
  tracks: Track[],
  format: MergeFormat,
  masterStyle: SubtitleStyle,
): Uint8Array {
  const encoder = new TextEncoder();
  const prepared = tracks.map((track) => ({
    track,
    title: encoder.encode(track.title),
    cues: track.cues.map((cue) => ({
      cue,
      text: encoder.encode(
        format === "ass" && cue.text.trim()
          ? assDialogueText(
              cue.text,
              cue.style,
              cue.placement?.xPercent,
              cue.placement?.yPercent,
              cue.effects,
              cue.endMs - cue.startMs,
              masterStyle,
            )
          : cue.text,
      ),
    })),
  }));
  let length = 4;
  for (const item of prepared) {
    length += 8 + 4 + item.title.byteLength + 4;
    for (const cue of item.cues) {
      length += 8 + 8 + 4 + cue.text.byteLength;
    }
  }
  if (length > 0xffff_ffff) {
    throw new Error("The selected subtitle tracks are too large for one merge request.");
  }

  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  let offset = 0;
  const u32 = (value: number) => {
    view.setUint32(offset, value, true);
    offset += 4;
  };
  const u64 = (value: number) => {
    view.setBigUint64(offset, BigInt(Math.max(0, Math.round(value))), true);
    offset += 8;
  };
  const i64 = (value: number) => {
    view.setBigInt64(offset, BigInt(Math.trunc(value)), true);
    offset += 8;
  };
  const buffer = (value: Uint8Array) => {
    u32(value.byteLength);
    bytes.set(value, offset);
    offset += value.byteLength;
  };

  u32(prepared.length);
  for (const item of prepared) {
    i64(item.track.offsetMs);
    buffer(item.title);
    u32(item.track.cues.length);
    for (const itemCue of item.cues) {
      u64(itemCue.cue.startMs);
      u64(itemCue.cue.endMs);
      buffer(itemCue.text);
    }
  }
  return bytes;
}

function mergeFormatCode(format: MergeFormat) {
  switch (format) {
    case "ass":
      return 1;
    case "srt":
      return 2;
    case "vtt":
      return 3;
  }
}

export async function mergeTracks(
  tracks: Track[],
  format: MergeFormat,
  masterStyle = defaultStyle,
): Promise<MergeResult> {
  const selected = tracks.filter((track) => track.enabled);
  if (selected.length === 0) {
    throw new Error("Enable at least one subtitle track before merging.");
  }
  const bytes = encodeMergeTracks(selected, format, masterStyle);
  const wasm = await loadWasm();
  const inputPtr = wasm.allocate(bytes.byteLength);
  if (bytes.byteLength > 0 && inputPtr === 0) {
    throw new Error("WebAssembly could not allocate memory for the merge request.");
  }
  try {
    new Uint8Array(wasm.memory.buffer, inputPtr, bytes.byteLength).set(bytes);
    const payload = decodePackedJson<MergePayload>(
      wasm,
      wasm.merge_tracks(inputPtr, bytes.byteLength, mergeFormatCode(format)),
    );
    if (payload.error) {
      throw new Error(payload.error);
    }
    if (!payload.content || !payload.extension || !payload.mimeType) {
      throw new Error("Rust returned an incomplete merge result.");
    }
    // Keep the WASM writer's track names, stacking margins and shifted timings.
    const content =
      format === "ass"
        ? payload.content.replace(
            /^Style: ([^,\n]+),.*,(\d+),1$/gm,
            (_, name: string, margin: string) => assStyle(name, masterStyle, Number(margin)),
          )
        : payload.content;
    return {
      content,
      extension: payload.extension,
      mimeType: payload.mimeType,
    };
  } finally {
    wasm.deallocate(inputPtr, bytes.byteLength);
  }
}

export async function inspectVideo(
  file: File,
  onProgress?: (progress: VideoInspectionProgress) => void,
  signal?: AbortSignal,
): Promise<VideoInspection> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(`${basePath()}/video-inspection-worker.js`);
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
      if (settled) {
        return;
      }
      finish();
      reject(new DOMException("Video inspection was cancelled.", "AbortError"));
    };

    if (signal?.aborted) {
      abort();
      return;
    }
    signal?.addEventListener("abort", abort, { once: true });

    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      if (message.type === "result") {
        finish();
        resolve(message.inspection);
      } else if (message.type === "error") {
        finish();
        reject(new Error(message.message));
      } else if (message.type === "progress") {
        onProgress?.({
          phase: message.phase,
          transferred: message.transferred,
          fileSize: message.fileSize,
        });
      }
    };
    worker.onerror = (event) => {
      finish();
      reject(new Error(event.message || "The video inspection worker failed."));
    };
    worker.postMessage({ type: "inspect", file, wasmUrl: wasmUrl() });
  });
}

export async function parseSubtitle(file: File): Promise<ParsedSubtitle> {
  return invokeSubtitle(new Uint8Array(await file.arrayBuffer()));
}
