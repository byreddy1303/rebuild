# Handoff: rebuild redesign, direction B ("Exam hall")

Written 2026-12-11 to start this work in a new chat. Read [AGENTS.md](../AGENTS.md) first; its rules
come before anything here.

**Paste this to start the new chat:**

> Read docs/redesign-b-handoff.md and AGENTS.md, then continue the direction B redesign. Start by
> confirming the step 1 settings with me.

## 1. Where things stand

- The user chose **direction B, "Exam hall"**, and said they like the **"B · Today (light)"** board
  most. Build that look in the app, not directions A or C.
- The design canvas with all directions and screens is a claude.ai artifact:
  https://claude.ai/artifact/TERw3kvxSKs8ThNHeL8tws (slug `d46da393-969d-4b2d-9403-e81a524f5282`).
  It is made from a type, so read it with `list_files` and `read_file`. `Today.dc.html` is the Today
  screen (props `direction` A/B/C and `mode` light/dark); `TodayB.dc.html` shows it as B, light.
- Build order steps 1–8 (section 9) are committed: the settings, the five-place menu, the first
  pass of the word list, Geist with `DESIGN.md`, the B colours, the B sidebar, Today in the B layout
  and the practice focus view. Ideas 8–14 are next, when the user picks them.
  `/Applications/rebuild.app` was reinstalled on 2026-12-12 with steps 1–8 and the project rename
  (commit 18146bb; old apps in `app-backups/rebuild-before-step8-20261212.app` and
  `rebuild-before-seedfix-20261212.app`, database backup
  `backups/rebuild_before_rename_20261212-013853.db`).
  The latest reinstall was on 2026-12-15 at 19:02 with graded Debrief walkthroughs and
  walkthroughs for finished tests (commit 0567fe4; old app in
  `app-backups/rebuild-before-graded-debrief-20261215.app`, database backup
  `backups/rebuild_before_graded_debrief_20261215-190141.db`). Before it that day: PYQ practice
  sets in Previous tests (commit ce1a7e3; old app in
  `app-backups/rebuild-before-practice-sets-20261215.app`, database backup
  `backups/rebuild_before_practice_sets_20261215-124513.db`), and before that Previous tests
  (commit a1413da; `app-backups/rebuild-before-previous-tests-20261215.app`,
  `backups/rebuild_before_previous_tests_20261215-092601.db`).
- The project was renamed from HETU to rebuild on 2026-12-12: the GitHub repository is now
  `byreddy1303/rebuild`, the data folder `~/Library/Application Support/rebuild` with `rebuild.db`,
  the bundle id `com.rebuild.app`. Names outside this Mac keep "hetu" because renaming them would
  break the hosted services (Vercel `hetu-app` and `hetu-python-api`, the `hetu-staging` resources,
  the `HETU_BACKUP_*` GitHub secrets, hosted database triggers, the encrypted-backup format labels,
  the Android preferences file and Firebase project, `render.yaml`). Four record-ID seeds also keep
  "hetu" on purpose (see `backends/python/tests/test_stable_id_seeds.py`): changing them gives saved
  records new IDs and duplicates them.
- The old fonts never actually showed: the CSS asked for "Bricolage Grotesque" and the others, but
  Fontsource registers them as "… Variable", so the app fell back to the system font. Geist is now
  named once in `src/index.css` (`--font-display`, `--font-sans`, `--font-mono`) and loads.
- The user added seven design plugins to their account (section 3). They are used as working
  checklists for every step below.
- Step 2 (a review of the current Today screen) is done; the findings are in section 5.
- The user approved ideas 1–7 from the second canvas (section 8) and asked to start with the menu
  and the word list.

## 2. Rules that matter for this work

- Local rebuild only. Never use the hosted site, cloud account or remote connector.
- Verify UI changes on a **copy** of the data folder (section 10), never the live data.
- Never commit paid coaching content (test images, OCR text, `tests.json`, `test-series-bank.json`),
  the local database or private study data to this public repository. Only code and docs go
  into it. Those files are backed up only to the private `byreddy1303/rebuild-backup` with
  `scripts/backup-to-github.sh`.
