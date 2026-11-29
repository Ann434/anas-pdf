# anas-pdf

A free, open-source **pure Node.js** library for creating PDF documents.

No native dependencies. No Chromium. Just install and generate PDFs.

## Install

```bash
npm install anas-pdf
```

Requires Node.js 18+.

## Quick start

```js
import { PDFDocument } from 'anas-pdf';

const doc = new PDFDocument({ size: 'A4', margin: 50 });

doc
  .fontSize(24)
  .text('Hello from anas-pdf', { align: 'center' })
  .moveDown()
  .fontSize(12)
  .fillColor('#333333')
  .text('A free open-source PDF library for Node.js.')
  .moveDown()
  .rect(50, 650, 200, 40)
  .strokeColor('#0066cc')
  .stroke();

await doc.save('hello.pdf');
```

## Features

- Multi-page documents (A4, Letter, Legal, custom sizes)
- Text with Helvetica, Times, and Courier (built-in PDF fonts)
- Text wrapping and left / center / right alignment
- Vector graphics: lines, rectangles, circles, fill & stroke
- PNG and JPEG image embedding
- Metadata (title, author, creator, subject)
- Output as `Buffer`, file, or writable stream

## API overview

### `new PDFDocument(options?)`

| Option | Description |
|--------|-------------|
| `size` | `'A4'` (default), `'Letter'`, `'Legal'`, `'A3'`, `'A5'`, or `[width, height]` in points |
| `margin` | number or `{ top, right, bottom, left }` (default `50`) |
| `info` | `{ title, author, creator, subject }` |
| `autoFirstPage` | `true` by default |

### Drawing & text

```js
doc.font('Helvetica-Bold')
  .fontSize(16)
  .fillColor('#111')
  .text('Title', { align: 'center', width: 500 })
  .moveDown()
  .textPosition(50, 700)
  .text('Body copy that wraps automatically.');

doc.moveTo(50, 100).lineTo(200, 100).stroke();
doc.rect(50, 120, 100, 60).fillColor('red').fill();
doc.circle(300, 200, 40).strokeColor('blue').lineWidth(2).stroke();
```

### Images

```js
doc.image('./logo.png', 50, 700, { width: 120 });
doc.image('./photo.jpg', 50, 500, { width: 200, height: 150 });
```

### Output

```js
const buf = await doc.toBuffer();
await doc.save('out.pdf');

import { createWriteStream } from 'node:fs';
doc.pipe(createWriteStream('piped.pdf'));
await doc.end();
```

## Examples

```bash
npm run example
npm run example:invoice
```

## License

MIT — free to use, modify, and distribute.
