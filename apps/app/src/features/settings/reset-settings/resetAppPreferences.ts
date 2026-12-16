import {
  DEFAULT_TABLE_HEADER_ROW, DEFAULT_TABLE_HEADER_COLUMN,
  writeTableHeaderRow, writeTableHeaderColumn,
} from '@shared/preferences/tableHeaderPreference';
import { DEFAULT_TASK_LOCATION, writeDefaultTaskLocation } from '@shared/preferences/defaultTaskLocationPreference';
import { resetThemePreference } from '@design-system/useTheme';
import { resetWeekStart } from '@shared/time/weekStart';
import { resetHeaderSeparator } from '@app/layouts/page/headerSeparator';
import { clearLegacyAppSettings } from '@shared/preferences/legacyAppSettings';
import { DEFAULT_APPLY_TEMPLATE_COVER, writeApplyTemplateCover } from '@shared/preferences/applyTemplateCoverPreference';
import { DEFAULT_APPLY_TEMPLATE_ICON, writeApplyTemplateIcon } from '@shared/preferences/applyTemplateIconPreference';
import { DEFAULT_FOLDER_ITEM_LIMIT_CHOICE, writeFolderItemLimitChoice } from '@shared/preferences/folderItemLimitPreference';
import { DEFAULT_GROUP_TASKS_BY_DUE_DATE, writeGroupTasksByDueDate } from '@shared/preferences/groupTasksByDueDatePreference';
import { DEFAULT_SHOW_ASSETS_IN_FOLDERS, writeShowAssetsInFolders } from '@shared/preferences/showAssetsInFoldersPreference';
import { DEFAULT_SHOW_DAILY_NOTE_EMOJI, writeShowDailyNoteEmoji } from '@shared/preferences/showDailyNoteEmojiPreference';
import {
  DEFAULT_SHOW_REFERENCES_AUTOMATICALLY,
  writeShowReferencesAutomatically,
} from '@shared/preferences/showReferencesAutomaticallyPreference';
import {
  DEFAULT_SHOW_TEMPLATE_SUGGESTIONS,
  writeShowTemplateSuggestions,
} from '@shared/preferences/showTemplateSuggestionsPreference';
import { DEFAULT_MARKDOWN_ITALIC_FONT, writeMarkdownItalicFont } from '@shared/preferences/markdownItalicFontPreference';
import { DEFAULT_PRESERVE_BULLET_STYLE, writePreserveBulletStyle } from '@shared/preferences/preserveBulletStylePreference';
import { DEFAULT_SHOW_TAG_EMOJIS, writeShowTagEmojis } from '@shared/preferences/showTagEmojisPreference';
import { DEFAULT_TASK_ITEM_LIMIT_CHOICE, writeTaskItemLimitChoice } from '@shared/preferences/taskItemLimitPreference';
import { DEFAULT_DATE_FORMAT_CHOICE, writeDateFormatChoice } from '@shared/time/dateFormatPreference';
import { resetStartupBehavior } from '../startup-setting/startupPreference';

/**
 * Every app-wide preference Settings offers, back to its default. These are the settings that live on this device
 * (`localStorage`) and apply to every Space; each one goes through its own module, so the saved value is removed (a
 * missing value IS the default) and whatever is showing it is told, with nothing here knowing a key or a storage
 * format. Space-specific settings are not here — they live in each Space and are reset by `resetSettingsToDefaults`.
 *
 * Deliberately NOT reset — they are interface layout or remembered picks, not settings: the sidebar width, a
 * collection's view, properties and sort (saved in each Space), and the last emoji skin tone, cover source and
 * gradient. `resetSettings.storageKeys.test.ts` fails if a storage key is added without being put on one side.
 *
 * Adding a setting means adding its reset here: a setting this does not reset survives "Reset settings to defaults".
 */
export function resetAppPreferences(): void {
  // Appearance
  resetThemePreference();
  // Startup
  resetStartupBehavior();
  // Calendar and dates
  resetWeekStart();
  writeDateFormatChoice(DEFAULT_DATE_FORMAT_CHOICE);
  writeDefaultTaskLocation(DEFAULT_TASK_LOCATION);
  // Sidebar lists
  writeFolderItemLimitChoice(DEFAULT_FOLDER_ITEM_LIMIT_CHOICE);
  writeShowAssetsInFolders(DEFAULT_SHOW_ASSETS_IN_FOLDERS);
  writeTaskItemLimitChoice(DEFAULT_TASK_ITEM_LIMIT_CHOICE);
  writeGroupTasksByDueDate(DEFAULT_GROUP_TASKS_BY_DUE_DATE);
  writeShowTagEmojis(DEFAULT_SHOW_TAG_EMOJIS);
  writeShowDailyNoteEmoji(DEFAULT_SHOW_DAILY_NOTE_EMOJI);
  // Templates
  writeApplyTemplateIcon(DEFAULT_APPLY_TEMPLATE_ICON);
  writeApplyTemplateCover(DEFAULT_APPLY_TEMPLATE_COVER);
  // Notes
  writeShowReferencesAutomatically(DEFAULT_SHOW_REFERENCES_AUTOMATICALLY);
  writeShowTemplateSuggestions(DEFAULT_SHOW_TEMPLATE_SUGGESTIONS);
  resetHeaderSeparator();
  // Editor
  writeMarkdownItalicFont(DEFAULT_MARKDOWN_ITALIC_FONT);
  writePreserveBulletStyle(DEFAULT_PRESERVE_BULLET_STYLE);
  writeTableHeaderRow(DEFAULT_TABLE_HEADER_ROW);
  writeTableHeaderColumn(DEFAULT_TABLE_HEADER_COLUMN);
  // The old app-wide settings, including retired sidebar startup preferences.
  clearLegacyAppSettings();
}
