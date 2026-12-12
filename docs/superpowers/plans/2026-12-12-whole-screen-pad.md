# Whole Screen = Touchpad (gamepad surface) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The profile option "Whole screen" turns the gamepad screen's background into a full
touchpad (existing Keyboard & mouse engine) while controls keep priority — replacing today's
press-A behavior.

**Architecture:** Reuse the `#pad` touchpad engine as a transparent layer under `#game`. When the
profile sets `surface: true`, a `surfaceApply()` helper mirrors it onto a `surface` body class; in
gamepad mode that class shows `#pad-view` full-screen and makes `#game` pass background pointers
through via `pointer-events` (controls stay `auto`). The press-A handler is deleted.

**Tech Stack:** Vanilla HTML/CSS/JS in a WebView (no framework, no test runner). Verification:
`node --check`, a desktop-Chrome harness with a stubbed `TD` bridge, and the real POCO X2 via ADB.

**Spec:** `docs/superpowers/specs/2026-12-12-whole-screen-pad-design.md`

## Global Constraints

- Only `android/app/src/main/assets/web/remote.css` and `remote.js` change; **no HTML changes**
  (`#edit-surface` and `#pad-view` already exist), no changes to the `#pad` engine gesture code,
  the widget Trackpad, the library, or pairing.
- No emoji, no new icons, no text copied from the old Paimon app; the existing i18n label
  "Whole screen" stays as-is.
- Version 3.4.4 / versionCode 30404 (already set); branch `test/3.4.3-options-nudge`; `main`
  untouched.
