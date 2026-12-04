import { Button } from '@components/button/Button';
import { SettingsEntry } from '@components/settings-entry/SettingsEntry';
import { useToast } from '@components/toast/ToastProvider';
import { LEGAL_LINKS, isPublicHttpsUrl } from '@core/legalLinks';
import { openExternalUrl } from '@shared/helpers/openExternalUrl';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import { GetSupportPage } from '../get-support-page/GetSupportPage';
import { version } from '../../../../package.json';
import ClutterLogo from '../../../../src-tauri/icons/Clutter.icon/Assets/White fill.svg?react';
import './AboutPage.css';

const legalDocuments = [
  { title: 'Software license', url: LEGAL_LINKS.softwareLicense },
  { title: 'Privacy policy', url: LEGAL_LINKS.privacyPolicy },
  { title: 'Third-party licenses', url: LEGAL_LINKS.thirdPartyLicenses },
] as const;

interface AboutPageProps {
  /** The shell's existing Sparkle check action; absent outside direct-distribution builds. */
  onCheckForUpdates?: () => void;
}

export function AboutPage({ onCheckForUpdates }: AboutPageProps) {
  const toast = useToast();

  async function open(url: string) {
    try {
      await openExternalUrl(url);
    } catch (error) {
      toast.fail('Couldn’t open the link', error);
    }
  }

  return (
    <>
      <SettingsGroup className="settings-group--bare">
        <SettingsEntry
          leading={
            <span className="about-page__icon" aria-hidden="true">
              <ClutterLogo viewBox="102 256 820 448" focusable="false" />
            </span>
          }
          title="Clutter"
          description={`Version ${version}`}
          trailing={onCheckForUpdates && (
            <Button variant="outline-fill" size="medium" onClick={onCheckForUpdates}>Check for updates</Button>
          )}
        />
      </SettingsGroup>
      <SettingsGroup title="Legal" className="settings-group--bare">
        <div className="about-page__links">
          {legalDocuments.map(({ title, url }) => isPublicHttpsUrl(url) && (
            <a
              key={title}
              href={url}
              onClick={(event) => {
                event.preventDefault();
                void open(url);
              }}
            >
              {title}
            </a>
          ))}
        </div>
      </SettingsGroup>
      <hr className="about-page__divider" />
      <GetSupportPage />
    </>
  );
}
