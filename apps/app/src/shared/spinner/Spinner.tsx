import './Spinner.css';

interface SpinnerProps {
  label: string;
}

/** An indeterminate loading indicator; no estimated completion percentage. */
export function Spinner({ label }: SpinnerProps) {
  return (
    <span className="spinner" role="progressbar" aria-label={label} />
  );
}
