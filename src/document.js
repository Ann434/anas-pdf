import { writeFile } from 'node:fs/promises';
import { PDFWriter } from './writer.js';
import { loadImage } from './image.js';
import { PageState } from './page.js';
import { resolveFont, wrapText, measureText } from './fonts.js';
import {
  resolvePageSize,
  parseColor,
  escapePdfString,
  pdfNumber,
  rgbOps,
} from './utils.js';

/**
 * Fluent PDF document builder.
 */
export class PDFDocument {
  /**
   * @param {{
   *   size?: string | [number, number],
   *   margin?: number | { top?: number, right?: number, bottom?: number, left?: number },
   *   info?: { title?: string, author?: string, creator?: string, subject?: string },
   *   autoFirstPage?: boolean,
   * }} [options]
   */
  constructor(options = {}) {
    const [width, height] = resolvePageSize(options.size ?? 'A4');
    this.pageWidth = width;
    this.pageHeight = height;

    const m = options.margin ?? 50;
    if (typeof m === 'number') {
      this.margin = { top: m, right: m, bottom: m, left: m };
    } else {
      this.margin = {
        top: m.top ?? 50,
        right: m.right ?? 50,
        bottom: m.bottom ?? 50,
        left: m.left ?? 50,
      };
    }

    this.info = {
      creator: 'anas-pdf',
      ...(options.info ?? {}),
    };

    /** @type {PageState[]} */
    this._pages = [];
    /** @type {Map<string, { id: number, pdfName: string }>} */
    this._fonts = new Map();
    /** @type {Map<string, { id: number, width: number, height: number, smaskId?: number }>} */
    this._images = new Map();
    this._imageCounter = 0;

    this._fontName = 'Helvetica';
    this._fontSize = 12;
    this._fillColor = [0, 0, 0];
    this._strokeColor = [0, 0, 0];
    this._lineWidth = 1;
    this._x = this.margin.left;
    this._y = this.pageHeight - this.margin.top;
    this._lineGap = 0.2;
    this._finalized = false;
    /** @type {import('node:stream').Writable[]} */
    this._pipes = [];

    this._writer = new PDFWriter();

    if (options.autoFirstPage !== false) {
      this.addPage();
    }
  }

  /** @returns {PageState} */
  get _page() {
    if (!this._pages.length) {
      throw new Error('No pages in document. Call addPage() first.');
    }
    return this._pages[this._pages.length - 1];
  }

  /**
   * Add a new page.
   * @param {{ size?: string | [number, number] }} [options]
   */
  addPage(options = {}) {
    if (options.size) {
      const [w, h] = resolvePageSize(options.size);
      this.pageWidth = w;
      this.pageHeight = h;
    }
    const page = new PageState(this.pageWidth, this.pageHeight);
    this._pages.push(page);
    this._x = this.margin.left;
    this._y = this.pageHeight - this.margin.top;
    return this;
  }

  /**
   * @param {string} name
   */
  font(name) {
    resolveFont(name); // validate
    this._fontName = name;
    return this;
  }

  /**
   * @param {number} size
   */
  fontSize(size) {
    this._fontSize = Number(size);
    return this;
  }

  /**
   * @param {string | number | [number, number, number]} color
   */
  fillColor(color) {
    this._fillColor = parseColor(color);
    return this;
  }

  /**
   * @param {string | number | [number, number, number]} color
   */
  strokeColor(color) {
    this._strokeColor = parseColor(color);
    return this;
  }

  /**
   * Alias for fillColor (text color).
   * @param {string | number | [number, number, number]} color
   */
  color(color) {
    return this.fillColor(color);
  }

  /**
   * @param {number} width
   */
  lineWidth(width) {
    this._lineWidth = Number(width);
    return this;
  }

  /**
   * @param {number} x
   * @param {number} y
   */
  moveTo(x, y) {
    this._page.ops.push(`${pdfNumber(x)} ${pdfNumber(y)} m`);
    this._pathOpen = true;
    return this;
  }

