// openjph-wasm: typed wrapper around the OpenJPH Emscripten module.
// Provides multi-component HTJ2K (JPEG 2000 Part 15) encode + decode.

export { openjphVersion } from "./openjph_version.js";

export type Dtype = "uint8" | "int8" | "uint16" | "int16" | "int32";

export interface DecodedImage {
  /** Width of each component (assumes no per-component subsampling). */
  width: number;
  /** Height of each component. */
  height: number;
  /** Number of components (e.g. z-planes for a volumetric chunk). */
  components: number;
  /** Bit depth reported by the codestream (component 0). */
  bitDepth: number;
  /** Whether samples are signed (component 0). */
  isSigned: boolean;
  /** Planar, component-major samples: data[(c*height + y)*width + x]. */
  data: Uint8Array | Int8Array | Uint16Array | Int16Array | Int32Array;
}

export type IntTypedArray =
  | Uint8Array | Uint8ClampedArray | Int8Array
  | Uint16Array | Int16Array | Int32Array;

export interface EncodeInput {
  /** Planar, component-major samples, length === components*width*height. */
  data: IntTypedArray;
  width: number;
  height: number;
  /** Defaults to data.length / (width*height). */
  components?: number;
  /** Defaults inferred from the typed array (8 for *8Array, 16 for *16Array). */
  bitDepth?: number;
  /** Defaults inferred from the typed array (true for Int*Array). */
  isSigned?: boolean;
  /** Reversible (lossless 5/3). Defaults true. */
  reversible?: boolean;
  /** Irreversible quantization step (only when reversible === false). */
  quality?: number;
  /** Number of DWT decomposition levels. Defaults 5. */
  decompositions?: number;
  /** Code-block dimensions. Defaults [64, 64]. */
  blockSize?: [number, number];
}

export interface InitOptions {
  /** Custom Emscripten factory (e.g. to control wasm location in bundlers). */
  moduleFactory?: () => Promise<OpenJPHModule>;
  /** Emscripten locateFile hook (resolve the .wasm URL). */
  locateFile?: (path: string, prefix: string) => string;
}

// Minimal shape of the Emscripten module we rely on.
export interface OpenJPHModule {
  _malloc(n: number): number;
  _free(p: number): void;
  HEAPU8: Uint8Array;
  HEAP32: Int32Array;
  cwrap(name: string, ret: string | null, args: string[]): (...a: number[]) => number;
}

let modPromise: Promise<OpenJPHModule> | undefined;

async function loadModule(options: InitOptions = {}): Promise<OpenJPHModule> {
  if (options.moduleFactory) return options.moduleFactory();
  const url = new URL("./wasm/libopenjph.mjs", import.meta.url).href;
  const imported: any = await import(/* @vite-ignore */ url);
  const factory = imported.default ?? imported;
  return factory(options.locateFile ? { locateFile: options.locateFile } : {});
}

/** Initialise (and cache) the underlying WASM module. */
export function init(options?: InitOptions): Promise<OpenJPHModule> {
  modPromise ??= loadModule(options);
  return modPromise;
}

function dtypeOf(view: IntTypedArray): { bitDepth: number; isSigned: boolean } {
  if (view instanceof Uint8Array || view instanceof Uint8ClampedArray)
    return { bitDepth: 8, isSigned: false };
  if (view instanceof Int8Array) return { bitDepth: 8, isSigned: true };
  if (view instanceof Uint16Array) return { bitDepth: 16, isSigned: false };
  if (view instanceof Int16Array) return { bitDepth: 16, isSigned: true };
  if (view instanceof Int32Array) return { bitDepth: 32, isSigned: true };
  throw new Error("openjph-wasm: unsupported typed array for encode input");
}

function outputArray(bitDepth: number, isSigned: boolean, n: number) {
  if (bitDepth <= 8) return isSigned ? new Int8Array(n) : new Uint8Array(n);
  if (bitDepth <= 16) return isSigned ? new Int16Array(n) : new Uint16Array(n);
  return new Int32Array(n);
}

