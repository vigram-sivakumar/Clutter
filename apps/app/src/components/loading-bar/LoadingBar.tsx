import ClutterLogo from '../../../src-tauri/icons/Clutter.icon/Assets/White fill.svg?react';
import './LoadingBar.css';

interface LoadingBarProps {
  label: string;
}

/** An indeterminate loading indicator; no estimated completion percentage. */
export function LoadingBar({ label }: LoadingBarProps) {
  return (
    <div className="loading-bar" role="progressbar" aria-label={label}>
      <ClutterLogo aria-hidden="true" focusable="false" />
    </div>
  );
}
