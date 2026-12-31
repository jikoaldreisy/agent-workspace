/** Compare text ignoring CRLF/LF differences, which Git may introduce on Windows. */
export function sameText(a: string, b: string): boolean {
  return toLf(a) === toLf(b);
}

export function toLf(text: string): string {
  return text.replace(/\r\n/g, "\n");
}

/** Rewrite `text` with the line endings that `reference` uses. */
export function matchEol(text: string, reference: string): string {
  const lf = toLf(text);
  return reference.includes("\r\n") ? lf.replace(/\n/g, "\r\n") : lf;
}
