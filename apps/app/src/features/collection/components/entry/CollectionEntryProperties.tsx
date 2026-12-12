import { forwardRef, type HTMLAttributes } from 'react';
import './CollectionEntryProperties.css';

/** Passive collection metadata/layout. Interactive children own their own
 * activation and focus via shared controls, never this container. */
export type CollectionEntryPropertiesProps = Omit<HTMLAttributes<HTMLDivElement>, 'onClick' | 'onKeyDown' | 'onKeyUp' | 'role' | 'tabIndex'>;

export const CollectionEntryProperties = forwardRef<HTMLDivElement, CollectionEntryPropertiesProps>(
  function CollectionEntryProperties({ children, className, ...props }, ref) {
    return (
      <div {...props} ref={ref} className={['collection-entry-properties', className].filter(Boolean).join(' ')}>
        {children}
      </div>
    );
  }
);
