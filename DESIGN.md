---
name: Waxline
description: A work-order form on warm paper, the counter tool for a car wash, tuned for one-handed use on a phone.
colors:
  primary: "#2446a8"
  on-primary: "#ffffff"
  primary-hover: "#1c3a8c"
  focus-ring: "#2446a8"
  primary-container: "#ece4cf"
  on-primary-container: "#1d1b17"
  secondary-container: "#efe8d6"
  on-secondary-container: "#1d1b17"
  error: "#b42318"
  error-container: "#fee4e2"
  on-error-container: "#55100b"
  surface: "#fbf8f1"
  on-surface: "#1d1b17"
  on-surface-variant: "#5a5246"
  surface-container-lowest: "#ffffff"
  surface-container-low: "#f5f0e4"
  surface-container: "#efe8d6"
  surface-container-high: "#e9e1cc"
  outline: "#857b66"
  outline-variant: "#d9d0bb"
typography:
  headline:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 500
    lineHeight: "2.5rem"
    letterSpacing: "-0.01em"
  figure:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 500
    fontFeature: "tnum"
  title:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 500
    fontFeature: "tnum"
  body:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Roboto Flex, Roboto, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    letterSpacing: "0.01em"
rounded:
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "28px"
  full: "9999px"
spacing:
  xs: "0.25rem"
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
  button-secondary-hover:
    backgroundColor: "{colors.surface-container-high}"
  button-danger:
    backgroundColor: "{colors.surface-container-lowest}"
    textColor: "{colors.error}"
    rounded: "{rounded.full}"
    height: "44px"
  text-field:
    backgroundColor: "{colors.surface-container-lowest}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.sm}"
    padding: "0 0.75rem"
    height: "44px"
  time-stub:
    textColor: "{colors.on-surface}"
    padding: "0.25rem 0"
    width: "6.75rem"
  summary-stub:
    backgroundColor: "{colors.surface-container-lowest}"
    rounded: "{rounded.sm}"
    padding: "0.75rem"
  home-row:
    textColor: "{colors.on-surface}"
    padding: "0 0.75rem"
    height: "56px"
  banner:
    backgroundColor: "{colors.secondary-container}"
    textColor: "{colors.on-secondary-container}"
    rounded: "{rounded.sm}"
    padding: "0.75rem 1rem"
---

# Design System: Waxline

## Overview

**Creative North Star: "The Work Order"**

