/** 2x3 affine matrix [a b c d e f] mapping (x,y) -> (a*x + c*y + e, b*x + d*y + f). SVG convention. */
export type Matrix = [number, number, number, number, number, number];

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export function multiply(m1: Matrix, m2: Matrix): Matrix {
  const [a1, b1, c1, d1, e1, f1] = m1;
  const [a2, b2, c2, d2, e2, f2] = m2;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1,
  ];
}

export function apply(m: Matrix, x: number, y: number): { x: number; y: number } {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

const NUM = /-?\d*\.?\d+(?:e-?\d+)?/gi;

function nums(s: string): number[] {
  // Drop non-finite values (e.g. "1e999" -> Infinity) so a malformed transform
  // cannot push Infinity/NaN into the matrix and then into every coordinate.
  return (s.match(NUM) ?? []).map(Number).filter((n) => Number.isFinite(n));
}

/**
 * Parse an SVG `transform` attribute into a single matrix. Unknown or malformed functions are
 * skipped (not executed, not thrown): this is presentation geometry, never code.
 */
export function parseTransform(value: string | undefined): Matrix {
  if (!value) return IDENTITY;
  let result: Matrix = IDENTITY;
  const fnRe = /([a-zA-Z]+)\s*\(([^)]*)\)/g;
  let m: RegExpExecArray | null;
  while ((m = fnRe.exec(value)) !== null) {
    const name = m[1].toLowerCase();
    const args = nums(m[2]);
    let fnMatrix: Matrix | null = null;
    switch (name) {
      case "translate":
        fnMatrix = [1, 0, 0, 1, args[0] ?? 0, args[1] ?? 0];
        break;
      case "scale": {
        const sx = args[0] ?? 1;
        const sy = args.length > 1 ? args[1] : sx;
        fnMatrix = [sx, 0, 0, sy, 0, 0];
        break;
      }
      case "rotate": {
        const deg = args[0] ?? 0;
        const rad = (deg * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const cx = args[1] ?? 0;
        const cy = args[2] ?? 0;
        if (cx !== 0 || cy !== 0) {
          fnMatrix = multiply(multiply([1, 0, 0, 1, cx, cy], [cos, sin, -sin, cos, 0, 0]), [
            1,
            0,
            0,
            1,
            -cx,
            -cy,
          ]);
        } else {
          fnMatrix = [cos, sin, -sin, cos, 0, 0];
        }
        break;
      }
      case "matrix":
        if (args.length >= 6) {
          fnMatrix = [args[0], args[1], args[2], args[3], args[4], args[5]];
        }
        break;
      case "skewx": {
        const rad = ((args[0] ?? 0) * Math.PI) / 180;
        fnMatrix = [1, 0, Math.tan(rad), 1, 0, 0];
        break;
      }
      case "skewy": {
        const rad = ((args[0] ?? 0) * Math.PI) / 180;
        fnMatrix = [1, Math.tan(rad), 0, 1, 0, 0];
        break;
      }
      default:
        fnMatrix = null;
    }
    if (fnMatrix) {
      result = multiply(result, fnMatrix);
    }
  }
  return result;
}
