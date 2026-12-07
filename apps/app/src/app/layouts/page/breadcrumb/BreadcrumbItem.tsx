import { forwardRef } from 'react';
import { AppIcon, SystemIcon } from '@shared/icon';
import { SpaceAvatar } from '@components/space-avatar/SpaceAvatar';
import { useActiveSpaceAvatar } from '@components/space-avatar/ActiveSpaceAvatarContext';
import './Breadcrumb.css';

export interface BreadcrumbItemProps {
  id?: string;
  title?: string;
  icon?: SystemIcon;
  emoji?: string;
  iconImage?: string;
  /** This crumb is the Space root — shown with the active Space's avatar instead of `icon`. */
  isSpaceRoot?: boolean;

  /** The active page is a static label unless it opens an ancestor menu. */
  isCurrentPage?: boolean;
  /** Defined only for a current-page menu trigger; shares the overlay's open state. */
  menuOpen?: boolean;
  onClick?: () => void;
}

export const BreadcrumbItem = forwardRef<
  HTMLButtonElement,
  BreadcrumbItemProps
>(function BreadcrumbItem(
  { id, title, icon, emoji, iconImage, isSpaceRoot, isCurrentPage, menuOpen, onClick },
  ref
) {
  const spaceAvatar = useActiveSpaceAvatar();
  const isMenuTrigger = menuOpen !== undefined;
  const isStaticCurrent = isCurrentPage && !isMenuTrigger;
  const className = [
    'breadcrumb-item',
    isStaticCurrent && 'breadcrumb-item--current',
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <>
      {isSpaceRoot && spaceAvatar ? (
        <SpaceAvatar {...spaceAvatar} />
      ) : (
        icon && <AppIcon icon={icon} emoji={emoji} iconImage={iconImage} />
      )}

      <span className="breadcrumb-item--title">{title}</span>
      {isMenuTrigger && <AppIcon icon="caretDown" size={12} />}
    </>
  );

  if (isStaticCurrent) {
    return (
      <span className={className} id={id} aria-current="page">
        {content}
      </span>
    );
  }

  return (
    <button
      type="button"
      ref={ref}
      className={className}
      id={id}
      onClick={onClick}
      aria-current={isCurrentPage ? 'page' : undefined}
      aria-haspopup={isMenuTrigger ? 'menu' : undefined}
      aria-expanded={menuOpen}
    >
      {content}
    </button>
  );
});
