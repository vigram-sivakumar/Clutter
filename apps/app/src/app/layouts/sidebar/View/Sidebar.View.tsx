import type { HTMLAttributes } from 'react';
import './Sidebar.View.css';

interface ViewProps {
  navigation?: React.ReactNode;
  children?: React.ReactNode;
  contentProps?: Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'className'>;
}

export function View({ navigation, children, contentProps }: ViewProps) {
  return (
    <div className="view">
      <div className="view--navigation">{navigation}</div>
      <div {...contentProps} className="view--content" data-scroll-viewport="">{children}</div>
    </div>
  );
}
