import React from 'react';
import { useContext } from 'react';
import { AppThumbnail } from './AppThumbnail.jsx';
import { IdentityImageContext } from './IdentityImageContext';
/** Only custom image identities subscribe to the resolver, not ordinary
 * system icons. The outer AppIcon slot and its consumer classes stay intact. */
export function IconImage({ reference, size, radius, fallback }) {
  const resolve = useContext(IdentityImageContext);
  const src = resolve(reference);
  return src !== null ? (
    <AppThumbnail
      src={src}
      pending={src === undefined}
      size={size}
      radius={radius}
      fallback={fallback}
    />
  ) : (
    <>{fallback}</>
  );
}
