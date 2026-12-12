import { useId, useState } from 'react';
import { useSharedSettingsDialogState } from './SettingsDialogState';
import './Settings.css';
import {
  DEFAULT_SETTINGS_PAGE,
  SettingsSidebar,
  isSpacePageId,
  spacePageId,
  type FixedSettingsPageId,
  type SettingsPageId,
  type SettingsSpace,
} from './settings-sidebar/SettingsSidebar';
import { RoundIconButton } from '@components/button/RoundIconButton';
import { SpacePage } from './space-page/SpacePage';
import { SettingsPage } from './settings-page/SettingsPage';
import {
  PreferredTemplates,
  type TemplatesSource,
} from './preferred-templates/PreferredTemplates';
import { SettingsGroup } from './settings-group/SettingsGroup';
import {
  DefaultNoteLocationSetting,
  type NoteLocationSource,
} from './default-note-location-setting/DefaultNoteLocationSetting';
import type { SpaceSettingsSource } from './space-settings/SpaceSettingsSource';
import { isAllowMovingAssetsSettingEnabled } from '@core/featureFlags';
import { AllowMovingAssetsSetting } from './allow-moving-assets-setting/AllowMovingAssetsSetting';
import { TagDisplayStyleSetting } from './tag-display-style-setting/TagDisplayStyleSetting';
import { ShowTagEmojisSetting } from './show-tag-emojis-setting/ShowTagEmojisSetting';
import { AutoDeleteUnusedTagsSetting } from './auto-delete-unused-tags-setting/AutoDeleteUnusedTagsSetting';
import { AutoDeleteArchivedSetting } from './auto-delete-archived-setting/AutoDeleteArchivedSetting';
import { AutoRecoverMisplacedContentSetting } from './assets-setting/AutoRecoverMisplacedContentSetting';
import { ShowAssetsInFoldersSetting } from './assets-setting/ShowAssetsInFoldersSetting';
import { CoverPositionSetting } from './cover-position-setting/CoverPositionSetting';
import { FolderItemsSetting } from './folder-items-setting/FolderItemsSetting';
import { StartupSetting } from './startup-setting/StartupSetting';
import { LaunchAtLoginSetting } from './launch-at-login-setting/LaunchAtLoginSetting';
import { DateFormatSetting } from './date-format-setting/DateFormatSetting';
import { WeekStartSetting } from './week-start-setting/WeekStartSetting';
import { ThemeSetting } from './theme-setting/ThemeSetting';
import { DefaultTaskLocationSetting } from './tasks-setting/DefaultTaskLocationSetting';
import { TaskItemsSetting } from './tasks-setting/TaskItemsSetting';
import { GroupTasksByDueDateSetting } from './tasks-setting/GroupTasksByDueDateSetting';
import { ApplyTemplateIconSetting } from './templates-setting/ApplyTemplateIconSetting';
import { ApplyTemplateCoverSetting } from './templates-setting/ApplyTemplateCoverSetting';
import { ShowDailyNoteEmojiSetting } from './daily-notes-setting/ShowDailyNoteEmojiSetting';
import { ShowReferencesAutomaticallySetting } from './references-setting/ShowReferencesAutomaticallySetting';
import { ShowTemplateSuggestionsSetting } from './templates-setting/ShowTemplateSuggestionsSetting';
import { HeaderSeparatorSetting } from './header-separator-setting/HeaderSeparatorSetting';
import { HeaderSeparatorStyleSetting } from './header-separator-style-setting/HeaderSeparatorStyleSetting';
import { MarkdownItalicFontSetting } from './markdown-setting/MarkdownItalicFontSetting';
import { PreserveBulletStyleSetting } from './markdown-setting/PreserveBulletStyleSetting';
import { EnableEmojiListsSetting } from './markdown-setting/EnableEmojiListsSetting';
import { TableHeaderSettings } from './markdown-setting/TableHeaderSettings';
import { ResetSettings } from './reset-settings/ResetSettings';
import { SupportPage } from './support-page/SupportPage';
import { AboutPage } from './about-page/AboutPage';
import type { ResetSettingsOutcome } from './reset-settings/resetSettingsToDefaults';

