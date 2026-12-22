# Execution Plan

States: `started` | `pending` | `completed` | `updated`

## Plan: S3 Media, Sounds, Background Music & Positional Lesson Images
- **State**: `completed` (`updated` from previous plan)
- **Steps**:
  1. `completed` — Pull `production` branch and verify S3 bucket read/write/delete from VPS.
  2. `completed` — Implement backend S3 SigV4 service and `/media` routes (`status`, `music`, `upload`, `object`).
  3. `completed` — Wire S3 uploads in `client.ts`, positional image insertion in `BlockEditor.tsx`, and music management in `AdminDashboard.tsx`.
  4. `completed` — Add `keystroke` + `page` sounds and `BackgroundMusicControl` in `CourseReader.tsx`, `PlayMode.tsx`, and `QuizPage.tsx`.
  5. `completed` — Build locally and push both repos to `origin/production` (deploy only after user confirms).