- Build (cwd `android\`): `$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot"; $env:PATH = "C:\Windows\System32;" + $env:PATH; .\gradlew.bat assembleFullRelease`
- Installer (cwd `windows\`): `$env:TWINDESK_EDITION='full-kvm'; npm run dist`
- Phone: ADB serial `55fa56b0`; run `input keyevent 224` before `adb install -r` (MIUI).

## Review Focus

1. **Editing unchanged with the option ON** (background tap deselects, drags/handles work) →
   Task 2 step 7 asserts deselect + edit still receives pointers.
2. **Controls keep priority** (a finger on a control never reaches the pad) → Task 2 step 5:
   a gesture starting on a control records its control send, no mouse move.
3. **Option OFF leaves the background inert, no A press** → Task 2 step 6: background gesture
   records 0 sends (the deleted handler would have sent a key).
4. **The class is set by profile load, not only by the menu click** → Task 2 step 8: reload,
   reopen the profile, assert `body.surface` without touching the menu.
5. **Real touch behaves on the device** (not just synthetic events) → Task 3 steps 4-6
   (screenshots: visuals unchanged, control drag, edit deselect).

---

### Task 1: The surface layer (CSS + JS)

**Files:**
- Modify: `android/app/src/main/assets/web/remote.css` — new block after the touchpad section
  (after line 33, `#kbd` rule)
- Modify: `android/app/src/main/assets/web/remote.js:1028-1041` (`layoutApply`/`save`),
  `remote.js:1598-1600` (`surfaceLabel`/onclick), `remote.js:2300-2315` (press-A handler)

**Interfaces:**
- Produces: body class `surface` ⇔ `layout.surface === true`; global function
  `surfaceApply(): void` (hoisted, callable from `layoutApply` and the menu handler).

- [ ] **Step 1: Add the CSS block** (one comment line + these rules, grouped):

```css
/* Whole screen = touchpad (per profile): the pad engine lies under the controls, which keep
   priority; off only while editing — the menu option, design 2026-12-12. */
body.gamepad.surface #pad-view { display: flex !important; top: 0; padding: 0; gap: 0; z-index: 0; background: transparent; }
body.gamepad.surface #pad-view > :not(#pad) { display: none !important; }   /* #keys, #clicks stay out of the gamepad */
body.gamepad.surface #pad { border: 0; border-radius: 0; background: transparent; }
body.gamepad.surface #pad > span { display: none; }                          /* no hint text under the controls */
body.gamepad.surface:not(.editing) #game { pointer-events: none; }
body.gamepad.surface:not(.editing) #game [data-unit] { pointer-events: auto; }
```

Specificity notes (do not "simplify"): the first rule must beat `body:not(.pad) .pad-only
{ display: none !important }` (the ID does that); the `:not(.editing)` is what keeps editing at
full `pointer-events` without a competing override rule.

- [ ] **Step 2: JS — `surfaceApply` + its two call sites**

Add after `const save = ...` (line 1041): `function surfaceApply() { document.body.classList.toggle('surface', layout.surface === true); }`
Call `surfaceApply();` as the last line of `layoutApply` (line 1040), and inside the
`#edit-surface` onclick after `layout.surface = !layout.surface;` (line 1600).

- [ ] **Step 3: JS — delete the press-A handler and fix its comment**

Delete lines 2300-2315 (comment "Whole screen (a profile option): … presses A", `surfaceHeld` /
`surfacePad`, the `pointerdown` listener, `surfaceUp`, and the `pointerup`/`pointercancel`
listeners). Keep everything from line 2317 (`// ---- the phone's motion`) on. Update the comment
above `surfaceLabel` (line 1598) to say the option makes the whole screen a touchpad.

- [ ] **Step 4: Syntax + static checks**

Run: `node --check android\app\src\main\assets\web\remote.js` → expected: no output (pass).
Run: grep `surfaceHeld|surfacePad` in `remote.js` → 0 matches.
Run: grep `surfaceApply` in `remote.js` → 3 matches (definition + 2 calls).

- [ ] **Step 5: Commit**

```bash
git add android/app/src/main/assets/web/remote.css android/app/src/main/assets/web/remote.js
git commit -m "feat: whole screen option = touchpad layer under the gamepad controls"
```

---

### Task 2: Functional test in the desktop-Chrome harness

**Files:**
- Sync: copy repo `remote.html`, `remote.js`, `remote.css` into
  `C:\Users\franc\AppData\Local\Temp\opencode\paimon-web-harness\`; rebuild
  `remote-harness.html` = the current `remote.html` with the harness stub block (old harness
  lines 303-321: `window.TD = {...}` + `window.__profiles`) inserted just before
  `<script src="remote.js">`.
- Server: restart `C:\Users\franc\AppData\Local\Temp\opencode\harness-server.js` (or
  `python -m http.server 8098` in the harness dir if it's gone).

**Interfaces:** Consumes Task 1's `surface` class and `surfaceApply`. Uses the browser tool.

- [ ] **Step 1: Rebuild the harness, start the server, open the page** (browser tool), confirm
  the library view renders with the "Ma manette" tile.
- [ ] **Step 2: Flow to the option** — open the profile → `Edit` → ⋯ menu → click
  `Whole screen` → assert the button has class `on`, then `Done`.
- [ ] **Step 3: Instrument** (page console): wrap `TD.send`, `TD.pad` and `TD.move` to push their
  arguments into `window.__sends` (covers mouse moves, keys and stick values); shim
  `Element.prototype.setPointerCapture = () => {}` (synthetic events have no active pointer).
- [ ] **Step 4: Background gesture with the option ON** — dispatch `pointerdown`,
  several `pointermove` (clientX/Y ±40), `pointerup` on `#pad` → assert
  `__sends` contains ≥1 message with `t` starting `remote.` (mouse move) and **no** key-down
  message. Also assert `document.body.classList` contains `surface`.
- [ ] **Step 5: Control priority** — same gesture dispatched starting on a control element (the
  joystick `c2`) → assert a control (stick) send is recorded and no mouse-move from the pad.
- [ ] **Step 6: Option OFF** — reopen menu, click `Whole screen` off (class gone), `Done`,
  repeat the background gesture → assert `__sends` stayed empty.
- [ ] **Step 7: Editing intact with the option ON** — toggle ON, `Edit`, dispatch a background
  `pointerdown` → assert the selection cleared (no `#game [data-unit].sel`, edit bar hidden if a
  control was selected) and that entering edit still shows handles for a selected control.
- [ ] **Step 8: Profile-load path** — with the option left ON, reload the page, reopen the
  profile (no menu click) → assert `body` has class `surface` and `window.__layout` (saved by
  `TD.setLayout`) contains `"surface":true`.

---

### Task 3: Real-device verification (POCO X2)

**Files:** none (verification only). Screenshots go to `C:\Users\franc\AppData\Local\Temp\opencode\`.

- [ ] **Step 1: Build the APK** (cwd `android\`, command in Global Constraints) → expect
  `BUILD SUCCESSFUL`; note `paimon-full-release.apk` size.
- [ ] **Step 2: Install** — `adb -s 55fa56b0 shell input keyevent 224` then
  `adb -s 55fa56b0 install -r ...` → `Success`; `dumpsys package com.twindesk.android` →
  `versionName=3.4.4`.
- [ ] **Step 3: Option state in the UI** — launch → Gamepad → open "My gamepad" → `Edit` → ⋯
  → screenshot showing `Whole screen` in its on/off state; toggle it on if needed; screenshot.
- [ ] **Step 4: Play mode visuals** — `Done` → screenshot: controls visible, background plain
  (no hint text, no stray layer, top bar and profile name intact).
- [ ] **Step 5: Real touch** — swipe a finger across the empty background (ADB `input swipe`
  with a short duration) → screenshot: nothing moved/broke. Controls still respond: drag the
  joystick knob → screenshot.
- [ ] **Step 6: Editing regression** — `Edit` → tap the background → screenshot showing
  deselection (edit box state) → drag the control → new position shown → handles appear →
  screenshot. `Test` from the menu → test bar appears → screenshot → exit.
- [ ] **Step 7: Keep the best screenshots** (option ON in menu, play mode, edit deselect) for
  the report.

---

### Task 4: Release the 3.4.4 batch + Plane + BRAIN

**Files:** `CHANGELOG.md`, `android/app/build.gradle.kts`, `windows/package.json` (already
bumped), git tag, GitHub release, Plane comments, BRAIN files.

- [ ] **Step 1: Final checks + commit everything** — `node --check remote.js`; `git status`;
  commit all pending 3.4.4 work (floating nudge pad, top-right compact bar, type-name titles,
  this feature, changelog, version bump, spec + plan docs) on `test/3.4.3-options-nudge`.
- [ ] **Step 2: Build the Windows installer** (cwd `windows\`, command in Global Constraints) →
  expect `windows\dist\Paimon-FullKVM-Setup-3.4.4.exe`; record exact byte sizes of APK + exe.
- [ ] **Step 3: Push + tag** — push branch and tag `v3.4-test4` (GitHub token: releases API,
  same as v3.4-test3; do not touch test1/test2 releases).
- [ ] **Step 4: Prerelease** — create prerelease `v3.4-test4` with assets
  `paimon-3.4.4.apk` + `Paimon-FullKVM-Setup-3.4.4.exe`; verify each download with a ranged
  request (HTTP 206, length matches the local size).
- [ ] **Step 5: Plane** (API key + base in project context) — dated correction comment on #43
  (nudge is now a separate floating pad, per FRANKYB's feedback), dated comment on #64 (gap #3
  « écran entier = pavé » implemented in 3.4.4; #64 stays open, awaiting FRANKYB), version line
  on #49 (3.4.4 / v3.4-test4 + asset sizes).
- [ ] **Step 6: BRAIN** — session log
  `Memory/sessions/2026-12-12-whole-screen-pad-#2.md`, append `log.md` `[#2]`, add the 3.4.4
  row to `custom/project-paimon.md`, refresh `BRAIN_STATE.md` "Dernières actions", run
  `python tools/lint.py` (target 0 orphan / 0 broken; decayed noted as-is).
- [ ] **Step 7: Short French report** — what was built, verified how, sizes, link.
