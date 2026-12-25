// The headshot engine: everything the free path promises runs right here in
// the visitor's browser — decode, quality check, style render, export. No
// network, no upload. The paid cloud pack (a Worker route) is a separate lane.

export type AttireId = "dark-suit" | "grey-blazer" | "crisp-shirt";
export type BackgroundId = "studio-grey" | "bright-white" | "deep-charcoal";
export type GradeReason = "blurry" | "dark" | "bright" | "small";

export type PhotoGrade = {
  name: string;
  ok: boolean;
  reason?: GradeReason;
};

export type StoredPhoto = {
  name: string;
  bitmap: ImageBitmap;
  grade: PhotoGrade;
};

export type Candidate = {
  /** Position in the run's photo list. */
  index: number;
  url: string;
  name: string;
};

export const MIN_PHOTOS = 4;
export const MAX_PHOTOS = 10;
export const MAX_FILE_BYTES = 15 * 1024 * 1024;

export type InputErrorCode = "bad_file" | "too_many" | "too_large" | "render_failed";

export class HeadshotInputError extends Error {
  code: InputErrorCode;
  detail?: string;

  constructor(code: InputErrorCode, detail?: string) {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}

const OUTPUT_W = 768;
const OUTPUT_H = 960;

/** Accept only real raster photos: declared type plus magic bytes, so a renamed
    text or SVG file cannot slip into the studio. */
async function isSupportedImage(file: File): Promise<boolean> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return false;
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const png = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const webp = head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50;
  return jpeg || png || webp;
}

/** Decode and grade incoming photos. Throws HeadshotInputError on bad input; keeps nothing on failure. */
export async function loadPhotos(
  incoming: File[],
  existingCount: number,
): Promise<StoredPhoto[]> {
  if (existingCount + incoming.length > MAX_PHOTOS) {
    throw new HeadshotInputError("too_many");
  }
  for (const file of incoming) {
    if (file.size > MAX_FILE_BYTES) {
      throw new HeadshotInputError("too_large", file.name);
    }
  }
  const out: StoredPhoto[] = [];
  for (const file of incoming) {
    if (!(await isSupportedImage(file))) {
      throw new HeadshotInputError("bad_file", file.name);
    }
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      for (const stored of out) stored.bitmap.close();
      throw new HeadshotInputError("bad_file", file.name);
    }
    out.push({ name: file.name, bitmap, grade: gradePhoto(bitmap, file.name) });
  }
  return out;
}

/** The quality check the page describes: resolution, blur, exposure. Deliberately
    lenient — it refuses only what truly cannot make a headshot. */
export function gradePhoto(bitmap: ImageBitmap, name: string): PhotoGrade {
  const smallEdge = Math.min(bitmap.width, bitmap.height);
  if (smallEdge < 400) return { name, ok: false, reason: "small" };

  // Downscale once and read every check off the same small copy.
  const w = 320;
  const h = Math.max(1, Math.round((bitmap.height / bitmap.width) * w));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { name, ok: true };
  ctx.drawImage(bitmap, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const lum = new Float32Array(w * h);
  let sum = 0;
  for (let i = 0; i < w * h; i++) {
    const v = 0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2];
    lum[i] = v;
    sum += v;
  }
  const mean = sum / (w * h);
  if (mean < 52) return { name, ok: false, reason: "dark" };
  if (mean > 216) return { name, ok: false, reason: "bright" };

  // Laplacian variance: how much local edge energy the photo carries.
  let varianceSum = 0;
  let varianceSumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = 4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - w] - lum[i + w];
      varianceSum += lap;
      varianceSumSq += lap * lap;
      n++;
    }
  }
  const variance = varianceSumSq / n - (varianceSum / n) * (varianceSum / n);
  if (variance < 28) return { name, ok: false, reason: "blurry" };
  return { name, ok: true };
}

