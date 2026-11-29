import { readFileSync } from 'node:fs';
import { inflateSync, deflateSync } from 'node:zlib';

/**
 * Load an image from a file path or Buffer.
 * @param {string | Buffer} source
 * @returns {{
 *   width: number,
 *   height: number,
 *   colorSpace: string,
 *   bitsPerComponent: number,
 *   filter?: string,
 *   decodeParms?: string,
 *   data: Buffer,
 *   smask?: Buffer,
 * }}
 */
export function loadImage(source) {
  const buf = Buffer.isBuffer(source) ? source : readFileSync(source);

  if (buf[0] === 0xff && buf[1] === 0xd8) {
    return parseJpeg(buf);
  }
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return parsePng(buf);
  }
  throw new Error('Unsupported image format. Use PNG or JPEG.');
}

/**
 * @param {Buffer} buf
 */
function parseJpeg(buf) {
  let offset = 2;
  let width = 0;
  let height = 0;
  let colorSpace = 'DeviceRGB';

  while (offset < buf.length) {
    if (buf[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buf[offset + 1];
    // SOF0 / SOF2
    if (marker === 0xc0 || marker === 0xc2) {
      height = buf.readUInt16BE(offset + 5);
      width = buf.readUInt16BE(offset + 7);
      const components = buf[offset + 9];
      if (components === 1) colorSpace = 'DeviceGray';
      else if (components === 4) colorSpace = 'DeviceCMYK';
      else colorSpace = 'DeviceRGB';
      break;
    }
    if (marker === 0xd9 || marker === 0xda) break;
    const len = buf.readUInt16BE(offset + 2);
    offset += 2 + len;
  }

  if (!width || !height) {
    throw new Error('Could not read JPEG dimensions');
  }

  return {
    width,
    height,
    colorSpace,
    bitsPerComponent: 8,
    filter: 'DCTDecode',
    data: buf,
  };
}

/**
 * Minimal PNG decoder supporting 8-bit grayscale/RGB/RGBA (non-interlaced).
 * @param {Buffer} buf
 */
function parsePng(buf) {
  if (buf.toString('ascii', 1, 4) !== 'PNG') {
    throw new Error('Invalid PNG signature');
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 2;
  /** @type {Buffer[]} */
  const idatParts = [];

  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length; // length + type + data + crc

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      const interlace = data[12];
      if (bitDepth !== 8) {
        throw new Error('Only 8-bit PNGs are supported');
      }
      if (interlace !== 0) {
        throw new Error('Interlaced PNGs are not supported');
      }
      if (![0, 2, 4, 6].includes(colorType)) {
        throw new Error('Unsupported PNG color type (use grayscale, RGB, or RGBA)');
      }
    } else if (type === 'IDAT') {
      idatParts.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  if (!width || !height || idatParts.length === 0) {
    throw new Error('Invalid or incomplete PNG');
  }

  const compressed = Buffer.concat(idatParts);
  const inflated = inflateSync(compressed);

  const channels = colorType === 0 ? 1 : colorType === 2 ? 3 : colorType === 4 ? 2 : 4;
  const stride = width * channels;
  const expected = (stride + 1) * height;
  if (inflated.length < expected) {
    throw new Error('PNG data truncated');
  }

  const rgb = Buffer.alloc(width * height * 3);
  /** @type {Buffer | undefined} */
  let alpha;

  if (colorType === 6 || colorType === 4) {
    alpha = Buffer.alloc(width * height);
  }

  let src = 0;
  let dst = 0;
  let aIdx = 0;
  /** @type {Buffer | null} */
  let prev = null;

  for (let y = 0; y < height; y++) {
    const filter = inflated[src++];
    const row = inflated.subarray(src, src + stride);
    src += stride;
    const recon = Buffer.alloc(stride);

    for (let i = 0; i < stride; i++) {
      const x = row[i];
      const a = i >= channels ? recon[i - channels] : 0;
      const b = prev ? prev[i] : 0;
      const c = prev && i >= channels ? prev[i - channels] : 0;
      let val;
      switch (filter) {
        case 0:
          val = x;
          break;
        case 1:
          val = (x + a) & 0xff;
          break;
        case 2:
          val = (x + b) & 0xff;
          break;
        case 3:
          val = (x + ((a + b) >> 1)) & 0xff;
          break;
        case 4:
          val = (x + paeth(a, b, c)) & 0xff;
          break;
        default:
          throw new Error(`Unsupported PNG filter type: ${filter}`);
      }
      recon[i] = val;
    }

    for (let x = 0; x < width; x++) {
      const i = x * channels;
      if (colorType === 0) {
        const g = recon[i];
        rgb[dst++] = g;
        rgb[dst++] = g;
        rgb[dst++] = g;
      } else if (colorType === 2) {
        rgb[dst++] = recon[i];
        rgb[dst++] = recon[i + 1];
        rgb[dst++] = recon[i + 2];
      } else if (colorType === 4) {
        const g = recon[i];
        rgb[dst++] = g;
        rgb[dst++] = g;
        rgb[dst++] = g;
        alpha[aIdx++] = recon[i + 1];
      } else {
        rgb[dst++] = recon[i];
        rgb[dst++] = recon[i + 1];
        rgb[dst++] = recon[i + 2];
        alpha[aIdx++] = recon[i + 3];
      }
    }
    prev = recon;
  }

  const result = {
    width,
    height,
    colorSpace: 'DeviceRGB',
    bitsPerComponent: 8,
    filter: 'FlateDecode',
    data: deflateSync(rgb),
  };

  if (alpha) {
    result.smask = deflateSync(alpha);
  }

  return result;
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}
