# Project Memory

> Rule: Keep this file strictly under 300 lines. Every entry must include Title, Requester, and Steps.

## 1. Local Setup, Gemini 3.5 Flash Lite Fix, UI Compacting & VPS Deployment
- **Title**: AI Course Creator Setup, Fixes, UI Improvements, and Production VPS Deployment
- **Requester**: IRISHREX
- **Steps**:
  1. Cloned `frontend` (`development`) and `backend` (`copilot/mongodb-version-failure-fix`), connected MongoDB Atlas, and started both locally.
  2. Updated Gemini model from deprecated `gemini-2.5-flash` to `gemini-3.5-flash-lite` in backend (`ai.ts`, `aiKeys.ts`) and frontend (`client.ts`).
  3. Fixed MongoDB `$set`/`$setOnInsert` conflict on `viewed` in `backend/src/db.ts` `upsert()`.
  4. Added server-side URL/PDF fetching (`POST /ai/fetch-url`), scanned-PDF AI fallback (`extract-pdf-text`), PYQ ingestion (`ingest-pyq`), and AI title/emoji auto-suggestion (`suggest-course-meta`).
  5. Compacted `AdminUpload.tsx` (file remove `X` button + AI/Manual settings switcher) and `CourseEdit.tsx` (Generation Style settings + compact dialogs + live blue/red/pulsing progress bar).
  6. Added top-right `AiUsageWidget` round progress ring with cancel/re-create controls and fixed light-mode contrast in `TopicPage.tsx`.
  7. Updated `index.html` title/description to **AI Course Creator**, set `VITE_API_URL` to `https://labapi.biomechasoft.in`, created `agent.md`/`memory.md`/`task.md`/`plan.md`, pushed `production` branch for both repos, and deployed to VPS (`lab.biomechasoft.in` & `labapi.biomechasoft.in`).

## 2. Distraction-Free Lesson Reading Experience (`TopicPage.tsx`)
- **Title**: Distraction-Free Reading Header, Settings Dialog, Zoom & Lesson Navigation
- **Requester**: IRISHREX
- **Steps**:
  1. Pulled latest `production` branch.
  2. Replaced the cluttered pill-over-pill toolbar in `TopicPage.tsx` with a clean top reading header keeping Read mode, Voice settings, Lesson graphics toggle, PYQ, Bookmarks, single magnifying-glass Zoom popover, top-right `Page X / Y`, and Settings button outside.
  3. Moved Language selector, Play mode, Auto next after read, Sound effects, Auto scroll, Page balance check, and Edit lesson into a descriptive Reading Settings dialog.
  4. Removed the bottom zoom/pagination bar and styled Previous/Next lesson navigation as clean bottom cards.

## 3. Minimal PDF-Verbatim Generation Mode (`client.ts` & `CourseEdit.tsx`)
- **Title**: Strict Minimal Prompt & No Invented Graphs/Images for `pdf_verbatim` Mode
- **Requester**: IRISHREX
- **Steps**:
  1. Pulled latest `production` branch.
  2. Passed `style: genStyle` from `CourseEdit.tsx` to `generate-lesson` in `client.ts`.
  3. Bypassed the 9-section expansion template and 8-block minimum when `style === "pdf_verbatim"`, instructing the AI to stay strictly minimal/faithful to the source PDF and stripping any invented `image`, `chart`, `flowchart`, or `timeline` blocks.
  4. Built locally and pushed to `origin/production`.

## 4. Highlight Callouts & Chart Polish (`BlockRenderer.tsx`)
- **Title**: Remove "Key point." Prefix/TTS, Multi-Color Callouts & Graph Styling Polish
- **Requester**: IRISHREX
- **Steps**:
  1. Pulled latest `production` branch.
  2. Removed `"Key point. "` prefix from `blockToText` and `BlockRenderer` highlight blocks so TTS and UI no longer say/show "Key point.".
  3. Added deterministic multi-color accent themes (sky, emerald, violet, amber, rose) for highlight blocks while preserving word-click karaoke offsets.
  4. Polished Bar, Line, and Pie/Donut charts in `BlockRenderer.tsx` (rounded bars, clean grid/axes, custom tooltips, proper padding).
  5. Verified local TypeScript + Vite build and pushed to `origin/production`.