const ATTIRE: Record<AttireId, { jacket: string | null; jacketEdge: string; shirt: string; collar: string; tie: string | null }> = {
  "dark-suit": { jacket: "#23272f", jacketEdge: "#333944", shirt: "#f1f3f6", collar: "#d9dde4", tie: "#5a4436" },
  "grey-blazer": { jacket: "#767b83", jacketEdge: "#94999f", shirt: "#f1f3f6", collar: "#d9dde4", tie: null },
  "crisp-shirt": { jacket: null, jacketEdge: "#c7ccd3", shirt: "#eef0f4", collar: "#d5dae1", tie: null },
};

const BACKDROP: Record<BackgroundId, { tint: string; mode: GlobalCompositeOperation; vignette: number }> = {
  "studio-grey": { tint: "#c9ccd1", mode: "soft-light", vignette: 0.32 },
  "bright-white": { tint: "#f4f4f2", mode: "soft-light", vignette: 0.2 },
  "deep-charcoal": { tint: "#23272b", mode: "soft-light", vignette: 0.5 },
};

/** Render one candidate: portrait crop, studio backdrop, business attire, lighting grade. */
export async function renderCandidate(
  bitmap: ImageBitmap,
  attire: AttireId,
  background: BackgroundId,
): Promise<string> {
  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_W;
  canvas.height = OUTPUT_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas_unavailable");

  // Cover-crop to the 4:5 portrait, biased upward so the head sits in the upper third.
  const targetAspect = OUTPUT_W / OUTPUT_H;
  let cropW = bitmap.width;
  let cropH = cropW / targetAspect;
  if (cropH > bitmap.height) {
    cropH = bitmap.height;
    cropW = cropH * targetAspect;
  }
  const cropX = (bitmap.width - cropW) / 2;
  const cropY = Math.max(0, (bitmap.height - cropH) * 0.15);

  ctx.filter = "contrast(1.06) saturate(0.88) brightness(1.05)";
  ctx.drawImage(bitmap, cropX, cropY, cropW, cropH, 0, 0, OUTPUT_W, OUTPUT_H);
  ctx.filter = "none";

  // Studio falloff: the chosen backdrop tint under a vignette, then a soft key from the upper left.
  const bd = BACKDROP[background];
  ctx.globalCompositeOperation = bd.mode;
  ctx.fillStyle = bd.tint;
  ctx.fillRect(0, 0, OUTPUT_W, OUTPUT_H);
  ctx.globalCompositeOperation = "source-over";
  const vignette = ctx.createRadialGradient(
    OUTPUT_W * 0.5, OUTPUT_H * 0.42, OUTPUT_W * 0.25,
    OUTPUT_W * 0.5, OUTPUT_H * 0.5, OUTPUT_W * 0.85,
  );
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(1, `rgba(5,8,10,${bd.vignette})`);
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, OUTPUT_W, OUTPUT_H);
  const key = ctx.createRadialGradient(
    OUTPUT_W * 0.3, OUTPUT_H * 0.22, 40,
    OUTPUT_W * 0.3, OUTPUT_H * 0.22, OUTPUT_W * 0.8,
  );
  key.addColorStop(0, "rgba(255,250,240,0.16)");
  key.addColorStop(1, "rgba(255,250,240,0)");
  ctx.globalCompositeOperation = "soft-light";
  ctx.fillStyle = key;
  ctx.fillRect(0, 0, OUTPUT_W, OUTPUT_H);
  ctx.globalCompositeOperation = "source-over";

  drawAttire(ctx, attire);

  return canvas.toDataURL("image/jpeg", 0.92);
}

