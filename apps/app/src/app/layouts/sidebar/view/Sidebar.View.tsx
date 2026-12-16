import { NavigationRows, type RowNavigationScope } from '@shared/interaction/rowNavigation';
import type { HTMLAttributes } from 'react';
import './Sidebar.View.css';

interface ViewProps {
  navigation?: React.ReactNode;
  children?: React.ReactNode;
  contentProps?: Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'className'>;
  rowNavigation?: RowNavigationScope;
}

export function View({ navigation, children, contentProps, rowNavigation }: ViewProps) {
  return (
    <div className="view">
      <div className="view--navigation">{navigation}</div>
      <div {...rowNavigation?.groupProps} {...contentProps} className="view--content" data-scroll-viewport="">
        {rowNavigation ? <NavigationRows value={rowNavigation.rowProps}>{children}</NavigationRows> : children}
      </div>
    </div>
  );
}