/** Decode a J2K/HTJ2K codestream into planar, component-major samples. */
export async function decode(codestream: Uint8Array, options?: InitOptions): Promise<DecodedImage> {
  const mod = await init(options);
  const create = mod.cwrap("create_j2c_data", "number", []);
  const initData = mod.cwrap("init_j2c_data", null, ["number", "number", "number"]);
  const numComps = mod.cwrap("get_j2c_num_components", "number", ["number"]);
  const getW = mod.cwrap("get_j2c_width", "number", ["number", "number"]);
  const getH = mod.cwrap("get_j2c_height", "number", ["number", "number"]);
  const getBD = mod.cwrap("get_j2c_bit_depth", "number", ["number", "number"]);
  const getSigned = mod.cwrap("get_j2c_is_signed", "number", ["number", "number"]);
  const parse = mod.cwrap("parse_j2c_data", null, ["number"]);
  const pull = mod.cwrap("pull_j2c_line", "number", ["number"]);
  const currComp = mod.cwrap("get_curr_comp", "number", ["number"]);
  const release = mod.cwrap("release_j2c_data", null, ["number"]);

  const inPtr = mod._malloc(codestream.length);
  mod.HEAPU8.set(codestream, inPtr);
  const j2c = create();
  try {
    initData(j2c, inPtr, codestream.length);
    const components = numComps(j2c);
    if (components <= 0) throw new Error("openjph-wasm: failed to parse codestream headers");
    const width = getW(j2c, 0);
    const height = getH(j2c, 0);
    const bitDepth = getBD(j2c, 0);
    const isSigned = getSigned(j2c, 0) === 1;

    parse(j2c);
    const out = outputArray(bitDepth, isSigned, components * width * height);
    const rowPerComp = new Int32Array(components);
    const totalLines = components * height;
    for (let i = 0; i < totalLines; i++) {
      const linePtr = pull(j2c);
      const c = currComp(j2c);
      const row = rowPerComp[c]++;
      const base = (linePtr >> 2); // i32 index into HEAP32
      const dst = (c * height + row) * width;
      for (let x = 0; x < width; x++) out[dst + x] = mod.HEAP32[base + x];
    }
    return { width, height, components, bitDepth, isSigned, data: out };
  } finally {
    release(j2c);
    mod._free(inPtr);
  }
}

/** Encode planar, component-major samples into a J2K/HTJ2K codestream. */
export async function encode(input: EncodeInput, options?: InitOptions): Promise<Uint8Array> {
  const mod = await init(options);
  const { width, height } = input;
  const components = input.components ?? input.data.length / (width * height);
  if (!Number.isInteger(components) || components < 1)
    throw new Error("openjph-wasm: data length is not a multiple of width*height");
  const inferred = dtypeOf(input.data);
  const bitDepth = input.bitDepth ?? inferred.bitDepth;
  const isSigned = input.isSigned ?? inferred.isSigned;
  const reversible = input.reversible ?? true;
  const quality = input.quality ?? 0;
  const decompositions = input.decompositions ?? 5;
  const [bw, bh] = input.blockSize ?? [64, 64];

  const encCreate = mod.cwrap("enc_create", "number", []);
  const encEncode = mod.cwrap("enc_encode", "number",
    ["number", "number", "number", "number", "number", "number", "number", "number", "number", "number", "number", "number"]);
  const encGetData = mod.cwrap("enc_get_data", "number", ["number"]);
  const encGetSize = mod.cwrap("enc_get_size", "number", ["number"]);
  const encDestroy = mod.cwrap("enc_destroy", null, ["number"]);

  const n = components * width * height;
  // Convert samples to int32 (planar comp-major) for the line buffers.
  const i32 = new Int32Array(n);
  const src = input.data as unknown as { length: number; [i: number]: number };
  for (let i = 0; i < n; i++) i32[i] = src[i] | 0;

  const dataPtr = mod._malloc(n * 4);
  mod.HEAP32.set(i32, dataPtr >> 2);
  const bdPtr = mod._malloc(components * 4);
  const sgPtr = mod._malloc(components * 4);
  for (let c = 0; c < components; c++) {
    mod.HEAP32[(bdPtr >> 2) + c] = bitDepth;
    mod.HEAP32[(sgPtr >> 2) + c] = isSigned ? 1 : 0;
  }

  const enc = encCreate();
  try {
    const size = encEncode(enc, dataPtr, width, height, components, bdPtr, sgPtr,
      reversible ? 1 : 0, quality, decompositions, bw, bh);
    if (size < 0) throw new Error("openjph-wasm: encode failed");
    const dataAddr = encGetData(enc);
    const sz = encGetSize(enc);
    return mod.HEAPU8.slice(dataAddr, dataAddr + sz);
  } finally {
    encDestroy(enc);
    mod._free(dataPtr);
    mod._free(bdPtr);
    mod._free(sgPtr);
  }
}
