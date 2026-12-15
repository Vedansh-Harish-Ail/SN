---
name: "Swami Nilaya"
description: "A warm, high-contrast, senior-friendly design system for a private family document vault that feels as simple as opening a folder."
---

## Overview

Swami Nilaya is a private family document vault built for parents and elderly family members who may have limited technical comfort. The interface is calm, trustworthy, and unmistakably clear—feeling like a well-organized digital document locker rather than complex enterprise software. Every interaction prioritizes high legibility, generous touch targets, descriptive labels paired with clear icons, and zero clutter.

The visual language blends **Corporate / Modern** clarity with **Minimalist** restraint: crisp white cards resting on a soft cool-slate background (`#F8FAFC`), anchored by deep navy typography (`#0F172A`) and trustworthy indigo (`#4F46E5` / `#6366F1`) actions.

## Colors

The palette preserves Swami Nilaya's signature brand colors while ensuring every interactive surface and text pairing meets or exceeds WCAG AA contrast for elderly readers.

- **Primary Indigo (`#6366F1` brand / `#4F46E5` interactive):** Trustworthy, calm, and unmistakably interactive. Used for primary buttons, active navigation items, and the Swami Nilaya crest.
- **Secondary Blue (`#3B82F6` brand / `#2563EB` interactive):** Used for secondary highlights, links, and shared-family visual cues.
- **Dark Navy (`#0F172A`):** High-contrast primary text and dark logo backgrounds.
- **Background (`#F8FAFC`) & White (`#FFFFFF`):** Soft slate canvas that makes crisp white document cards stand out cleanly without harsh glare.
- **Success Green (`#16A34A` brand / `#15803D` accessible text):** Signals online status, offline document availability, and successful uploads.
- **Light Borders (`#E2E8F0`):** Gentle, clear card and input boundaries.

```yaml
colors:
  primary-indigo: "#6366F1"
  secondary-blue: "#3B82F6"
  dark-navy: "#0F172A"
  background-slate: "#F8FAFC"
  surface-white: "#FFFFFF"
  success-green: "#16A34A"
  border-light: "#E2E8F0"
  light:
    primary: "#4F46E5"
    on-primary: "#FFFFFF"
    primary-container: "#EEF2FF"
    on-primary-container: "#312E81"
    secondary: "#2563EB"
    on-secondary: "#FFFFFF"
    secondary-container: "#EFF6FF"
    on-secondary-container: "#1E3A8A"
    success: "#15803D"
    on-success: "#FFFFFF"
    success-container: "#DCFCE7"
    on-success-container: "#14532D"
    warning: "#B45309"
    on-warning: "#FFFFFF"
    warning-container: "#FEF3C7"
    on-warning-container: "#78350F"
    error: "#B91C1C"
    on-error: "#FFFFFF"
    error-container: "#FEE2E2"
    on-error-container: "#7F1D1D"
    background: "#F8FAFC"
    on-background: "#0F172A"
    surface: "#FFFFFF"
    surface-container-low: "#F8FAFC"
    surface-container: "#F1F5F9"
    surface-container-high: "#E2E8F0"
    on-surface: "#0F172A"
    on-surface-variant: "#475569"
    outline: "#64748B"
    outline-variant: "#E2E8F0"
  dark:
    primary: "#818CF8"
    on-primary: "#0F172A"
    primary-container: "#312E81"
    on-primary-container: "#E0E7FF"
    secondary: "#60A5FA"
    on-secondary: "#0F172A"
    secondary-container: "#1E3A8A"
    on-secondary-container: "#DBEAFE"
    success: "#4ADE80"
    on-success: "#052E16"
    success-container: "#14532D"
    on-success-container: "#DCFCE7"
    warning: "#FBBF24"
    on-warning: "#451A03"
    warning-container: "#78350F"
    on-warning-container: "#FEF3C7"
    error: "#F87171"
    on-error: "#450A0A"
    error-container: "#7F1D1D"
    on-error-container: "#FEE2E2"
    background: "#0F172A"
    on-background: "#F8FAFC"
    surface: "#1E293B"
    surface-container-low: "#0F172A"
    surface-container: "#1E293B"
    surface-container-high: "#334155"
    on-surface: "#F8FAFC"
    on-surface-variant: "#CBD5E1"
    outline: "#94A3B8"
    outline-variant: "#334155"
```

## Typography

**Inter** is used across all headlines, buttons, and body copy for its open counters, tall x-height, and crisp readability at every size. **Source Code Pro** is reserved for optional monospace file metadata.

- Minimum body text is **16px** (`body-md`), with **18px** (`body-lg` / `label-lg`) for primary actions and key labels so elderly users never squint.
- Page headings are **28px–32px** (`headline-lg` / `headline-lg-mobile`).
- Never use tiny labels (<14px) or low-contrast muted text. All text must remain clear and readable at 200% browser zoom, and layouts accommodate longer translated strings (such as Kannada language support in the future).

```yaml
typography:
  headline-lg:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 40px
    letterSpacing: -0.5px
  headline-lg-mobile:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.25px
  title-lg:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: 0px
  title-md:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "Source Code Pro"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
```

## Layout & Spacing

Swami Nilaya uses a spacious **8px base spacing scale** so interactive targets, cards, and form controls have generous breathing room.

- **Desktop (1440px):** Fixed left sidebar (`280px` wide) with the Swami Nilaya logo, 3 primary destinations (`My Documents`, `Family Shared`, `Upload Document`), online/offline status badge, and user profile + logout. Main content area uses generous `32px–48px` padding and a max-width grid (`1120px`) for comfortable scanning.
- **Mobile (390px):** Compact top header (`64px` height) with logo, online/offline indicator, and profile/logout access; single-column scrollable content with `16px–24px` gutters; and a large, easy-to-tap fixed bottom navigation bar (`My Documents`, `Family Shared`, `Upload Document`) with clear text labels below every icon. No horizontal scrolling.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 40px
  page-margin: 32px
```

## Elevation & Depth

Hierarchy is established primarily through crisp surface contrast (`#FFFFFF` cards on `#F8FAFC` background), `1px` light borders (`#E2E8F0`), and subtle, soft ambient shadows (`0 2px 8px rgba(15, 23, 42, 0.06)`). Interactive cards lift gently on hover with a slightly stronger border (`#6366F1`) so users always know what is clickable.

## Shapes

Generous, friendly rounded corners soften the interface and make cards feel approachable and tactile.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Motion is minimal, calm, and purposeful—never distracting or disorienting for elderly users. Hover and focus transitions settle within `150ms`. No bouncing, pulsing, or looping animations. All transitions respect `prefers-reduced-motion`.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Warm, plain-spoken, reassuring, and respectful. Never use technical jargon (avoid "syncing", "cloud bucket", "metadata", "404", "MIME type"). Say "Saved for offline reading", "Everyone in your family can see this", or "We couldn't upload your file. Please check your internet connection and try again."
- **Capitalisation:** Sentence case for supporting text and descriptions; Title Case for page headings, navigation items, and primary buttons (`My Documents`, `Family Shared`, `Upload Document`).
- **Button and action labels:** Always pair icons with descriptive text labels—never rely on icons alone. Use clear action verbs (`Open Document`, `Browse Files`, `Make Available Offline`, `Upload Another`).
- **Empty and error states:** Encouraging, clear, and actionable (e.g., `"You haven't uploaded any documents yet. Start by uploading your important documents."`).
- **Dates & sizes:** Clear, human-readable formats (`14 Dec 2026`, `1.4 MB`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
