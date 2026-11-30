---
name: Waxline
description: Calm counter tool for a car wash, tuned for one-handed use on a phone.
colors:
  primary: "#1d4ed8"
  on-primary: "#ffffff"
  primary-container: "#dbe4ff"
  on-primary-container: "#0b1f5c"
  secondary-container: "#e6e9f0"
  on-secondary-container: "#1c2230"
  error: "#b42318"
  error-container: "#fee4e2"
  on-error-container: "#55100b"
  surface: "#f6f7f9"
  on-surface: "#161a22"
  on-surface-variant: "#4f5866"
  surface-container-lowest: "#ffffff"
  surface-container-low: "#eef0f4"
  surface-container: "#e6e9ef"
  surface-container-high: "#dde1e9"
  outline: "#6b7383"
  outline-variant: "#d5d9e2"
  primary-hover: "#1747b5"
  focus-ring: "#1353d8"
typography:
  body:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  title:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 500
  headline:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 500
    lineHeight: "2.5rem"
    letterSpacing: "-0.01em"
  label:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    letterSpacing: "0.01em"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  full: "9999px"
spacing:
  sm: "0.5rem"
  md: "1rem"
  lg: "1.25rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    padding: "0 1.25rem"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.surface-container-lowest}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.full}"
    padding: "0 1.25rem"
    height: "44px"
  button-text:
    textColor: "{colors.primary}"
    typography: "{typography.label}"
    padding: "0 0.75rem"
    height: "44px"
  input-field:
    backgroundColor: "{colors.surface-container-lowest}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.sm}"
    padding: "0 0.75rem"
    height: "44px"
  home-row:
    textColor: "{colors.on-surface}"
    typography: "{typography.title}"
    padding: "0 0.75rem"
    height: "56px"
  stat-tile:
    backgroundColor: "{colors.surface-container-lowest}"
    rounded: "{rounded.md}"
    padding: "0.75rem"
  banner:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
    rounded: "{rounded.sm}"
    padding: "0.75rem 1rem"
  queue-row-waiting:
    backgroundColor: "{colors.primary-container}"
    textColor: "{colors.on-primary-container}"
    rounded: "{rounded.sm}"
  queue-row-refused:
    backgroundColor: "{colors.error-container}"
    textColor: "{colors.on-error-container}"
    rounded: "{rounded.sm}"
---

# Design System: Waxline

## Overview

**Creative North Star: "The Orderly Counter"**

Waxline is used standing up, one-handed, between customers. The interface should feel like a tidy counter: every thing has a place, the eye finds today's work without searching, and nothing shouts. Surfaces are near-white and quiet; the only saturated blue is the thing a person is expected to press.

Density is moderate. Lists are divided rows, not cards, so a day of appointments reads as one continuous column. Figures are large and tabular so counts compare at a glance.

**Key Characteristics:**
- Flat by default; depth comes from tonal surface steps, not shadows.
- One filled primary action per screen; everything else is outlined or text.
- Rows divided by hairlines; no nested cards.
- Spanish copy, short sentences, plain verbs.

## Colors

Cool neutral surfaces with a single deep blue for action and red reserved for refusals.

