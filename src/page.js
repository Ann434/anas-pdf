/**
 * Per-page content stream accumulator.
 * Used internally by PDFDocument.
 */
export class PageState {
  /**
   * @param {number} width
   * @param {number} height
   */
  constructor(width, height) {
    this.width = width;
    this.height = height;
    /** @type {string[]} */
    this.ops = [];
    /** @type {Set<string>} */
    this.imageNames = new Set();
  }

  /**
   * @param {string} op
   */
  push(op) {
    this.ops.push(op);
  }

  /**
   * @returns {string}
   */
  toContent() {
    return this.ops.join('\n') + '\n';
  }
}