- Mockups, canvases and screenshots shared outside this Mac use synthetic content only: no paid
  question text and no learner's name.
- Work on `main` in this checkout (no worktree, no other branch). After each finished change, run the
  checks, commit and `git push origin main`.
- Ask before every reinstall of `/Applications/rebuild.app`. One OK covers one reinstall.
- Never answer a drill, change historical attempts or open a sealed exam. During an active or paused
  exam the coaching hold stays on.

## 3. The design plugins and how to use them

Enabled on the account: **frontend-design**, **Design**, **UI Design Review**, **Website Design**,
**VectorLab UI/UX Skills**, **Superdesign** and **Figma**.

In the first chat only Figma loaded; in the next one all seven loaded as skills. First check the new
chat's skill list (for example `frontend-design:frontend-design` or `ui-design-review:ui-review`). If
they are listed, call them with the Skill tool. If not, the desktop app keeps a copy of every plugin
on this Mac, and the `SKILL.md` files can be read and followed directly:

```bash
R=$(ls -d "$HOME/Library/Application Support/Claude/local-agent-mode-sessions"/*/*/rpm | head -1)
for p in "$R"/plugin_*; do
  echo "$(python3 -c 'import json,sys;print(json.load(open(sys.argv[1]))["name"])' "$p/.claude-plugin/plugin.json")  $p"
done
find "$R" -name SKILL.md | sort
```

How each one fits:

| Step                | Skills                                                                                                                                                                                                                                                                       | What it gives rebuild                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1. Set the rules    | VectorLab `setup/setup-ui-ux-skills`; Website Design `web-design-system`; Design `design-system`                                                                                                                                                                             | `.ux-profile.md`, a short `## UI/UX skills` block in AGENTS.md, and a `DESIGN.md` for B |
| 2. Review           | UI Design Review `ui-review`; Design `design-critique` and `accessibility-review`; VectorLab `audit/ux-audit` and `visual-taste/anti-slop`                                                                                                                                   | A ranked fix list per screen (done for Today, section 5)                                |
| 3. Build            | `frontend-design`; VectorLab `interaction/page-patterns`, `visual-taste/viewports`, `interaction/surfaces`, `interaction/keyboard`, `feedback/empty-states`, `feedback/loaders`, `voice/errors`, `voice/labels`, `voice/verbs`, `animation/reduced-motion`; Design `ux-copy` | The B screens: sidebar and Today first                                                  |
| 4. Polish and check | UI Design Review `ui-polish`; Design `accessibility-review`; VectorLab `ux-audit`                                                                                                                                                                                            | Fixes checked at 375 and 1440 px, light and dark, keyboard only                         |

Leave out **Superdesign**, **Figma** and the optional **UXKIN** library unless the user asks: they send
screens or code to outside services. The Design plugin also lists Slack, Linear, Notion and similar
connectors; they are not needed.

Points from these skills that apply directly:

- `frontend-design` lists the commonest "AI-made" tells: all-caps labels above headings, meta text
  joined with " · ", a "→" on buttons, a big number with a small label, monospace for small labels,
  identical rounded cards with the same soft shadow, gradient washes. Spend boldness in one place.
- `ui-review`: render it for real (phone 375, tablet 768, desktop 1440, light and dark, keyboard
  only, every state), then report must fix / should fix / nice to have, and fix only what the user
  picks.
- VectorLab: name the page pattern before writing markup, pass 375 and 1280 px, run `ux-audit`
  before finishing UI work.
- Words: plain verbs and sentence case; a button says what happens; errors say what happened and how
  to fix it; an empty screen points to the next action.

## 4. Step 1: settings (written to `.ux-profile.md` on 2026-12-11)

For VectorLab's setup (it interviews one section at a time and leads with the recommended answer):

