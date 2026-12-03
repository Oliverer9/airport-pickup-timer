---
name: design-system
description: Airport Pickup Iceland (APICE) design system. Use whenever you build or change UI components, pages or styles.
---

# Design system

The Figma style guide ("Design System & Style Guide" page) is the source of truth. This skill tells you how the code follows it.

## Tokens

- Use only the custom properties in `src/styles/tokens.css`: colours, type, spacing, radius.
- Never write a raw colour (`#hex`, `rgb()`, `hsl()` or named colours) anywhere else. Stylelint rejects it.
- Need a value that doesn't exist? Don't invent one. Ask the team to add it to the Figma style guide first, then to `tokens.css` with the same name.

## Components

- Check `src/components/` before making anything new. Reuse and extend.
- One folder per component: `Button/Button.tsx`, `Button/Button.module.css`, `Button/index.ts`.
- Component names match the Figma component names exactly.
- Props match the Figma component properties:
  - A variant property becomes a union-type prop: `variant: "primary" | "secondary"`
  - A boolean property becomes a boolean prop: `showIcon?: boolean`
  - A text property becomes a string prop: `label: string`
  - An instance-swap property becomes a ReactNode prop: `icon?: React.ReactNode`

### Figma to code map

Fill in this table as components are built. Each row must match Figma exactly.

| Figma component | Figma property | Code prop |
|---|---|---|
| Button | Variant = Primary / Secondary / Ghost | `variant: "primary" \| "secondary" \| "ghost"` |
| Button | Label (text) | `children` |
| Button | Icon (instance swap) | `icon?: React.ReactNode` |
| Button | (link) | `href?: string`: renders a link styled as a button |
| Status badge | State = In flight / Landed / Customs / Baggage / At curb | `StatusBadge status: "in-flight" \| "landed" \| "customs" \| "baggage" \| "curb"` (+ code-only `"scheduled" \| "delayed" \| "cancelled"`: add to Figma) |
| Countdown | Size = Large (ring) / Small (bar) | `size: "large" \| "small"` |
| Flight input | Label, State = Default / Focus / Error / Disabled | `TextField label`, `error?: string`, `disabled` |
| Interactive controls | Options, Selected | `SegmentedControl options`, `value`, `onChange` (radio buttons) |
| Terminal doors | Selected = Door 1–5 | `TerminalDoors value: "1"…"5" \| ""` |
| Modular boarding pass | Driver name, Flight, Status, Vehicle, Color, Terminal, Door, License plate | `BoardingPass driver, flight, status?, vehicle, colour, terminal, door, plate` |
| Passenger journey | Current step | `JourneyStepper current: Milestone` |
| Surface card | Label | `Card label?, aside?` |
| (not in Figma yet) | Live map: add to Figma | `LiveMap label, car, line?` |
| Instruction banner | Tone = Amber / Green / Coral | `Banner tone: "accent" \| "success" \| "danger"` |

## Layout

- Mobile first: base styles for 360px, then `@media (min-width: 48rem)` and up.
- Use `rem` for type and spacing.
- Every interactive component has a visible `:focus-visible` style that uses `--color-focus`.
