/**
 * The public legal and support addresses for Clutter.
 *
 * The privacy policy is linked from the sidebar Help menu. The support address is retained for the Mac App Store's
 * Support URL requirement; in-app contact is provided in About, accessible through the same Help menu.
 */
export interface LegalLinks {
  readonly privacyPolicy: string | null;
  readonly support: string | null;
  readonly softwareLicense: string | null;
  readonly thirdPartyLicenses: string | null;
}

export const LEGAL_LINKS: LegalLinks = {
  privacyPolicy: 'https://clutter-privacy.pages.dev/privacy/',
  support: 'https://clutter-privacy.pages.dev/contact/',
  softwareLicense: 'https://clutter-privacy.pages.dev/software-license/',
  thirdPartyLicenses: 'https://clutter-privacy.pages.dev/third-party-licenses/',
};

/** Whether `value` is a usable public address: an `https` URL with a host. Only a validated public HTTPS address is exposed in the Help menu. */
export function isPublicHttpsUrl(value: string | null | undefined): value is string {
  if (!value) {
    return false;
  }

  try {
    const url = new URL(value);

    return url.protocol === 'https:' && url.hostname.includes('.') && url.username === '' && url.password === '';
  } catch {
    return false;
  }
}
