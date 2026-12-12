/**
 * A tiny, dependency-free XML tree parser for untrusted SVG input (C-03).
 *
 * Deliberately NOT a general-purpose XML parser: it has no notion of DTDs or entities at all, so
 * there is nothing to expand (no "billion laughs" surface) and no external entity resolution
 * (no XXE surface) by construction, rather than by configuring a flag on a bigger library.
 * `<!DOCTYPE ...>` and `<!ENTITY ...>` are rejected outright by the caller before this parser runs
 * (see `parseSvg.ts`), so this module never even sees them.
 *
 * It never evaluates, executes or interprets element/attribute text as code: everything becomes
 * plain string data in a tree.
 */

export interface XmlElement {
  tag: string;
  attrs: Record<string, string>;
  children: XmlElement[];
}

export interface XmlParseError {
  message: string;
}

const MAX_ELEMENTS = 50_000;
// Well under V8's default call-stack ceiling (~10-15k frames), so recursive consumers of the
// tree (walk, visit) can never overflow the stack on a maliciously deeply nested document.
const MAX_DEPTH = 200;

const MAX_CODE_POINT = 0x10ffff;

/** `String.fromCodePoint` throws on out-of-range input; drop invalid numeric character references instead. */
function codePointOrEmpty(value: number): string {
  if (!Number.isInteger(value) || value < 0 || value > MAX_CODE_POINT) return "";
  return String.fromCodePoint(value);
}

/** Decode the small set of XML predefined character references. No custom entities are ever looked up. */
function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => codePointOrEmpty(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => codePointOrEmpty(parseInt(dec, 10)))
    .replace(/&amp;/g, "&");
}

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([:\w.-]+)\s*=\s*"([^"]*)"|([:\w.-]+)\s*=\s*'([^']*)'/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const name = m[1] ?? m[3];
    const value = decodeEntities(m[2] ?? m[4] ?? "");
    attrs[name] = value;
  }
  return attrs;
}

/**
 * Strip comments and CDATA sections before tag scanning, without executing or resolving anything.
 * `<![CDATA[ ... ]]>` content is kept as inert text (SVG shape elements don't use it).
 */
function stripComments(input: string): string {
  return input.replace(/<!--[\s\S]*?-->/g, "");
}

/** Parse an XML/SVG string into a tree. Returns an error (never throws) for malformed input. */
export function parseXml(
  input: string,
): { ok: true; root: XmlElement } | { ok: false; error: XmlParseError } {
  const text = stripComments(input);
  const tagRe = /<\/?([:\w.-]+)((?:\s+[:\w.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  const stack: XmlElement[] = [];
  let root: XmlElement | null = null;
  let count = 0;
  let lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = tagRe.exec(text)) !== null) {
    const whole = m[0];
    const isClose = whole.startsWith("</");
    const tag = m[1];
    const attrsRaw = m[2];
    const selfClose = m[3] === "/" || /\/\s*$/.test(whole.slice(0, -1));
    lastIndex = tagRe.lastIndex;

    if (isClose) {
      const top = stack.pop();
      if (!top || top.tag !== tag) {
        return { ok: false, error: { message: `Mismatched closing tag </${tag}>` } };
      }
      continue;
    }

    count += 1;
    if (count > MAX_ELEMENTS) {
      return { ok: false, error: { message: `Too many elements (limit ${MAX_ELEMENTS})` } };
    }

    const el: XmlElement = { tag, attrs: parseAttrs(attrsRaw), children: [] };
    if (stack.length > 0) {
      stack[stack.length - 1].children.push(el);
    } else if (root === null) {
      root = el;
    } else {
      return { ok: false, error: { message: "Multiple root elements" } };
    }

    if (!selfClose) {
      if (stack.length + 1 > MAX_DEPTH) {
        return { ok: false, error: { message: `Too deeply nested (limit ${MAX_DEPTH})` } };
      }
      stack.push(el);
    }
  }

  if (stack.length > 0) {
    return { ok: false, error: { message: `Unclosed tag <${stack[stack.length - 1].tag}>` } };
  }
  if (root === null) {
    return { ok: false, error: { message: "No root element found" } };
  }
  void lastIndex;
  return { ok: true, root };
}

/** Depth-first walk over every element in the tree, including the root. */
export function* walk(el: XmlElement): Generator<XmlElement> {
  yield el;
  for (const child of el.children) {
    yield* walk(child);
  }
}
