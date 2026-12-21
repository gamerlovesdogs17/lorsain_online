# Map interaction and labelling reference

This document is the permanent reference for shared interactive SVG maps in Lorsain. It covers the Atlas maps, the Assembly roster map, the shared viewport hook and the label layout rules.

## Shared map primitives

| File                                      | Responsibility                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/maps/mapViewport.ts`             | Pure viewport math. `boundedViewport` clamps zoom to 1x to 6x by default and keeps the scaled map covering the whole viewBox. `panViewport` pans within those bounds. `zoomViewportAt` zooms while keeping the base-viewBox point under the cursor fixed on screen. `fitViewportToBounds` fits a selected region or district with padding. `clientToViewBox` and `clientDeltaToViewBox` map pointer coordinates into viewBox coordinates.                                                                          |
| `src/components/maps/useMapViewport.ts`   | Shared client state and pointer handling. Wheel zoom is anchored at the cursor; dragging with primary pointer pans; touch and mouse pointers share one pointer map; two pointers pinch-zoom around their midpoint and pan with midpoint movement; the threshold is 4px; `wasDrag()` suppresses the selection click that follows a pan or pinch. `zoomIn` and `zoomOut` use a 1.6x button factor at the view centre; `focusBounds` fits a selected shape; `resetView` returns to identity and clears gesture state. |
| `src/components/maps/MapZoomControls.tsx` | Accessible zoom group with `Zoom in`, current scale percentage (`aria-live="polite"`), `Zoom out` and `Reset map view` controls; buttons disable at the zoom limits.                                                                                                                                                                                                                                                                                                                                               |
| `src/components/RegionMapPaths.tsx`       | Renders province and district paths, selection outline, hover and focus state, keyboard activation (Enter or Space), collision-free labels and optional focused-region zoom.                                                                                                                                                                                                                                                                                                                                       |
| `src/app/assembly/AssemblyRosterMap.tsx`  | Uses the same viewport hook and label layout for the Assembly Representation map: province-level view, focus on a selected region at its bounds, interactive districts inside the focused region, and a National view reset.                                                                                                                                                                                                                                                                                       |

## Interaction rules

- **Wheel zoom:** zooms around the pointer location, clamped to 1x to 6x; the point under the cursor stays fixed in the viewBox.
- **Drag pan:** starts after 4px of travel; a drag never changes selection. `wasDrag()` is checked by every path click handler.
- **Touch:** one-finger drag pans; two-finger pinch zooms around the midpoint and allows pan; lifting to one pointer continues a drag and suppresses click selection.
- **Buttons:** plus and minus zoom around the map centre; Reset returns to the full map; focus controls fit the selected shape with padding.
- **Bounds:** the scaled map always covers the viewBox so empty space never appears inside the frame.
- **Selection outline:** selected regions and districts are highlighted by a stroke on the shape boundary; the highlight follows the selected geometry, not a rectangular overlay.
- **Keyboard:** selectable paths are focusable with `tabIndex`, expose an `aria-label` with the place name and a pressed state (`aria-pressed`), and activate on Enter or Space.
- **No raw identifiers:** player-facing labels, tooltips and `aria-label` text use place names from the geography data, not codes such as `C001`.

## Label layout

`src/lib/maps/mapLabels.ts` (`layoutMapLabels`) places labels in base-viewBox coordinates and projects them to screen space with the active viewport. It:

- places priority labels first by rank: selection before keyboard focus before hover (`priorityRank`), so a selected label stays visible when a hovered neighbor would collide with it;
- reveals hover or focus labels when they do not collide with a higher-ranked or already placed label;
- orders remaining labels largest projected area first;
- shows a label only when its projected area (`area * scale * scale`) is at least `minArea` and its estimated screen rectangle does not overlap any already placed label, priority labels included;
- keeps every rendered label non-overlapping by construction (estimated text width plus padding); when two priority labels collide, the higher-ranked label is shown and the other is suppressed;
- attaches labels to the transform group so they stay aligned during zoom and pan while drawn at constant screen font size.

The Atlas passes `minLabelArea={520}` for districts, so small districts reveal labels as the user zooms in; provinces have no area threshold. The Assembly roster map uses special small font sizes for compact regions (`FDV`, `P19`, `P20`) and shows district labels after focusing a region.

## Themes and colours

Map colours use shared tokens (`--lr-*`) and inline party colours. The Economy layer uses `src/lib/maps/economyColor.ts`, a single owner for the diverging scale from orange/yellow (index 92 or lower) through neutral near 100 to teal/green (index 106 or higher) and for the legend gradient. No data renders in a muted surface token. Legend and selected-stat cards state the index meaning, estimate status and source. All map overlays have accessible text equivalents in the selected-place card so meaning is not carried by colour alone.

## Verification hooks

- `src/lib/maps/mapViewport.test.ts` covers wheel factor, anchored zoom, pan bounds, fit and client-to-viewBox conversion.
- `src/lib/maps/mapLabels.test.ts` covers priority reveal and rank priority, zoom-dependent density, collision avoidance and font sizes.
- `src/lib/maps/economyColor.test.ts` covers the shared scale endpoints and legend gradient.
- `src/lib/countries/ter/districtEconomy.test.ts` covers direct vs estimate vs unavailable states, multi-region blending, reconciliation and totals.
- Browser checks on `/atlas` and `/country/ter/map` verified zoom, drag-without-select, selected highlight, label overlaps (0 at 100% and 256%), Economy colouring and legend, and selected district stats; `/assembly` roster map was checked for region focus, district labels at 450%, keyboard selection and National view reset.
