// Translates Arabic text to English using MyMemory free API (no key needed).
// Returns original text if: no Arabic chars, network fails, or timeout.
export async function translateToEnglish(text) {
  if (!text?.trim()) return text;
  if (!/[\u0600-\u06FF]/.test(text)) return text; // skip if no Arabic
  try {
    const res = await fetch(
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.trim())}&langpair=ar|en`,
      { signal: AbortSignal.timeout(6000) }
    );
    const data = await res.json();
    if (data.responseStatus === 200 && data.responseData?.translatedText) {
      return data.responseData.translatedText;
    }
    return text;
  } catch {
    return text;
  }
}
