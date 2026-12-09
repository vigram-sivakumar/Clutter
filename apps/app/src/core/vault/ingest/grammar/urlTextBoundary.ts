/**
 * Mirrors `@lezer/markdown`'s own (unexported, so not importable)
 * `autolinkURLEnd` trailing-punctuation trim, applied here for the same
 * reason `Autolink` applies it to its own `https://`-prefixed matches: a
 * URL at the end of a sentence (`Visit google.com.`) must not swallow
 * the closing period, and a domain inside parentheses (`(see google.com)`)
 * must not swallow the closing paren.
 */
export function trimTrailingPunctuation(text: string, from: number, endIn: number): number {
  let end = endIn;
  for (;;) {
    const last = text[end - 1];
    if (last === undefined) {
      break;
    }
    if (/[?!.,:*_~]/.test(last)) {
      end--;
    } else if (last === ')' && countChar(text, from, end, ')') > countChar(text, from, end, '(')) {
      end--;
    } else {
      break;
    }
  }
  return end;
}

function countChar(text: string, from: number, to: number, ch: string): number {
  let count = 0;
  for (let i = from; i < to; i++) {
    if (text[i] === ch) {
      count++;
    }
  }
  return count;
}
