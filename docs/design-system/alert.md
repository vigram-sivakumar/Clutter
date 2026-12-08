# Alert usage

Alert is a persistent contextual notice embedded in the sidebar, not a transient Toast. It opens expanded. An XS (20px) ghost icon Button with subtle interaction and the shared minus icon minimises the details. The entire collapsed card is a native expand button with only a centred title and no icon. Hover never opens the card; keyboard focus follows the toggle. Dismissal, when offered, is a separate explicit action. A title-only notice does not need a minimise control.

## Geometry

- Fill available sidebar width; 12px padding on all sides when expanded and 12px between major groups. The collapsed card has a 30px minimum height (height-lg), 12px inline padding and zero block padding. When a description is present, group it with the header using a 4px gap; the divider and actions retain their 12px separation.
- Header: 8px gap, 20px minimum height (height-xs), start-aligned 13px title and in-flow XS (20px) icon controls.
- Details: start-aligned 12px caption, 12px gap; show the 1px rounded border-subtle divider only if actions are present.
- Actions: shared Medium Buttons (28px), 6px between buttons; preserve caller-supplied emphasis, including the primary Restart now action.
- Expanded card radius is derived from radius-md (8px) plus the 12px inset, yielding 20px. Expanded header and footer Buttons use the concentric radius (8px). The collapsed card uses radius-xl (12px); its full-card expand button inherits the radius. Animate the card radius, measured title position and card height between states using the shared interaction duration and easing, except when reduced motion is requested. The collapsed title is centred; the expanded title and description remain start-aligned. Keep the title and trailing controls in the same flex row without absolute positioning or mirrored padding. Toast geometry is independent.
- Both states use surface-raised, ring-inner, ring-outer and shadow-xs. No separate CSS border, no background change on hover or expansion.

Keep the layout independent of hover and keep collapsed details hidden from keyboard navigation and assistive technology. Minimise is temporary component state, not dismissal or a saved preference.
