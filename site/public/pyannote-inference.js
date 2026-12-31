// WebGPU inference for the approved pyannote models, injected into the upstream diarization adapter.
//
// The exported embedding model cuts audio into frames with one Slice, Unsqueeze and Concat input per
// frame. WebGPU cannot compile a 998-input Concat, so the results would be wrong. One Gather with a
// table of sample positions selects the same values and runs on the GPU.

const ORT_BASE = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/";
const WINDOW_SAMPLES = 160_000;
const MASK_FRAMES = 589;
const FRAMES = 998;
const FRAME_SAMPLES = 400;
const FRAME_STEP = 160;
const FRAME_TABLE = "subtitle_editor_frame_table";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// Minimal protobuf access. Field numbers come from onnx.proto3.
const MODEL_GRAPH = 7;
const GRAPH_NODE = 1;
const GRAPH_INITIALIZER = 5;
const NODE_INPUT = 1;
const NODE_OUTPUT = 2;
const NODE_OPERATION = 4;

function readVarint(bytes, position) {
  let value = 0;
  let scale = 1;
  for (;;) {
    const byte = bytes[position];
    if (byte === undefined) {
      throw new Error("Truncated pyannote model.");
    }
    position += 1;
    value += (byte & 0x7f) * scale;
    if (byte < 0x80) {
      return [value, position];
    }
    scale *= 128;
  }
}

function* fields(bytes) {
  let position = 0;
  while (position < bytes.length) {
    const start = position;
    let key;
    [key, position] = readVarint(bytes, position);
    const wire = key % 8;
    let payload;
    if (wire === 0) {
      [, position] = readVarint(bytes, position);
    } else if (wire === 2) {
      let length;
      [length, position] = readVarint(bytes, position);
      payload = bytes.subarray(position, position + length);
      position += length;
    } else if (wire === 5) {
      position += 4;
    } else if (wire === 1) {
      position += 8;
    } else {
      throw new Error("Unsupported pyannote model encoding.");
    }
    yield { number: Math.floor(key / 8), payload, raw: bytes.subarray(start, position) };
  }
}

function varint(value) {
  const bytes = [];
  while (value >= 128) {
    bytes.push((value % 128) + 128);
    value = Math.floor(value / 128);
  }
  bytes.push(value);
  return Uint8Array.from(bytes);
}

function concatenate(parts) {
  const result = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

const field = (number, payload) =>
  concatenate([varint(number * 8 + 2), varint(payload.length), payload]);
const text = (number, value) => field(number, encoder.encode(value));

function readNode(payload) {
  const node = { inputs: [], outputs: [], operation: "" };
  for (const { number, payload: value } of fields(payload)) {
    if (number === NODE_INPUT) node.inputs.push(decoder.decode(value));
    if (number === NODE_OUTPUT) node.outputs.push(decoder.decode(value));
    if (number === NODE_OPERATION) node.operation = decoder.decode(value);
  }
  return node;
}

function frameTable() {
  const positions = new BigInt64Array(FRAMES * FRAME_SAMPLES);
  for (let frame = 0; frame < FRAMES; frame += 1) {
    for (let sample = 0; sample < FRAME_SAMPLES; sample += 1) {
      positions[frame * FRAME_SAMPLES + sample] = BigInt(frame * FRAME_STEP + sample);
    }
  }
  const int64 = 7;
  return concatenate([
    field(1, concatenate([varint(FRAMES), varint(FRAME_SAMPLES)])),
    concatenate([varint(2 * 8), varint(int64)]),
    text(8, FRAME_TABLE),
    field(9, new Uint8Array(positions.buffer)),
  ]);
}

/** Returns the same model with GPU-compatible framing. Rejects any other graph. */
export function vectorizeFraming(model) {
  const modelFields = [...fields(model)];
  const graph = modelFields.find(({ number }) => number === MODEL_GRAPH);
  if (!graph) {
    throw new Error("Unexpected pyannote embedding model.");
  }
  const graphFields = [...fields(graph.payload)].map((entry) => ({
    ...entry,
    node: entry.number === GRAPH_NODE ? readNode(entry.payload) : undefined,
  }));
  const producers = new Map();
  for (const entry of graphFields) {
    for (const output of entry.node?.outputs ?? []) {
      producers.set(output, entry);
    }
  }
  const join = graphFields.find(
    ({ node }) => node?.operation === "Concat" && node.inputs.length === FRAMES,
  );
  const removed = new Set();
  const sources = new Set();
  for (const input of join?.node.inputs ?? []) {
    const unsqueeze = producers.get(input);
    const slice = producers.get(unsqueeze?.node.inputs[0]);
    if (unsqueeze?.node.operation !== "Unsqueeze" || slice?.node.operation !== "Slice") {
      throw new Error("Unexpected pyannote embedding model.");
    }
    removed.add(unsqueeze).add(slice);
    sources.add(slice.node.inputs[0]);
  }
  if (!join || removed.size !== FRAMES * 2 || sources.size !== 1) {
    throw new Error("Unexpected pyannote embedding model.");
  }

  const gather = concatenate([
    text(NODE_INPUT, [...sources][0]),
    text(NODE_INPUT, FRAME_TABLE),
    text(NODE_OUTPUT, join.node.outputs[0]),
    text(3, "/FrameGather"),
    text(NODE_OPERATION, "Gather"),
  ]);
  const rewritten = concatenate([
    ...graphFields
      .filter((entry) => !removed.has(entry))
      .map((entry) => (entry === join ? field(GRAPH_NODE, gather) : entry.raw)),
    field(GRAPH_INITIALIZER, frameTable()),
  ]);
  return concatenate(
    modelFields.map((entry) => (entry === graph ? field(MODEL_GRAPH, rewritten) : entry.raw)),
  );
}

async function loadRuntime() {
  const ort = await import(`${ORT_BASE}ort.webgpu.bundle.min.mjs`);
  ort.env.wasm.wasmPaths = ORT_BASE;
  // GitHub Pages cannot send the headers that shared-memory threads need.
  ort.env.wasm.numThreads = 1;
  return ort;
}

function values(tensor, length) {
  if (!(tensor?.data instanceof Float32Array) || tensor.data.length !== length) {
    throw new Error("Invalid pyannote model output.");
  }
  return Float32Array.from(tensor.data);
}

export async function loadGpuInference(bundle) {
  const ort = await loadRuntime();
  // The small recurrent segmentation model is faster on the CPU.
  const segmentation = await ort.InferenceSession.create(bundle.files["segmentation.onnx"].slice(), {
    executionProviders: ["wasm"],
  });
  let embedding;
  try {
    embedding = await ort.InferenceSession.create(vectorizeFraming(bundle.files["embedding.onnx"]), {
      executionProviders: ["webgpu"],
    });
  } catch (error) {
    await segmentation.release();
    throw error;
  }
  const waveform = (samples) => new ort.Tensor("float32", samples, [1, 1, WINDOW_SAMPLES]);
  return {
    async segment(samples) {
      const { segmentations } = await segmentation.run({ waveform: waveform(samples) });
      return values(segmentations, MASK_FRAMES * 3);
    },
    async embed(samples, mask) {
      const { embeddings } = await embedding.run({
        waveform: waveform(samples),
        masks: new ort.Tensor("float32", mask, [1, MASK_FRAMES]),
      });
      return values(embeddings, 256);
    },
    async dispose() {
      await Promise.all([segmentation.release(), embedding.release()]);
    },
  };
}
