# Alert usage

Alert is a persistent contextual notice embedded in the sidebar, not a transient Toast. The optional isCollapsed presentation automatically expands on hover or keyboard focus and collapses when both leave. The sidebar update notice uses it. There is no manual minimise or expand control, no arrow and no persisted collapse state. Dismissal, when offered, is a separate XS ghost Button in the header.

## Geometry

- Fill available sidebar width. The collapsed header uses height-lg (30px), 12px inline padding, no block padding and radius-xl (12px).
- Expanded title and description are centred. Use 12px outer inset, a 4px title-to-description gap and 12px separation between major groups.
- Actions use shared Medium Buttons (28px), 6px between buttons and caller-supplied emphasis, including the primary Restart now action. The divider is 1px and only appears with actions.
- Expanded radius derives from radius-md (8px) plus the 12px inset, yielding 20px. Expanded nested controls use the 8px concentric radius.
- Both states use surface-raised, ring-inner, ring-outer and shadow-xs. No separate CSS border or background change on hover.
- CSS transitions handle expansion and radius. Respect reduced motion. A collapsible notice is keyboard focusable; collapsed details are hidden from keyboard navigation. Toast geometry is independent.
