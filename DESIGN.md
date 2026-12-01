---
name: Waxline
description: A control panel for a car-wash counter on a phone, light cards on a cool surface, one clear action per screen, tuned for one-handed use.
colors:
  primary: "#006194"
  on-primary: "#ffffff"
  primary-container: "#007bb9"
  on-primary-container: "#fdfcff"
  primary-fixed: "#cce5ff"
  primary-fixed-dim: "#93ccff"
  on-primary-fixed: "#001d31"
  on-primary-fixed-variant: "#004b73"
  secondary: "#00687a"
  on-secondary: "#ffffff"
  secondary-container: "#57dffe"
  on-secondary-container: "#006172"
  secondary-fixed: "#acedff"
  on-secondary-fixed: "#001f26"
  on-secondary-fixed-variant: "#004e5c"
  tertiary: "#006947"
  on-tertiary: "#ffffff"
  tertiary-container: "#00855b"
  tertiary-fixed: "#6ffbbe"
  tertiary-fixed-dim: "#4edea3"
  on-tertiary-fixed: "#002113"
  on-tertiary-fixed-variant: "#005236"
  error: "#ba1a1a"
  error-container: "#ffdad6"
  on-error: "#ffffff"
  on-error-container: "#93000a"
  background: "#f7f9fb"
  on-background: "#191c1e"
  surface: "#f7f9fb"
  surface-dim: "#d8dadc"
  surface-bright: "#f7f9fb"
  surface-variant: "#e0e3e5"
  surface-container-lowest: "#ffffff"
  surface-container-low: "#f2f4f6"
  surface-container: "#eceef0"
  surface-container-high: "#e6e8ea"
  surface-container-highest: "#e0e3e5"
  on-surface: "#191c1e"
  on-surface-variant: "#3f4850"
  outline: "#707881"
  outline-variant: "#bfc7d2"
  inverse-surface: "#2d3133"
  inverse-on-surface: "#eff1f3"
  inverse-primary: "#93ccff"
typography:
  headline-lg:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: "2.125rem"
    letterSpacing: "-0.02em"
  headline-md:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: "1.75rem"
    letterSpacing: "-0.015em"
  headline-sm:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: "1.5rem"
    letterSpacing: "-0.01em"
  title-md:
    fontFamily: "Plus Jakarta Sans, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: "1.375rem"
  body-lg:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: "1.5rem"
  body-md:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
  body-sm:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: "1.125rem"
  label-lg:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: "1.25rem"
    letterSpacing: "0.01em"
  label-md:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: "1rem"
    letterSpacing: "0.02em"
  label-sm:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: "0.875rem"
    letterSpacing: "0.03em"
rounded:
  DEFAULT: "4px"
  lg: "8px"
  xl: "12px"
  full: "9999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "1rem"
  lg: "1.5rem"
  xl: "2rem"
  gutter: "0.75rem"
  margin: "1rem"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.full}"
    padding: "0 1.25rem"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.surface-container-lowest}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.full}"
    height: "44px"
  status-pill:
    backgroundColor: "{colors.tertiary-fixed}"
    textColor: "{colors.on-tertiary-fixed}"
    rounded: "{rounded.full}"
    padding: "0.5rem 0.875rem"
    height: "44px"
  card:
    backgroundColor: "{colors.surface-container-lowest}"
    rounded: "{rounded.xl}"
    padding: "0.875rem"
  quick-access-tile:
    backgroundColor: "{colors.surface-container-lowest}"
    rounded: "{rounded.xl}"
    height: "88px"
  quick-access-tile-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.xl}"
    height: "88px"
  top-bar:
    backgroundColor: "{colors.surface-container-lowest}"
    height: "64px"
  bottom-nav:
    backgroundColor: "{colors.surface-container-lowest}"
    textColor: "{colors.on-surface-variant}"
    height: "64px"
---

# Design System: Waxline

## Overview

**Creative North Star: "The Bay Panel"**

