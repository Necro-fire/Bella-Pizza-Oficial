/**
 * Receipt printing for a generic thermal printer installed with the Windows
 * "Generic / Text Only" driver.
 *
 * That driver only receives text: it drops graphics, borders and font sizes, and snaps
 * each character to a fixed grid of 10 characters and 6 lines per inch. So the receipt
 * is plain text, drawn on exactly that grid: a monospace font whose characters are
 * 0.1in wide (Courier New at 16px = 9.6px = 0.1in) and lines 1/6in tall (16px).
 * Each character then lands on its own column and the printer prints the lines as is.
 */

/**
 * Characters per line. The store's printer fits 48 per line on its 58mm roll (measured
 * with a test strip). One less is used so a full line never triggers the printer's
 * automatic line wrap, which on some models adds a blank line after it.
 */
export const RECEIPT_COLUMNS = 47;

/** Width of the text on screen: one column = 0.1in (9.6 CSS px). */
export const RECEIPT_SCREEN_WIDTH = `${RECEIPT_COLUMNS / 10}in`;

const RECEIPT_CSS = `
  @page { margin: 0; }
  * { margin: 0; padding: 0; }
  html, body { background: #fff; color: #000; }
  pre {
    font-family: 'Courier New', Courier, monospace;
    font-size: 16px;
    line-height: 16px;
    letter-spacing: 0;
    white-space: pre;
  }
`;

/** Converts text to the plain ASCII the printer can print (no accents or symbols). */
export const toPrintable = (text: string | number | undefined | null): string =>
  String(text ?? '')
    .replace(/[\u00a0\u202f\t]/g, ' ') // non-breaking spaces from currency formatting
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u00ba\u00b0]/g, 'o')
    .replace(/\u00aa/g, 'a')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\u0020-\u007e\n]/g, '');

/** Breaks text into lines of at most `width` characters, preferring to break at spaces. */
export const wrap = (text: string, width: number): string[] => {
  const lines: string[] = [];
  for (const paragraph of toPrintable(text).split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ').filter(Boolean)) {
      let rest = word;
      while (rest.length > 0) {
        const sep = line ? ' ' : '';
        if (line.length + sep.length + rest.length <= width) {
          line += sep + rest;
          rest = '';
        } else if (line) {
          lines.push(line);
          line = '';
        } else {
          // A single word longer than the line: cut it.
          lines.push(rest.slice(0, width));
          rest = rest.slice(width);
        }
      }
    }
    lines.push(line);
  }
  return lines;
};

/** Builds the lines of a receipt, each at most RECEIPT_COLUMNS characters wide. */
export class ReceiptText {
  private lines: string[] = [];
  constructor(readonly width = RECEIPT_COLUMNS) {}

  /** Text aligned left, wrapped; continuation lines are indented by `indent`. */
  text(text: string, indent = 0): this {
    const pad = ' '.repeat(indent);
    wrap(text, this.width - indent).forEach(l => this.lines.push(pad + l));
    return this;
  }

  /** Centered text, wrapped. */
  center(text: string): this {
    wrap(text, this.width).forEach(l => {
      const left = Math.floor((this.width - l.length) / 2);
      this.lines.push(' '.repeat(left) + l);
    });
    return this;
  }

  /**
   * Text on the left and a value on the right of the same line, e.g. an item and its
   * price. A long left text wraps, keeping the value on its first line.
   */
  columns(left: string, right: string, indent = 0): this {
    const value = toPrintable(right);
    const leftWidth = Math.max(this.width - value.length - 1, 8);
    const [first, ...rest] = wrap(left, leftWidth);
    const gap = Math.max(this.width - first.length - value.length, 1);
    this.lines.push(first + ' '.repeat(gap) + value);
    rest.forEach(l => this.text(l, indent));
    return this;
  }

  /** A full-width separator line; never repeats right after another one. */
  separator(char = '-'): this {
    const sep = char.repeat(this.width).slice(0, this.width);
    if (this.lines[this.lines.length - 1] !== sep) this.lines.push(sep);
    return this;
  }

  blank(): this {
    this.lines.push('');
    return this;
  }

  toString(): string {
    return this.lines.join('\n');
  }
}

/** Escapes text before it goes into the receipt HTML. The print window shares the app origin. */
export const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** Full HTML document used both to print and to preview the receipt. */
export const buildReceiptDocument = (receipt: string): string =>
  `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${RECEIPT_CSS}</style></head>` +
  `<body><pre>${escapeHtml(receipt)}</pre></body></html>`;
