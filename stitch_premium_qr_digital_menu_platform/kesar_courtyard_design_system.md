---
name: "Kesar Courtyard"
description: "An editorial, hospitality-first design system pairing crisp linen surfaces, kokum burgundy accents, and serif-sans typography for QR digital dining and restaurant operations."
---

## Overview

Kesar Courtyard is a modern hospitality design system built for a dual-experience QR digital menu platform: a calm, appetizing, mobile-first guest menu and a focused, structured restaurant administration workspace.

The visual language balances **editorial minimalism** with **tactile print-menu warmth**. High-resolution food photography is the hero on customer screens, framed by generous crisp-linen whitespace, sharp architectural radii, and restrained kokum burgundy and warm brass accents. The admin experience shares the exact same typographic and tonal foundation while shifting into a structured, high-clarity operational workspace—never resembling a generic SaaS template.

- **Customer Mode**: Zero-friction dining discovery. No accounts, no cart chrome, no administrative controls.
- **Admin Mode**: Calm, high-contrast operational clarity for managing dishes, categories, restaurant profile, and QR codes.

## Colors

The palette anchors on **Kokum Burgundy** (`#5F0920` / `#7D2235`) for primary actions and active navigation states, **Warm Brass** (`#7E5700` / `#B58428`) for chef-special and bestseller highlights, and **Crisp Linen** (`#FFF8F7`) for breathable light surfaces. Dietary indicators use dedicated **Veg Emerald** (`#15803D`) and **Non-Veg Crimson** (`#B91C1C`) tokens paired with standard Indian dining square-dot symbols so color is never the sole signal.

```yaml
colors:
  accent: "#B58428"
  veg: "#15803D"
  non-veg: "#B91C1C"
  success: "#15803D"
  warning: "#B45309"
  light:
    primary: "#5F0920"
    on-primary: "#FFFFFF"
    primary-container: "#7D2235"
    on-primary-container: "#FF91A0"
    secondary: "#7E5700"
    on-secondary: "#FFFFFF"
    secondary-container: "#FFC563"
    on-secondary-container: "#765100"
    tertiary: "#00361E"
    on-tertiary: "#FFFFFF"
    tertiary-container: "#004F2E"
    on-tertiary-container: "#7DC095"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    error-container: "#FFDAD6"
    on-error-container: "#93000A"
    background: "#FFF8F7"
    on-background: "#23191A"
    surface: "#FFF8F7"
    surface-dim: "#E8D6D6"
    surface-bright: "#FFF8F7"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#FFF0F0"
    surface-container: "#FDE9EA"
    surface-container-high: "#F7E4E4"
    surface-container-highest: "#F1DEDF"
    on-surface: "#23191A"
    surface-variant: "#F8DCDD"
    on-surface-variant: "#554244"
    outline: "#887173"
    outline-variant: "#DBC0C2"
    inverse-surface: "#392E2F"
    inverse-on-surface: "#FFECED"
    inverse-primary: "#FFB2BA"
  dark:
    primary: "#FFB2BA"
    on-primary: "#620C23"
    primary-container: "#7D2235"
    on-primary-container: "#FF91A0"
    secondary: "#F5BD5C"
    on-secondary: "#432C00"
    secondary-container: "#8E6200"
    on-secondary-container: "#FFE9CB"
    tertiary: "#91D5AA"
    on-tertiary: "#003920"
    tertiary-container: "#004F2E"
    on-tertiary-container: "#7DC095"
    error: "#FFB4AB"
    on-error: "#690005"
    error-container: "#93000A"
    on-error-container: "#FFDAD6"
    background: "#1A1112"
    on-background: "#F1DEDF"
    surface: "#1A1112"
    surface-dim: "#1A1112"
    surface-bright: "#423637"
    surface-container-lowest: "#150C0D"
    surface-container-low: "#23191A"
    surface-container: "#271D1E"
    surface-container-high: "#322728"
    surface-container-highest: "#3D3233"
    on-surface: "#F1DEDF"
    surface-variant: "#554244"
    on-surface-variant: "#DBC0C2"
    outline: "#A38B8D"
    outline-variant: "#554244"
    inverse-surface: "#F1DEDF"
    inverse-on-surface: "#392E2F"
    inverse-primary: "#A03C4E"
```