## 5. Branding & Three.js Particle Animation Polish
- **Title**: Rename Signal Academy to AI Course Creator & Fix Three.js `SOHEL` Particles
- **Requester**: IRISHREX
- **Steps**:
  1. Pulled latest `production` branch.
  2. Renamed `Signal Academy` to `AI Course Creator` in `TopNav.tsx`, `Auth.tsx`, and `Certificate.tsx`.
  3. Updated `ThreeSphereHome.tsx`: fixed `S` letterform, centered `AI` and `SOHEL` around `(0, 0)`, scaled camera distance on narrow mobile viewports so particles never overflow, slowed rotation/morph speed, and added multi-color instanced particle colors.
  4. Verified TypeScript + Vite build locally and pushed to `origin/production`.

## 6. Lesson Content & Reading Progress Indicators (`CourseDetail.tsx`)
- **Title**: Show Lesson Content Amount & Reading Completion Progress on Course Cards
- **Requester**: IRISHREX
- **Steps**:
  1. Pulled latest `production` branch.
  2. Created `readingProgress.ts` and hooked `saveLessonReadingProgress` into `TopicPage.tsx` (ignoring empty lessons and clamping page bounds).
  3. Updated `CourseDetail.tsx` lesson cards to distinguish empty lessons (`No content` dashed card) from populated ones (`N blocks · ~Xm`), display a mini reading progress bar (`X% read`), and only show `quiz best` when a quiz was attempted.
  4. Verified TypeScript + Vite build locally and pushed to `origin/production`.

## 7. OAuth (Google, Facebook, GitHub), 2-Min Reading Gate, 7-Day Trial & Admin Approval
- **Title**: OAuth Sign-In/Sign-Up, 2-Minute Guest Reading Gate, 7-Day Free Trial & Reader Activity Tracking
- **Requester**: IRISHREX
- **Steps**:
  1. Pulled latest `production` branch in both `backend` and `frontend`.
  2. Added `authProvider`, `providerId`, `accessStatus` (`trial`/`approved`/`blocked`), `trialEndsAt` (+7 days), and `inviteToken` to `userSchema` in `backend/src/db.ts`.
  3. Added `/auth/oauth/:provider` + `/callback` (Google, Facebook, GitHub), `/auth/accept-invite`, and trial/approval status in `/auth/me` (`backend/src/routes/auth.ts`).
  4. Updated `GET /admin/users` and added `PATCH /admin/users/:id/access` in `backend/src/routes/admin.ts` to expose reading activity ("who is reading what") and allow approving, blocking, or copying approval links.
  5. Added `AuthGateModal.tsx`, updated `Auth.tsx`, `useAuth.tsx`, `TopicPage.tsx` (120s guest gate + 7-day trial tab + access lock), and `AdminUsers.tsx`, verified builds locally, and pushed `production` in both repos.

## 8. Admin Guest Preview Timer & Compact OAuth Icon Row
- **Title**: Configurable Guest Reading Timer & Compact OAuth Icon Buttons
- **Requester**: IRISHREX
- **Steps**:
  1. Added `AppConfig` collection, `GET /auth/guest-limit`, and `PUT /admin/guest-limit` (`0s`, `15s`, `30s`, `2m`, `5m`, `1h`, `5h`).
  2. Added Guest Reading Login Prompt selector in `AdminUsers.tsx` and dynamic timer in `TopicPage.tsx`.
  3. Redesigned `AuthGateModal.tsx` and `Auth.tsx` with compact email/password form followed by `"or login using"` and 3-column Google/Facebook/GitHub SVG icon buttons.
  4. Verified `backend` & `frontend` builds locally and pushed to `origin/production`.