- **Look:** Stripe (clear type, calm depth, clean data tables), the closest of its reference styles
  to B.
- **Bans:** VectorLab's default list (glass blur, rainbow buttons, cartoon empty states, decorative
  pills on static text, icons in inputs) plus the tells listed in section 3.
- **Accessibility:** WCAG 2.1 AA.
- **Voice:** warm and plain, like a calm coach before an exam.
- **Icons:** Lucide (`lucide-react` is already used everywhere).

The setup writes `.ux-profile.md` at the repo root and adds a `## UI/UX skills` block to AGENTS.md
(there is no CLAUDE.md). Then write `DESIGN.md` (Website Design's format: colour roles, type scale,
spacing, radius, shadows, components with their states, light and dark) from section 6, and put the
same values into the CSS variables and the Tailwind theme.

## 5. Step 2: review of the current Today screen (2026-12-11)

Checked on the data copy at 1440×900 and 375×812, light and dark, keyboard only.

Must fix:

1. **The main task is buried.** With an exam open, Resume exam sits below the phase card and four
   target tiles: at the fold on desktop and more than a screen down on a phone. "Start retrieval" is
   also a filled button, so two main buttons compete.
2. **A normal state looks like an error.** The exam hold shows as red text ("Repair focus could not
   load. Finish your saved exam before opening coaching or starting another check."). The backend's
   409 from `skill_coach.py` is the hold working as designed. Show the calm note from the B board
   instead.
3. **Tap targets are too small on a phone.** 28 controls are under 44×44 px (search 36, theme toggle
   32, countdown chip 31 tall, tile buttons 34 tall, "Change daily goal" 20 tall, "Why this?" 24
   tall).
4. **Contrast in light mode.** The red "re-attempts due" labels are 3.8:1; "Debrief before new work"
   4.2:1 and the exam date 4.3:1, all at 11–12.5 px. Dark mode passed.

Should fix:

5. **Too much on one screen.** 29 controls; the page is 2.3 screens tall on desktop and 4.2 on a
   phone (phase card, four tiles, pace text, the queue, the subject list, a balanced-session panel,
   three "Keep learning" cards, shortcuts). Today should show the next step and today's plan; the
   subject list belongs on Progress.
6. **No type or shape system.** 15 font sizes, most text 11–12.5 px, and 10 different corner radii.
7. **Generic look.** 8 all-caps labels, a "→" on 9 buttons, 11 " · " strings, "READY FOR PYQS"
   pills, and three gradient-tinted "Keep learning" cards. The B board repeats some of these (" · "
   strings, the big countdown number, small monospace labels); drop them in DESIGN.md.

Nice to have:

8. The phone tab bar has seven items and the phase timeline labels get cut off.

Already good: a clear 2 px focus ring, no sideways scrolling on a phone, real and specific numbers.

## 6. Direction B values (contrast checked with the dataviz validator)

**Type:** Geist for headings, UI and questions (headings 600, letter-spacing −0.025em) and Geist Mono
where code or keys need it; tabular numbers for figures. Fontsource family names: `'Geist Variable'`
and `'Geist Mono Variable'`.

| Role                  | Light                                         | Dark                       |
| --------------------- | --------------------------------------------- | -------------------------- |
| Background            | `#F5F6F8`                                     | `#0A0C10`                  |
| Surface (cards)       | `#FFFFFF`                                     | `#111418`                  |
| Sunken                | `#EEF0F3`                                     | `#171B21`                  |
| Border                | `#E3E6EB`                                     | `#232831`                  |
| Line (stronger rule)  | `#CBD2DC`                                     | `#343B47`                  |
| Text                  | `#0F172A`                                     | `#E8EBF0`                  |
| Text, secondary       | `#475569`                                     | `#A6AFBD`                  |
| Text, tertiary        | `#5E6B7E`                                     | `#8892A3`                  |
| Accent (fill)         | `#2F55E4`, white label                        | `#7C9CFF`, label `#0B1433` |
| Accent text           | `#2A4FD6`                                     | —                          |
| Accent tint           | `#E8EDFD`                                     | `#19213A`                  |
| Sidebar / active item | `#FFFFFF` with `#E3E6EB` hairline / `#EEF0F3` | — / `#171B21`              |

Status (shape and colour, never colour alone):

| Status  | Light                                                           | Dark                                                         |
| ------- | --------------------------------------------------------------- | ------------------------------------------------------------ |
| Correct | fill `#1D8448` (white text 4.72:1); text `#17693A` on `#E2F0E6` | fill `#43C982` (text `#06210F`); text `#5BD596` on `#14302A` |
| Wrong   | fill `#CF3A2C`; text `#A8271B` on `#FBE4E0`                     | fill `#FF6E60`; text `#FF8679` on `#3A1C24`                  |
| Marked  | fill `#7650D1`; text `#5B3BB0` on `#ECE6FA`                     | fill `#B497FF` (text `#1B1036`)                              |

Subject families, in this fixed order: light `#257DE0 #F47230 #00B894 #F2A600 #EE7FAC`; dark
`#338CED #E76624 #00A888 #D28E05 #E24D8B`.

Checked pairs that passed: light accent text on tint 5.63:1, tertiary text on background 5.00:1 and
on sunken 4.74:1; dark 6.10, 5.88 and 5.50. Validate any new pair before using it.

**The B · Today (light) board:**

- **Sidebar, 240 px:** white with a 1 px `#E3E6EB` right border, padding 22/14. Brand mark and
  "rebuild" in Geist 22 px. A 40 px "Search or jump" button (radius 10, sunken background, ⌘K hint).
  Nav items 42 px tall, radius 10, 15 px; the active item has the sunken background, text colour,
  600 weight and an accent icon. A countdown card at the bottom (sunken, radius 14, exam date, days
  left, a 4 px accent progress bar), then Settings.
- **Main area:** padding 30/40/36, gap 20. Date (14 px, secondary) above a 38 px greeting, with a
  40 px "Plan my day" secondary button on the right.
- **Hero card** (surface, 1 px border, radius 20, padding 24/28): "Next up" (13 px 600, accent text),
  a 30 px title, a 14 px meta line, a 10 px segmented progress bar (correct / marked / wrong /
  unanswered) with a legend, the primary "Resume exam" button (46 px, radius 12, 16 px 600, play
  icon, "or press Return"), a 140 px ring showing time left, and a calm note on the sunken
  background: "Practice packs wait while an exam is open, so your score stays honest. They unlock
  when you submit."
- **Below, two columns (min 340 px):** "Today's plan" rows (status ring, 15 px title, 13 px meta,
  subject dot, time on the right) and a "Re-attempt ladder". Use the real stages from
  `src/lib/recovery-engine.ts` (D3, D10, D30, Transfer, Mastered); the board's D1–D30 labels were
  illustrative.

## 7. Code map

- **Today (local mode):** `src/router.tsx` loads `src/components/dashboard/LocalStudyDesk.tsx` for
  the index route. It renders `PageHeader`, `MissionBoard`, `TodayActions`, `CoverageMap`
  ("Where the marks are"), `DailyPracticePlan` inside a details panel, "Keep learning" cards and
  shortcuts.
  - `src/components/progress/MissionBoard.tsx`: phase card, four target tiles, pace line. Styles in
    `src/components/progress/study-signals.css`.
  - `src/components/dashboard/TodayActions.tsx`: "Next up", time budget, the exam hold message, the
    first action and the queue.
  - Exam hold: `backends/python/app/services/skill_coach.py` (409),
    `learning_concept_bridge.py` (`exam_in_progress`, `held_for_exam`), `daily_brief.py`.
- **Shell:** `src/components/layout/Nav.tsx` (items from `src/lib/local-navigation.ts`, plus a Tools
  group), `Shell.tsx` (topbar, ⌘K search, Ctrl+B), `TopRightControls.tsx` (countdown chip, sync
  state, theme toggle), `WorkspaceSearch.tsx`.
- **Theme layers**, later ones win: `src/index.css`, `src/workspace.css`, `src/study-theme.css`
  (imported after index.css in `src/main.tsx`; it sets the current light and dark variables), and
  `src/components/layout/workspace-shell.css` (sidebar and topbar). Also `src/lib/theme.ts`
  (`THEME_COLORS`) and `tailwind.config.js` (colours map to `rgb(var(--color-*) / <alpha-value>)`;
  fonts `display`, `sans`, `mono`; radii sm 6, default 10, lg 16).
- **Fonts:** Geist and Geist Mono are imported at the top of `src/index.css` and named once there
  (`--font-display`, `--font-sans`, `--font-mono`); Tailwind and every stylesheet use those
  variables. The chart ticks in `src/components/dashboard/SurfaceTrendChart.tsx` name
  `'Geist Mono Variable'` directly because they are SVG attributes. The standalone pages under
  `public/gate-topper-notes/linear-algebra-lab/` keep their own fonts.
- About 1,000 `text-[Npx]` classes are spread through the app. A type-scale codemod is a later,
  separate step.

## 8. Ideas 1–7, approved 2026-12-11

In a later chat the design plugins loaded as real skills. Running them on the app (data copy, 1440
px) and the B boards gave fourteen ranked ideas, drawn on a second canvas:
https://claude.ai/artifact/KmLw9euoUYrkn1Qu5aJpys (slug `97f5819b-aa95-4fe5-8e28-77bf27514536`;
boards for Today, the practice focus view and Mistakes). The user approved ideas 1–7 for the build
plan and asked to start with the menu and the word list:

