# MiaOfficeManager Style Guide

![MiaOfficeManager horizontal logo](branding/logo/lockup/miaofficemanager-lockup-horizontal-light.svg)

**Your office, in view.**

MiaOfficeManager is a desktop office for a small team of AI coworkers. Talk to Mia, watch the departments work on your computer, and step in when she needs a decision.

## Logo

The roofline forms an M. The two side pods frame a blue glass office for Mia. Use the horizontal **MiaOfficeManager** wordmark in the title bar and document headers, the stacked lockup in square formats, and the standalone mark in compact spots such as avatars. Use the graphite tile for desktop icons and favicons.

| | Light surfaces | Dark surfaces |
|---|---|---|
| Horizontal | [SVG](branding/logo/lockup/miaofficemanager-lockup-horizontal-light.svg) | [SVG](branding/logo/lockup/miaofficemanager-lockup-horizontal-dark.svg) |
| Stacked | [SVG](branding/logo/lockup/miaofficemanager-lockup-stacked-light.svg) | [SVG](branding/logo/lockup/miaofficemanager-lockup-stacked-dark.svg) |
| Standalone mark | [SVG](branding/logo/mark/mark-light.svg) | [SVG](branding/logo/mark/mark-dark.svg) |

Use the SVG masters for crisp scaling and the supplied PNGs where raster artwork is required. Give the artwork at least one eighth of its width in clear space. Use a minimum 16 px canvas for the standalone mark and 150 px total width for the horizontal lockup. The pane uses `#2965EC` on light backgrounds and `#9BB6F5` on dark backgrounds.

## Light and dark

| Role | Light | Dark |
|---|---|---|
| App background | `#FAFAF8` | `#0B0C0E` |
| Studio floor | `#F0F0ED` | `#111215` |
| Cards and dialogs | `#FFFFFF` | `#141518` |
| Inset surfaces | `#F7F7F5` | `#18191E` |
| Primary ink | `#1A1A1A` | `#ECECEE` |
| Secondary ink | `#3F3F42` | `#C8C8CC` |
| Captions and hints | `#62656B` | `#9A9DA5` |
| Input boundaries | `#878A8E` | `#777B86` |

| Signal | Light | Dark | Use |
|---|---|---|---|
| Blue | `#2965EC` | `#9BB6F5` | Mia's glass office, work in progress and handoffs |
| Red | `#DC2626` | `#EF4444` | Owner decisions and errors requiring action |
| Green | `#1B7A32` | `#4ECB71` | Completed or connected |
| Slate | `#5E6A78` | `#C5CDD6` | Thinking and questions |
| Amber | `#B7791F` | `#E9C46A` | Proposals and warnings |

Use ink for primary controls, selection and focus. Use accent text tokens on their corresponding soft fills, and put a word next to each status indicator. Keep department tints on the office floor and related labels. The rails, cards and navigation use neutral surfaces. Use the supplied input boundary and focus tokens for interactive controls.

## Type and voice

- **Sora** for headings, labels and body copy. Use 600 for headings and 400–500 for text. The desktop body defaults to 13 px with an 18 px line height.
- **IBM Plex Mono** for aligned counts, timestamps and technical metadata.
- **JetBrains Mono** for terminals.
- Lead with the action or outcome. Let Mia be dry in an empty state. Keep decisions, errors and control labels direct.

## Assets and implementation

- [Illustrated guide (PDF)](branding/brand-guide.pdf) and [browser edition](branding/brand-guide.html).
- [Logo exports](branding/logo/), [desktop icons](branding/app-icon/) and [web icons](branding/web/).
- [CSS tokens](branding/colors/colors.css), [JSON tokens](branding/colors/colors.json), [Adobe swatches](branding/colors/miaofficemanager.ase) and [palette sheet](branding/colors/palette.png).
- [App theme tokens](src/renderer/src/design/tokens.css) and [full design system](branding/DESIGN.md).

The renderer and installer assets ship from this repository. Run `python3 branding/source/build.py` after changing the mark or palette. The generator reads the app's theme tokens and updates the shared exports and installer icons. See the [branding README](branding/README.md) for dependencies.

