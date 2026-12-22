# Execution Plan

States: `started` | `pending` | `completed` | `updated`

## Plan: Highlight Callouts & Chart Polish
- **State**: `completed` (`updated` from previous plan)
- **Steps**:
  1. `completed` — Pull `production` branch and inspect `BlockRenderer.tsx`.
  2. `completed` — Remove `"Key point. "` from `blockToText` and highlight UI; apply multi-color highlight themes.
  3. `completed` — Polish Bar, Line, and Donut/Pie charts in `BlockRenderer.tsx` without breaking functionality.
  4. `completed` — Build locally and push to `origin/production` (deploy only after user confirms).
