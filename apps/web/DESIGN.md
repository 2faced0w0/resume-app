# Design: Mavericks Resume Management

## One family, three views

| View | Where | Job | Character |
| --- | --- | --- | --- |
| Candidate ("Rise & Shine") | signed-out and candidate routes | read, agree, set a password | airy: soft indigo-to-violet ground, open rings echoing the round figure in the logo, one large frosted card, a step bar |
| Staff sign-in | `/staff/sign-in` | get in | the candidate layout, restrained: no rings, tighter card |
| Coordinator ("Workbench") | `/staff` | scan and invite | dense: glass top bar, solid table, status chips, invitation panel beside the list |
| Training Manager ("Control room") | `/staff/admin/*` | administer | deep indigo side rail, a visible column grid, large ruled heading, add forms as one row |

The view follows the address (`src/ui/view.ts`) and is set as `data-view` on the shell. Views differ by layout, density and accent use. Light and dark are a separate choice.

## Tokens

All colour, type, space, radius, blur, elevation and motion values are in `src/styles/tokens.css`. Other files use the variables.

- Brand blue `#392AD2`, near-black `#020202`, white. Dark accent `#9286FF` on a ground around `#0D0C22`.
- Type: Manrope (variable), self-hosted from `@fontsource-variable/manrope`.
- Radius: 6 (controls), 10 (panels, tables), 22 (candidate card).
- Motion: CSS only, `transform` and `opacity`, 140 and 240 ms. No animation library.

## Themes

`public/theme-init.js` sets `data-theme` on `<html>` before the page draws; it is a file, so a strict Content Security Policy needs no inline exception. `src/theme/theme.tsx` follows the system setting until the person uses the toggle, then remembers the choice in `localStorage` under `mavericks-theme`. With storage unavailable the choice lasts until the page is reloaded.

The logo and the Clerk widget colours follow the theme. The logo files shipped are display-sized copies; the full-size originals are in `brand-source/` and are not shipped.

## Surfaces

- At most two blurred layers on a screen. Table rows are never blurred.
- Legal text, tables, inputs and messages sit on solid surfaces.
- Glass turns solid without `backdrop-filter` and under `prefers-reduced-transparency`.
- `prefers-reduced-motion` removes movement. `forced-colors` keeps borders and current-item marks.
- Colour never carries meaning alone: status chips differ by shape and text.

## Focus

The coordinator header stays in place only from 64rem wide and 32rem tall, and scroll padding keeps focus out from under it. "Skip to content" moves focus without changing the address, because invitation and reset links keep their token after "#". A confirmed action returns focus to its button, or to the surrounding list when the button has gone.

## Narrow screens

Below 40rem each table row becomes a block with its column names beside the values. Tables keep explicit ARIA roles so that this does not remove their structure.
