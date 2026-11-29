import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { PDFDocument, PAGE_SIZES, FONTS } from '../src/index.js';
import { measureText, wrapText } from '../src/fonts.js';
import { parseColor } from '../src/utils.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

test('toBuffer produces a valid PDF envelope', async () => {
  const doc = new PDFDocument();
  doc.fontSize(16).text('Hello PDF');
  const buf = await doc.toBuffer();

  assert.ok(buf.length > 100);
  assert.equal(buf.subarray(0, 5).toString('utf8'), '%PDF-');
  assert.ok(buf.includes(Buffer.from('%%EOF')));
});

test('save writes a file', async () => {
  const path = join(__dirname, 'tmp-out.pdf');
  const doc = new PDFDocument({ size: 'Letter' });
  doc.text('Saved file test');
  await doc.save(path);

  assert.ok(existsSync(path));
  const buf = readFileSync(path);
  assert.equal(buf.subarray(0, 5).toString('utf8'), '%PDF-');
  unlinkSync(path);
});

test('multi-page and graphics', async () => {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  doc.text('Page 1');
  doc.addPage();
  doc
    .rect(100, 100, 80, 40)
    .fillColor('red')
    .fill()
    .circle(300, 400, 25)
    .strokeColor('#003366')
    .stroke()
    .moveTo(50, 50)
    .lineTo(200, 80)
    .stroke();
  doc.text('Page 2 with shapes');

  const buf = await doc.toBuffer();
  assert.ok(buf.includes(Buffer.from('/Type /Pages')));
  assert.ok(buf.includes(Buffer.from('/Count 2')));
});

test('metadata is embedded', async () => {
  const doc = new PDFDocument({
    info: { title: 'Test Title', author: 'Tester', subject: 'Unit' },
  });
  doc.text('meta');
  const buf = await doc.toBuffer();
  assert.ok(buf.includes(Buffer.from('Test Title')));
  assert.ok(buf.includes(Buffer.from('Tester')));
});

test('text wrapping and measurement', () => {
  const w = measureText('Hello', 'Helvetica', 12);
  assert.ok(w > 0);
  const lines = wrapText('one two three four five six', 'Helvetica', 12, 40);
  assert.ok(lines.length > 1);
});

test('parseColor accepts hex and names', () => {
  assert.deepEqual(parseColor('#fff'), [1, 1, 1]);
  assert.deepEqual(parseColor('#000000'), [0, 0, 0]);
  assert.deepEqual(parseColor('red'), [1, 0, 0]);
});

test('PAGE_SIZES and FONTS are exported', () => {
  assert.ok(PAGE_SIZES.A4);
  assert.ok(FONTS.Helvetica);
});

test('embeds a PNG image', async () => {
  // 2x2 RGB PNG (minimal, generated)
  const png = createTinyPng();
  const path = join(__dirname, 'tiny.png');
  writeFileSync(path, png);

  const doc = new PDFDocument();
  doc.image(path, 50, 700, { width: 40 });
  doc.text('with image');
  const buf = await doc.toBuffer();

  assert.ok(buf.includes(Buffer.from('/Subtype /Image')));
  assert.ok(buf.includes(Buffer.from('/XObject')));
  unlinkSync(path);
});

test('pipe writes to a stream', async () => {
  const { PassThrough } = await import('node:stream');
  const doc = new PDFDocument();
  doc.text('piped');
  const stream = new PassThrough();
  const chunks = [];
  stream.on('data', (c) => chunks.push(c));

  const done = new Promise((resolve) => stream.on('finish', resolve));
  doc.pipe(stream);
  await doc.end();
  await done;

  const buf = Buffer.concat(chunks);
  assert.equal(buf.subarray(0, 5).toString('utf8'), '%PDF-');
});

/**
 * Build a tiny non-interlaced 2x2 RGB PNG.
 */
function createTinyPng() {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(2, 0); // width
  ihdrData.writeUInt32BE(2, 4); // height
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // RGB
  const ihdr = pngChunk('IHDR', ihdrData);

  // filter 0 + RGB pixels for 2 rows
  const raw = Buffer.from([
    0, 255, 0, 0, 0, 255, 0,
    0, 0, 0, 255, 255, 255, 0,
  ]);
  const idat = pngChunk('IDAT', deflateSync(raw));
  const iend = pngChunk('IEND', Buffer.alloc(0));
  return Buffer.concat([signature, ihdr, idat, iend]);
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : c >>> 1;
    }
  }
  return ~c >>> 0;
}