const PAGE_TITLES: Record<FixedSettingsPageId, string> = {
  preferences: 'Preferences',
  notes: 'Notes',
  'daily-notes': 'Daily notes',
  tasks: 'Tasks',
  tags: 'Tags',
  assets: 'Assets',
  templates: 'Templates',
  layout: 'Layout',
  markdown: 'Markdown',
  support: 'Support Clutter',
  about: 'About',
};

interface SettingsProps {
  /** The open Space's templates, for the pickers on the settings pages. */
  templates?: TemplatesSource;
  /** The open Space's folders and default note location, for the Default note location setting. */
  noteLocation?: NoteLocationSource;
  /** The open Space's own settings (cover position, automatic archive cleanup): saved in the Space, so each Space has its own. */
  spaceSettings?: SpaceSettingsSource;
  /** The open Space's avatar and name for the sidebar header. */
  space?: SettingsSpace;
  /** Closes the dialog the settings are shown in, for a setting that navigates away (e.g. opening a template). */
  onClose?: () => void;
  /**
   * Resets every setting to its default, in every Space (`resetSettingsToDefaults`). Without it, the Reset section
   * resets the app-wide preferences only.
   */
  onResetSettings?: () => Promise<ResetSettingsOutcome>;
}

export function Settings({ templates, noteLocation, spaceSettings, space, onClose, onResetSettings }: SettingsProps = {}) {
  const panelId = useId();
  const shared = useSharedSettingsDialogState();
  const [localPageId, setLocalPageId] = useState<SettingsPageId>(DEFAULT_SETTINGS_PAGE);
  const pageId = shared?.pageId ?? localPageId;
  const setPageId = shared?.setPageId ?? setLocalPageId;

  const selectedSpace = isSpacePageId(pageId)
    ? space?.spaces?.find((item) => spacePageId(item.path) === pageId)
    : undefined;

  return (
    <div className="settings">
      <SettingsSidebar selectedId={pageId} onSelect={setPageId} space={space} panelId={panelId} />
      <SettingsPage
        key={pageId}
        id={panelId}
        role="tabpanel"
        aria-label={isSpacePageId(pageId) ? selectedSpace?.name ?? 'Space setting' : PAGE_TITLES[pageId]}
        className={pageId === 'support' ? 'settings-page--support' : undefined}
        title={isSpacePageId(pageId) ? 'Space setting' : PAGE_TITLES[pageId]}
        description={pageId === 'support' ? 'Clutter is free to use. Your contribution helps fund its continued development and future improvements.' : undefined}
      >
        {isSpacePageId(pageId) && selectedSpace && (
          <SpacePage
            key={selectedSpace.path}
            name={selectedSpace.name}
            path={selectedSpace.path}
            // Every Space can be renamed from here: the open one through its Application, another one directly.
            onRename={
              selectedSpace.active
                ? space?.onRenameActiveSpace
                : space?.onRenameInactiveSpace && ((newName) => space.onRenameInactiveSpace!(selectedSpace.path, newName))
            }
            busy={space?.busy}
            avatar={selectedSpace.pageAvatar ?? selectedSpace.avatar}
            hasAvatar={selectedSpace.hasAvatar}
            missing={selectedSpace.missing}
            onChangeLocation={
              selectedSpace.missing && space?.onChangeMissingSpaceLocation
                ? () => space.onChangeMissingSpaceLocation!(selectedSpace.path)
                : undefined
            }
            // Every Space's avatar can be changed from here, like its name: the open one through its Application,
            // another one directly in its own profile.
            onChangeAvatar={
              selectedSpace.active
                ? space?.onChangeActiveSpaceAvatar
                : space?.onChangeInactiveSpaceAvatar && ((avatar) => space.onChangeInactiveSpaceAvatar!(selectedSpace.path, avatar))
            }
            onRemove={
              space?.onRemoveSpace &&
              (() => {
                // The page being removed goes away with it.
                setPageId(DEFAULT_SETTINGS_PAGE);
                space.onRemoveSpace?.(selectedSpace.path);
              })
            }
          />
        )}
        {pageId === 'preferences' && (
          <>
            <SettingsGroup title="Appearance">
              <ThemeSetting />
              <CoverPositionSetting source={spaceSettings} />
            </SettingsGroup>
            <SettingsGroup title="Startup">
              <LaunchAtLoginSetting />
              <StartupSetting />
            </SettingsGroup>
            <SettingsGroup title="Calendar">
              <WeekStartSetting />
              <DateFormatSetting />
            </SettingsGroup>
            <SettingsGroup title="Data & storage">
              <AutoDeleteArchivedSetting source={spaceSettings} />
            </SettingsGroup>
            <ResetSettings
              onReset={onResetSettings}
              busy={space?.busy}
            />
          </>
        )}
        {pageId === 'notes' && (
          <>
            <SettingsGroup title="Sidebar appearance">
              <DefaultNoteLocationSetting source={noteLocation} />
              <FolderItemsSetting />
            </SettingsGroup>
            <PreferredTemplates
              context="notes"
              templates={templates}
              onCloseSettings={onClose}
            />
          </>
        )}
        {pageId === 'tasks' && (
          <>
            <SettingsGroup title="Task creation">
              <DefaultTaskLocationSetting />
            </SettingsGroup>
            <SettingsGroup title="Sidebar appearance">
              <GroupTasksByDueDateSetting />
              <TaskItemsSetting />
            </SettingsGroup>
          </>
        )}
        {pageId === 'tags' && (
          <>
            <SettingsGroup title="Tag display">
              <ShowTagEmojisSetting />
              <TagDisplayStyleSetting source={spaceSettings} />
            </SettingsGroup>
            <SettingsGroup>
              <AutoDeleteUnusedTagsSetting source={spaceSettings} />
            </SettingsGroup>
          </>
        )}
        {pageId === 'assets' && (
          <>
            <SettingsGroup>
              <ShowAssetsInFoldersSetting />
              {/* Hidden for now (core/featureFlags.ts): the setting only, not what it controls. */}
              {isAllowMovingAssetsSettingEnabled() && <AllowMovingAssetsSetting source={spaceSettings} />}
            </SettingsGroup>
            <SettingsGroup title="Automatic recovery">
              <AutoRecoverMisplacedContentSetting source={spaceSettings} kind="asset" />
              <AutoRecoverMisplacedContentSetting source={spaceSettings} kind="note" />
            </SettingsGroup>
          </>
        )}
        {pageId === 'templates' && (
          <SettingsGroup title="Template suggestions">
            <ApplyTemplateIconSetting />
            <ApplyTemplateCoverSetting />
          </SettingsGroup>
        )}
        {pageId === 'layout' && (
          <>
            <SettingsGroup>
              <HeaderSeparatorSetting />
              <HeaderSeparatorStyleSetting />
            </SettingsGroup>
            <SettingsGroup>
              <ShowReferencesAutomaticallySetting />
              <ShowTemplateSuggestionsSetting />
            </SettingsGroup>
          </>
        )}
        {pageId === 'markdown' && (
          <>
            <SettingsGroup title="Markdown">
              <MarkdownItalicFontSetting />
              <PreserveBulletStyleSetting />
              <EnableEmojiListsSetting />
            </SettingsGroup>
            <SettingsGroup title="Table">
              <TableHeaderSettings />
            </SettingsGroup>
          </>
        )}
        {pageId === 'support' && <SupportPage />}
        {pageId === 'about' && <AboutPage />}
        {pageId === 'daily-notes' && (
          <>
            <SettingsGroup title="Sidebar appearance">
              <ShowDailyNoteEmojiSetting />
            </SettingsGroup>
            <PreferredTemplates
              context="dailyNotes"
              templates={templates}
              onCloseSettings={onClose}
            />
          </>
        )}
      </SettingsPage>
      {onClose && (
        <RoundIconButton
          className="settings__close"
          icon="dismiss"
          aria-label="Close settings"
          onClick={onClose}
        />
      )}
    </div>
  );
}