The staff member sees the wash bay at a glance: a light control panel where each area is a card, each state is a colored pill, and one action is always clear. The screen is a cool, near-white surface (#f7f9fb) with white cards lifted by a faint shadow, and dark ink text (#191c1e).

The system is light, airy and readable in sunlight. The primary blue (#006194) is the one saturated action on a screen; green marks a healthy state, and red appears only when something is blocked or failed. It refuses the old carbon-copy form look: this is a dashboard, not a printed ledger.

**Key Characteristics:**
- Cool near-white surface with white cards and a soft, low shadow.
- Status is a colored pill with a dot; the dot pulses only for live states.
- Quick access is a grid of tiles with an icon and a short label.
- A fixed top bar and a fixed bottom navigation with five destinations.
- Tabular figures wherever a count or amount sits in a column.

## Colors

A blue primary with cyan and green supporting tones, on a cool neutral surface.

### Primary
- **Wash Blue** (#006194): the filled primary action, the active navigation item and the highlighted quick-access tile. Hover and container use Deep Wash (#007bb9).
- **Wash Blue Tint** (#cce5ff): the icon background of inactive tiles, and the "En lavado" pill.

### Secondary and Tertiary
- **Teal** (#00687a) and **Cyan Mist** (#57dffe): supporting tones for secondary icons and badges.
- **Healthy Green** (#006947) and **Mint** (#6ffbbe): the open or ready state. The status pill for "Abierto" and "Listo" uses Mint with dark green text.

### Neutral
- **Surface** (#f7f9fb): page background.
- **Card White** (#ffffff): cards, the top bar, the bottom bar.
- **Tonal Steps** (#f2f4f6, #eceef0, #e6e8ea, #e0e3e5): low to high container fills for sections and inactive states.
- **Ink** (#191c1e): headings and body text.
- **Slate** (#3f4850): secondary text, labels and inactive navigation.
- **Outline** (#707881) and **Outline Variant** (#bfc7d2): borders and dividers.

### Error
- **Blocked Red** (#ba1a1a) with tint #ffdad6 and text #93000a: a refused or failed item. Never decorative.

### Named Rules
**The One Filled Rule.** One filled primary per screen. Other actions are white, outlined or text-only.

**The Blocked Red Rule.** Red marks only failures and refusals. Pending work uses a neutral or teal pill, never red.

**The Status-Not-Color Rule.** Every colored state carries a text label and a dot. Color is never the only signal.

## Typography

**Display Font:** Plus Jakarta Sans (with system-ui, sans-serif fallback)
**Body Font:** Inter (with system-ui, sans-serif fallback)

**Character:** A geometric display face for headings and figures, paired with a neutral text face for dense data. Both are loaded from Google Fonts, so the app needs the fonts cached for offline use.

### Hierarchy
- **Headline LG** (700, 1.75rem): the screen title, as on the home screen.
- **Headline MD** (600, 1.375rem): the greeting.
- **Headline SM** (600, 1.125rem): section titles such as "Bahías activas" and "Accesos rápidos".
- **Title MD** (600, 1rem): card titles and tile labels.
- **Body LG / MD / SM** (400, 1rem / 0.875rem / 0.8125rem): details, inputs and helper text. Inputs stay at 16px to prevent mobile zoom.
- **Label LG / MD / SM** (600, 0.875rem / 0.75rem / 0.6875rem): pills, badges and captions in Slate.

### Named Rules
**The Tabular Rule.** Counts and amounts in a column use tabular figures so they align.

## Layout

A single column on a phone with a 1rem side margin. The fixed top bar (64px) and bottom navigation (64px) bracket the content; content has 4rem top padding and 6rem bottom padding to clear them. Sections are stacked with 1rem gaps. Metric cards sit in a three-column grid with 0.75rem gutters. Quick-access tiles form a three-column grid. Every target is at least 44px high.

## Elevation & Depth

Cards use a soft shadow (Tailwind `shadow-sm`). The top bar and bottom navigation carry a faint shadow (0 1px 8px rgba(0,0,0,0.04)) and a translucent white backdrop blur. Press feedback is `scale(0.95)` to `scale(0.99)`, not a shadow change.

### Named Rules
**The Quiet-Shadow Rule.** Shadows stay low and light. Depth comes from the white-on-cool-surface contrast first, and the shadow second.

## Shapes

Cards and tiles use 12px corners. Pills and the primary button are fully rounded. Icon containers use 12px corners. Inputs and small badges use 4 to 8px.

## Components

### Buttons
- **Primary:** Wash Blue fill, white text, pill-shaped, 44px high.
- **Secondary:** white fill, outline border, ink text, pill-shaped.
- **Text action:** blue text, no fill, for low-stakes links such as "Ver todas" and "Reintentar".
- **Press:** `active:scale-95`.

### Status Pill
A pill with a 6px dot and a label. Mint for open or ready, Wash Blue Tint for in progress, neutral Tonal Steps for closed, Blocked Red tint for failed. The dot pulses only for live states such as "En lavado".

### Cards and Tiles
- **Metric card:** white, 12px corners, label in Slate with a small icon, figure in headline size.
- **Bay card:** white card row with an icon tile on the left, title and detail in the middle, status pill and elapsed time on the right.
- **Quick-access tile:** white, 88px high, icon in a tinted square, label below. The new-appointment tile is the one filled primary tile.

### Top Bar and Bottom Navigation
- **Top bar:** logo, app name and current section on the left; a connection pill on the right. Fixed, 64px.
- **Bottom navigation:** five items with an icon and label. The active item is Wash Blue and bold. Fixed, 64px.

### Banner
A sync banner on a Tonal Steps fill with an icon and a text action. It turns to a mint tint when sync completes.

## Do's and Don'ts

### Do:
- **Do** keep one filled primary per screen.
- **Do** pair every status with a text label and a dot.
- **Do** keep targets at 44px minimum and inputs at 16px.
- **Do** use tabular figures for counts and amounts.
- **Do** keep red for failures and refusals only.

### Don't:
- **Don't** use shadows heavier than the Quiet-Shadow Rule allows.
- **Don't** show sample data (bay codes, plates, names) in production screens.
- **Don't** rely on color alone for a state.
- **Don't** add a bottom navigation item the app does not have a screen for.

## Source and Open Decisions

- Derived from the Stitch page "Inicio" in the "Car Wash PWA Design" project. Colors, type and radii are the values in that page's Tailwind config. Other new pages in that project have not been reviewed yet, and they may refine this.
- The Stitch project-level theme still reads "The Work Order". It has not been updated to match this file.
- The `.impeccable/design.json` sidecar still describes The Work Order and needs to be regenerated from this file.
- The screen names ("Bay Panel") and the pill and tile rules are a proposal for review.
