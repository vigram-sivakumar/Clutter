/**
 * The locale every date label is formatted in. It is the system's own — what `Intl.DateTimeFormat` resolves
 * when given none — read at the moment of formatting, never cached and never a hard-coded region, so a change
 * of the system's language or region shows up without any stored override.
 *
 * A test can pin it with `setSystemLocaleOverride`, or pass `locale` straight to a formatter.
 */
export function getSystemLocale(): string {
  return new Intl.DateTimeFormat().resolvedOptions().locale;
}
