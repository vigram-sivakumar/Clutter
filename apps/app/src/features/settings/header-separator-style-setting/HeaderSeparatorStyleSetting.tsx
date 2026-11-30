import { PageDivider } from '@app/layouts/page/PageDivider';
import {
  useHeaderSeparatorStyle,
  writeHeaderSeparatorStyle,
  type HeaderSeparatorStyle,
} from '@app/layouts/page/headerSeparator';
import { SettingsChoice } from '@components/settings-entry/SettingsChoice';
import './HeaderSeparatorStyleSetting.css';

/** The divider's variants under their user-facing names. */
const OPTIONS: { value: HeaderSeparatorStyle; label: string }[] = [
  { value: 'solid', label: 'Line' },
  { value: 'wavy', label: 'Wavy' },
  { value: 'dotted', label: 'Dotted' },
];

/** The divider itself in `style`, at preview size; hidden from assistive technology, the label already says it. */
function Preview({ style }: { style: HeaderSeparatorStyle }) {
  return (
    <span className="header-separator-style__preview" aria-hidden="true">
      <PageDivider variant={style} />
    </span>
  );
}

/** The same dropdown as the Header separator setting; the selected style's divider is drawn beside its name on the button. */
export function HeaderSeparatorStyleSetting() {
  const style = useHeaderSeparatorStyle();
  const label = OPTIONS.find((option) => option.value === style)?.label;
  return (
    <SettingsChoice
      title="Header separator style"
      description="Choose how the line between a page's header and its content looks"
      choice={style}
      options={OPTIONS}
      onChange={writeHeaderSeparatorStyle}
      selectedContent={<span className="header-separator-style__value">{label}<Preview style={style} /></span>}
    />
  );
}
