const JSON_LD_ESCAPE_MAP: Record<string, string> = {
  '<': '\\u003c',
  '>': '\\u003e',
  '&': '\\u0026',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
};

const JSON_LD_ESCAPE_RE = /[<>&\u2028\u2029]/g;

/**
 * Serializes a value to JSON suitable for embedding inside a
 * `<script type="application/ld+json">` tag without allowing HTML breakout.
 */
export function serializeJsonLd(data: unknown): string {
  const serialized = JSON.stringify(data);
  if (serialized === undefined) {
    return '';
  }
  return serialized.replace(JSON_LD_ESCAPE_RE, (ch) => JSON_LD_ESCAPE_MAP[ch]);
}
