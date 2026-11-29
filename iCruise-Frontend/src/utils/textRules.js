// Live validation rules for names and free text in admin / partner forms.
// Names: letters, 3–50 long, no "kkkk" repeats or "abcd" runs. Descriptions:
// ordinary writing and punctuation, no "!!!!" / "aaaa" padding. The server
// checks names the same way (app/utils/text_rules.py).

const LETTER = "A-Za-z\\u0600-\\u06FF";
const LETTERS_ONLY = new RegExp(`^[${LETTER}]+(?: [${LETTER}]+)*$`);
// Place names also use - ' . inside words: "Sharm El-Sheikh", "St. Petersburg"
const PLACE_NAME = new RegExp(`^[${LETTER}]+(?:[ '.-]{1,2}[${LETTER}]+)*\\.?$`);
const DESCRIPTION_CHARS = new RegExp(`^[${LETTER}0-9\\s.,!?'"()\\-:;&/%+#@*\\u2013\\u2014\\u2018\\u2019\\u201C\\u201D]*$`);

/** The same letter or digit `times` or more times in a row ("kkk", "2222"). */
export function repeatedRun(value, times = 3) {
  return new RegExp(`([${LETTER}0-9])\\1{${times - 1},}`).test(String(value || "").toLowerCase());
}

/** `length` letters or digits counting up or down: "abcd", "1234", "dcba". */
export function sequenceRun(value, length = 4) {
  const text = String(value || "").toLowerCase();
  for (let i = 0; i + length <= text.length; i++) {
    const chunk = text.slice(i, i + length);
    if (!/^[a-z0-9]+$/.test(chunk)) continue;
    let up = true, down = true;
    for (let j = 1; j < chunk.length; j++) {
      const step = chunk.charCodeAt(j) - chunk.charCodeAt(j - 1);
      if (step !== 1) up = false;
      if (step !== -1) down = false;
    }
    if (up || down) return true;
  }
  return false;
}

/**
 * Error message for a name, or "" when it's fine.
 * place: also allow - ' . inside words (port and cruise names).
 * You can type past `max` — the message says so instead of cutting the text.
 */
export function nameError(value, label, { min = 3, max = 50, place = false, required = true } = {}) {
  const text = String(value || "").trim();
  if (!text) return required ? `${label} is required.` : "";
  if (/\s{2,}/.test(text)) return `${label} can't have double spaces.`;
  if (!(place ? PLACE_NAME : LETTERS_ONLY).test(text)) {
    return place
      ? `${label} can contain letters only (spaces, - ' . allowed between words).`
      : `${label} can contain letters only (with single spaces between words).`;
  }
  if (text.length > max) return `${label} must be ${max} characters or fewer (${text.length} entered).`;
  if (text.replace(/[^A-Za-z؀-ۿ]/g, "").length < min) return `${label} must be at least ${min} letters.`;
  if (repeatedRun(text)) return `${label} can't repeat the same letter 3 or more times in a row (like “kkk”).`;
  if (sequenceRun(text)) return `${label} can't contain a sequence like “abcd”.`;
  return "";
}

/** Error message for a description / note, or "" when it's fine. */
export function descriptionError(value, label, { max = 500, min = 0, required = false } = {}) {
  const text = String(value || "").trim();
  if (!text) return required ? `${label} is required.` : "";
  if (!DESCRIPTION_CHARS.test(text)) {
    return `${label} can contain letters, numbers, spaces and common punctuation (. , ! ? ' " - ( ) : ; & / % + # @) only.`;
  }
  if (text.length > max) return `${label} must be ${max} characters or fewer (${text.length} entered).`;
  if (min && text.length < min) return `${label} must be at least ${min} characters.`;
  if (/(.)\1{3,}/u.test(text.replace(/\s/g, " "))) return `${label} can't repeat the same character 4 or more times in a row.`;
  if (/[.,!?'"\-:;&/%+#@*]{4,}/.test(text)) return `${label} has too many symbols in a row.`;
  return "";
}

// ── email ──────────────────────────────────────────────────────────────────

const EMAIL_RE = /^[A-Za-z0-9](?:[A-Za-z0-9._%+-]{0,62}[A-Za-z0-9])?@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$/;
const POPULAR_DOMAINS = [
  "gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com", "icloud.com",
  "aol.com", "zoho.com", "proton.me", "protonmail.com", "yandex.com", "gmx.com", "mail.com",
];

/** Error message for an email's format, or "" when it looks right. */
export function emailFormatError(value) {
  const text = String(value || "").trim();
  if (!text) return "Contact email is required.";
  const local = text.split("@")[0];
  if (!EMAIL_RE.test(text) || local.includes("..")) {
    return "Enter a valid email: letters, numbers and . _ - + before the @, e.g. ops@agency.com";
  }
  return "";
}

function editDistance(a, b) {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);   // swapped letters
      }
    }
  }
  return rows[a.length][b.length];
}

/** "gmial.com" → "gmail.com": a likely typo of a popular email provider, or "". */
export function suggestEmailDomain(value) {
  const domain = String(value || "").split("@")[1]?.toLowerCase().trim();
  if (!domain || POPULAR_DOMAINS.includes(domain)) return "";
  const best = POPULAR_DOMAINS
    .map((d) => [d, editDistance(domain, d)])
    .sort((x, y) => x[1] - y[1])[0];
  return best && best[1] > 0 && best[1] <= 2 ? best[0] : "";
}