1. **Five places in the menu:** Today, Practice, Mistakes, Tests, Progress. Tools, Knowledge and the
   Review hub move into ⌘K search and into context.
2. **One word per idea:** the word list in `.ux-profile.md` (re-attempt, Mistakes, practice set,
   test, debrief).
3. **Practice in a focus view:** one question per screen, menu hidden; 1–4 choose, Return checks,
   S skips, M marks.
4. **How sure, before the reveal:** one tap, Sure, Unsure or Guess (Q, W, E); guesses stay out of
   "right first try".
5. **Why it went wrong, in one key:** Concept, Misread, Calculation, Ran out of time, Guessed; the
   question arrives in Mistakes already sorted.
6. **Today answers two questions:** what now (start from "How long do you have?") and can I still
   finish (needed per day against the last seven days, with "Rebalance my plan").
7. **A backlog becomes a schedule:** "Spread over N days" as a button that shows the new daily
   number first.

The step 1 settings held up against the skills, with two additions: Linear-style density only in
the Mistakes and Tests lists, and the word list in the voice section.

## 9. Build order

1. Settings: `.ux-profile.md` (with the word list) and the `## UI/UX skills` block in AGENTS.md.
2. Idea 1: the five-place menu on desktop and phone; everything else reachable from ⌘K.
3. Idea 2, first pass: the word list in the menu, ⌘K, Today and the Mistakes page. A full copy
   sweep of the remaining screens follows with each screen's rebuild.
   Done: `/review` now redirects to `/reattempts` (titled Mistakes). The old Review hub's links
   (practice packs, skill practice, concept checks, follow-ups) are in ⌘K until the Mistakes split
   pane (idea 8) brings them back onto that page.