## 9. Configurable Auto-Disable / Trial Duration (`7d`–`1y` / Custom)
- **Title**: Admin-Configurable Trial & Auto-Disable Duration
- **Requester**: IRISHREX
- **Steps**:
  1. Added `GET /admin/trial-days` and `PUT /admin/trial-days` in `backend/src/routes/admin.ts` and dynamic `getDefaultTrialMs()` + auto-disable on expiry in `backend/src/routes/auth.ts`.
  2. Added `7d`, `10d`, `12d`, `15d`, `1 month (30d)`, `1 year (365d)`, and `Custom days` controls in `AdminUsers.tsx`.
  3. Verified `backend` and `frontend` builds locally and pushed to `origin/production`.

## 10. Mermaid Syntax Error Bomb Fix (`Mindmap.tsx`)
- **Title**: Suppress Mermaid Bomb Overlay & Sanitize Flowchart Rendering
- **Requester**: IRISHREX
- **Steps**:
  1. Pulled latest `production` branch.
  2. Enabled `suppressErrorRendering: true` in `mermaid.initialize()` and cleaned up temporary `#d<id>` DOM nodes in `finally`.
  3. Prioritized sanitized/simplified Mermaid candidates and improved light/dark `themeVariables` contrast.
  4. Verified local TypeScript + Vite build and pushed to `origin/production`.

## Play Mode Full-Screen Mindmap & Floating Auto-Hiding Controls
- **Title**: Play Mode Full-Screen Mindmap & Auto-Hiding Video Controls
- **Requester**: IRISHREX
- **Steps**:
  1. Pulled latest `production` branch.
  2. Fixed `LessonPresentationSlide.tsx` so mindmap visual slides do not also render the bullet grid above the mindmap, and enabled `fitHeight` scaling in `Mindmap.tsx` so the full mindmap fits inside the slide viewport without scrollbars.
  3. Updated `CourseReader.tsx` and `PlayMode.tsx` to use full-viewport slide framing with floating controls and progress/timing bar that stay visible for ~3.5s on open/interaction and then fade out.
  4. Verified local TypeScript + Vite build and pushed to `origin/production`.

## Read Like a Pro Mode & Mind Map Auto-Zoom
- **Title**: Read Like a Pro Kinetic Mode & Mind Map Auto-Zoom
- **Requester**: IRISHREX
- **Steps**:
  1. Added `ProReaderView.tsx` with single-line kinetic video presentation, heading flash animation, and word-by-word typing synced to speech.
  2. Added `flattenMindmapCards` and `activeKey` smooth auto-zoom + spotlight in `Mindmap.tsx` and wired `activeMindmapKey` through `LessonPresentationSlide.tsx`.
  3. Updated `CourseReader.tsx` with a `Read Like a Pro` mode toggle and sequential card/line narration that auto-zooms into each mind map card, zooms out between cards, and moves to the next card.
  4. Verified local TypeScript + Vite build and pushed to `origin/production`.

## S3 Storage, Sound Effects, Background Music & Positional Lesson Images
- **Title**: S3 Media Uploads, Keystroke/Page/Quiz Sounds, Play Mode Background Music & Positional Lesson Images
- **Requester**: IRISHREX
- **Steps**:
  1. Verified S3 bucket (`aic-585105c0` at `https://s3.aiccloud.online`) connectivity (LIST/PUT/GET/PUBLIC_GET/DELETE) from the VPS.
  2. Added `s3.ts` SigV4 storage service and `/media` upload/list/delete routes in backend, wired to `S3_*` env vars.
  3. Wired `backendApi.storage` and `backendApi.media` in `client.ts` to upload lesson images and background music to S3.
  4. Added `keystroke` sound in `lessonExperience.ts` and connected keystroke, page-change, and quiz question-change sounds in `CourseReader.tsx`, `PlayMode.tsx`, and `QuizPage.tsx`.
  5. Added Play Mode Background Music upload/management in `AdminDashboard.tsx` and `BackgroundMusicControl.tsx` in `CourseReader.tsx` and `PlayMode.tsx`, plus positional `Insert image here` in `BlockEditor.tsx`.
  6. Verified local backend and frontend builds and pushed to `origin/production`.
