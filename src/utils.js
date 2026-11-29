/** @typedef {[number, number, number]} RGB */

export const PAGE_SIZES = {
  A4: [595.28, 841.89],
  Letter: [612, 792],
  Legal: [612, 1008],
  A3: [841.89, 1190.55],
  A5: [419.53, 595.28],
};

/**
 * @param {string | [number, number]} size
 * @returns {[number, number]}
 */
export function resolvePageSize(size = 'A4') {
  if (Array.isArray(size) && size.length === 2) {
    return [Number(size[0]), Number(size[1])];
  }
  const key = String(size);
  if (PAGE_SIZES[key]) return [...PAGE_SIZES[key]];
  throw new Error(`Unknown page size: ${size}. Use A4, Letter, Legal, A3, A5, or [width, height].`);
}

/**
 * @param {string | RGB | number} color
 * @returns {RGB}
 */
export function parseColor(color) {
  if (typeof color === 'number') {
    const n = Math.max(0, Math.min(1, color));
    return [n, n, n];
  }
  if (Array.isArray(color) && color.length >= 3) {
    return [
      clamp01(color[0]),
      clamp01(color[1]),
      clamp01(color[2]),
    ];
  }
  if (typeof color === 'string') {
    const hex = color.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(hex)) {
      return [
        parseInt(hex[0] + hex[0], 16) / 255,
        parseInt(hex[1] + hex[1], 16) / 255,
        parseInt(hex[2] + hex[2], 16) / 255,
      ];
    }
    if (/^[0-9a-fA-F]{6}$/.test(hex)) {
      return [
        parseInt(hex.slice(0, 2), 16) / 255,
        parseInt(hex.slice(2, 4), 16) / 255,
        parseInt(hex.slice(4, 6), 16) / 255,
      ];
    }
    const named = NAMED_COLORS[hex.toLowerCase()];
    if (named) return [...named];
  }
  throw new Error(`Invalid color: ${color}`);
}

const NAMED_COLORS = {
  black: [0, 0, 0],
  white: [1, 1, 1],
  red: [1, 0, 0],
  green: [0, 0.5, 0],
  blue: [0, 0, 1],
  gray: [0.5, 0.5, 0.5],
  grey: [0.5, 0.5, 0.5],
};

function clamp01(n) {
  const v = Number(n);
  if (Number.isNaN(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

/**
 * Escape a string for PDF literal strings `(...)`.
 * @param {string} str
 */
export function escapePdfString(str) {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

/**
 * Format a number for PDF content (trim trailing zeros).
 * @param {number} n
 */
export function pdfNumber(n) {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.round(n * 1000) / 1000;
  return String(rounded);
}

/**
 * @param {RGB} rgb
 */
export function rgbOps(rgb) {
  return `${pdfNumber(rgb[0])} ${pdfNumber(rgb[1])} ${pdfNumber(rgb[2])}`;
}
