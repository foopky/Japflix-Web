/**
 * The language a folder's meanings are written in — i.e. the language its owner
 * speaks, not the language being studied (that one is `WordFolder.language`).
 * Stored as an ISO 639-1 code so folders from different users can be matched;
 * only the display name is ever shown in the UI.
 */
export interface MeaningLanguage {
  code: string;
  name: string;
}

// Order is deliberate: it drives every dropdown, so the most common choices
// come first rather than being sorted alphabetically.
export const MEANING_LANGUAGE_CODES = [
  "en",
  "zh",
  "ko",
  "ja",
  "es",
  "fr",
  "de",
  "it",
  "pt",
  "ru",
  "vi",
  "th",
  "id",
  "hi",
  "ar",
  "ms",
  "tr",
  "pl",
  "nl",
  "sv",
  "ro",
];

export const DEFAULT_MEANING_LANGUAGE = "en";



/**
 * Reduces anything the browser or an older record may hand us ("ko-KR", "EN")
 * to a bare lowercase code. Returns "" for a missing value so callers can tell
 * "not set" apart from a real code.
 */
export function normalizeMeaningLanguage(
  value: string | null | undefined,
): string {
  if (!value) return "";
  return value.trim().toLowerCase().split(/[-_]/)[0];
}

/**
 * "ko" -> "Korean", written in the display language. Unknown codes are shown
 * as-is rather than hidden; a missing value gives "".
 */
export function meaningLanguageName(
  value: string | null | undefined,
  locale: string,
): string {
  const code = normalizeMeaningLanguage(value);
  if (!code) return "";
  try {
    const names = new Intl.DisplayNames([locale], {
      type: "language",
      fallback: "none",
    });
    return names.of(code) ?? code.toUpperCase();
  } catch {
    // not a well-formed language code
    return code.toUpperCase();
  }
}

/** Every meaning language, for the create-folder picker. */
export function meaningLanguageOptions(locale: string): MeaningLanguage[] {
  return MEANING_LANGUAGE_CODES.map((code) => ({
    code,
    name: meaningLanguageName(code, locale),
  }));
}

/**
 * Best guess at the language the user writes meanings in, used to preselect the
 * dropdown: the display language, or for English — which is also what people
 * get when we don't have theirs — whatever the browser prefers.
 */
export function detectMeaningLanguage(locale: string): string {
  const display = normalizeMeaningLanguage(locale);
  if (display !== "en" && MEANING_LANGUAGE_CODES.includes(display)) {
    return display;
  }
  if (typeof navigator === "undefined") return DEFAULT_MEANING_LANGUAGE;
  for (const tag of navigator.languages ?? [navigator.language]) {
    const code = normalizeMeaningLanguage(tag);
    if (MEANING_LANGUAGE_CODES.includes(code)) return code;
  }
  return DEFAULT_MEANING_LANGUAGE;
}

/**
 * " · Korean" for tacking onto a folder name. Empty when the folder has no code
 * yet, so folders created before this field existed just show their name.
 */
export function meaningLanguageSuffix(
  value: string | null | undefined,
  locale: string,
  separator = " · ",
): string {
  const name = meaningLanguageName(value, locale);
  return name ? `${separator}${name}` : "";
}



/** Filter predicate for the meaning-language dropdowns. "" means "all". */
export function matchesMeaningLanguage(
  value: string | null | undefined,
  filter: string,
): boolean {
  if (!filter) return true;
  return normalizeMeaningLanguage(value) === normalizeMeaningLanguage(filter);
}

/**
 * The distinct meaning languages present in a set of folders, for building a
 * filter dropdown. Follows MEANING_LANGUAGE_CODES order so the filters and the
 * create-folder picker read the same way; folders with no code are left out.
 */
export function meaningLanguagesIn(
  items: { meaningLanguage?: string | null }[],
  locale: string,
): MeaningLanguage[] {
  const codes = new Set<string>();
  for (const item of items) {
    const code = normalizeMeaningLanguage(item.meaningLanguage);
    if (code) codes.add(code);
  }
  const known = MEANING_LANGUAGE_CODES.filter((code) => codes.has(code));
  // anything a folder carries that we don't list goes last, in code order
  const unknown = [...codes]
    .filter((code) => !MEANING_LANGUAGE_CODES.includes(code))
    .sort();
  return [...known, ...unknown].map((code) => ({
    code,
    name: meaningLanguageName(code, locale),
  }));
}