Every customer is a numbered work order on a carbon-copy form. The screen is warm paper (#fbf8f1) with ink text (#1d1b17); the structure comes from hairline rules, bordered stubs and a dashed perforation, not from cards and shadows. The staff member should never hunt for the next order: today's rows read top to bottom, each starting with its time in a bordered box, like the number box on a printed form.

The system is calm, dense and flat. One carbon-blue filled control per screen is the only saturated thing on the page; red appears only when something is blocked. It refuses the category default of identical floating cards with a blue button on every row.

**Key Characteristics:**
- Warm paper surface, ink text, tonal paper steps instead of shadows.
- Divided rows with hairlines, not cards.
- The time is a bordered stub; the summary is a ticket stub split by a dashed perforation.
- One filled primary per screen, pill-shaped, 44px high.
- Tabular figures wherever a time, count or amount sits in a column.

## Colors

Warm paper and ink, with a single carbon-blue action and a reserved red.

### Primary
- **Carbon Blue** (#2446a8): the filled primary action, text-style actions (back link, sign out) and the focus ring. Hover deepens to Pressed Carbon (#1c3a8c). White text on it passes AA.

### Neutral
- **Warm Paper** (#fbf8f1): page background.
- **Ink** (#1d1b17): body text, headings, the time stub border.
- **Faded Ink** (#5a5246): labels, details, secondary text, the chevron.
- **White Stock** (#ffffff): inputs, buttons and the summary stub, the lightest layer on the paper.
- **Carbon Copy Tint** (#f5f0e4), **Tinted Stock** (#efe8d6), **Pressed Stock** (#e9e1cc): tonal paper steps. Tinted Stock is the notice banner fill; Pressed Stock is the secondary-button hover and the pending (aria-disabled) fill.
- **Form Rule** (#857b66): control borders and the dashed outline on a change not yet sent. At least 3:1 on paper.
- **Hairline** (#d9d0bb): row dividers, the summary stub border and its dashed perforation.
- **Paper Wash** (#ece4cf): primary container, text selection, and the queue-waiting tint on the home row.

### Error
- **Refusal Red** (#b42318): error text, destructive row actions, refused-change outline. Tint #fee4e2 with text #55100b marks a refused queue row.

### Named Rules
**The One Filled Rule.** Exactly one filled primary per screen: `button[type=submit]` or the full-width `.day-new`. Everything else is outlined, transparent or text-only.

**The Blocking Red Rule.** Red marks only what is blocked or refused: errors, destructive actions, a refused queued change. Never decoration, never a plain warning.

**The Paper Tint Rule.** State on a row is a paper or tonal tint, never a blue wash. A queued change waiting to send uses Paper Wash; a refused one uses the red tint.

## Typography

**Display Font:** Roboto Flex (with Roboto, system-ui, sans-serif)
**Body Font:** Roboto Flex (same stack)

**Character:** One family, differentiated by size and weight 500 against 400. Roboto Flex is the current face as shipped; the final typeface has not been chosen yet, so do not treat it as a decision.

### Hierarchy
- **Headline** (500, 1.75rem, line-height 2.5rem, tracking -0.01em): the `h1` of each screen.
- **Figure** (500, 1.75rem, tabular): the two numbers on the summary stub.
- **Title** (500, 1.0625rem, tabular): record titles and home rows.
- **Body** (400, 1rem, line-height 1.5): details and inputs (16px inputs prevent mobile zoom).
- **Label** (500, 0.875rem, tracking 0.01em): field labels, legends, stub captions, in Faded Ink.

### Named Rules
**The Tabular Rule.** Times, counts and amounts use tabular figures so columns align.

## Layout

A single column on a phone: `.screen` is max 28rem wide, centered, 1rem padding. From 48rem up it widens to 44rem with 1.5rem padding; the phone layout is otherwise unchanged. Forms and lists sit on a 1rem grid gap; list rows use 0.875rem vertical padding. In the agenda, each row is a two-column grid: a 6.75rem time stub, then the detail and actions, which sit under the detail rather than under the time. Day navigation puts the date on its own row and previous/next side by side at equal width. All targets are at least 44px; home rows are 56px.

## Elevation & Depth

Flat by default. Depth comes from tonal paper steps and hairlines; the only shadow token, `--md-sys-elevation-1` (`0 1px 2px rgba(27,27,31,0.12)`), is declared but no rule uses it. Press feedback is a `scale(0.97)` on `button:active`, not a shadow.

### Named Rules
**The Flat-By-Default Rule.** Surfaces carry no shadow at rest or on hover. Hover is a tonal fill change, available only on hover-capable fine pointers.

## Shapes

Two corner voices. Buttons are pills (9999px). Fields, the summary stub and the banner use the small corner (8px). The time stub is square-cornered, a plain 1px ink rectangle. Dividers are 1px hairlines; "not yet sent" is a 2px dashed outline in Form Rule, a refused change a 2px solid red outline. The summary perforation is a 1px dashed hairline.

## Components

### Buttons
- **Shape:** pill (9999px), 44px minimum height, 0 1.25rem padding, weight 500.
- **Primary:** Carbon Blue fill, white text; hover Pressed Carbon.
- **Secondary:** White Stock fill, Form Rule 1px border, ink text; hover Pressed Stock.
- **Danger:** secondary button with Refusal Red text; the last action on an appointment row.
- **Text actions:** transparent with Carbon Blue text (back link, sign out).
- **Pending:** aria-disabled buttons use Faded Ink on Pressed Stock; `disabled` drops to 60% opacity.
- **Focus:** 3px Carbon Blue outline, 2px offset.

### Inputs / Fields
- **Style:** White Stock fill, 1px Form Rule border, 8px radius, 44px high, 0 0.75rem padding. Selects share it and stay full width of the field.
- **Focus:** same 3px outline, 2px offset. Error text uses Refusal Red in `[role=alert]`.

### Time Stub (signature)
The time of each agenda row sits in a 1px ink-bordered, square box, centered, no wrap, tabular figures, in a 6.75rem column, like the number box on a work order.

### Summary Stub (signature)
Home figures sit in one White Stock box with a 1px hairline border and 8px corners, split into two cells by a 1px dashed hairline perforation. Label in Faded Ink 0.875rem; figure 1.75rem.

### Rows
- **Agenda and record rows:** divided by 1px hairlines, no card chrome; title 1.0625rem, detail in Faded Ink. Record lists add a top rule.
- **Home rows:** full-width 56px targets with a trailing chevron; queue states tint the row (Paper Wash waiting, red tint refused).

### Banner
Tinted Stock fill, ink text, 8px corners, 0.75rem 1rem padding; kept in the DOM when empty so the live region persists.

## Do's and Don'ts

### Do:
- **Do** keep one filled primary per screen.
- **Do** reserve Refusal Red for blocking errors and destructive actions.
- **Do** use tabular figures for times, counts and amounts.
- **Do** keep surfaces flat; separate with hairlines and tonal paper steps.
- **Do** keep targets at 44px minimum and inputs at 16px.
- **Do** show a not-yet-sent change with the dashed outline, and a refused one with the solid red outline.

### Don't:
- **Don't** put a filled blue button on every row or stack identical floating cards.
- **Don't** use shadows for depth or hover.
- **Don't** tint queue state blue; use the paper tint.
- **Don't** let color alone signal state.
- **Don't** choose a typeface from this document; the face is still open.
