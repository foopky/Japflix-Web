import type { MessageKey, Translate } from "./i18n";

/** Tones the backend accepts. The value is sent as-is; only the label changes. */
export const SENTENCE_STYLES: { value: string; labelKey: MessageKey }[] = [
  { value: "Formal", labelKey: "styleFormal" },
  { value: "Casual", labelKey: "styleCasual" },
  { value: "Friendly", labelKey: "styleFriendly" },
];

/** Label for a stored style; anything else, like "natural", is shown as-is. */
export function sentenceStyleLabel(value: string, t: Translate): string {
  const style = SENTENCE_STYLES.find((s) => s.value === value);
  return style ? t(style.labelKey) : value;
}
