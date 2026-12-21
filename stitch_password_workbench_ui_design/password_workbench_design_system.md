---
name: "Password Workbench — Fluent Desktop System"
description: "A calm, high-trust Windows 11 desktop design system for Password Workbench, balancing Linear-like clarity with strict visual separation of sensitive credentials."
---

## Overview

Password Workbench（密码工作台）is a local-first Windows 11 desktop password manager. Its visual language combines **Windows 11 Fluent Design** structural restraint with **Linear** and **1Password** information clarity. The interface feels like a mature, trustworthy native desktop utility: crisp 1px borders, subtle surface layering, disciplined typographic hierarchy, and zero decorative clutter.

- **Brand Personality:** Trustworthy, composed, precise, private.
- **Target Platform:** Windows 11 desktop application (primary 1440×900, secondary 1280×800, minimum 1024px).
- **Theme Polarity:** Light-first desktop productivity palette with an optional dark mode defined for user preference in Settings.

## Colors

The palette anchors trust in **Deep Navy** (`#243B53`) and **Primary Blue** (`#356AE6`), supported by cool neutral surfaces (`#F5F7FA`, `#FFFFFF`, `#F0F3F7`) that keep focus on website entries and credential controls. Bright colors are never used across large areas. Status hues (`Success`, `Warning`, `Danger`) are reserved strictly for state feedback, validation, and destructive actions.

- **Deep Navy (`#243B53`):** Vault identity, security headers, and high-authority accents.
- **Primary Blue (`#356AE6`):** Primary actions, active focus rings, and selected navigation indicators.
- **Light Blue (`#EAF1FF`):** Active sidebar item background, subtle selection highlights, and informational tints.

```yaml
colors:
  deep-navy: "#243B53"
  on-deep-navy: "#FFFFFF"
  primary-blue: "#356AE6"
  light-blue: "#EAF1FF"
  on-light-blue: "#1E3A8A"
  success: "#15803D"
  on-success: "#FFFFFF"
  success-container: "#DCFCE7"
  on-success-container: "#14532D"
  warning: "#B45309"
  on-warning: "#FFFFFF"
  warning-container: "#FEF3C7"
  on-warning-container: "#78350F"
  danger: "#DC2626"
  on-danger: "#FFFFFF"
  danger-container: "#FEE2E2"
  on-danger-container: "#7F1D1D"
  light:
    primary: "#356AE6"
    on-primary: "#FFFFFF"
    primary-container: "#EAF1FF"
    on-primary-container: "#1E3A8A"
    app-bg: "#F5F7FA"
    surface: "#FFFFFF"
    sidebar: "#F0F3F7"
    surface-subtle: "#F8FAFC"
    on-surface: "#1F2937"
    on-surface-secondary: "#667085"
    on-surface-muted: "#6B7280"
    outline: "#E4E7EC"
    outline-strong: "#D0D5DD"
  dark:
    primary: "#608BFF"
    on-primary: "#00174A"
    primary-container: "#1A324A"
    on-primary-container: "#D0E4FF"
    app-bg: "#111C2D"
    surface: "#172234"
    sidebar: "#0E1726"
    surface-subtle: "#1E2A3D"
    on-surface: "#F3F4F6"
    on-surface-secondary: "#9CA3AF"
    on-surface-muted: "#9CA3AF"
    outline: "#273143"
    outline-strong: "#3D475A"
```

## Typography

**Inter** serves as the primary UI typeface across all headings, labels, and body copy for crisp legibility at desktop densities. **Spline Sans Mono** is paired for masked/revealed passwords, vault file paths, and timestamps so characters like `0`/`O` and `1`/`l`/`I` remain unambiguous.

```yaml
typography:
  page-title:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.4px
  section-title:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.2px
  card-title:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

The application uses a **Desktop Window Shell** anchored by a 36px custom Windows 11 title bar, a persistent 240px left navigation sidebar (`#F0F3F7`), and a fluid main content area (`#F5F7FA`) with a maximum readable form width where appropriate. Spacing follows a strict 4px base unit.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  sidebar: 240px
  titlebar: 36px
```

## Elevation & Depth

Hierarchy relies on **tonal surface contrast** (`#F0F3F7` sidebar vs. `#F5F7FA` canvas vs. `#FFFFFF` cards) and **1px solid borders** (`#E4E7EC`). Drop shadows are minimal and reserved strictly for floating modals, confirmation dialogs, and dropdown menus. Excessive rounded corners and heavy shadows are avoided.

## Shapes

Corners are crisp and functional, matching Windows 11 Fluent desktop controls: 6px for inputs and buttons, 8px for cards and panels, and 12px for modal dialogs.

```yaml
rounded:
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 12px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are immediate and understated so frequent keyboard-and-mouse operations feel native. Interactive state changes resolve in 120ms; modal dialogs enter in 180ms. Nothing loops or animates purely for decoration.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 120ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Calm, direct, security-conscious, and plain-spoken. Never playful or promotional.
- **Capitalisation:** Title Case for page titles, navigation items, and button labels (`Create New Vault`, `Lock Vault`, `Copy Password`). Sentence case for descriptions, helper text, and security notices.
- **Terminology:** Consistently use *Vault* (local `.pwb` file), *Master Password*, *Website*, and *Account*. Never imply cloud sync, online accounts, or automatic website login.
- **Security notices:** Always state local-only storage clearly, mask passwords by default, and confirm destructive actions explicitly.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`
