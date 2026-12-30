/**
 * Canvas shim for headless PDF tests (node, no DOM canvas).
 *
 * bwip-js' DrawingCanvas pulls a bitmap via getImageData, renders the bars
 * into it and pushes it back via putImageData; this shim captures that bitmap
 * and encodes it as a real PNG in toDataURL, so buildPdf() produces genuine
 * barcode/QR images in tests. The class name must stay "OffscreenCanvas" —
 * bwip-js' IsCanvas() checks the prototype constructor name.
 *
 * Mirrors the shim in the local-only .font-ref/generate.mjs (phase-0
 * reference generator); changes must be kept in sync.
 */

import { deflateSync } from 'node:zlib';

import type { BarcodeCanvas } from '../../client/src/pdf/barcodes.js';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** Minimal PNG encoder (RGBA, filter 0). */
function encodePngRGBA(width: number, height: number, rgba: Uint8ClampedArray): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter: none
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * stride + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

interface ShimImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

class OffscreenCanvas {
  width = 300;
  height = 150;
  private _img: ShimImage | null = null;

  constructor(private readonly _throwOnDataUrl = false) {}

  getContext(): unknown {
    return {
      setTransform: () => {},
      fillRect: () => {},
      clearRect: () => {},
      set fillStyle(_v: string) {},
      getImageData: (_x: number, _y: number, w: number, h: number): ShimImage => {
        const data = new Uint8ClampedArray(Math.max(0, w * h * 4));
        this._img = { data, width: w, height: h };
        return this._img;
      },
      putImageData: (img: ShimImage) => {
        this._img = img;
      },
    };
  }

  toDataURL(): string {
    if (this._throwOnDataUrl) throw new Error('shim: capacity exceeded');
    if (!this._img) throw new Error('shim: nothing rendered');
    const png = encodePngRGBA(this._img.width, this._img.height, this._img.data);
    return 'data:image/png;base64,' + png.toString('base64');
  }
}

/**
 * barcodeDeps.createCanvas factory. With throwOnDataUrl the QR capacity guard
 * path is exercised (renderQrCode catches and retries, then returns null).
 */
export function createCanvasShim(throwOnDataUrl = false): BarcodeCanvas {
  return new OffscreenCanvas(throwOnDataUrl) as unknown as BarcodeCanvas;
}