4. `npm install @fontsource-variable/geist @fontsource-variable/geist-mono`; swap the font imports
   and Tailwind font families; replace the hard-coded old font names. Write `DESIGN.md` from
   section 6.
   Done: the three old font packages were removed. `DESIGN.md` adds what section 6 left open: a
   control border that reaches 3:1, hover and disabled states, a 7-size type scale on the
   typography skill's 16 / 14 / 12 px base (the board's 15, 13 and 22 px map to 16, 14 and 24), a
   4 px spacing scale and four radii. The app itself still renders about 12 sizes, many below 12 px,
   and the weights 450 and 550; the type-scale step fixes that, not the font swap.
5. Put the B values into `study-theme.css`, `theme.ts` and Tailwind, light and dark.
   Done: every `--color-*` token in `study-theme.css` now holds a B value (light and dark), plus
   new `line`, `control`, `accent-text` and `subject-1`…`5` tokens with Tailwind names. 128
   contrast pairs were checked; none is below target. Status and ink tokens use text-safe values
   (see DESIGN.md). Shared Input, Select and Textarea use the control border. Cards lost their
   shadow; floating panels share one `shadow-lift` under 8% opacity. Left for later: the old plum
   rules in `workspace-shell.css` and the garnet `:root` palette in `index.css` (both overridden),
   the daily brief window's own palette, and raw inputs that still use `border-border`.
