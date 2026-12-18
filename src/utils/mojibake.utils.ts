const CP1252_HIGH_BYTES: Record<number, number> = {
  0x20ac: 0x80,
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85,
  0x2020: 0x86,
  0x2021: 0x87,
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95,
  0x2013: 0x96,
  0x2014: 0x97,
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
};

const MOJIBAKE_PATTERN = /(?:ðŸ|â‰|âœ|âš|â­|â€|âŒ|âž|ï¸|Ã.|Â[^\w\s])/;
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

function tryDecodeSegment(segment: string): string {
  const bytes = new Uint8Array(segment.length);
  for (let i = 0; i < segment.length; i++) {
    const code = segment.charCodeAt(i);
    if (code <= 0xff) {
      bytes[i] = code;
    } else if (CP1252_HIGH_BYTES[code] !== undefined) {
      bytes[i] = CP1252_HIGH_BYTES[code];
    } else {
      return segment;
    }
  }
  try {
    return utf8Decoder.decode(bytes);
  } catch {
    return segment;
  }
}

/**
 * Memulihkan teks yang mengalami double-encoded UTF-8 mojibake (Windows-1252 -> UTF-8)
 * tanpa mengubah isi data asli maupun string UTF-8 yang sudah benar.
 */
export function repairUtf8Mojibake(input?: string | null): string {
  if (!input) return '';
  const current = input.replace(/\u00E2\u00AD[\u0090\uFFFD]? */g, '⭐ ');
  if (!MOJIBAKE_PATTERN.test(current)) return current;

  const decodedWhole = tryDecodeSegment(current);
  if (decodedWhole !== current && !MOJIBAKE_PATTERN.test(decodedWhole)) {
    return decodedWhole;
  }

  return current.replace(/[^\u0020-\u007E]+/g, (chunk) => {
    const trimmedRight = chunk.replace(/ +$/, '');
    const trailing = chunk.slice(trimmedRight.length);
    const fixed = tryDecodeSegment(trimmedRight);
    return fixed !== trimmedRight ? fixed + trailing : chunk;
  });
}
