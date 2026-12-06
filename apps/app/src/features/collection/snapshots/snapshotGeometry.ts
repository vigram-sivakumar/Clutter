/** Shared preview layout, independent of the native output resolution.
 * Keep the actual editor styles; narrower layout permits natural reflow. */
export const SNAPSHOT_GEOMETRY = {
  layoutWidth: 420,
  rasterWidth: 720,
  rasterMaxHeight: 900,
} as const;

/** Capture natural body height up to the approved 4:5 portrait bounds.
 * Reject geometry which does not match the shared preview layout. */
export function snapshotCaptureHeight(
  width: number,
  height: number
): number | null {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    Math.abs(width - SNAPSHOT_GEOMETRY.layoutWidth) > 0.5 ||
    height <= 0
  )
    return null;
  const cap = Math.floor(
    (width * SNAPSHOT_GEOMETRY.rasterMaxHeight) / SNAPSHOT_GEOMETRY.rasterWidth
  );
  return Math.min(Math.ceil(height), cap);
}