6. Restyle the sidebar like the board. Its links are 40 px tall today; make them 44 px (the
   profile's target size).
   Done: the sidebar is 240 px, white with one hairline (dark: the background colour), with a 44 px
   "Search sections" button, five 44 px places (active: sunken, 600, accent icon), and the exam
   countdown card and Settings at the foot. The plum rules and the stacked overrides are gone;
   the sidebar's styles now live only in `workspace-shell.css`. The top bar hides its search and
   countdown while the sidebar is open. Left out on purpose: the board's 4 px bar on the countdown
   card (nothing defines what it measures yet) and the count badge on Mistakes (105 due would
   alarm more than help; decide with the Mistakes screen). The tagline under the brand is gone (it
   was 11 px).
7. Rebuild Today in the B layout with ideas 6 and 7, fixing review findings 1–7. Drop the arrow
   icons on the tile buttons ("Start re-attempts", "Start 10 · …"): the profile bans them.
   Done (Pattern 4, dashboard). "Next up" comes first with the page's only filled button; the
   exam hold (a 409 from the coaching check) is a calm note, not a red error (findings 1, 2).
   The mission board became "Today's plan" (four rows, outlined 44 px actions, no arrows, no
   phase pill, no big countdown) and "Can I still finish?" (idea 6: unseen, needed per day and
   the real count of new PYQs over the last seven days, `PaceTarget.lastSevenDays`). Idea 7: a
   re-attempt backlog shows "Spread to 8 a day", which opens Mistakes, where the spread button now
   says the same. The subject list, "Keep learning" cards, shortcuts and the practice-lab link
   left Today (Progress, the menu and ⌘K have them); the balanced-session builder stays as one
   collapsed row. Every control on Today is 44 px or more at 375 px, including the phone top bar
   (finding 3), whose blurred background is now solid. Today is 1.6 screens tall at 1280×800 and
   2.4 at 375 (was 2.3 and 4.2). Not done: "Rebalance my plan" (the button changes the daily goal
   in Settings for now); the shell's 40 px, 13 px buttons app-wide (`.workspace-shell .u-button`
   in `workspace.css`), overridden only on Today; and the phase timeline on narrow phones.
8. The practice focus view with ideas 3–5.
   Done (Pattern 3, a form as a wizard; `PracticeFocus.tsx`, `practice-focus.css`). The one-question
   practice view hides the menu (`useUiStore.practiceFocus`, `data-practice-focus` on the shell) and
   has its own bar: "Save and exit", the set, "Question N of M", a mark per question and the timer.
   Idea 3: keys 1–9 choose, Return checks or goes on, S skips at once, C opens the calculator; M
   was left out because practice has no marking. Idea 4: "How sure are you?" Sure, Unsure, Guess
   (Q, W, E) is now required before the check; they save as high, medium and low confidence, and
   Unsure and Guess save as 50/50, which already stays out of "right first try". Idea 5: "What went
   wrong? One key is enough." keeps the five saved reasons (concept, formula, reading, computation,
   strategy) under short names, so Mistakes sorts them as before; the fix line is now optional, and
   Next saves the reason. The receipt lost its pills and " · " and says how sure. "Pause practice"
   inside a set is now "Save and exit" everywhere. Not done: the multiple-questions view keeps its
   old answer panel (High, Medium, Low, and "Commit & reveal key"); option rows with text only show
   for questions whose options are text, not images; the earlier-attempts row left the focus view.
