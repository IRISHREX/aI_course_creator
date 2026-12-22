# Execution Plan

States: `started` | `pending` | `completed` | `updated`

## Plan: Minimal PDF-Verbatim Generation Mode
- **State**: `completed` (`updated` from previous plan)
- **Steps**:
  1. `completed` — Pull `production` branch and inspect `generate-lesson` in `client.ts`.
  2. `completed` — Pass `style` from `CourseEdit.tsx` and use a strict minimal prompt for `pdf_verbatim` without invented graphs, charts, flowcharts, timelines, or images.
  3. `completed` — Verify TypeScript & Vite build locally and push to `origin/production` (deploy only after user confirms).