## Typography

**Instrument Serif** brings editorial restaurant character to hero titles, dish names on detail pages, and section headers. **Instrument Sans** handles all UI controls, dish descriptions, and admin tables with crisp legibility. **Spline Sans Mono** is reserved for INR (`₹`) prices, table/QR identifiers, and operational counts using tabular numerals.

```yaml
typography:
  display-lg:
    fontFamily: "Instrument Serif"
    fontSize: 48px
    fontWeight: 400
    lineHeight: 54px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Instrument Serif"
    fontSize: 32px
    fontWeight: 400
    lineHeight: 38px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Instrument Serif"
    fontSize: 34px
    fontWeight: 400
    lineHeight: 40px
    letterSpacing: -0.25px
  headline-lg-mobile:
    fontFamily: "Instrument Serif"
    fontSize: 28px
    fontWeight: 400
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Instrument Sans"
    fontSize: 22px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.2px
  title-lg:
    fontFamily: "Instrument Sans"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Instrument Sans"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Instrument Sans"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Instrument Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Instrument Sans"
    fontSize: 11px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
```

## Layout & Spacing

The system uses a **4px base unit** with an **8px primary rhythm**. Mobile customer views (`390px`) use `16px` horizontal page padding and a single-column dish list with `12px` vertical gaps. Desktop customer views (`1280px`) center within a `1200px` max-width container using a 2-column dish grid (`24px` gutter). Admin views (`1280px`) pair a fixed `240px` left navigation rail with a fluid workspace bounded to `1040px` max-width and `24px`–`32px` section spacing.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  gutter-2xl: 32px
  section: 40px
  page-margin: 16px
```

## Elevation & Depth

Hierarchy is achieved through **flat tonal layering** and **hairline `1px` borders** (`outline-variant`), avoiding heavy drop shadows, glassmorphism, and backdrop blurs. Elevated cards sit on `surface-container-lowest` (`#FFFFFF`) against `surface` (`#FFF8F7`) with a crisp `1px` border. Sticky headers and category bars use solid `surface` backgrounds with a bottom hairline divider.

## Shapes

An **architectural minimal** shape language keeps attention on food photography and clear typography: `8px` (`DEFAULT` / `md`) for dish cards, metric cards, and admin panels; `6px` (`sm`) for buttons, inputs, and thumbnails; `12px` (`lg`) for hero containers and QR preview cards; and `9999px` (`full`) for category pills and status badges.

```yaml
rounded:
  xs: 4px
  sm: 6px
  DEFAULT: 8px
  md: 8px
  lg: 12px
  xl: 16px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp, tactile, and restrained. Only `transform`, `opacity`, and color properties animate—never layout geometry. Hover states and toggle switches resolve in `120ms`, while detail views or drawers enter smoothly in `220ms`.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Customer Menu Tone**: Warm, appetizing, concise. Dish descriptions are 1–2 crisp lines highlighting key ingredients and preparation style (e.g., *"Char-grilled cottage cheese marinated in Kashmiri chili and hung curd."*).
- **Admin Dashboard Tone**: Direct, operational, unambiguous. Action labels use clear verbs (*Add Dish*, *Save Changes*, *Download QR PNG*, *Mark Unavailable*).
- **Currency & Formatting**: All prices use Indian Rupee symbol with no trailing `.00` (`₹380`, `₹1,250`) and `tabular-nums`. Dietary markers always pair the standard Indian square-dot icon with explicit text (*Veg* / *Non-Veg*) on detail and admin views.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