9. After each step: check at 375 and 1440 px, light and dark, keyboard only; run `ux-audit` and the
   accessibility check; `npm run test`, `npm run lint`, `npm run typecheck`, `npx prettier --check`
   on changed files; commit and `git push origin main`. Ask before any reinstall.

Later: ideas 8–14 from the canvas (Mistakes split pane, Tests as one table, a debrief that starts
with time, paused sets that close themselves, the exam states as the one bold element, a text size
setting, phone with five tabs and search), the exam hall and result, the type-scale codemod.

## 10. Running the preview on a data copy

```bash
# 1. Copy the live data folder into this chat's scratchpad (read-only access to the live DB).
D="<scratchpad>/rebuild-data"; L="$HOME/Library/Application Support/rebuild"
mkdir -p "$D" && sqlite3 "file:$L/rebuild.db?mode=ro" ".backup '$D/rebuild.db'"
cp "$L/test-series-bank.json" "$D/" && rsync -a "$L/test-series/" "$D/test-series/"

# 2. Backend on port 8799 against the copy (run in the background).
cd backends/python && env -u PYTHONHOME REBUILD_DATA_DIR="$D" ENVIRONMENT=local MAINTENANCE_MODE=false \
  DATABASE_URL="sqlite+aiosqlite:///$D/rebuild.db" APP_URL=http://127.0.0.1:8799 API_URL=http://127.0.0.1:8799 \
  CORS_ORIGINS=http://127.0.0.1:8799,http://localhost:5173,http://127.0.0.1:5173 TRUSTED_HOSTS=localhost,127.0.0.1 \
  CLERK_SECRET_KEY= CLERK_JWT_KEY= CLERK_WEBHOOK_SECRET= MCP_RESOURCE_URL= CLERK_OAUTH_ISSUER= \
  UPSTASH_REDIS_REST_URL= UPSTASH_REDIS_REST_TOKEN= KV_REST_API_URL= KV_REST_API_TOKEN= \
  R2_ACCOUNT_ID= R2_ACCESS_KEY_ID= R2_SECRET_ACCESS_KEY= R2_BUCKET= R2_PUBLIC_BASE_URL= SENTRY_DSN= \
  PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
  .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8799 --no-proxy-headers

# 3. Vite against that backend (run in the background), then open http://localhost:5173/
env VITE_BACKEND=fastapi VITE_LOCAL_MODE=true VITE_API_URL=http://127.0.0.1:8799 \
  VITE_CLERK_PUBLISHABLE_KEY= npx vite --port 5173 --strictPort
```

The copy has an open exam, so Today shows the exam hold. Do not resume or submit it there.

## 11. Reinstalling the desktop app (only after the user says yes)

1. Check for an active or paused exam in the live database (read-only) and say so to the user.
2. Back up the live database:
   `sqlite3 "$L/rebuild.db" ".backup '$L/backups/rebuild_before_<change>_<timestamp>.db'"`.
3. Build: `npm run desktop:pack` (output: `release/mac-arm64/rebuild.app`).
4. Quit the app: `osascript -e 'tell application "/Applications/rebuild.app" to quit'` and wait until
   it has exited.
5. Move the old app to `$L/app-backups/rebuild-before-<change>-<date>.app`, then
   `ditto release/mac-arm64/rebuild.app /Applications/rebuild.app`.
6. `open /Applications/rebuild.app` and wait until `http://127.0.0.1:8765/health/ready` reports
   `"storage":"local"`.
