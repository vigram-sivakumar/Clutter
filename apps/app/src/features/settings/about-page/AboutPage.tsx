import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@components/button/Button';
import { Dialog } from '@components/dialog/Dialog';
import { SettingsEntry } from '@components/settings-entry/SettingsEntry';
import { useToast } from '@components/toast/ToastProvider';
import { LEGAL_LINKS, isPublicHttpsUrl } from '@core/legalLinks';
import { openExternalUrl } from '@shared/helpers/openExternalUrl';
import { SettingsGroup } from '../settings-group/SettingsGroup';
import './AboutPage.css';

const LICENCES = {
  software: {
    title: 'Software Licence',
    load: () => import('../../../../../../LICENSE?raw'),
  },
  thirdParty: {
    title: 'Third-party Licences',
    load: () => import('./thirdPartyNotices'),
  },
} as const;

type LicenceKind = keyof typeof LICENCES;

function LicenceReader({ kind, onClose }: { kind: LicenceKind; onClose: () => void }) {
  const { title, load } = LICENCES[kind];
  const headingId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [text, setText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    closeRef.current?.focus();
    let active = true;
    void load().then(({ default: content }) => {
      if (active) setText(content);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [load]);

  return (
    <section className="licence-reader" role="dialog" aria-labelledby={headingId} aria-modal="true">
      <h2 id={headingId} className="licence-reader__title">{title}</h2>
      {failed ? (
        <p role="alert">Couldn’t load the licence. Close this dialog and try again.</p>
      ) : text === null ? (
        <p role="status">Loading licence…</p>
      ) : (
        <textarea
          className="licence-reader__text"
          aria-label={title + ' text'}
          readOnly
          spellCheck={false}
          value={text}
        />
      )}
      <div className="licence-reader__actions">
        <Button ref={closeRef} variant="outline-fill" size="medium" onClick={onClose}>Close</Button>
      </div>
    </section>
  );
}

export function AboutPage() {
  const toast = useToast();
  const [selected, setSelected] = useState<LicenceKind | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = () => setSelected(null);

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
            title="Privacy Policy"
            description="How Clutter handles your information."
            trailing={<Button variant="outline-fill" size="medium" onClick={() => void openPrivacyPolicy()}>View policy</Button>}
          />
        )}
        <SettingsEntry
          title="Software Licence"
          description="Clutter is free to use and proprietary."
          trailing={
            <Button variant="outline-fill" size="medium" aria-label="View software licence" onClick={(event) => {
              triggerRef.current = event.currentTarget;
              setSelected('software');
            }}>View</Button>
          }
        />
        <SettingsEntry
          title="Third-party Licences"
          description="Licences and acknowledgements for the components Clutter uses."
          trailing={
            <Button variant="outline-fill" size="medium" aria-label="View third-party licences" onClick={(event) => {
              triggerRef.current = event.currentTarget;
              setSelected('thirdParty');
            }}>View</Button>
          }
        />
      </SettingsGroup>
      <p className="about-page__copyright">© 2026 Vigram Sivakumar</p>
      <Dialog open={selected !== null} onClose={close} returnFocusRef={triggerRef} size="large" className="licence-dialog">
        {selected && <LicenceReader key={selected} kind={selected} onClose={close} />}
      </Dialog>
    </>
  );
}