- **Whoosh & Custom Sound Update**: Added `"whoosh"` sound (with optional custom URL override in `BackgroundMusicControl.tsx`), played on lesson transitions and lesson sharing in Play Mode, then deployed both backend and frontend to VPS.
- **Read Like a Pro Character Typing & Auto-Play Enhancement**: Clicking `Read Like a Pro` now automatically starts talking, reads the lesson heading first, then types each line character-by-character (`H-i-, -I -a-m...`) in sync with speech without altering existing slide or mind map modes.
- **Read Like a Pro Rich Transitions**: Enlarged/bolded heading entrance, styled key-point phrases in deep blue/emerald/rose themes, and rendered complete tables, graphs, diagrams, and images on stage in `ProReaderView.tsx`.
- **Read Like a Pro Full Lesson Context**: Updated `CourseReader.tsx` so `Read Like a Pro` always reads the entire lesson's `topic.content` blocks (title, summary, text, highlight/key points, lists, timelines, tables, charts, flowcharts, math, code, images) rather than only mind map cards.
- **Read Like a Pro + Mind Map Combined**: Appended mind map card auto-zoom items after full lesson content in `CourseReader.tsx` so `Read Like a Pro` reads both the entire lesson and the mind map cards.
- **Read Highlights Mode**: Added `Read Highlights` button next to the Play controls in `CourseReader.tsx` that shows the mind map, auto-zooms each card, and reads an elaborated summary matched from the lesson's `topic.content` blocks (`elaborateCardFromTopic`), keeping `Read Like a Pro` (Read Everything) as a separate mode.
- **Read Highlights Complete Key-Point Coverage**: Removed mid-sentence character truncation, spoke highlights sentence-by-sentence so SpeechSynthesis never cuts off, and appended any uncovered `highlight` (key point) blocks.
- **5-Word Rewind & Fast Forward**: Added YouTube-style `-5` / `+5` word skip buttons (`Rewind` / `FastForward` via `skipWords`) beside Play/Pause in `CourseReader.tsx`.
- **Bookmark Pause/Resume & Restart**: Replaced unreliable `speechSynthesis.pause()` with `resumeBookmarkRef` in `CourseReader.tsx` so pausing and clicking Play resumes from the exact line, sentence, and word where it left off, plus a `RotateCcw` Restart button to start from the beginning.

## Edge Neural TTS + S3 `tts-cache/` + Browser Fallback
- **Title**: Edge Neural TTS with S3 Audio Caching & Offline Browser Fallback
- **Requester**: IRISHREX
- **Steps**:
  1. Installed `msedge-tts` in `backend` and added `headS3Object` in `s3.ts` + `POST /media/tts` in `media.ts` to check S3 `tts-cache/<sha256>.mp3` first and only synthesize & upload on first read.
  2. Added `backendApi.media.synthesizeTts` in `client.ts`.
  3. Wired AI Neural Voice playback with `ontimeupdate` word/char sync, session URL cache, `AI Voice` toggle, and automatic fallback to `window.speechSynthesis` when offline or on error in `CourseReader.tsx`.
  4. Verified local backend and frontend builds and pushed to `origin/production`.
