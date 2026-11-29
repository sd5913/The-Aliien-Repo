type Target = "zh-CN" | "en" | "ko";

// Detect locally: same-language polls never need a translation network request.
// Do not restrict the detector to our three UI languages: uploads can be any language.
export async function isAlreadyInLanguage(texts: string[], target: Target): Promise<boolean> {
  const meaningful = texts.filter(text => /\p{L}/u.test(text));
  if (!meaningful.length) return true;
  const script = target === "zh-CN" ? /\p{Script=Han}/u
    : target === "ko" ? /\p{Script=Hangul}/u : /\p{Script=Latin}/u;
  // A single matching title must not hide foreign-language descriptions/options.
  if (meaningful.some(text => [...text].some(char => /\p{L}/u.test(char) && !script.test(char)))) return false;
  const { eld } = await import("eld/extrasmall");
  const language = target === "zh-CN" ? "zh" : target;
  const combined = eld.detect(meaningful.join("\n"));
  if (combined.language !== language) return false;
  // Short Chinese polls can score below ELD's reliability threshold. With only
  // Han letters and a Chinese result, accept it unless a field confidently
  // identifies another language (e.g. Japanese written only in kanji).
  if (target !== "zh-CN" && !combined.isReliable()) return false;
  return meaningful.every(text => {
    const result = eld.detect(text);
    if (result.isReliable()) return result.language === language;
    if (target === "zh-CN") return true;
    // Short labels may be indeterminate on their own; use the reliable poll
    // context only when their script agrees. Longer uncertain text is translated.
    return result.language === language || (!result.language && (text.match(/\p{L}/gu)?.length ?? 0) <= 16);
  });
}
