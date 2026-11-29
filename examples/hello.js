import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PDFDocument } from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outPath = join(__dirname, 'hello.pdf');

const doc = new PDFDocument({
  size: 'A4',
  margin: 50,
  info: {
    title: 'Hello anas-pdf',
    author: 'anas-pdf',
    creator: 'anas-pdf example',
  },
});

doc
  .font('Helvetica-Bold')
  .fontSize(28)
  .fillColor('#0b3d5c')
  .text('anas-pdf', { align: 'center' })
  .moveDown(0.5)
  .font('Helvetica')
  .fontSize(14)
  .fillColor('#333333')
  .text('Pure Node.js. Free and open source. Zero native dependencies.', {
    align: 'center',
  })
  .moveDown(2)
  .fontSize(12)
  .text(
    'This PDF was generated with anas-pdf. Install it with:\n\nnpm install anas-pdf',
  )
  .moveDown()
  .rect(50, doc._y - 10, 495, 1)
  .strokeColor('#0b3d5c')
  .stroke()
  .moveDown(2)
  .fillColor('#555555')
  .text('Shapes demo:')
  .moveDown();

const y = doc._y - 40;
doc
  .rect(50, y - 40, 120, 60)
  .fillColor('#4a90a4')
  .fill()
  .circle(260, y - 10, 30)
  .strokeColor('#0b3d5c')
  .lineWidth(2)
  .stroke()
  .moveTo(320, y - 40)
  .lineTo(420, y + 20)
  .lineTo(500, y - 40)
  .strokeColor('#c45c26')
  .stroke();

await doc.save(outPath);
console.log(`Wrote ${outPath}`);