- **VoiceSettingsPopover AI Voice, Lag Fix & Sheet Z-Index**: Added `AI Neural Voice` toggle + 8 neural voice models in `VoiceSettingsPopover.tsx` / `voicePrefs.ts`, moved typing animation inside `ProReaderView.tsx` + added TTS prefetching to eliminate lag, incremented `readTokenRef` in `pauseReading` & `skipWords` so audio never keeps playing after Pause, and set `z-[120]`/`z-[130]` on `SheetContent` and `PopoverContent` in `CourseReader.tsx` so the Slides list and popovers appear on top.
- **Stop Generation Button**: Added `stopGeneration` (`stopBatchRef`) and a red **Stop** button in `CourseEdit.tsx` next to `Generating…` so batch lesson generation can be stopped cleanly.
- **Course Language Generation Progress & Stop**: Added segmented live progress bar (blue/red), current lesson indicator, and **Stop** button inside the Course language generation dialog in `CourseEdit.tsx`.
- **Multilingual Play Mode & AI Voice Routing**: Added available-language selector (`English`, `Bangla`, `Hindi`, etc.) in `CourseReader.tsx` that switches slide/lesson content and automatically routes AI Neural TTS (`media.ts`) to the matching language voice (e.g., `bn-IN-TanishaaNeural`, `hi-IN-SwaraNeural`) with S3 caching.
- **Translation Prompt Key Terms Rule**: Updated `translate-lesson` prompt in `client.ts` to always keep key terms, technical terminology, acronyms, and concept names in English while translating explanations into the target language.
- **Corner Case Fixes**: Fallback `effectiveLang` to `"en"` on untranslated slides in `CourseReader.tsx`, reset translation progress stats on language switch in `CourseEdit.tsx`, and reset `stoppingBatch` in `generateOne`.
- **TopicPage Read Mode AI Neural Voice**: Wired `KaraokeReadMode.tsx` to use Edge Neural TTS + S3 `tts-cache/` (chunked <= 2000 chars with background prefetching, HTML5 `<audio>` pause/resume, and automatic browser voice fallback when offline).
- **Regenerate All Translations**: Added `Regenerate all` button (`regenerateAllTranslations`) in `CourseEdit.tsx`'s language generation dialog and strengthened `translate-lesson` prompt in `client.ts` to strictly follow English headings/points/terms instructions.
- **Simple English & Cholito Bhasha Prompts**: Updated `generate-lesson` to use simple, everyday conversational English and `translate-lesson` to strictly use simple, modern Cholito Bhasha (চলিত ভাষা) for Bengali instead of formal Sadhu Bhasha or heavy jargon.
- **Translation Prompt Presets & Regenerate Existing**: Added clickable preset chips (English terms, English headings/points, Simple Cholito Bhasha, Short & easy) in `CourseEdit.tsx` and `TopicEdit.tsx`, plus a **Regenerate existing** button in `CourseEdit.tsx`.
- **Manual Unit Editing & AI Split Sub-Modules**: Made the `UNIT` column inline-editable (`1`, `2`, `3` or `1.1`, `1.2`) in `CourseEdit.tsx`, and turned the Reserialize button into a 2-tab dialog (**Reserialize Order** + **AI Split Sub-Modules**) backed by `split-lesson-submodules` in `client.ts` to analyze oversized modules (e.g. 52 blocks) and divide them into sub-modules without losing any blocks.
- **10-Word Fast Forward, Intra-Lesson Progress & Time Estimates**: Updated fast forward to 10 words (`skipWords(10)`), switched the `CourseReader.tsx` progress bar to live per-lesson completion %, and added estimated per-lesson time (with remaining time) and overall course reading time.

## Memory Entry — Play & Read Lag Fixes, Three.js Video Scenes, Compact Header & Pro Transitions
- **Requester**: sohel
- **State**: completed
- **Steps**:
  1. Eliminated Reading/Play mode lag: converted `ThreeParticleBackground` from 720 separate `Mesh` draw calls to 1 `InstancedMesh` + 30fps throttle, reduced `LessonTerrainBackground` segments (`36x36`) and removed unused lights, capped DPR at `1.25` across Three.js backgrounds, memoized `BlockRenderer` by active word range, removed heavy `blur-3xl`/per-word `motion.span`s in `ProReaderView`, and replaced 35fps `localChars` polling with lightweight 2-char stepping.
  2. Added `PlayModeThreeBackground.tsx` with centered `molecules`, `explosion`, `dna`, and `shapeshift` Three.js scenes, plus `random` auto-cycling and existing `terrain`/`particles`/`orbit` styles.
  3. Compacted `CourseReader.tsx` top bar (removed 3 duplicate language selects, grouped 3D Video Background, Pro Letter Transitions, Audio/Language, and Lesson Tools into a Settings popover).
  4. Added `typewriter`, `slide-left`, `slide-right`, and `scale-pop` transitions in `ProReaderView.tsx` with `auto` (round-robin), `jumble`, and `single` modes.

