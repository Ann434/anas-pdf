import { escapePdfString } from './utils.js';

/**
 * Low-level PDF object writer. Builds a PDF 1.4 document from numbered objects.
 */
export class PDFWriter {
  constructor() {
    /** @type {Array<Buffer | null>} */
    this.objects = [null]; // 1-indexed
  }

  /**
   * Reserve an object number (content filled later).
   * @returns {number}
   */
  reserve() {
    this.objects.push(null);
    return this.objects.length - 1;
  }

  /**
   * @param {number} id
   * @param {string | Buffer} body object body without "N 0 obj" wrapper
   */
  set(id, body) {
    const content = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
    this.objects[id] = content;
  }

  /**
   * Add a new object and return its id.
   * @param {string | Buffer} body
   * @returns {number}
   */
  add(body) {
    const id = this.reserve();
    this.set(id, body);
    return id;
  }

  /**
   * Add a stream object.
   * @param {Record<string, string | number>} dict
   * @param {Buffer | string} streamData
   * @returns {number}
   */
  addStream(dict, streamData) {
    const data = Buffer.isBuffer(streamData)
      ? streamData
      : Buffer.from(String(streamData), 'binary');
    const entries = Object.entries(dict)
      .map(([k, v]) => `/${k} ${v}`)
      .join('\n');
    const header = `<<\n${entries}\n/Length ${data.length}\n>>\nstream\n`;
    const footer = '\nendstream';
    return this.add(Buffer.concat([
      Buffer.from(header, 'utf8'),
      data,
      Buffer.from(footer, 'utf8'),
    ]));
  }

  /**
   * Serialize the full PDF.
   * @param {{
   *   catalogId: number,
   *   info?: { title?: string, author?: string, creator?: string, subject?: string },
   * }} options
   * @returns {Buffer}
   */
  build({ catalogId, info = {} }) {
    let infoId = null;
    if (info.title || info.author || info.creator || info.subject) {
      const parts = [];
      if (info.title) parts.push(`/Title (${escapePdfString(info.title)})`);
      if (info.author) parts.push(`/Author (${escapePdfString(info.author)})`);
      if (info.subject) parts.push(`/Subject (${escapePdfString(info.subject)})`);
      if (info.creator) parts.push(`/Creator (${escapePdfString(info.creator)})`);
      parts.push(`/Producer (anas-pdf)`);
      infoId = this.add(`<<\n${parts.join('\n')}\n>>`);
    }

    const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary')];
    const offsets = [0];
    let cursor = chunks[0].length;

    for (let i = 1; i < this.objects.length; i++) {
      const body = this.objects[i];
      if (body == null) {
        throw new Error(`PDF object ${i} was reserved but never set`);
      }
      offsets[i] = cursor;
      const header = Buffer.from(`${i} 0 obj\n`, 'utf8');
      const footer = Buffer.from('\nendobj\n', 'utf8');
      chunks.push(header, body, footer);
      cursor += header.length + body.length + footer.length;
    }

    const xrefOffset = cursor;
    const count = this.objects.length;
    let xref = `xref\n0 ${count}\n`;
    xref += '0000000000 65535 f \n';
    for (let i = 1; i < count; i++) {
      xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }

    let trailer = `trailer\n<<\n/Size ${count}\n/Root ${catalogId} 0 R`;
    if (infoId != null) trailer += `\n/Info ${infoId} 0 R`;
    trailer += `\n>>\nstartxref\n${xrefOffset}\n%%EOF\n`;

    chunks.push(Buffer.from(xref, 'utf8'), Buffer.from(trailer, 'utf8'));
    return Buffer.concat(chunks);
  }
}
