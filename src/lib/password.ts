import type { MessageKey, Translate } from "./i18n";

/**
 * Password policy, shared by signup and the settings password change so the two
 * cannot drift apart — a weaker rule on either one makes the stronger rule
 * pointless.
 *
 * These checks run in the browser and are a UX affordance, not enforcement.
 * Anything that actually matters has to be re-checked server-side; see
 * BACKEND-CHANGES.md.
 */

export const PASSWORD_MIN_LENGTH = 8;

/**
 * BCrypt ($2a$, which the backend uses) silently ignores everything past 72
 * bytes. Rejecting longer input beats letting someone believe in a passphrase
 * that is really only its first 72 bytes.
 */
export const PASSWORD_MAX_BYTES = 72;

export interface PasswordRule {
  id: string;
  labelKey: MessageKey;
  test: (value: string) => boolean;
}

export const PASSWORD_RULES: PasswordRule[] = [
  {
    id: "length",
    labelKey: "passwordLength",
    test: (value) => value.length >= PASSWORD_MIN_LENGTH,
  },
  {
    id: "lowercase",
    labelKey: "passwordLowercase",
    test: (value) => /[a-z]/.test(value),
  },
  {
    id: "uppercase",
    labelKey: "passwordUppercase",
    test: (value) => /[A-Z]/.test(value),
  },
  {
    id: "number",
    labelKey: "passwordNumber",
    test: (value) => /[0-9]/.test(value),
  },
  {
    id: "symbol",
    labelKey: "passwordSymbol",
    test: (value) => /[^A-Za-z0-9]/.test(value),
  },
];

/** Byte length, since the BCrypt limit counts bytes and not UTF-16 units. */
function byteLength(value: string): number {
  return new TextEncoder().encode(value).length;
}

export function passwordRuleLabel(rule: PasswordRule, t: Translate): string {
  return t(rule.labelKey, { min: PASSWORD_MIN_LENGTH });
}

/**
 * Returns the first reason `value` is unacceptable, or `null` if it passes.
 * Used for the message shown on submit; the live checklist reads
 * `PASSWORD_RULES` directly.
 */
export function getPasswordError(
  value: string,
  t: Translate,
): string | null {
  const unmet = PASSWORD_RULES.filter((rule) => !rule.test(value));
  if (unmet.length > 0) {
    return t("passwordUnmet", {
      rules: unmet.map((rule) => passwordRuleLabel(rule, t)).join(", "),
    });
  }
  if (byteLength(value) > PASSWORD_MAX_BYTES) {
    return t("passwordTooLong", { max: PASSWORD_MAX_BYTES });
  }
  return null;
}