## Memory Entry — Music Shuffle/Loop/Pause Sync & Scenic 3D Backgrounds
- **Requester**: sohel
- **State**: completed
- **Steps**:
  1. Restored `BackgroundMusicControl` to `<header>` so `<audio>` never unmounts on popover close, added Shuffle mode for multi-track playlists, loop-from-beginning on track end, and pause/resume sync with `speechState === "playing"`.
  2. Added `ocean`, `birds`, `aeroplane` (bottom-left to top-right), and `butterfly` Three.js scenes to `PlayModeThreeBackground.tsx`, `appSettings.ts`, and `CourseReader.tsx`.
  3. Added `paused` prop to `PlayModeThreeBackground`, `LessonTerrainBackground`, `ThreeParticleBackground`, and `ThreePageBackground` so 3D backgrounds pause immediately when reading is paused/stopped.

## Memory Entry — Multi-AI-Voice Jumble in Read Like a Pro
- **Requester**: sohel
- **State**: completed
- **Steps**:
  1. Added `proVoiceJumbleEnabled` and `proVoicePool` to `CourseSettings` in `appSettings.ts`.
  2. Added multi-select AI voice pool + Jumble toggle in `CourseReader.tsx` Settings popover, and wired per-line jumbled voice selection (with language matching and next-line TTS prefetch) in Read Like a Pro mode.

## Memory Entry — Lesson Card MCQ Count & Refresh/Create (Max 10)
- **Requester**: sohel
- **State**: completed
- **Steps**:
  1. Added **AI: create MCQs** / **AI: regenerate MCQs** to `TopicPage.tsx`, `QuizPage.tsx`, and `TopicEdit.tsx` (above Quiz JSON).
  2. Added MCQ count (`X MCQs` / `0 MCQs`) and an admin **Create / Refresh** button (`refreshTopicMcqs`, capped at 10 MCQs max) directly on each lesson card in `CourseDetail.tsx`.

## Memory Entry — Admin-Only Direct DB Endpoints & AI Connector
- **Requester**: sohel
- **State**: completed
- **Steps**:
  1. Created `backend/src/routes/connector.ts` (mounted at `/connector`, protected by `requireAuth` + `requireRole("admin", "super_admin")`) exposing `GET /connector/overview`, `GET /connector/courses/:courseId`, `GET /connector/db/read`, `POST /connector/db/write` (with `topicVersion` backup), and `POST /connector/ai/execute` (Gemini function-calling agent with read/write/repair/renumber/MCQ/whole-course translation tools).
  2. Added `backendApi.connector` in `frontend/src/integrations/api/client.ts` and built `frontend/src/pages/AdminConnector.tsx` (`/admin/connector` in `AdminLayout.tsx` & `App.tsx`) with AI Connector chat + Direct DB Read/Write tabs.
  3. Added token-protected AI Connector Links (`connectorLink` schema in `db.ts`, `GET/POST/PUT/PATCH /connector/link/:token`, and admin-only `GET/POST/DELETE /connector/links`) with link generator, copy-prompt, and revoke UI in `AdminConnector.tsx`.

## Memory Entry — Top-Left Content, Pro Mode Settings Split, No-Mindmap Pro Fix & AI TTS Lag Fix
- **Requester**: sohel
- **State**: completed
- **Steps**:
  1. Moved the lesson list trigger to the top-left of `CourseReader.tsx` with a smaller `h-3.5 w-3.5` icon labeled **Content**, renamed **Read Like a Pro** to **Pro Mode**, and widened the reading stage in `CourseReader.tsx` and `TopicPage.tsx` (`max-w-6xl`).
  2. Split Settings popover into **Pro Mode Settings** vs **Normal / Highlights Settings** so Pro transitions and AI Voice Jumble only appear in Pro Mode.
  3. Fixed `slides` in `CourseReader.tsx` and `playReady` in `CourseDetail.tsx` so lessons without mindmaps/presentations still work in Pro Mode using `lessonText(topic)`.
  4. Added `ttsInFlightRef` promise deduplication and 2-line lookahead prefetch in `CourseReader.tsx` to eliminate AI Voice synthesis pauses/lag between lines.

