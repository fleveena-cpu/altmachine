/** Minimal G-code tokenizer shared by the parser and checker (C-06). Pure, no I/O. */

/** One address word, e.g. `X10.5` -> { letter: "X", value: 10.5 }. */
export interface GWord {
  letter: string;
  value: number;
}

/** One non-empty G-code line after comments are stripped. */
export interface GLine {
  /** 1-based line number in the original text. */
  line: number;
  words: GWord[];
}

export interface TokenizeError {
  line: number;
  message: string;
}

const WORD_RE = /([A-Za-z])\s*(-?\d*\.?\d+)/g;

/**
 * Maximum accepted G-code length, in UTF-16 code units (~8 MB). Editor input is re-tokenised on
 * every keystroke, so an unbounded paste could freeze the UI thread; reject past this instead.
 */
export const MAX_GCODE_LENGTH = 8 * 1024 * 1024;

/** Strip `;...` and `(...)` comments from a single line. */
function stripComments(raw: string): string {
  let out = raw.replace(/\([^)]*\)/g, " ");
  const semi = out.indexOf(";");
  if (semi >= 0) out = out.slice(0, semi);
  return out;
}

/** Split G-code text into address-word lines, reporting words that look malformed. */
export function tokenize(text: string): { lines: GLine[]; errors: TokenizeError[] } {
  const lines: GLine[] = [];
  const errors: TokenizeError[] = [];

  if (text.length > MAX_GCODE_LENGTH) {
    return {
      lines: [],
      errors: [{ line: 1, message: `G-code exceeds the ${MAX_GCODE_LENGTH} character limit` }],
    };
  }

  const rawLines = text.split(/\r?\n/);

  for (let i = 0; i < rawLines.length; i++) {
    const lineNo = i + 1;
    const content = stripComments(rawLines[i]);
    if (content.trim() === "") continue;

    const words: GWord[] = [];
    let m: RegExpExecArray | null;
    WORD_RE.lastIndex = 0;
    while ((m = WORD_RE.exec(content)) !== null) {
      const value = Number(m[2]);
      if (!Number.isFinite(value)) {
        errors.push({ line: lineNo, message: `Invalid number in "${m[0]}"` });
        continue;
      }
      words.push({ letter: m[1].toUpperCase(), value });
    }

    // Any non-whitespace left over that did not form a word is a malformed token.
    if (content.replace(/[A-Za-z]\s*-?\d*\.?\d+/g, "").trim() !== "") {
      errors.push({ line: lineNo, message: `Unrecognised token on line ${lineNo}` });
    }

    if (words.length > 0) lines.push({ line: lineNo, words });
  }

  return { lines, errors };
}

/** Return the value of the first word with `letter` on a line, or undefined. */
export function word(line: GLine, letter: string): number | undefined {
  return line.words.find((w) => w.letter === letter)?.value;
}

/** True if the line issues the given G/M code (e.g. hasCode(line, "G", 0) for G0). */
export function hasCode(line: GLine, letter: "G" | "M", code: number): boolean {
  return line.words.some((w) => w.letter === letter && w.value === code);
}