### Primary
- **Counter Blue** (#1d4ed8): the one filled action per screen (submit, "Nueva cita", "Agregar"). Hover deepens to #1747b5 on fine pointers only.
- **Pale Counter Blue** (#dbe4ff, text #0b1f5c): the queue row while changes wait to sync.

### Secondary
- **Paper Grey** (#e6e9f0, text #1c2230): banners and offline notices.

### Tertiary
- None. The system has one accent.

### Neutral
- **Ink** (#161a22): primary text.
- **Slate** (#4f5866): labels, meta lines, muted detail.
- **White Card** (#ffffff): input and stat-tile background.
- **Mist** (#eef0f4, #e6e9ef, #dde1e9): tonal surface steps for containers and pressed states.
- **Outline** (#6b7383): input borders and the focus-adjacent edge.
- **Hairline** (#d5d9e2): row dividers.

### Error
- **Refusal Red** (#b42318, container #fee4e2, text #55100b): every error that blocks an action: a refused change, a failed request, a validation that stops a save. Alerts (`role="alert"`) use it.

### Named Rules
**The One Voice Rule.** The primary blue fills at most one control per screen. Its rarity is what makes it the place to press.

**The Blocked-Action Rule.** Red marks something that stopped: a refusal, a failure, or a validation that blocks saving. It never marks a success or a hint that does not block.

## Typography

**Display / Body Font:** Roboto Flex (with Roboto, system-ui, sans-serif)

**Character:** One humanist sans for everything. Weight carries hierarchy, not size jumps: 400 for reading, 500 for titles and labels.

### Hierarchy
- **Headline** (500, 2rem, line-height 2.5rem, -0.01em): screen titles, one per screen.
- **Title** (500, 1.0625rem): row titles, home navigation rows, customer and product names.
- **Body** (400, 1rem, line-height 1.5): detail text and copy.
- **Label** (500, 0.875rem, +0.01em): input labels, legends, button text in the secondary style.
- Figures (stat tiles) use 1.75rem, weight 500, tabular numerals so counts align.

### Named Rules
**The Tabular Figures Rule.** Any number that is compared down a column (times, counts, prices) uses tabular numerals.

## Layout

Single column on phones with a 16px side gutter, max width 28rem. From 48rem up the column widens to 44rem with 24px gutters. No horizontal scroll at 375px.

Rhythm: 0.5rem between related controls, 1rem between groups, 1.25rem before a section change. Agenda and list rows use 0.875rem vertical padding and a hairline divider.

Agenda rows use a 6.75rem time column and a detail column; actions sit under the detail. Other lists (services, products, customers, sales, pending) stack title, detail and actions in one column.

## Elevation & Depth

Flat. Surfaces are flat at rest and separated by tonal steps (surface, container-low, container, container-high). The only shadow token declared in the stylesheet (`--md-sys-elevation-1`) is not used by any component; do not add shadows to resting surfaces.

Depth on interaction is a background tint on hover (fine pointers only) and a 0.97 scale on press.

### Named Rules
**The Flat-By-Default Rule.** Nothing casts a shadow at rest. Depth is a tonal step, never a drop shadow.

## Shapes

Pills for actions (radius 9999px), softened rectangles for inputs and banners (8px), and 12px for the stat tiles. Rows and list panels are square-edged with hairline dividers, so the list reads as one surface instead of a stack of cards.

Focus is a 3px solid #1353d8 outline with a 2px offset on every control.

## Components

### Buttons
- **Shape:** full pill (9999px), 44px minimum height.
- **Primary:** Counter Blue fill, white text, 0 1.25rem padding. One per screen.
- **Hover / Focus:** hover tint only on fine pointers; focus ring 3px #1353d8.
- **Secondary:** white fill, 1px outline border, ink text. Used for every non-primary action.
- **Text (back link, sign-out):** no fill, Counter Blue text, label style, same left inset as the home rows.
- **Destructive (cancel, discard, cancel sale):** secondary style, text in the error colour. Never the primary fill.
- **Pending (`aria-disabled`):** on-surface-variant text on surface-container-high. Shown while a request is in flight.

### Inputs / Fields
- **Style:** white background, 1px outline, 8px radius, 44px height.
- **Focus:** 3px #1353d8 outline, 2px offset.
- **Error:** `aria-invalid` plus a red message below; never colour alone.
- **Font size:** 16px minimum, so iOS does not zoom on focus.

### Rows (agenda, lists, queue)
- **Style:** divided rows with a hairline bottom border, no background, no shadow.
- **Title:** title weight. **Detail:** slate, body size.
- **Queue states:** pending changes use the pale blue tint; refused changes use the error tint and say so in text.

### Stat Tiles
- **Style:** white tile, 12px radius, 1px hairline border, label on top, figure below.

### Navigation (home)
- **Style:** one divided list of full-width rows, 56px tall, title weight, chevron at the right.
- **Active / hover:** hover tint on fine pointers only; no underline.

## Do's and Don'ts

### Do:
- **Do** keep one filled primary action per screen (Counter Blue, #1d4ed8).
- **Do** keep every touch target at least 44px tall.
- **Do** show a server refusal in the queue with its text and the error tint.
- **Do** use tabular numerals for times, counts and prices.

### Don't:
- **Don't** add drop shadows to resting surfaces.
- **Don't** use cards for list items; use divided rows.
- **Don't** use red for anything except an error that blocks an action.
- **Don't** show two filled primary buttons on one screen; hide the "new" button while its form is open.
- **Don't** disable pinch zoom or set inputs below 16px.