## Memory Entry — TopicPage Music Mode, Background Graphic Picker & Word Tracker Sync
- **Requester**: sohel
- **State**: completed
- **Steps**:
  1. Extended `BackgroundMusicControl.tsx` with `inline` and `headless` modes synced via `signal:music-prefs` so music stays mounted on `TopicPage.tsx` and is configurable inside Reading Settings.
  2. Added **Background Graphic** (12 presets + Random + On/Off) and **Word Tracker Sync** (`autoWordSync` + `-1/+1` `wordSyncOffset`) to `TopicPage.tsx` Reading Settings.
  3. Updated `KaraokeReadMode.tsx` with character+punctuation-weighted auto-sync, silence compensation, `ttsInFlightRef` deduplication, and `wordSyncOffset` support in both AI Voice and Browser Voice.

## Memory Entry — Whiteboard & Checkerboard Play Mode
- **Requester**: sohel
- **State**: completed
- **Steps**:
  1. Added `WhiteboardSurface` (`whiteboard` | `checkerboard`) to `CourseSettings` in `appSettings.ts`.
  2. Created `WhiteboardView.tsx` to write lesson main points + functions word-by-word with an animated `PenTool` marker cursor, animated SVG drawn arrows connecting sequential points, and a Whiteboard/Checkerboard surface toggle.
  3. Wired `whiteboardMode` into `CourseReader.tsx` (`whiteboardItems` extraction from lesson content, `startReading` playback + 2-line TTS prefetch, progress tracking, header **Whiteboard** toggle, and Settings surface switcher).

## Whiteboard Mode Enhancements (Serpentine Flow, Tables, Auto-Erase & AI Voice Jumble)
- **Requester**: sohel (IRISHREX)
- **Steps**:
  1. Updated `WhiteboardView.tsx` to 2/3-column serpentine flow (Left→Right, Down, Right→Left), zero-scroll auto-fit scaling with device-aware min zoom (`0.72`/`0.65`/`0.60`), and break-down erase animation for older cards.
  2. Updated `CourseReader.tsx` to extract full 2–3 sentence lesson essence, grouped lists, and comparison tables (`formatTableRowSpeech` reading headers + cells).
  3. Enabled `AI Voice Jumble` and `pickProVoice` narrator/language selection in Whiteboard Mode.
  4. Verified `npx tsc --noEmit` & `npm run build`, pushed to `origin/production`, and deployed to VPS.

## Whiteboard Mode MCQs, Rounded Cards, Fonts & Compact Chrome
- **Requester**: sohel (IRISHREX)
- **Steps**:
  1. Added `whiteboardWithMcq` and `whiteboardFont` (`roboto`/`times`/`georgia`/`mono`) to `appSettings.ts` and loaded Roboto in `index.html`.
  2. Added MCQ cards in `WhiteboardView.tsx` with 10s guess countdown, interactive selection, answer reveal, score badge, `rounded-[22px]` corners, and font family support.
  3. Reduced top/bottom margins and footer size in `CourseReader.tsx` for Whiteboard Mode, wired `readBoardAt` MCQ + 10s timer + answer narration, pushed to `origin/production`, and deployed to VPS.

## Whiteboard MCQ Screen, Handwriting Font, 10s Skip & Seekbar
- **Requester**: sohel (IRISHREX)
- **Steps**:
  1. Added dedicated single-question MCQ screen in `WhiteboardView.tsx` and loaded `Patrick Hand` / `Caveat` handwriting fonts in `index.html` & `appSettings.ts`.
  2. Fixed `LessonPresentationSlide.tsx` fallback icon (`icons[slide.layout] || Sparkles`).
  3. Added speed-aware 10-second rewind/fast-forward (`skipBySeconds`) and clickable/hoverable progress seekbar (`describeTrackAt` / `seekToRatio`) in `CourseReader.tsx`.
  4. Verified `npx tsc --noEmit` & `npm run build`, pushed to `origin/production`, and deployed to VPS.