function drawAttire(ctx: CanvasRenderingContext2D, attire: AttireId): void {
  const W = OUTPUT_W;
  const H = OUTPUT_H;
  const style = ATTIRE[attire];
  const shoulderY = H * 0.74;
  const neckL = W * 0.42;
  const neckR = W * 0.58;
  const neckTop = H * 0.72;

  // Shirt body.
  ctx.fillStyle = style.shirt;
  ctx.beginPath();
  ctx.moveTo(W * 0.13, H);
  ctx.quadraticCurveTo(W * 0.17, shoulderY - 14, W * 0.3, shoulderY - 8);
  ctx.quadraticCurveTo(neckL, neckTop + 6, W * 0.5, neckTop + 2);
  ctx.quadraticCurveTo(neckR, neckTop + 6, W * 0.7, shoulderY - 8);
  ctx.quadraticCurveTo(W * 0.83, shoulderY - 14, W * 0.87, H);
  ctx.closePath();
  ctx.fill();

  // Shirt V.
  ctx.fillStyle = style.collar;
  ctx.beginPath();
  ctx.moveTo(neckL, neckTop + 4);
  ctx.lineTo(W * 0.5, H * 0.82);
  ctx.lineTo(neckR, neckTop + 4);
  ctx.closePath();
  ctx.fill();

  if (style.jacket) {
    // Jacket panels with notched lapels.
    const panel = (side: -1 | 1) => {
      const x = (v: number) => (side === -1 ? v : W - v);
      ctx.fillStyle = style.jacket as string;
      ctx.beginPath();
      ctx.moveTo(x(W * 0.1), H);
      ctx.quadraticCurveTo(x(W * 0.11), shoulderY - 10, x(W * 0.19), shoulderY - 6);
      ctx.lineTo(x(W * 0.36), neckTop + 8);
      ctx.lineTo(x(W * 0.42), neckTop + 18);
      ctx.lineTo(x(W * 0.37), H * 0.8);
      ctx.lineTo(x(W * 0.41), H * 0.88);
      ctx.lineTo(x(W * 0.32), H);
      ctx.closePath();
      ctx.fill();
      // Lapel face, one tone up.
      ctx.fillStyle = style.jacketEdge;
      ctx.beginPath();
      ctx.moveTo(x(W * 0.36), neckTop + 8);
      ctx.lineTo(x(W * 0.42), neckTop + 18);
      ctx.lineTo(x(W * 0.37), H * 0.8);
      ctx.lineTo(x(W * 0.33), H * 0.78);
      ctx.closePath();
      ctx.fill();
    };
    panel(-1);
    panel(1);
  }

  if (style.tie) {
    ctx.fillStyle = style.tie;
    ctx.beginPath();
    ctx.moveTo(W * 0.485, neckTop + 8);
    ctx.lineTo(W * 0.515, neckTop + 8);
    ctx.lineTo(W * 0.522, H * 0.775);
    ctx.lineTo(W * 0.5, H * 0.9);
    ctx.lineTo(W * 0.478, H * 0.775);
    ctx.closePath();
    ctx.fill();
    // Knot.
    ctx.beginPath();
    ctx.moveTo(W * 0.482, neckTop + 6);
    ctx.lineTo(W * 0.518, neckTop + 6);
    ctx.lineTo(W * 0.512, neckTop + 22);
    ctx.lineTo(W * 0.488, neckTop + 22);
    ctx.closePath();
    ctx.fill();
  }
}

/** The selected candidate as a PNG blob. */
export async function candidateBlob(url: string): Promise<Blob> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_W;
  canvas.height = OUTPUT_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas_unavailable");
  ctx.drawImage(image, 0, 0);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encode_failed"))), "image/png"),
  );
}

/* ─── A tiny store-method ZIP so "Download selected" hands over one file ─── */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildZip(entries: { name: string; data: Uint8Array<ArrayBuffer> }[]): Blob {
  const encoder = new TextEncoder();
  const chunks: BlobPart[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // stored, no compression
    lv.setUint32(14, crc, true);
    lv.setUint32(18, entry.data.length, true);
    lv.setUint32(22, entry.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    chunks.push(local, entry.data);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, entry.data.length, true);
    cv.setUint32(24, entry.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    central.push(cd);
    offset += local.length + entry.data.length;
  }
  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, end], { type: "application/zip" });
}
