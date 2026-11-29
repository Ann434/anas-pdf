import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PDFDocument } from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outPath = join(__dirname, 'invoice.pdf');

const doc = new PDFDocument({
  size: 'A4',
  margin: 50,
  info: {
    title: 'Invoice #1001',
    author: 'anas-pdf',
  },
});

doc
  .font('Helvetica-Bold')
  .fontSize(22)
  .fillColor('#111111')
  .text('INVOICE', { align: 'left' })
  .fontSize(10)
  .font('Helvetica')
  .fillColor('#666666')
  .text('Invoice #1001  ·  Nov 29, 2026')
  .moveDown(2);

doc
  .font('Helvetica-Bold')
  .fillColor('#111')
  .fontSize(11)
  .text('Bill to')
  .font('Helvetica')
  .fontSize(10)
  .fillColor('#333')
  .text('Acme Corp\n123 Market Street\nSan Francisco, CA')
  .moveDown(2);

const items = [
  ['Description', 'Qty', 'Price', 'Total'],
  ['Consulting services', '8', '$120.00', '$960.00'],
  ['PDF toolkit license', '1', '$49.00', '$49.00'],
  ['Support retainer', '1', '$200.00', '$200.00'],
];

const colX = [50, 320, 390, 460];
const rowH = 22;
let y = doc._y;

for (let i = 0; i < items.length; i++) {
  const row = items[i];
  const isHeader = i === 0;

  if (isHeader) {
    doc.rect(50, y - 6, 495, rowH).fillColor('#0b3d5c').fill();
    doc.fillColor('#ffffff').font('Helvetica-Bold');
  } else {
    if (i % 2 === 0) {
      doc.rect(50, y - 6, 495, rowH).fillColor('#f2f6f8').fill();
    }
    doc.fillColor('#222222').font('Helvetica');
  }

  doc.fontSize(10);
  for (let c = 0; c < row.length; c++) {
    doc.textPosition(colX[c], y).text(row[c], { width: 100 });
  }
  y -= rowH;
}

doc
  .textPosition(50, y - 20)
  .font('Helvetica-Bold')
  .fontSize(12)
  .fillColor('#111')
  .text('Total due: $1,209.00', { align: 'right', width: 495 })
  .moveDown(3)
  .font('Helvetica')
  .fontSize(9)
  .fillColor('#888')
  .text('Thank you for your business. Generated with anas-pdf.');

await doc.save(outPath);
console.log(`Wrote ${outPath}`);
