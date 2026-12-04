import { Button } from '@components/button/Button';
import { SettingsEntry } from '@components/settings-entry/SettingsEntry';
import { useToast } from '@components/toast/ToastProvider';
import { LEGAL_LINKS, isPublicHttpsUrl } from '@core/legalLinks';
import { openExternalUrl } from '@shared/helpers/openExternalUrl';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import { GetSupportPage } from '../get-support-page/GetSupportPage';
import { version } from '../../../../package.json';
import appIcon from '../../../../src-tauri/icons/128x128.png';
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
        <div className="about-page__identity">
          <img className="about-page__icon" src={appIcon} alt="" />
          <SettingsEntry
            title="Clutter"
            description={`Version ${version}`}
            trailing={onCheckForUpdates && (
              <Button variant="outline-fill" size="medium" onClick={onCheckForUpdates}>Check for updates</Button>
            )}
          />
        </div>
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
      <GetSupportPage />
      <p className="about-page__copyright">© 2026 Vigram Sivakumar</p>
    </>
  );
}
