# Execution Plan

States: `started` | `pending` | `completed` | `updated`

## Plan: Play Mode Full-Screen Mindmap & Auto-Hiding Controls
- **State**: `completed` (`updated` from previous plan)
- **Steps**:
  1. `completed` — Pull `production` branch and inspect `PlayMode.tsx`, `CourseReader.tsx`, `LessonPresentationSlide.tsx`, and `Mindmap.tsx`.
  2. `completed` — Prevent bullet grid from crushing mindmap slides in `LessonPresentationSlide.tsx` and add `fitHeight` scaling in `Mindmap.tsx`.
  3. `completed` — Make `CourseReader.tsx` and `PlayMode.tsx` full-viewport with floating controls and timing bar that auto-hide after ~3.5s.
  4. `completed` — Build locally and push to `origin/production` (deploy only after user confirms).
