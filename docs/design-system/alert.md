# Alert usage

Alert is a persistent contextual notice embedded in the sidebar, not a transient Toast. It opens expanded. A Small ghost icon Button with subtle interaction and the shared minus icon minimises the details. The entire collapsed card is a native expand button with the existing arrowRight icon as a decorative indicator. Hover never opens the card; keyboard focus follows the toggle. Dismissal, when offered, is a separate explicit action. A title-only notice does not need a minimise control.

## Geometry

- Fill available sidebar width; 12px padding on all sides and 12px between major groups. When a description is present, group it with the header using a 4px gap; the divider and actions retain their 12px separation.
- Header: 8px gap, 24px minimum height, left-aligned 13px title and Small icon controls.
- Details: 12px caption, 12px gap; show the 1px rounded border-subtle divider only if actions are present.
- Actions: shared Medium Buttons (28px), 6px between buttons; preserve caller-supplied emphasis, including the primary Restart now action.
- Expanded card uses radius-xl (12px); collapsed card uses radius-xs (4px). Header and footer Buttons retain their shared size radii (Small 6px, Medium 8px); do not force concentric corners to zero at the 12px inset. The collapsed expand button occupies the whole card and inherits its radius. Toast geometry is independent.
- Both states use surface-raised, ring-inner, ring-outer and shadow-xs. No separate CSS border, no background change on hover or expansion.

Keep the layout independent of hover and keep collapsed details hidden from keyboard navigation and assistive technology. Minimise is temporary component state, not dismissal or a saved preference.
