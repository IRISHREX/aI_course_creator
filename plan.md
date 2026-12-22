# Execution Plan

States: `started` | `pending` | `completed` | `updated`

## Plan: Read Like a Pro Mode & Mind Map Auto-Zoom
- **State**: `completed` (`updated` from previous plan)
- **Steps**:
  1. `completed` — Create `ProReaderView.tsx` with heading flash and word-by-word typing synced with narration.
  2. `completed` — Add `flattenMindmapCards` and smooth auto-zoom onto `activeKey` in `Mindmap.tsx` and pass `activeMindmapKey` in `LessonPresentationSlide.tsx`.
  3. `completed` — Wire `Read Like a Pro` toggle and sequential card/line narration in `CourseReader.tsx`.
  4. `completed` — Build locally and push to `origin/production` (deploy only after user confirms).