  /**
   * @param {number} x
   * @param {number} y
   */
  lineTo(x, y) {
    this._page.ops.push(`${pdfNumber(x)} ${pdfNumber(y)} l`);
    return this;
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {number} w
   * @param {number} h
   */
  rect(x, y, w, h) {
    this._page.ops.push(`${pdfNumber(x)} ${pdfNumber(y)} ${pdfNumber(w)} ${pdfNumber(h)} re`);
    this._pathOpen = true;
    return this;
  }

  /**
   * Approximate circle with Bezier curves.
   * @param {number} cx
   * @param {number} cy
   * @param {number} r
   */
  circle(cx, cy, r) {
    const k = 0.5522847498307936;
    const ox = r * k;
    const oy = r * k;
    const ops = this._page.ops;
    ops.push(`${pdfNumber(cx - r)} ${pdfNumber(cy)} m`);
    ops.push(
      `${pdfNumber(cx - r)} ${pdfNumber(cy + oy)} ${pdfNumber(cx - ox)} ${pdfNumber(cy + r)} ${pdfNumber(cx)} ${pdfNumber(cy + r)} c`,
    );
    ops.push(
      `${pdfNumber(cx + ox)} ${pdfNumber(cy + r)} ${pdfNumber(cx + r)} ${pdfNumber(cy + oy)} ${pdfNumber(cx + r)} ${pdfNumber(cy)} c`,
    );
    ops.push(
      `${pdfNumber(cx + r)} ${pdfNumber(cy - oy)} ${pdfNumber(cx + ox)} ${pdfNumber(cy - r)} ${pdfNumber(cx)} ${pdfNumber(cy - r)} c`,
    );
    ops.push(
      `${pdfNumber(cx - ox)} ${pdfNumber(cy - r)} ${pdfNumber(cx - r)} ${pdfNumber(cy - oy)} ${pdfNumber(cx - r)} ${pdfNumber(cy)} c`,
    );
    this._pathOpen = true;
    return this;
  }

  stroke() {
    this._applyStrokeStyle();
    this._page.ops.push('S');
    this._pathOpen = false;
    return this;
  }

  fill() {
    this._applyFillStyle();
    this._page.ops.push('f');
    this._pathOpen = false;
    return this;
  }

  fillAndStroke() {
    this._applyFillStyle();
    this._applyStrokeStyle();
    this._page.ops.push('B');
    this._pathOpen = false;
    return this;
  }

  /**
   * Move the text cursor.
   * @param {number} x
   * @param {number} y
   */
  textPosition(x, y) {
    this._x = x;
    this._y = y;
    return this;
  }

  /**
   * Move down by n lines (relative to current font size).
   * @param {number} [lines]
   */
  moveDown(lines = 1) {
    const leading = this._fontSize * (1 + this._lineGap);
    this._y -= leading * lines;
    return this;
  }

  /**
   * Move across by n character-widths of space (approx).
   * @param {number} [n]
   */
  moveRight(n = 1) {
    this._x += this._fontSize * 0.5 * n;
    return this;
  }

  /**
   * Draw text at the current cursor (or x,y if provided).
   * @param {string} text
   * @param {{
   *   x?: number,
   *   y?: number,
   *   width?: number,
   *   align?: 'left' | 'center' | 'right',
   *   lineGap?: number,
   * }} [options]
   */
  text(text, options = {}) {
    const x = options.x ?? this._x;
    let y = options.y ?? this._y;
    const maxWidth =
      options.width ??
      this.pageWidth - this.margin.right - x;
    const align = options.align ?? 'left';
    const lineGap = options.lineGap ?? this._lineGap;
    const leading = this._fontSize * (1 + lineGap);

    this._ensureFont(this._fontName);
    const lines = wrapText(String(text), this._fontName, this._fontSize, Math.max(1, maxWidth));
    const fontResource = this._fonts.get(this._fontName);
    const ops = this._page.ops;

    for (const line of lines) {
      if (y < this.margin.bottom + this._fontSize) {
        this.addPage();
        y = this.pageHeight - this.margin.top;
      }

      let drawX = x;
      const lineWidth = measureText(line, this._fontName, this._fontSize);
      if (align === 'center') drawX = x + (maxWidth - lineWidth) / 2;
      else if (align === 'right') drawX = x + maxWidth - lineWidth;

      ops.push(`${rgbOps(this._fillColor)} rg`);
      ops.push('BT');
      ops.push(`/${fontResource.resourceName} ${pdfNumber(this._fontSize)} Tf`);
      ops.push(`${pdfNumber(drawX)} ${pdfNumber(y)} Td`);
      ops.push(`(${escapePdfString(line)}) Tj`);
      ops.push('ET');

      y -= leading;
    }

    this._x = x;
    this._y = y;
    return this;
  }

  /**
   * Embed and draw an image.
   * @param {string | Buffer} source
   * @param {number} x
   * @param {number} y
   * @param {{ width?: number, height?: number }} [options]
   */
  image(source, x, y, options = {}) {
    const key = this._registerImage(source);
    const meta = this._images.get(key);
    let w = options.width;
    let h = options.height;
    if (w != null && h == null) {
      h = (w / meta.width) * meta.height;
    } else if (h != null && w == null) {
      w = (h / meta.height) * meta.width;
    } else if (w == null && h == null) {
      w = meta.width;
      h = meta.height;
    }
    this._page.imageNames.add(meta.resourceName);
    this._page.ops.push('q');
    this._page.ops.push(
      `${pdfNumber(w)} 0 0 ${pdfNumber(h)} ${pdfNumber(x)} ${pdfNumber(y)} cm`,
    );
    this._page.ops.push(`/${meta.resourceName} Do`);
    this._page.ops.push('Q');
    return this;
  }

  /**
   * Pipe PDF bytes to a writable stream when finalized.
   * @param {import('node:stream').Writable} dest
   */
  pipe(dest) {
    this._pipes.push(dest);
    return dest;
  }

  /**
   * @returns {Promise<Buffer>}
   */
  async toBuffer() {
    const buf = this._build();
    await this._flushPipes(buf);
    return buf;
  }

  /**
   * @param {string} path
   */
  async save(path) {
    const buf = await this.toBuffer();
    await writeFile(path, buf);
    return path;
  }

  /**
   * End the document (for stream usage).
   */
  async end() {
    const buf = await this.toBuffer();
    return buf;
  }

  // --- internals ---

  _applyFillStyle() {
    this._page.ops.push(`${rgbOps(this._fillColor)} rg`);
  }

  _applyStrokeStyle() {
    this._page.ops.push(`${pdfNumber(this._lineWidth)} w`);
    this._page.ops.push(`${rgbOps(this._strokeColor)} RG`);
  }

  /**
   * @param {string} name
   */
  _ensureFont(name) {
    if (this._fonts.has(name)) return;
    const font = resolveFont(name);
    const id = this._writer.reserve();
    const resourceName = `F${this._fonts.size + 1}`;
    this._writer.set(
      id,
      `<<\n/Type /Font\n/Subtype /Type1\n/BaseFont /${font.pdfName}\n/Encoding /WinAnsiEncoding\n>>`,
    );
    this._fonts.set(name, { id, pdfName: font.pdfName, resourceName });
  }

  /**
   * @param {string | Buffer} source
   */
  _registerImage(source) {
    const cacheKey = Buffer.isBuffer(source)
      ? `buf:${source.length}:${source[0]}:${source[10]}:${source[100] ?? 0}`
      : `path:${source}`;

    if (this._images.has(cacheKey)) return cacheKey;

    const img = loadImage(source);
    this._imageCounter += 1;
    const resourceName = `Im${this._imageCounter}`;
    const id = this._writer.reserve();

    let smaskId;
    if (img.smask) {
      smaskId = this._writer.addStream(
        {
          Type: '/XObject',
          Subtype: '/Image',
          Width: img.width,
          Height: img.height,
          ColorSpace: '/DeviceGray',
          BitsPerComponent: 8,
          Filter: '/FlateDecode',
        },
        img.smask,
      );
    }

    const dict = {
      Type: '/XObject',
      Subtype: '/Image',
      Width: img.width,
      Height: img.height,
      ColorSpace: `/${img.colorSpace}`,
      BitsPerComponent: img.bitsPerComponent,
    };
    if (img.filter) dict.Filter = `/${img.filter}`;
    if (smaskId) dict.SMask = `${smaskId} 0 R`;

    // Use addStream via set after building manually — writer.addStream allocates new id
    const entries = Object.entries(dict)
      .map(([k, v]) => `/${k} ${v}`)
      .join('\n');
    const data = img.data;
    const header = `<<\n${entries}\n/Length ${data.length}\n>>\nstream\n`;
    this._writer.set(
      id,
      Buffer.concat([
        Buffer.from(header, 'utf8'),
        data,
        Buffer.from('\nendstream', 'utf8'),
      ]),
    );

    this._images.set(cacheKey, {
      id,
      width: img.width,
      height: img.height,
      resourceName,
      smaskId,
    });
    return cacheKey;
  }

  _build() {
    if (this._finalized) {
      throw new Error('Document already finalized');
    }
    if (!this._pages.length) {
      this.addPage();
    }

    // Ensure default font exists even if no text was drawn
    this._ensureFont(this._fontName);

    const pageIds = [];
    for (const page of this._pages) {
      const contentId = this._writer.addStream({}, page.ops.join('\n') + '\n');

      const fontEntries = [...this._fonts.values()]
        .map((f) => `/${f.resourceName} ${f.id} 0 R`)
        .join(' ');

      const imageEntries = [...page.imageNames]
        .map((name) => {
          const meta = [...this._images.values()].find((i) => i.resourceName === name);
          return meta ? `/${name} ${meta.id} 0 R` : '';
        })
        .filter(Boolean)
        .join(' ');

      let resources = `<<\n/Font << ${fontEntries} >>`;
      if (imageEntries) {
        resources += `\n/XObject << ${imageEntries} >>`;
      }
      resources += `\n>>`;

      const pageId = this._writer.add(
        `<<\n/Type /Page\n/Parent __PAGES__ 0 R\n/MediaBox [0 0 ${pdfNumber(page.width)} ${pdfNumber(page.height)}]\n/Contents ${contentId} 0 R\n/Resources ${resources}\n>>`,
      );
      pageIds.push(pageId);
    }

    const pagesId = this._writer.reserve();
    const kids = pageIds.map((id) => `${id} 0 R`).join(' ');
    this._writer.set(
      pagesId,
      `<<\n/Type /Pages\n/Kids [${kids}]\n/Count ${pageIds.length}\n>>`,
    );

    // Patch Parent refs
    for (const pageId of pageIds) {
      const body = this._writer.objects[pageId].toString('utf8');
      this._writer.set(pageId, body.replace('__PAGES__', String(pagesId)));
    }

    const catalogId = this._writer.add(
      `<<\n/Type /Catalog\n/Pages ${pagesId} 0 R\n>>`,
    );

    this._finalized = true;
    return this._writer.build({ catalogId, info: this.info });
  }

  /**
   * @param {Buffer} buf
   */
  async _flushPipes(buf) {
    for (const dest of this._pipes) {
      await writeToStream(dest, buf);
    }
  }
}

/**
 * @param {import('node:stream').Writable} dest
 * @param {Buffer} buf
 */
function writeToStream(dest, buf) {
  return new Promise((resolve, reject) => {
    if (dest.destroyed) {
      resolve();
      return;
    }
    dest.write(buf, (err) => {
      if (err) {
        reject(err);
        return;
      }
      dest.end(() => resolve());
    });
  });
}
