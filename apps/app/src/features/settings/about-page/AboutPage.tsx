import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@components/button/Button';
import { RoundIconButton } from '@components/button/RoundIconButton';
import { Dialog } from '@components/dialog/Dialog';
import { SettingsEntry } from '@components/settings-entry/SettingsEntry';
import { useToast } from '@components/toast/ToastProvider';
import { LEGAL_LINKS, isPublicHttpsUrl } from '@core/legalLinks';
import { AppIcon } from '@shared/icon';
import { openExternalUrl } from '@shared/helpers/openExternalUrl';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import softwareLicense from '../../../../../../LICENSE?raw';
import '@components/confirmation/Confirmation.css';
import './AboutPage.css';

function LicenseReader({ onClose }: { onClose: () => void }) {
  const headingId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  return (
    <section className="confirmation license-reader" role="dialog" aria-labelledby={headingId} aria-modal="true">
      <div className="license-reader__header">
        <div id={headingId} className="confirmation__header">Software license</div>
        <RoundIconButton ref={closeRef} icon="dismiss" aria-label="Close" onClick={onClose} />
      </div>
      <textarea
        className="confirmation__body license-reader__text"
        aria-label="Software license text"
        readOnly
        spellCheck={false}
        value={softwareLicense}
      />
    </section>
  );
}

export function AboutPage() {
  const toast = useToast();
  const [licenseOpen, setLicenseOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = () => setLicenseOpen(false);

  async function openPrivacyPolicy() {
    if (!isPublicHttpsUrl(LEGAL_LINKS.privacyPolicy)) return;
    try {
      await openExternalUrl(LEGAL_LINKS.privacyPolicy);
    } catch (error) {
      toast.fail('Couldn’t open the link', error);
    }
  }

  return (
    <>
      <SettingsGroup>
        {isPublicHttpsUrl(LEGAL_LINKS.privacyPolicy) && (
          <SettingsEntry
            title="Privacy policy"
            description="How Clutter handles your information"
            trailing={
              <Button variant="ghost" size="medium" isIconOnly aria-label="View privacy policy" onClick={() => void openPrivacyPolicy()}>
                <AppIcon icon="arrowUpRight" />
              </Button>
            }
          />
        )}
        <SettingsEntry
          title="Software license"
          description="Free for personal and business use"
          trailing={
            <Button ref={triggerRef} variant="ghost" size="medium" isIconOnly aria-label="View software license" onClick={() => setLicenseOpen(true)}>
              <AppIcon icon="chevronRight" />
            </Button>
          }
        />
      </SettingsGroup>
      <p className="about-page__copyright">© 2026 Vigram Sivakumar</p>
      <Dialog open={licenseOpen} onClose={close} returnFocusRef={triggerRef} size="large" className="license-dialog">
        {licenseOpen && <LicenseReader onClose={close} />}
      </Dialog>
    </>
  );
}
