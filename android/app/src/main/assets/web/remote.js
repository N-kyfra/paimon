// TwinDesk — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
// The Remote page (RemoteActivity): this device as the computer's touchpad and keyboard, or a
// gamepad whose sticks and buttons press the computer's keys. Everything goes out as remote.*
// (relative, like the computers' own mouse and keyboard sharing); the computer answers
// remote.state (whether it takes input from here). opts come from Remote.kt.
//   touchpad  slide = move (never clicks) · tap = left click ("Tap to click", on unless switched off)
//             hold = right click · two fingers = scroll · two-finger tap = right click · three-finger tap = middle click
//   gamepad   left stick = four keys (WASD) · right stick = the mouse · buttons = their keys; or, when
//             the computer takes it as a real gamepad (remote.state pad: Remote › Real gamepad there),
//             the sticks, triggers and buttons as they are (remote.pad); or, while a computer is
//             connected to this device as a Bluetooth gamepad (opts.bt: BtPad.kt), as HID reports (TD.pad)
//   air mouse hold the big area and point: the pointer follows the phone as it turns (the gyroscope)
//             · a quick tap = left click · Left click held + turning = a drag · the strip = scroll
//   present   Next / Previous (Page Down / Page Up, which every slideshow app takes; Android's volume
//             keys too) · Start, Black screen, End · Hold to point: the pointer follows the phone
// The phone's motion: the app's own sensors (TD.motion → window.tdMotion), or the browser's
// (devicemotion and deviceorientation) where there's no app (TwinDesk Web).
'use strict';

(() => {
  // Voice typing's keys and text say so: the computer takes them by its Keyboard switch, not Remote's.
  const send = (m) => TD.send(JSON.stringify(opts.mode === 'voice' && /^remote\.(kd|ku|text)$/.test(m.t) ? { ...m, voice: true } : m));
  // Moves and wheel steps straight to the socket (WebHost's TD.move): no object or JSON per frame.
  const hot = typeof TD.move === 'function';
  const tick = () => { try { TD.tick(); } catch (_) { /* older app */ } };
  // A light vibration on the gamepad's buttons (Edit › Vibration): this device's choice.
  const HAPTIC_KEY = 'gamepad.haptic';
  const HAPTIC_CFG_KEY = 'gamepad.haptic.cfg';
  let haptic = (() => { try { return localStorage.getItem(HAPTIC_KEY) !== '0'; } catch (_) { return true; } })();
  const hapticDefaults = { amp: 78, ms: 16, dbl: true, pad: false };
  let hapticCfg = (() => {
    try { const o = JSON.parse(localStorage.getItem(HAPTIC_CFG_KEY) || 'null'); return o && typeof o === 'object' ? { ...hapticDefaults, ...o } : { ...hapticDefaults }; }
    catch (_) { return { ...hapticDefaults }; }
  })();
  const hapticSave = () => { try { localStorage.setItem(HAPTIC_CFG_KEY, JSON.stringify(hapticCfg)); } catch (_) { /* this session */ } };
  // A press's vibration: the person's strength and duration, once or twice; the touchpad's own switch.
  function buzz(padClick) {
    if (!haptic) return;
    if (padClick && !hapticCfg.pad) return;
    const ms = Math.max(8, Math.min(40, Math.round(Number(hapticCfg.ms) || 16)));
    const amp = Math.max(1, Math.min(255, Math.round((Math.max(0, Math.min(100, Number(hapticCfg.amp) || 0))) / 100 * 255)));
    try {
      if (typeof TD.buzz === 'function') { TD.buzz(ms, amp, !padClick && hapticCfg.dbl === true); return; }
    } catch (_) { /* older app */ }
    if (padClick) TD.haptic(); else tick();
  }
  const padTick = () => { if (modeNow() === 'gamepad') buzz(true); else tick(); };

  // Sensibilité (Edit › Sensibilité): le pavé tactile, le stick gauche et le stick droit, en %.
  const SENS_KEY = 'gamepad.sens';
  const sensDefaults = { pad: 100, ls: 100, rs: 100 };
  let sens = (() => {
    try { const o = JSON.parse(localStorage.getItem(SENS_KEY) || 'null'); return o && typeof o === 'object' ? { ...sensDefaults, ...o } : { ...sensDefaults }; }
    catch (_) { return { ...sensDefaults }; }
  })();
  const sensSave = () => { try { localStorage.setItem(SENS_KEY, JSON.stringify(sens)); } catch (_) { /* this session */ } };
  const sensPct = (k) => Math.max(25, Math.min(200, Number(sens[k]) || 100));
  const lsThresh = () => Math.max(0.1, Math.min(0.9, 0.4 * 100 / sensPct('ls')));

  // Paysage (Edit › Paysage) et grille magnétique (Edit › Grille magnétique), gardés sur l'appareil.
  const ORIENT_KEY = 'gamepad.landscape';
  let landscapeOn = (() => { try { return localStorage.getItem(ORIENT_KEY) !== '0'; } catch (_) { return true; } })();
  const SNAP_KEY = 'gamepad.snap';
  let snapOn = (() => { try { return localStorage.getItem(SNAP_KEY) !== '0'; } catch (_) { return true; } })();
  const snapV = (v) => (snapOn ? Math.round(v / 0.04) * 0.04 : v);
  let orientInit = false;

  // The glow when a control is pressed (Edit › Glow): per key, uniform or off; strength, radius, hold.
  const GLOW_KEY = 'gamepad.glow';
  const glowDefaults = { mode: 'key', amp: 88, radius: 16, hold: 160 };
  let glowCfg = (() => {
    try { const o = JSON.parse(localStorage.getItem(GLOW_KEY) || 'null'); return o && typeof o === 'object' ? { ...glowDefaults, ...o } : { ...glowDefaults }; }
    catch (_) { return { ...glowDefaults }; }
  })();
  const glowSave = () => { try { localStorage.setItem(GLOW_KEY, JSON.stringify(glowCfg)); } catch (_) { /* this session */ } };
  function litOn(el) { clearTimeout(el._litT); el.classList.add('lit'); }
  function litOff(el) {
    clearTimeout(el._litT);
    const ms = Math.max(0, Math.min(400, Number(glowCfg.hold) || 0));
    if (ms === 0) el.classList.remove('lit'); else el._litT = setTimeout(() => el.classList.remove('lit'), ms);
  }
  const $ = (id) => document.getElementById(id);
  // An icon from the page's one set (24 × 24, 2 px stroke, currentColor), never a glyph character.
  const svgNS = 'http://www.w3.org/2000/svg';
  function iconEl(name) {
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'ic');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(svgNS, 'use');
    use.setAttribute('href', '#i-' + name);
    svg.append(use);
    return svg;
  }
  // The app's language (I18n.kt through TD.tr): {name} parts filled from vars, English without the app.
  const lang = typeof TD.lang === 'function' ? TD.lang() : 'en';
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
  const t = (text, vars = {}) => (typeof TD.tr === 'function' ? TD.tr(text, JSON.stringify(vars))
    : text.replace(/^[^|]*\|/, '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)));
  for (const e of document.querySelectorAll('[data-i18n]')) e.textContent = t(e.dataset.i18n || e.textContent);
  for (const e of document.querySelectorAll('[aria-label]')) e.setAttribute('aria-label', t(e.getAttribute('aria-label')));
  for (const e of document.querySelectorAll('[placeholder]')) e.placeholder = t(e.placeholder);
  let opts = { mode: 'pad', name: t('the computer'), me: t('this device'), connected: true, os: '', ble: false, speed: 1, tap: true, smooth: true, pad: {}, controls: [], keys: [] };
  let allowed = null; // the computer's remote.state
  let why = ''; // …and why it doesn't take it now
  let off = false; // …because its Remote is off: Turn on, here
  let real = false; // the computer takes the gamepad as a real one (remote.pad)
  let canText = false; // the computer types characters no key there types (remote.state text: remote.text)
  let voiceOk = null; // the computer takes voice typing (its Keyboard switch; remote.state voice), null: it doesn't say (older)
  let voiceWhy = ''; // …and why not
  const keyboardOff = () => voiceOk === false && /^Keyboard is off/.test(voiceWhy);
  const voiceBlocked = () => !opts.connected || (voiceOk === null ? allowed === false : !voiceOk);
  const asPad = () => opts.bt === true || real; // the gamepad as a real one, here or through Bluetooth
  // The page's own mode once a profile is opened from the library (Play, Edit): "gamepad", or back
  // to "library". The activity opens the page in one mode (opts.mode); the library moves between them.
  let pageMode = null;
  const modeNow = () => pageMode || opts.mode;
  let lastProfile = ''; // the profile whose layout is on screen (opts.profile)

  // ---- keys and buttons held down: counted (two controls may press the same key), all let go on close ----
  const held = new Map(); // KeyboardEvent.code or 'Mouse0'/'Mouse1'/'Mouse2' -> how many controls hold it
  function press(code, down) {
    if (!code) return;
    const n = held.get(code) || 0;
    if (down) {
      held.set(code, n + 1);
      if (n > 0) return;
    } else {
      if (n === 0) return;
      if (n > 1) return void held.set(code, n - 1);
      held.delete(code);
    }
    flush(); // the moves still waiting go first: a click lands where the pointer ends up
    const mouse = /^Mouse([0-2])$/.exec(code);
    if (mouse) send({ t: down ? 'remote.md' : 'remote.mu', b: Number(mouse[1]) });
    else send({ t: down ? 'remote.kd' : 'remote.ku', code });
  }
  const tapKey = (code) => { press(code, true); press(code, false); };
  function releaseAll() {
    clutch.clear();
    for (const code of [...held.keys()]) { held.set(code, 1); press(code, false); }
    dropMods();
    padRelease();
  }

  // ---- what the page shows ----
  function render() {
    const m = modeNow();
    const game = m === 'gamepad';
    const voice = m === 'voice';
    const air = m === 'air';
    const present = m === 'present';
    const library = m === 'library';
    document.body.classList.toggle('gamepad', game);
    document.body.classList.toggle('voice', voice);
    document.body.classList.toggle('air', air);
    document.body.classList.toggle('present', present);
    document.body.classList.toggle('library', library);
    document.body.classList.toggle('pad', !game && !voice && !air && !present && !library);
    const name = opts.name, me = opts.me;
    $('name').textContent = game && opts.bt ? t('Bluetooth gamepad · {name}', { name: opts.btName || t('connected') })
      : `${game ? (real ? t('Gamepad (real)') : t('Gamepad')) : voice ? t('Voice typing') : air ? t('Air mouse') : present ? t('Presentation') : t('Touchpad')} · ${name}`;
    if (voice) voiceStatus();
    motionWant(air || present);
    const note = game && opts.bt ? ''
      : !opts.connected ? t('Not connected to {name}. Connect from Paimon’s Overview.', { name })
      : air && motionNone ? t('This device has no gyroscope, which the air mouse needs. Use the touchpad instead.')
      : present && motionNone ? t('This device has no gyroscope, so Hold to point doesn’t move the pointer. Next and Previous work.')
      : voice && keyboardOff() ? t('Keyboard is off on {name}: voice typing types there with it. Turn it on in Paimon’s Keyboard page there, or here.', { name })
      : voice && voiceOk === false ? (voiceWhy || t('Not typing on {name}.', { name }))
      : voice && voiceOk === true ? ''
      : allowed === false && off ? t('Remote is off on {name}.', { name })
      : allowed === false ? (why || t('{name} doesn’t take input from {me}. On {name}, turn on Remote in Paimon.', { name, me }))
        : allowed === null && (opts.os === 'mac' || opts.os === 'linux') ? t('{name} doesn’t answer the remote: update Paimon there.', { name })
          : '';
    $('note-text').textContent = note;
    $('note').hidden = !note;
    const turnOn = voice && voiceOk !== null ? keyboardOff() : allowed === false && off;
    $('note-on').textContent = voice && voiceOk !== null ? t('Turn on Keyboard') : t('Turn on Remote');
    $('note-on').hidden = !(note && turnOn && opts.connected);
    // A real controller: what the computer sees it as.
    const sees = !game ? ''
      : opts.bt ? t('{name} sees {me} as “TwinDesk Gamepad”, a Bluetooth game controller', { name: opts.btName || t('The computer'), me })
        : real && opts.os === 'win' ? t('Windows sees it as an Xbox 360 Controller: games take it as one (joy.cpl lists it under Game Controllers)')
          : real && opts.os === 'linux' ? t('{name} sees it as “TwinDesk Gamepad”, an Xbox 360 controller', { name })
            : real ? t('{name} sees it as a game controller', { name }) : '';
    $('pad-note').textContent = sees;
    $('pad-note').hidden = !sees;
    if (!$('map').hidden) mapFill();
    if (library) libRender();

  }

  // ---- the gamepad's keys (Keys): what each control presses when it isn't a real controller ----
  function mapFill() {
    const list = $('map-list');
    list.textContent = '';
    for (const [id, label] of opts.controls || []) {
      const row = document.createElement('label');
      const sel = document.createElement('select');
      for (const [code, name] of opts.keys || []) sel.add(new Option(name, code));
      sel.value = padKey(id);
      sel.onchange = () => TD.setPad(id, sel.value);
      row.append(label, sel);
      list.append(row);
    }
    $('map-hint').textContent = asPad()
      ? t('It’s a real controller now: these keys are what it presses when it isn’t (Real gamepad off on the computer, not as a Bluetooth gamepad).')
      : t('What each control presses on the computer. The left stick is four keys; the right stick moves the mouse.');
  }
  $('b-map').onclick = () => { releaseAll(); editEnd(); mapFill(); $('map').hidden = false; };
  $('map-done').onclick = () => { $('map').hidden = true; };
  $('map-reset').onclick = () => TD.event('padReset');

  window.tdRecv = (m) => {
    if (m.t === 'opts') {
      if ((m.bt === true) !== (opts.bt === true)) releaseAll(); // what's held goes the old way
      opts = { ...opts, ...m };
      document.body.classList.toggle('locked', opts.locked === true); // the ✕ says it's held down
      // The profile that plays changed (opened from the library): its layout is put on the gamepad.
      const prof = typeof m.profile === 'string' ? m.profile : lastProfile;
      if (m.layout && (!layoutIn || (prof && prof !== lastProfile))) { layoutIn = true; lastProfile = prof; layoutApply(m.layout); }
      if (!opts.connected && !opts.bt) { allowed = null; voiceOk = null; releaseAll(); }
      if (opts.bt || !opts.connected) canText = false; // a Bluetooth keyboard has only keys
      if (opts.mode === 'gamepad' && !orientInit) orientApply();
    } else if (m.t === 'remote.state') {
      allowed = m.allowed === true;
      why = typeof m.why === 'string' ? m.why : '';
      off = m.off === true;
      canText = m.text === true && !opts.bt;
      voiceOk = typeof m.voice === 'boolean' ? m.voice : null;
      voiceWhy = typeof m.voiceWhy === 'string' ? m.voiceWhy : '';
      if (opts.mode === 'voice' ? voiceBlocked() : !allowed) releaseAll();
      if ((m.pad === true) !== real) { releaseAll(); real = m.pad === true; } // what's held goes the old way
    } else if (m.t === 'volkey') { // Android's volume keys on the presentation remote: Previous (up) and Next (down)
      if (opts.mode === 'present') slide(m.dir > 0 ? -1 : 1);
      return;
    } else return;
    render();
  };

  // The ✕: closes at once; while a Deck-opened gamepad plays (opts.locked) only held down, so a stray touch can't leave.
  // opts arrives after this script runs (TD.ready), so locked is read when the button is used.
  const HOLD_CLOSE_MS = 1200;
  const locked = () => opts.locked === true && modeNow() === 'gamepad';
  const closeNow = () => {
    if (opts.mode === 'library' && modeNow() === 'gamepad') { toLibrary(); return; } // back to the tiles
    releaseAll();
    TD.event('close');
  };
  const closeBtn = $('b-close');
  let closeHold = 0;
  const closeStop = () => { if (closeHold) { clearTimeout(closeHold); closeHold = 0; closeBtn.classList.remove('holding'); } };
  closeBtn.onclick = () => { if (!locked()) closeNow(); };
  closeBtn.addEventListener('pointerdown', (e) => {
    if (!locked() || closeHold) return;
    e.preventDefault();
    closeBtn.classList.add('holding');
    closeHold = setTimeout(() => { closeHold = 0; closeNow(); }, HOLD_CLOSE_MS);
  });
  closeBtn.addEventListener('pointerup', closeStop);
  closeBtn.addEventListener('pointercancel', closeStop);
  closeBtn.addEventListener('pointerleave', closeStop);
  // The computer's Remote switch, turned on from here: our out is its in (pair.sync, its pairsync.js).
  $('note-on').onclick = () => send(opts.mode === 'voice' && voiceOk !== null ? { t: 'pair.sync', key: 'keyboard', value: true } // Share Keyboard: one switch for both sides
    : { t: 'pair.sync', feature: 'remote', dir: 'out', on: true });
  // The touchpad held sideways (or upright again): the activity turns, the page follows.
  $('b-rotate').onclick = () => TD.event('rotate');
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); render(); });
  window.addEventListener('contextmenu', (e) => { if (e.target !== vbox) e.preventDefault(); }); // the voice box keeps its own (select, paste)

  // ---- pointer movement and scrolling: added up and sent once a frame (through Bluetooth, where
  // every message is a round trip on the radio, about 30 times a second) ----
  const BLE_MS = 33;
  let mx = 0, my = 0, wx = 0, wy = 0, queued = false;
  function flush() {
    queued = false;
    const dx = Math.trunc(mx), dy = Math.trunc(my);
    if (dx || dy) {
      mx -= dx; my -= dy; // keep the fractions for the next frame
      if (hot) TD.move(0, dx, dy, opts.smooth !== false);
      else send({ t: 'remote.mm', dx, dy, smooth: opts.smooth !== false });
    }
    const sx = Math.round(wx), sy = Math.round(wy);
    if (sx || sy) {
      wx -= sx; wy -= sy;
      if (hot) TD.move(1, sx, sy, false);
      else send({ t: 'remote.wh', dx: sx, dy: sy });
    }
  }
  function queue() {
    if (queued) return;
    queued = true;
    if (opts.ble) setTimeout(flush, BLE_MS); else requestAnimationFrame(flush);
  }
  function move(dx, dy) {
    mx += dx; my += dy;
    queue();
  }
  // The page follows the fingers, as on a phone; Reverse scrolling (opts.flip): the other way, as a mouse wheel.
  function scroll(dx, dy) {
    if (opts.flip === true) { dx = -dx; dy = -dy; }
    wx += dx; wy += dy;
    queue();
  }

  // ---- touchpad ----
  const pad = $('pad');
  const SLOP = 8, HOLD_MS = 550, TAP_MS = 300;
  const fingers = new Map(); // pointerId -> {x, y}
  let one = null; // one finger: {id, sx, sy, lx, ly, t0, moved, right, timer}
  let two = null; // two fingers: {x, y, t0, moved}
  // Phone pixels to the computer's: 1× when slow (fine aim), up to 2× for a quick flick. The
  // computer also scales by its display scaling, so this stays gentle.
  const gain = (d) => opts.speed * (sensPct('pad') / 100) * (1 + Math.min(1, d / 30));

  pad.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    pad.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 1) {
      one = { id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, t0: performance.now(), moved: false, right: false };
      one.timer = setTimeout(() => { // held still: a right click
        if (!one || one.moved) return;
        one.right = true;
        tapKey('Mouse1');
        if (modeNow() === 'gamepad') buzz(true); else TD.haptic();
      }, HOLD_MS);
    } else if (fingers.size === 2) {
      if (one) { clearTimeout(one.timer); one = null; }
      const [a, b] = [...fingers.values()];
      two = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, t0: performance.now(), moved: false, n: 2 };
    } else if (two) two.n = Math.max(two.n, fingers.size); // a third finger: a middle click if it's a tap
  });

  pad.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    f.x = e.clientX;
    f.y = e.clientY;
    if (two) {
      if (fingers.size < 2) return;
      const [a, b] = [...fingers.values()];
      const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const dx = (two.x - c.x) * 2, dy = (two.y - c.y) * 2; // the page follows the fingers
      if (Math.abs(dx) + Math.abs(dy) >= 2) {
        two.moved = true;
        scroll(dx, dy);
        two.x = c.x;
        two.y = c.y;
      }
      return;
    }
    if (!one || e.pointerId !== one.id) return;
    if (!one.moved) {
      if (Math.hypot(e.clientX - one.sx, e.clientY - one.sy) <= SLOP) return;
      one.moved = true;
      clearTimeout(one.timer);
      one.lx = one.sx; // the slide counts from where the finger came down
      one.ly = one.sy;
    }
    const dx = e.clientX - one.lx, dy = e.clientY - one.ly;
    one.lx = e.clientX;
    one.ly = e.clientY;
    const g = gain(Math.hypot(dx, dy));
    move(dx * g, dy * g);
  });

  function lift(e) {
    if (!fingers.delete(e.pointerId)) return;
    if (two) {
      if (fingers.size > 0) return;
      // A two-finger tap: a right click; three fingers: a middle click.
      if (!two.moved && performance.now() - two.t0 < 350) { tapKey(two.n >= 3 ? 'Mouse2' : 'Mouse1'); padTick(); }
      two = null;
      return;
    }
    if (!one || e.pointerId !== one.id) return;
    clearTimeout(one.timer);
    if (opts.tap && !one.moved && !one.right && performance.now() - one.t0 < TAP_MS) { tapKey('Mouse0'); padTick(); }
    one = null;
  }
  pad.addEventListener('pointerup', lift);
  pad.addEventListener('pointercancel', lift);

  // A button held down for as long as it's touched (Left click + a slide on the pad = a drag).
  function holdable(el, code) {
    let pressed = null; // what this touch pressed (the mapping may change meanwhile)
    const up = () => {
      if (pressed == null) return;
      el.classList.remove('down');
      press(pressed, false);
      pressed = null;
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      if (pressed != null) return;
      pressed = typeof code === 'function' ? code() : code;
      el.classList.add('down');
      press(pressed, true);
      tick();
    });
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  holdable($('b-left'), 'Mouse0');
  holdable($('b-right'), 'Mouse1');

  // ---- keys: a strip of the ones a phone keyboard lacks; Ctrl, Alt, Shift and Win stay down for the next key ----
  const STRIP = [
    ['Esc', 'Escape'], ['Tab', 'Tab'], ['Ctrl', 'ControlLeft', true], ['Alt', 'AltLeft', true], ['Shift', 'ShiftLeft', true], ['Win', 'MetaLeft', true],
    ['←', 'ArrowLeft'], ['↑', 'ArrowUp'], ['↓', 'ArrowDown'], ['→', 'ArrowRight'],
    ['⌫', 'Backspace'], ['Enter', 'Enter'], ['Del', 'Delete'], ['Home', 'Home'], ['End', 'End'], ['PgUp', 'PageUp'], ['PgDn', 'PageDown'], ['F5', 'F5'],
    ['Play', 'MediaPlayPause'], ['Prev', 'MediaTrackPrevious'], ['Next', 'MediaTrackNext'], ['Vol −', 'AudioVolumeDown'], ['Vol +', 'AudioVolumeUp'], ['Mute', 'AudioVolumeMute'],
  ];
  const mods = new Map(); // code -> its button, while it's held for the next key
  function dropMods() {
    for (const [code, b] of mods) { press(code, false); b.classList.remove('on'); }
    mods.clear();
  }
  for (const [label, code, mod] of STRIP) {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('pointerdown', (e) => e.preventDefault()); // the soft keyboard stays up
    b.addEventListener('click', () => {
      tick();
      if (!mod) { tapKey(code); return dropMods(); }
      if (mods.has(code)) { mods.delete(code); b.classList.remove('on'); press(code, false); }
      else { mods.set(code, b); b.classList.add('on'); press(code, true); }
    });
    $('keys').append(b);
  }

  // The soft keyboard: characters, as the keys that type them (US layout); a modifier held from
  // the strip goes with the next one (Ctrl + c). Characters no key types (Cyrillic, accents, emoji)
  // go as they are (remote.text), where the computer takes them; elsewhere they don't go.
  const kbd = $('kbd');
  let kbdOn = false;
  $('b-kbd').addEventListener('pointerdown', (e) => e.preventDefault());
  $('b-kbd').onclick = () => {
    kbdOn = !kbdOn;
    $('b-kbd').classList.toggle('on', kbdOn);
    if (kbdOn) { kbd.value = ''; sent = ''; kbd.focus(); TD.event('keyboard'); } else { kbd.blur(); TD.event('keyboardOff'); }
  };
  kbd.addEventListener('blur', () => { kbdOn = false; $('b-kbd').classList.remove('on'); });
  const SHIFTED = '~!@#$%^&*()_+{}|:"<>?';
  const PLAIN = '`1234567890-=[]\\;\',./';
  const CODES = ['Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Comma', 'Period', 'Slash'];
  function keyFor(ch) {
    if (/^[a-z]$/.test(ch)) return { code: `Key${ch.toUpperCase()}`, shift: false };
    if (/^[A-Z]$/.test(ch)) return { code: `Key${ch}`, shift: true };
    if (ch === ' ') return { code: 'Space', shift: false };
    if (ch === '\n') return { code: 'Enter', shift: false };
    let i = PLAIN.indexOf(ch);
    if (i >= 0) return { code: CODES[i], shift: false };
    i = SHIFTED.indexOf(ch);
    if (i >= 0) return { code: CODES[i], shift: true };
    return null;
  }
  function type(code, shift) {
    if (shift) press('ShiftLeft', true);
    tapKey(code);
    if (shift) press('ShiftLeft', false);
    dropMods();
  }
  // The soft keyboard composes in the field (Gboard, Samsung Keyboard: "h", "he", "hel", then
  // autocorrect), and composing can't be prevented: what's sent is the difference between the field
  // and what was sent before (Backspaces for what went, then what came), and the field is emptied
  // once nothing is being composed.
  let sent = '';
  let composing = false;
  const asText = (ch) => canText && !keyFor(ch) && !/\p{Cc}/u.test(ch);
  function sync() {
    const v = kbd.value;
    let i = 0;
    while (i < sent.length && i < v.length && sent[i] === v[i]) i++;
    const low = (c) => /[\udc00-\udfff]/.test(c || '');
    while (i > 0 && (low(v[i]) || low(sent[i]))) i--; // not inside a surrogate pair (emoji)
    for (const ch of sent.slice(i)) if (keyFor(ch) || asText(ch)) type('Backspace', false);
    let text = '';
    const flush = () => {
      if (text) send({ t: 'remote.text', text });
      text = '';
    };
    for (const ch of v.slice(i)) {
      const k = keyFor(ch);
      if (k) {
        flush();
        type(k.code, k.shift);
      } else if (asText(ch)) text += ch;
    }
    flush();
    if ([...v.slice(i)].some(asText)) dropMods(); // a strip modifier goes with the next one only
    sent = v;
  }
  function settle() {
    setTimeout(() => { if (!composing) { kbd.value = ''; sent = ''; } }, 0);
  }
  kbd.addEventListener('compositionstart', () => { composing = true; });
  kbd.addEventListener('compositionend', () => { composing = false; sync(); settle(); });
  kbd.addEventListener('input', (e) => {
    sync();
    if (!e.isComposing && !composing) settle();
  });
  // ---- voice typing: the keyboard's own dictation (Gboard's microphone, iOS Dictation) writes into
  // a real box, and the box is mirrored on the computer as it changes: the same difference as the
  // keyboard above (Backspaces for what went, then what came), so a word the dictation fixes is fixed
  // there too, letter by letter. The box keeps its words (they're what the next change is measured
  // against) until Clear, which starts afresh without touching what the computer has. ----
  const vbox = $('voice');
  let vsent = '';
  let vlast = 0;
  function voiceSync() {
    const v = vbox.value;
    let i = 0;
    while (i < vsent.length && i < v.length && vsent[i] === v[i]) i++;
    const low = (c) => /[\udc00-\udfff]/.test(c || '');
    while (i > 0 && (low(v[i]) || low(vsent[i]))) i--;
    let gone = 0;
    for (const ch of vsent.slice(i)) if (keyFor(ch) || asText(ch)) gone++;
    for (let k = 0; k < gone; k++) type('Backspace', false);
    let text = '';
    const flush = () => { if (text) send({ t: 'remote.text', text }); text = ''; };
    for (const ch of v.slice(i)) {
      const k = keyFor(ch);
      if (k) { flush(); type(k.code, k.shift); } else if (asText(ch)) { text += ch; if (text.length >= 60) flush(); }
    }
    flush();
    if (v !== vsent) { vlast = Date.now(); tick(); }
    vsent = v;
    voiceStatus();
  }
  function voiceClear() { vbox.value = ''; vsent = ''; voiceStatus(); vbox.focus(); }
  function voiceStatus() {
    const dot = $('voice-dot');
    const hint = $('voice-hint');
    if (!dot) return;
    const blocked = voiceBlocked();
    const live = !blocked && Date.now() - vlast < 1500;
    dot.className = blocked ? 'bad' : live ? 'live' : '';
    const words = vbox.value.trim() ? vbox.value.trim().split(/\s+/).length : 0;
    const name = opts.name;
    hint.textContent = blocked ? (keyboardOff() ? t('Keyboard is off on {name}', { name }) : t('Not typing on {name}', { name })) : live ? t('Typing on {name}…', { name })
      : words === 1 ? t('1 word typed on {name}', { name }) : words ? t('{count} words typed on {name}', { count: words, name })
        : t('Click where you want to type on {name}, then speak', { name });
  }
  setInterval(() => { if (opts.mode === 'voice') voiceStatus(); }, 700);
  vbox.addEventListener('input', voiceSync);
  vbox.addEventListener('compositionend', voiceSync);
  // A key the box can't send by changing: Backspace with nothing left in it goes to the computer.
  vbox.addEventListener('keydown', (e) => {
    if ((e.key === 'Backspace' || e.keyCode === 8) && !vbox.value) { e.preventDefault(); type('Backspace', false); }
  });
  const vkey = (id, fn) => {
    $(id).addEventListener('pointerdown', (e) => e.preventDefault()); // the keyboard (and its microphone) stays up
    $(id).addEventListener('click', () => { tick(); fn(); });
  };
  // Enter: sent, and the box starts afresh (a message sent, a line done).
  vkey('v-enter', () => { voiceSync(); type('Enter', false); vbox.value = ''; vsent = ''; voiceStatus(); });
  vkey('v-space', () => { vbox.setRangeText(' ', vbox.selectionStart, vbox.selectionEnd, 'end'); voiceSync(); });
  vkey('v-tab', () => type('Tab', false));
  // The last word, here and there.
  vkey('v-word', () => {
    if (!vbox.value) { press('ControlLeft', true); tapKey('Backspace'); press('ControlLeft', false); return; }
    vbox.value = vbox.value.replace(/\S*\s*$/, '');
    voiceSync();
  });
  vkey('v-clear', voiceClear);
  // Opened (the Overview's Voice typing): the box takes the keyboard straight away.
  setTimeout(() => { if (opts.mode === 'voice') { vbox.focus(); TD.event('keyboard'); } }, 250);

  // A hardware keyboard on the phone (and the soft keyboard's Backspace or Enter on an empty field):
  // its keys as they are; the field doesn't change, so nothing is sent twice.
  const keyCode = (e) => e.code || ({ Backspace: 'Backspace', Enter: 'Enter' })[e.key] || '';
  window.addEventListener('keydown', (e) => {
    if (editing || e.target === vbox) return; // typing a button's label (Edit), or into the voice box (its own changes go)
    if (!keyCode(e) || e.keyCode === 229 || e.isComposing || e.repeat) return; // composing: see input
    e.preventDefault();
    press(keyCode(e), true);
  });
  window.addEventListener('keyup', (e) => {
    if (editing || e.target === vbox) return; // typing a button's label (Edit), or into the voice box
    if (!keyCode(e) || e.keyCode === 229 || e.isComposing) return;
    e.preventDefault();
    press(keyCode(e), false);
  });

  // ---- gamepad ----
  const padKey = (id) => (opts.pad && opts.pad[id]) || '';

  // As a real gamepad: its whole state (remote.pad) on change, at most every 8 ms (33 through Bluetooth).
  const BIT = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, back: 6, start: 7, l3: 8, r3: 9, up: 10, down: 11, left: 12, right: 13 };
  const gp = { b: 0, lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0 };
  let padSent = 0, padTimer = 0;
  function padSend() {
    if (padTimer) return;
    const wait = (opts.ble && !opts.bt ? BLE_MS : 8) - (performance.now() - padSent);
    if (wait > 0) { padTimer = setTimeout(() => { padTimer = 0; padSend(); }, wait); return; }
    padSent = performance.now();
    if (opts.bt) TD.pad(gp.b, gp.lx, gp.ly, gp.rx, gp.ry, gp.lt, gp.rt);
    else send({ t: 'remote.pad', ...gp });
  }
  function padSet(k, v, k2, v2) { // one value, or a stick's two
    if (gp[k] === v && (!k2 || gp[k2] === v2)) return;
    gp[k] = v;
    if (k2) gp[k2] = v2;
    padSend();
  }
  function padRelease() {
    if (!gp.b && !gp.lx && !gp.ly && !gp.rx && !gp.ry && !gp.lt && !gp.rt) return;
    Object.assign(gp, { b: 0, lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0 });
    padSend();
  }
  function padButton(id, down) {
    if (id === 'lt' || id === 'rt') return padSet(id, down ? 1 : 0);
    if (id in BIT) padSet('b', down ? gp.b | (1 << BIT[id]) : gp.b & ~(1 << BIT[id]));
  }

  // A button: its key, or as a real gamepad's button; let go the way it was pressed. A button of
  // the person's own (Edit › + Button) presses its key either way.
  function bindButton(el) {
    const id = el.dataset.id;
    const custom = el.classList.contains('custom');
    // What it sends: a custom control's target (Keyboard, Gamepad, Media, Mouse - the edit bar), or a
    // gamepad control's own key, or the real gamepad's button when the computer takes one.
    const send = (down) => {
      if (custom) {
        const it = layout.custom.find((x) => x.id === id);
        if (it && Array.isArray(it.combo) && it.combo.length) {
          const codes = it.combo;
          if (down) for (const c of codes) { if (c.indexOf('pad:') === 0) padButton(c.slice(4), true); else press(c, true); }
          else for (const c of [...codes].reverse()) { if (c.indexOf('pad:') === 0) padButton(c.slice(4), false); else press(c, false); }
          return;
        }
        const target = el.dataset.target || 'key';
        const code = el.dataset.key || '';
        if (target === 'pad') return padButton(code || 'a', down);
        if (code === 'wheelUp' || code === 'wheelDown') {
          if (down) { wy += code === 'wheelUp' ? -3 : 3; if (!queued) { queued = true; requestAnimationFrame(flush); } }
          return;
        }
        if (code) press(code, down);
        return;
      }
      // A cluster cell may force its own mode (the D-pad's Manette / Flèches clavier setting).
      const force = el.dataset.force;
      if (force ? force === 'pad' : asPad()) return padButton(id, down);
      const k = padKey(id);
      if (k) press(k, down);
    };
    let pressed = false;
    const up = () => {
      if (!pressed) return;
      pressed = false;
      el.classList.remove('down');
      litOff(el);
      send(false);
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      if (pressed) return;
      pressed = true;
      el.classList.add('down');
      litOn(el);
      send(true);
      buzz(false);
    });
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  for (const el of document.querySelectorAll('#game button[data-id]')) bindButton(el);

  // A stick: where the finger is from its middle, -1..1 each way.
  function stick(el, onMove) {
    const knob = el.querySelector('.knob');
    let id = null;
    const set = (e) => {
      const r = el.getBoundingClientRect();
      const rad = r.width / 2;
      let x = (e.clientX - (r.left + rad)) / rad;
      let y = (e.clientY - (r.top + rad)) / rad;
      const len = Math.hypot(x, y);
      if (len > 1) { x /= len; y /= len; }
      knob.style.transform = `translate(${x * rad * 0.6}px, ${y * rad * 0.6}px)`;
      onMove(x, y);
    };
    el.addEventListener('pointerdown', (e) => {
      if (id != null) return;
      e.preventDefault();
      id = e.pointerId;
      el.setPointerCapture(id);
      el.classList.add('active');
      set(e);
    });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) set(e); });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      el.classList.remove('active');
      knob.style.transform = '';
      onMove(0, 0);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  // Left stick: four keys (WASD unless set otherwise); a diagonal presses two.
  const lsHeld = {}; // control id -> the key it pressed
  function lsSet(id, on) {
    if (on === (id in lsHeld)) return;
    if (on) { lsHeld[id] = padKey(id); press(lsHeld[id], true); } else { press(lsHeld[id], false); delete lsHeld[id]; }
  }
  const lsMove = (x, y) => {
    if (asPad()) return padSet('lx', x, 'ly', y);
    const T = lsThresh();
    lsSet('lsUp', y < -T);
    lsSet('lsDown', y > T);
    lsSet('lsLeft', x < -T);
    lsSet('lsRight', x > T);
  };
  stick($('ls'), lsMove);

  // A control that sets one analog axis (a Molette with an axis): sticks keep their other axis,
  // triggers go 0..1.
  const axisVals = { leftX: 0, leftY: 0, rightX: 0, rightY: 0 };
  function axisSet(axis, v) {
    if (axis === 'lt' || axis === 'rt') return padSet(axis, v);
    if (!(axis in axisVals)) return;
    axisVals[axis] = v;
    const side = axis.startsWith('right') ? 'right' : 'left';
    padSet(side === 'right' ? 'rx' : 'lx', axisVals[side + 'X'], side === 'right' ? 'ry' : 'ly', axisVals[side + 'Y']);
  }

  // Right stick: the mouse, every frame while it's pushed, faster the further (fine aim near the middle).
  let rs = { x: 0, y: 0 };
  let rsFrame = 0;
  function rsStep() {
    rsFrame = 0;
    const len = Math.hypot(rs.x, rs.y);
    if (len < 0.12) return;
    const k = opts.speed * (sensPct('rs') / 100) * 12 * len; // pixels a frame: about 720 px/s pushed all the way at speed 1
    move(rs.x * k, rs.y * k);
    rsFrame = requestAnimationFrame(rsStep);
  }
  const rsMove = (x, y) => {
    if (asPad()) { rs = { x: 0, y: 0 }; return padSet('rx', x, 'ry', y); }
    rs = { x, y };
    if (!rsFrame && Math.hypot(x, y) >= 0.12) rsFrame = requestAnimationFrame(rsStep);
  };
  stick($('rs'), rsMove);

  // A custom control's own input, by its type (the + sheet): clusters reuse the gamepad's buttons (so
  // Keys sets them), a joystick the sticks, a trackpad the pointer, a wheel the scrolling.
  function buildType(el, c) {
    const type = c.type || 'button';
    if (type === 'button') return bindButton(el);
    if (type === 'dpad' || type === 'abxy' || type === 'pedals') {
      const parts = type === 'dpad' ? [['up', 'arrow-up'], ['left', 'arrow-left'], ['right', 'arrow-right'], ['down', 'arrow-down']]
        : type === 'abxy' ? [['y', 'Y'], ['x', 'X'], ['b', 'B'], ['a', 'A']] : [['lt', 'LT'], ['rt', 'RT']];
      for (const [id, txt] of parts) {
        const b = document.createElement('button');
        b.className = 'sub ' + id;
        b.dataset.id = id;
        // The D-pad's own mode (Manette / Flèches clavier); the other clusters follow the app's.
        if (type === 'dpad') b.dataset.force = c.dmode === 'keys' ? 'keys' : c.dmode === 'pad' ? 'pad' : '';
        if (type === 'dpad') b.append(iconEl(txt)); else b.textContent = txt;
        el.append(b);
        bindButton(b);
      }
      return;
    }
    if (type === 'joystick') {
      const knob = document.createElement('div');
      knob.className = 'knob';
      el.append(knob);
      const side = c.side === 'right' ? 'right' : 'left';
      return stick(el, (x, y) => {
        if (asPad()) return padSet(side === 'right' ? 'rx' : 'lx', x, side === 'right' ? 'ry' : 'ly', y);
        if (side === 'right') return rsMove(x, y); // the right stick is the pointer, as the built-in one
        const T = lsThresh();
        lsSet('lsUp', y < -T); lsSet('lsDown', y > T); lsSet('lsLeft', x < -T); lsSet('lsRight', x > T);
      });
    }
    if (type === 'trackpad') {
      // One finger moves and taps (left click); held 600 ms: right click. Two fingers scroll
      // (natural scrolling follows opts.flip, smoothing opts.smooth); a two-finger tap: right click.
      const tpFingers = new Map();
      let tpOne = null, tpTwo = null;
      const TP_HOLD = 600, TP_TAP = 300;
      const tpActive = () => el.classList.toggle('active', tpFingers.size > 0);
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        try { el.setPointerCapture(e.pointerId); } catch (_) { /* gone */ }
        tpFingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        tpActive();
        if (tpFingers.size === 1) {
          tpOne = { id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, t0: performance.now(), moved: false, right: false };
          tpOne.timer = setTimeout(() => {
            if (!tpOne || tpOne.moved || tpOne.right) return;
            tpOne.right = true;
            tapKey('Mouse1');
            buzz(true);
          }, TP_HOLD);
        } else if (tpFingers.size === 2) {
          if (tpOne) { clearTimeout(tpOne.timer); tpOne = null; }
          const [a, b] = [...tpFingers.values()];
          tpTwo = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, t0: performance.now(), moved: false, n: 2 };
        } else if (tpTwo) tpTwo.n = Math.max(tpTwo.n, tpFingers.size);
      });
      el.addEventListener('pointermove', (e) => {
        const f = tpFingers.get(e.pointerId);
        if (!f) return;
        f.x = e.clientX;
        f.y = e.clientY;
        if (tpTwo) {
          if (tpFingers.size < 2) return;
          const [a, b] = [...tpFingers.values()];
          const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
          const dx = (tpTwo.x - cx) * 2, dy = (tpTwo.y - cy) * 2;
          if (Math.abs(dx) + Math.abs(dy) >= 2) {
            tpTwo.moved = true;
            scroll(dx, dy);
            tpTwo.x = cx;
            tpTwo.y = cy;
          }
          return;
        }
        if (!tpOne || e.pointerId !== tpOne.id) return;
        if (!tpOne.moved) {
          if (Math.hypot(e.clientX - tpOne.sx, e.clientY - tpOne.sy) <= 8) return;
          tpOne.moved = true;
          clearTimeout(tpOne.timer);
          tpOne.lx = tpOne.sx;
          tpOne.ly = tpOne.sy;
        }
        const dx = e.clientX - tpOne.lx, dy = e.clientY - tpOne.ly;
        tpOne.lx = e.clientX;
        tpOne.ly = e.clientY;
        const g = gain(Math.hypot(dx, dy));
        move(dx * g, dy * g);
      });
      const tpEnd = (e) => {
        if (!tpFingers.delete(e.pointerId)) return;
        tpActive();
        const up = e.type === 'pointerup';
        if (tpTwo) {
          if (tpFingers.size > 0) return;
          if (up && !tpTwo.moved && performance.now() - tpTwo.t0 < 350) { tapKey(tpTwo.n >= 3 ? 'Mouse2' : 'Mouse1'); buzz(true); }
          tpTwo = null;
          return;
        }
        if (!tpOne || e.pointerId !== tpOne.id) return;
        clearTimeout(tpOne.timer);
        if (up && !tpOne.moved && !tpOne.right && performance.now() - tpOne.t0 < TP_TAP) { tapKey('Mouse0'); buzz(true); }
        tpOne = null;
      };
      el.addEventListener('pointerup', tpEnd);
      el.addEventListener('pointercancel', tpEnd);
      return;
    }
    if (type === 'wheel') {
      const axis = c.axis && c.axis !== 'scroll' ? c.axis : '';
      if (axis) {
        // A Molette with an axis: where the finger is on it sets that axis (the old slider).
        const h = c.orient === 'h';
        el.classList.add(h ? 'ax-h' : 'ax-v');
        let pid = null;
        const set = (e) => {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) return;
          const p = Math.max(0, Math.min(1, h ? (e.clientX - r.left) / r.width : 1 - (e.clientY - r.top) / r.height));
          axisSet(axis, axis === 'lt' || axis === 'rt' ? p : p * 2 - 1);
        };
        el.addEventListener('pointerdown', (e) => { if (pid != null) return; e.preventDefault(); pid = e.pointerId; el.setPointerCapture(pid); el.classList.add('active'); set(e); });
        el.addEventListener('pointermove', (e) => { if (e.pointerId === pid) set(e); });
        const end = (e) => { if (e.pointerId !== pid) return; pid = null; el.classList.remove('active'); axisSet(axis, 0); };
        el.addEventListener('pointerup', end);
        el.addEventListener('pointercancel', end);
        return;
      }
      let pid = null, ly = 0;
      el.addEventListener('pointerdown', (e) => { if (pid != null) return; e.preventDefault(); pid = e.pointerId; el.setPointerCapture(pid); ly = e.clientY; });
      el.addEventListener('pointermove', (e) => {
        if (e.pointerId !== pid) return;
        wy += (ly - e.clientY) * 0.8;
        ly = e.clientY;
        if (!queued) { queued = true; requestAnimationFrame(flush); }
      });
      const end = (e) => { if (e.pointerId === pid) pid = null; };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      return;
    }
    if (type === 'steering') {
      const waxis = c.waxis === 'rightX' ? 'rx' : 'lx';
      const turn = (dir) => { // −1, 0, 1: the analog axis in gamepad mode, the left stick's keys otherwise
        if (asPad()) return padSet(waxis, dir);
        lsSet('left', dir < 0); lsSet('right', dir > 0);
      };
      let pid = null, lx = 0;
      el.addEventListener('pointerdown', (e) => { if (pid != null) return; e.preventDefault(); pid = e.pointerId; el.setPointerCapture(pid); lx = e.clientX; });
      el.addEventListener('pointermove', (e) => {
        if (e.pointerId !== pid) return;
        const dx = e.clientX - lx;
        lx = e.clientX;
        if (dx < -2) turn(-1); else if (dx > 2) turn(1);
      });
      const end = (e) => { if (e.pointerId !== pid) return; pid = null; turn(0); };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
    }
  }

  // A controller plugged into this device (USB-C, or paired to it over Bluetooth, #324): the Gamepad API,
  // read every frame while the Gamepad page is open, through the same sticks and buttons as the touch
  // ones: a real gamepad on the computer (remote.pad) when it takes one, else their keys. The standard
  // mapping (Chromium's): buttons A B X Y LB RB LT RT Back Start L3 R3 Up Down Left Right, axes LX LY RX RY.
  const HW = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'back', 'start', 'l3', 'r3', 'up', 'down', 'left', 'right'];
  const DEAD = 0.12;
  const hwHeld = {}; // id -> the key it pressed (key mode), or true (real gamepad)
  let hwFrame = 0;
  let hwSticks = [0, 0, 0, 0];
  const dz = (v) => (Math.abs(v) < DEAD ? 0 : Math.max(-1, Math.min(1, v)));
  function hwButton(id, down) {
    if (down === (id in hwHeld)) return;
    if (down) {
      hwHeld[id] = asPad() ? true : padKey(id);
      if (hwHeld[id] === true) padButton(id, true); else if (hwHeld[id]) press(hwHeld[id], true);
    } else {
      if (hwHeld[id] === true) padButton(id, false); else if (hwHeld[id]) press(hwHeld[id], false);
      delete hwHeld[id];
    }
  }
  function hwRelease() {
    for (const id of Object.keys(hwHeld)) hwButton(id, false);
    if (hwSticks.some((v) => v)) { hwSticks = [0, 0, 0, 0]; lsMove(0, 0); rsMove(0, 0); }
  }
  function hwPoll() {
    hwFrame = 0;
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter((g) => g && g.connected) : [];
    const g = pads.find((x) => x.mapping === 'standard') || pads[0];
    if (opts.mode !== 'gamepad' || editing || !g) { hwRelease(); if (pads.length) hwFrame = requestAnimationFrame(hwPoll); return; }
    HW.forEach((id, i) => {
      const btn = g.buttons[i];
      if (!btn) return;
      if ((id === 'lt' || id === 'rt') && asPad()) { padSet(id, Math.max(0, Math.min(1, btn.value || 0))); return; } // analog triggers
      hwButton(id, btn.pressed || btn.value > 0.5);
    });
    const ax = [0, 1, 2, 3].map((i) => dz(g.axes[i] || 0));
    if (ax[0] !== hwSticks[0] || ax[1] !== hwSticks[1]) lsMove(ax[0], ax[1]);
    if (ax[2] !== hwSticks[2] || ax[3] !== hwSticks[3]) rsMove(ax[2], ax[3]);
    hwSticks = ax;
    hwFrame = requestAnimationFrame(hwPoll);
  }
  window.addEventListener('gamepadconnected', () => { if (!hwFrame) hwFrame = requestAnimationFrame(hwPoll); });
  window.addEventListener('gamepaddisconnected', () => { hwRelease(); });
  if (navigator.getGamepads && [...navigator.getGamepads()].some(Boolean) && !hwFrame) hwFrame = requestAnimationFrame(hwPoll);

  // ---- editing the gamepad (Edit): move, size, hide, rename and set the key of any control; add
  // buttons of your own. The layout: {items: {id: {x, y, s, hide, label}}, custom: [{id, label, key, x, y, s, hide}]},
  // x and y the control's middle as a share of the screen (kept by Remote.kt, TD.setLayout). ----
  const UNITS = { lt: 'LT', lb: 'LB', rb: 'RB', rt: 'RT', back: t('gamepad|Back'), start: t('gamepad|Start'), ls: t('Left stick'), rs: t('Right stick'), dpad: t('D-pad'), abxy: 'A B X Y', l3: 'L3', r3: 'R3' };
  const KEYED = ['lt', 'lb', 'rb', 'rt', 'back', 'start', 'l3', 'r3']; // one button, one key
  // The eight types of control the + adds: each is a custom control with its own look and input.
  const TYPES = [
    ['button', t('Button')], ['joystick', t('Joystick')], ['dpad', t('D-pad')], ['abxy', 'A B X Y'],
    ['trackpad', t('Trackpad')], ['wheel', t('Scroll')], ['steering', t('Steering wheel')], ['pedals', t('Pedals')],
  ];
  const typeName = (kind) => (TYPES.find((x) => x[0] === kind) || [null, t('Button')])[1]; // its title when it has no label
  // A key's name as the app lists it (KeyA -> A), for what a button shows.
  const keyLabel = (code) => { const k = (opts.keys || []).find((x) => x[0] === code); return k ? k[1] : code; };
  // Une combinaison de touches: les codes joints par +, pour ce que le bouton montre.
  const COMBO_CODES = [
    ['ControlLeft', 'Ctrl'], ['AltLeft', 'Alt'], ['ShiftLeft', 'Maj'], ['MetaLeft', 'Win'],
    ['Tab', 'Tab'], ['Enter', 'Entrée'], ['Escape', 'Échap'], ['Space', 'Espace'], ['Backspace', 'Retour'],
    ['KeyA', 'A'], ['KeyC', 'C'], ['KeyD', 'D'], ['KeyE', 'E'], ['KeyF', 'F'], ['KeyQ', 'Q'], ['KeyR', 'R'], ['KeyS', 'S'], ['KeyV', 'V'], ['KeyW', 'W'], ['KeyZ', 'Z'],
    ['Digit1', '1'], ['Digit2', '2'], ['Digit3', '3'], ['Digit4', '4'], ['Digit5', '5'],
    ['ArrowUp', '↑'], ['ArrowDown', '↓'], ['ArrowLeft', '←'], ['ArrowRight', '→'],
    ['F1', 'F1'], ['F2', 'F2'], ['F3', 'F3'], ['F4', 'F4'], ['F5', 'F5'], ['F6', 'F6'], ['F7', 'F7'], ['F8', 'F8'], ['F9', 'F9'], ['F10', 'F10'], ['F11', 'F11'], ['F12', 'F12'],
    ['pad:a', 'A manette'], ['pad:b', 'B manette'], ['pad:x', 'X manette'], ['pad:y', 'Y manette'],
    ['pad:lb', 'LB'], ['pad:rb', 'RB'], ['pad:lt', 'LT'], ['pad:rt', 'RT'], ['pad:back', 'Back'], ['pad:start', 'Start'], ['pad:l3', 'L3'], ['pad:r3', 'R3'],
  ];
  const comboText = (arr) => (arr || []).map((c) => {
    const hit = COMBO_CODES.find((x) => x[0] === c);
    if (hit) return hit[1];
    return c.indexOf('pad:') === 0 ? 'M:' + c.slice(4) : keyLabel(c);
  }).join('+');
  let layout = { items: {}, custom: [] };
  // Le thème de la manette (Edit › Thème): sombre, clair ou néon.
  const themeApply = () => {
    const th = layout.theme === 'light' || layout.theme === 'neon' ? layout.theme : 'dark';
    document.body.classList.toggle('theme-light', th === 'light');
    document.body.classList.toggle('theme-neon', th === 'neon');
  };
  const snapApply = () => {
    document.body.classList.toggle('snap', snapOn);
    const b = $('edit-snap');
    if (b) b.textContent = 'Grille magnétique : ' + (snapOn ? 'oui' : 'non');
  };
  const orientLabel = () => { const b = $('edit-landscape'); if (b) b.textContent = 'Paysage : ' + (landscapeOn ? 'oui' : 'non'); };
  const orientApply = () => { orientInit = true; try { TD.event(landscapeOn ? 'landscape' : 'free'); } catch (_) { /* older app */ } };
  let layoutIn = false; // the saved one is applied once (opts come again on every change)
  let editing = false;
  let sel = null; // the selected control's id
  const unitEl = (id) => $(`g-${id}`) || $(id) || document.querySelector(`#game [data-unit="${id}"]`);
  for (const id of Object.keys(UNITS)) {
    const el = unitEl(id);
    el.dataset.unit = id;
    el.dataset.def = el.textContent;
  }
  const isCustom = (id) => layout.custom.some((c) => c.id === id);
  const itemOf = (id) => layout.custom.find((c) => c.id === id) || (layout.items[id] = layout.items[id] || {});
  const clamp = (v) => Math.max(0.02, Math.min(0.98, v));

  function place(el, it) {
    const at = typeof it.x === 'number' && typeof it.y === 'number';
    el.style.left = at ? `${clamp(it.x) * 100}vw` : '';
    el.style.top = at ? `${clamp(it.y) * 100}vh` : '';
    el.style.right = at ? 'auto' : '';
    el.style.bottom = at ? 'auto' : '';
    const sx = (Number(it.s) || 1) * (Number(it.w) || 1);
    const sy = (Number(it.s) || 1) * (Number(it.h) || 1);
    const rot = Number(it.r) || 0;
    el.style.transform = [
      at ? 'translate(-50%, -50%)' : '',
      sx !== 1 || sy !== 1 ? `scale(${sx}, ${sy})` : '',
      rot ? `rotate(${rot}deg)` : '',
    ].filter(Boolean).join(' ');
    el.classList.toggle('off', it.hide === true);
    if (el.tagName === 'BUTTON' && !(el.id === 'dpad' || el.id === 'abxy')) {
      // What it presses, unless a title is set (the person's own, or the control's name).
      const shown = el.classList.contains('custom')
        ? (Array.isArray(it.combo) && it.combo.length ? comboText(it.combo) : (el.dataset.key ? keyLabel(el.dataset.key) : '')) : '';
      const base = typeof it.label === 'string' && it.label ? it.label : '';
      const isDefault = Array.isArray(it.combo) && it.combo.length && base === 'Btn';
      const txt = (!isDefault && base) || shown || el.dataset.def || '';
      const lab = el.querySelector('.lab');
      if (lab) lab.textContent = txt; else el.textContent = txt;
    }
    // Its colours (normal and pressed) and its icon, fitted or stretched.
    el.style.background = /^#[0-9a-f]{6}$/i.test(it.color || '') ? it.color : '';
    if (/^#[0-9a-f]{6}$/i.test(it.down || '')) el.style.setProperty('--press', it.down); else el.style.removeProperty('--press');
    const img = el.querySelector('img.ico');
    const sym = el.querySelector('svg.ico.sym');
    const symName = typeof it.icon === 'string' && it.icon.indexOf('sym:') === 0 ? it.icon.slice(4) : '';
    if (img) {
      img.hidden = !it.icon || !!symName;
      if (it.icon && !symName) img.src = it.icon;
      img.style.objectFit = it.fit === 'fill' ? 'fill' : 'contain';
    }
    if (sym) {
      sym.hidden = !symName;
      const use = sym.querySelector('use');
      if (use && symName) use.setAttribute('href', '#i-c-' + symName);
      sym.setAttribute('preserveAspectRatio', it.fit === 'fill' ? 'none' : 'xMidYMid meet');
    }
  }

  // ---- the canvas: a grid, handles round the chosen control (corners resize, the round one turns
  // it), and its place and size while editing ----

  function drawHandles() {
    const box = $('handles');
    const el = sel && editing ? unitEl(sel) : null;
    box.hidden = !el;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const it = itemOf(sel);
    Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    // Too near the top bar: the turn and pencil buttons go under the control instead.
    box.classList.toggle('low', r.top < BAR_TOP_MIN + 40);
    $('h-read').textContent = `X ${Math.round(((r.left + r.width / 2) / window.innerWidth) * 100)}% · Y ${Math.round(((r.top + r.height / 2) / window.innerHeight) * 100)}% · ${Math.round(r.width)}×${Math.round(r.height)} px`;
  }
  function redraw() { drawHandles(); }

  let hDrag = null; // {h, pid, sx, sy, w0, h0, r0, el}
  $('handles').addEventListener('pointerdown', (e) => {
    const h = e.target.dataset && e.target.dataset.h;
    if (!h || !sel) return;
    e.preventDefault();
    e.stopPropagation();
    const it = itemOf(sel);
    const el = unitEl(sel);
    hDrag = { h, pid: e.pointerId, sx: e.clientX, sy: e.clientY, w0: Number(it.w) || 1, h0: Number(it.h) || 1, r0: el.getBoundingClientRect(), el };
    // Capture on the handle itself: its moves still bubble up to #handles, and no control drag runs.
    try { e.target.setPointerCapture(e.pointerId); } catch (_) { /* gone */ }
  });
  $('handles').addEventListener('pointermove', (e) => {
    if (!hDrag || e.pointerId !== hDrag.pid || !sel) return;
    const it = itemOf(sel);
    const { h, r0 } = hDrag;
    if (h === 'rot') {
      const deg = Math.atan2(e.clientY - (r0.top + r0.height / 2), e.clientX - (r0.left + r0.width / 2)) * 180 / Math.PI + 90;
      it.r = Math.round((deg + 360) % 360);
    } else {
      const dx = e.clientX - hDrag.sx, dy = e.clientY - hDrag.sy;
      const MIN = 32; // px: the smallest touchable control
      // One axis per edge, both on a corner; the size follows the finger.
      if (h.includes('e') || h.includes('w')) it.w = Math.round(Math.max(0.3, hDrag.w0 * Math.max(MIN, r0.width + (h.includes('e') ? dx : -dx)) / r0.width) * 100) / 100;
      if (h.includes('s') || h.includes('n')) it.h = Math.round(Math.max(0.3, hDrag.h0 * Math.max(MIN, r0.height + (h.includes('s') ? dy : -dy)) / r0.height) * 100) / 100;
      place(hDrag.el, it);
      // The opposite side stays put: the centre moves by half the size change.
      const r1 = hDrag.el.getBoundingClientRect();
      if (h.includes('w')) it.x = clamp((r0.right - r1.width / 2) / window.innerWidth);
      else if (h.includes('e')) it.x = clamp((r0.left + r1.width / 2) / window.innerWidth);
      if (h.includes('n')) it.y = clamp((r0.bottom - r1.height / 2) / window.innerHeight);
      else if (h.includes('s')) it.y = clamp((r0.top + r1.height / 2) / window.innerHeight);
    }
    place(hDrag.el, it);
    redraw();
  });
  const hEnd = (e) => { if (!hDrag || e.pointerId !== hDrag.pid) return; hDrag = null; save(); };
  $('handles').addEventListener('pointerup', hEnd);
  $('handles').addEventListener('pointercancel', hEnd);
  window.addEventListener('resize', redraw);

  // ---- the pencil: what one control is (its key, name, look), and its style to copy onto another ----
  const styleOf = (it) => Object.fromEntries(Object.entries({ s: it.s, w: it.w, h: it.h, r: it.r, color: it.color, down: it.down, icon: it.icon, fit: it.fit }).filter(([, v]) => v !== undefined));
  function penSheet() {
    if (!sel) return;
    const it = itemOf(sel);
    sheet(t('Button'), '', [
      row(t('Key'), 'primary', () => { sheetClose(); $('kb-panel').hidden = false; kbFill(); }),
      row(t('Name'), '', () => penName(it)),
      row(t('Appearance'), '', () => { sheetClose(); }),
      row(t('Copy style'), '', () => { layout.style = styleOf(it); save(); }),
      row(t('Paste style'), '', (b) => {
        if (!layout.style) { b.classList.add('off'); return; }
        Object.assign(it, layout.style);
        place(unitEl(sel), it);
        save();
        sheetClose();
      }),
      row(t('More'), '', () => { sheetClose(); }),
    ]);
  }
  function penName(it) {
    const input = document.createElement('input');
    input.className = 'lb-name';
    input.maxLength = 16;
    input.value = it.label || '';
    sheet(t('Name'), '', [input, row(t('Save'), 'primary', () => {
      it.label = input.value.slice(0, 16);
      place(unitEl(sel), it);
      save();
      sheetClose();
    })]);
    setTimeout(() => input.focus(), 60);
  }
  $('pen').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    penFired = false;
    clearTimeout(penHold);
    penHold = setTimeout(() => { penHold = 0; penFired = true; duplicateSel(); }, 450);
  });
  for (const ev of ['pointerup', 'pointercancel']) $('pen').addEventListener(ev, () => {
    clearTimeout(penHold); penHold = 0;
    if (ev === 'pointerup' && !penFired) penSheet();
    penFired = false;
  });
  // Appui long sur le crayon: une copie du contrôle choisi, un peu plus bas et à droite.
  function duplicateSel() {
    if (!sel) return;
    const id = sel;
    const newCid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
    if (isCustom(id)) {
      if (layout.custom.length >= 24) return;
      const src = layout.custom.find((x) => x.id === id);
      if (!src) return;
      const c = JSON.parse(JSON.stringify(src));
      c.id = newCid();
      c.x = clamp((typeof c.x === 'number' ? c.x : 0.5) + 0.04);
      c.y = clamp((typeof c.y === 'number' ? c.y : 0.55) + 0.04);
      layout.custom.push(c);
      makeCustom(c);
      select(c.id);
      glowApply();
      save();
      buzz(false);
      return;
    }
    if (!KEYED.includes(id)) return;
    if (layout.custom.length >= 24) return;
    const el = unitEl(id);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const c = { id: newCid(), type: 'button', label: UNITS[id] || '', key: padKey(id), x: clamp((r.left + r.width / 2) / window.innerWidth), y: clamp((r.top + r.height / 2) / window.innerHeight), s: 1 };
    layout.custom.push(c);
    makeCustom(c);
    const pos = freeSpot(unitEl(c.id));
    if (pos) { c.x = pos.x; c.y = pos.y; place(unitEl(c.id), c); }
    select(c.id);
    glowApply();
    save();
    buzz(false);
  }
  let penHold = 0, penFired = false;

  function makeCustom(c) {
    const type = c.type || 'button';
    const el = document.createElement(type === 'button' ? 'button' : 'div');
    el.className = 'g custom' + (type === 'button' ? '' : ' ct ct-' + type);
    el.dataset.id = c.id;
    el.dataset.unit = c.id;
    el.dataset.key = c.key || '';
    el.dataset.def = 'Btn';
    if (type === 'button') { // its icon (an imported picture or a drawn one) under its title
      const img = document.createElement('img');
      img.className = 'ico';
      img.alt = '';
      el.append(img);
      const sym = document.createElementNS(svgNS, 'svg');
      sym.setAttribute('class', 'ic ico sym');
      sym.setAttribute('aria-hidden', 'true');
      sym.append(document.createElementNS(svgNS, 'use'));
      sym.hidden = true;
      el.append(sym);
      const lab = document.createElement('span');
      lab.className = 'lab';
      el.append(lab);
    }
    $('game').append(el);
    buildType(el, c);
    place(el, c);
    return el;
  }

  function layoutApply(l) {
    for (const el of document.querySelectorAll('#game .custom')) el.remove();
    const items = l && typeof l.items === 'object' && l.items ? l.items : {};
    const custom = Array.isArray(l && l.custom) ? l.custom.filter((c) => c && typeof c.id === 'string').slice(0, 24) : [];
    layout = { items: {}, custom, surface: l && l.surface === true, style: l && l.style && typeof l.style === 'object' ? l.style : null, theme: l && (l.theme === 'light' || l.theme === 'neon') ? l.theme : 'dark' };
    for (const id of Object.keys(UNITS)) {
      const it = typeof items[id] === 'object' && items[id] ? items[id] : {};
      // A blank profile (or a control never placed): hidden until the person places it explicitly.
      layout.items[id] = shown(it) ? it : { ...it, hide: true };
      place(unitEl(id), layout.items[id]);
    }
    for (const c of custom) makeCustom(c);
    surfaceApply(); // the whole screen is the touchpad when the profile says so
    themeApply();
    glowApply();
  }
  // ---- annuler / rétablir (Edit): 50 états du layout, comparés au dernier enregistré ----
  let hist = [], histAt = -1;
  function histButtons() {
    const u = $('edit-undo-top'), r = $('edit-redo-top');
    if (u) u.disabled = histAt <= 0;
    if (r) r.disabled = histAt >= hist.length - 1;
  }
  function histReset() { hist = [JSON.stringify(layout)]; histAt = 0; histButtons(); }
  function histGo(delta) {
    const at = histAt + delta;
    if (at < 0 || at >= hist.length) return;
    histAt = at;
    const snap = hist[histAt];
    layoutIn = true;
    layoutApply(JSON.parse(snap));
    select(null);
    try { TD.setLayout(snap); } catch (_) { /* older app */ }
    histButtons();
  }
  $('edit-undo-top').onclick = () => histGo(-1);
  $('edit-redo-top').onclick = () => histGo(1);
  const save = () => {
    let s = '';
    try { s = JSON.stringify(layout); } catch (_) { s = ''; }
    if (!s) return;
    if (!hist.length) { hist = [s]; histAt = 0; }
    else if (s !== hist[histAt]) {
      hist = hist.slice(0, histAt + 1);
      hist.push(s);
      while (hist.length > 50) hist.shift();
      histAt = hist.length - 1;
    }
    histButtons();
    try { TD.setLayout(s); } catch (_) { /* older app */ }
  };
  function surfaceApply() { document.body.classList.toggle('surface', layout.surface === true); }

  // ---- what a control sends (the edit bar): Keyboard, Gamepad, Media or Mouse; then its key ----
  const TARGETS = () => [['key', t('Keyboard')], ['pad', t('Gamepad')], ['media', t('Media')], ['mouse', t('Mouse')]];
  const PAD_KEYS = [['a', 'A'], ['b', 'B'], ['x', 'X'], ['y', 'Y'], ['lb', 'LB'], ['rb', 'RB'], ['lt', 'LT'], ['rt', 'RT'], ['back', 'Back'], ['start', 'Start'], ['l3', 'L3'], ['r3', 'R3'], ['up', 'Up'], ['down', 'Down'], ['left', 'Left'], ['right', 'Right']];
  const MEDIA_KEYS = [['MediaPlayPause', 'Lecture / pause'], ['MediaPause', 'Pause'], ['MediaStop', 'Arrêt'], ['MediaTrackNext', 'Piste suivante'], ['MediaTrackPrevious', 'Piste précédente'], ['AudioVolumeUp', 'Volume +'], ['AudioVolumeDown', 'Volume −'], ['AudioVolumeMute', 'Muet']];
  const MOUSE_KEYS = [['Mouse0', 'Left'], ['Mouse1', 'Right'], ['Mouse2', 'Middle'], ['wheelUp', 'Wheel up'], ['wheelDown', 'Wheel down']];
  function fillTargets() {
    const s = $('edit-target');
    if (s.options.length) return;
    for (const [v, n] of TARGETS()) s.add(new Option(n, v));
  }
  function fillKeys(target) {
    const k = $('edit-key');
    const list = target === 'pad' ? PAD_KEYS : target === 'media' ? MEDIA_KEYS : target === 'mouse' ? MOUSE_KEYS : (opts.keys || []);
    k.textContent = '';
    for (const [code, name] of list) k.add(new Option(name, code));
  }
  // A Windows virtual-key code (1..254) as the key event's code, for the ones a game uses.
  function vkCode(vk) {
    if (vk >= 0x30 && vk <= 0x39) return 'Digit' + (vk - 0x30);
    if (vk >= 0x41 && vk <= 0x5A) return 'Key' + String.fromCharCode(vk);
    if (vk >= 0x60 && vk <= 0x69) return 'Numpad' + (vk - 0x60);
    if (vk >= 0x70 && vk <= 0x7B) return 'F' + (vk - 0x6F);
    return {
      0x08: 'Backspace', 0x09: 'Tab', 0x0D: 'Enter', 0x1B: 'Escape', 0x20: 'Space', 0x25: 'ArrowLeft', 0x26: 'ArrowUp', 0x27: 'ArrowRight', 0x28: 'ArrowDown',
      0x10: 'ShiftLeft', 0x11: 'ControlLeft', 0x12: 'AltLeft', 0x5B: 'MetaLeft', 0x2E: 'Delete', 0x24: 'Home', 0x23: 'End', 0x21: 'PageUp', 0x22: 'PageDown',
      0x6A: 'NumpadMultiply', 0x6B: 'NumpadAdd', 0x6D: 'NumpadSubtract', 0x6E: 'NumpadDecimal', 0x6F: 'NumpadDivide',
      0xBA: 'Semicolon', 0xBB: 'Equal', 0xBC: 'Comma', 0xBD: 'Minus', 0xBE: 'Period', 0xBF: 'Slash', 0xC0: 'Backquote', 0xDB: 'BracketLeft', 0xDC: 'Backslash', 0xDD: 'BracketRight', 0xDE: 'Quote',
    }[vk] || '';
  }

  // The full AZERTY keyboard (the ⌨ by a Keyboard target): each key is the code of the key at that
  // place on the keyboard, so a French layout types the letter written on it.
  // The key that types a character, as Windows names its keys: it names them after a QWERTY board,
  // so the character decides the key (A is KeyA, not KeyQ), whatever the phone's layout.
  const CHAR_KEY = (() => {
    const m = {
      '&': 'Digit1', 'é': 'Digit2', '"': 'Digit3', "'": 'Digit4', '(': 'Digit5', '-': 'Digit6', 'è': 'Digit7', '_': 'Digit8', 'ç': 'Digit9', 'à': 'Digit0',
      ')': 'Minus', '=': 'Equal', '^': 'BracketLeft', '$': 'BracketRight', 'ù': 'Quote', '*': 'Backslash',
      ',': 'Comma', ';': 'Period', ':': 'Slash', '!': 'Slash', '.': 'Period', '/': 'Slash', ' ': 'Space',
    };
    for (const c of 'abcdefghijklmnopqrstuvwxyz') m[c] = 'Key' + c.toUpperCase();
    for (const c of '0123456789') m[c] = 'Digit' + c;
    return m;
  })();
  // A key written on the panel picks the key that types it; a named key (Enter, Numpad7, F1) keeps its code.
  const kbCode = (label, fallback) => {
    if (!fallback || /^(Numpad|F\d)/.test(fallback)) return fallback;
    return CHAR_KEY[label] || CHAR_KEY[String(label).toLowerCase()] || fallback;
  };
  const KB_ROWS = [
    [['Échap', 'Escape'], ['F1', 'F1'], ['F2', 'F2'], ['F3', 'F3'], ['F4', 'F4'], ['F5', 'F5'], ['F6', 'F6'], ['F7', 'F7'], ['F8', 'F8'], ['F9', 'F9'], ['F10', 'F10'], ['F11', 'F11'], ['F12', 'F12']],
    [['&', 'Digit1'], ['é', 'Digit2'], ['"', 'Digit3'], ["'", 'Digit4'], ['(', 'Digit5'], ['-', 'Digit6'], ['è', 'Digit7'], ['_', 'Digit8'], ['ç', 'Digit9'], ['à', 'Digit0'], [')', 'Minus'], ['=', 'Equal'], ['⌫', 'Backspace']],
    [['Tab', 'Tab'], ['A', 'KeyQ'], ['Z', 'KeyW'], ['E', 'KeyE'], ['R', 'KeyR'], ['T', 'KeyT'], ['Y', 'KeyY'], ['U', 'KeyU'], ['I', 'KeyI'], ['O', 'KeyO'], ['P', 'KeyP'], ['^', 'BracketLeft'], ['$', 'BracketRight'], ['Entrée', 'Enter']],
    [['Maj', 'ShiftLeft'], ['Q', 'KeyA'], ['S', 'KeyS'], ['D', 'KeyD'], ['F', 'KeyF'], ['G', 'KeyG'], ['H', 'KeyH'], ['J', 'KeyJ'], ['K', 'KeyK'], ['L', 'KeyL'], ['M', 'Semicolon'], ['ù', 'Quote'], ['*', 'Backslash'], ['Entrée', 'Enter']],
    [['Ctrl', 'ControlLeft'], ['Alt', 'AltLeft'], ['Win', 'MetaLeft'], ['W', 'KeyZ'], ['X', 'KeyX'], ['C', 'KeyC'], ['V', 'KeyV'], ['B', 'KeyB'], ['N', 'KeyN'], [',', 'Comma'], [';', 'Period'], [':', 'Slash'], ['Maj', 'ShiftRight'], ['Ctrl', 'ControlRight'], ['Alt', 'AltRight']],
    [['Espace', 'Space'], ['←', 'ArrowLeft'], ['↑', 'ArrowUp'], ['↓', 'ArrowDown'], ['→', 'ArrowRight']],
    [['7', 'Numpad7'], ['8', 'Numpad8'], ['9', 'Numpad9'], ['/', 'NumpadDivide'], ['4', 'Numpad4'], ['5', 'Numpad5'], ['6', 'Numpad6'], ['*', 'NumpadMultiply']],
    [['1', 'Numpad1'], ['2', 'Numpad2'], ['3', 'Numpad3'], ['-', 'NumpadSubtract'], ['0', 'Numpad0'], [',', 'NumpadDecimal'], ['+', 'NumpadAdd'], ['⏎', 'NumpadEnter']],
  ];
  function kbFill() {
    const box = $('kb-keys');
    box.textContent = '';
    for (const row of KB_ROWS) {
      const r = document.createElement('div');
      r.className = 'kb-row';
      for (const [label, code0] of row) {
        const code = kbCode(label, code0);
        const b = document.createElement('button');
        b.textContent = label;
        b.onclick = () => {
          if (!sel) return;
          if (isCustom(sel)) {
            const it = itemOf(sel);
            it.key = code;
            unitEl(sel).dataset.key = code;
            fillKeys('key');
            $('edit-key').value = code;
            place(unitEl(sel), it);
          } else {
            TD.setPad(sel, code);
            opts.pad = { ...opts.pad, [sel]: code };
            $('edit-key').value = code;
          }
          save();
          $('kb-panel').hidden = true;
        };
        r.append(b);
      }
      box.append(r);
    }
  }

  // ---- the settings box: taken by its header, its place kept for this profile, reduced to its
  // header in one tap, and never left over the chosen control ----
  const EB_PREFIX = 'gamepad.editbar.';
  let barRestored = false; // its place and folded state are read once per editing session
  let vkOpen = false; // the VK field is behind its own small button
  let barMovedAt = -1e9; // a drag just ended: the tap after it does not fold or open the box
  const ebProfileId = () => {
    try { const p = currentProfile(); return (p && p.id) || opts.profile || 'default'; } catch (_) { return 'default'; }
  };
  const ebStore = () => {
    try { const v = JSON.parse(localStorage.getItem(EB_PREFIX + ebProfileId()) || 'null'); return v && typeof v === 'object' ? v : null; } catch (_) { return null; }
  };
  function ebSave() {
    const b = $('edit-bar');
    if (!b || b.hidden) return;
    const s = { x: b.offsetLeft / Math.max(1, innerWidth), y: b.offsetTop / Math.max(1, innerHeight), collapsed: b.classList.contains('collapsed') };
    try { localStorage.setItem(EB_PREFIX + ebProfileId(), JSON.stringify(s)); } catch (_) { /* full */ }
  }
  const BAR_TOP_MIN = 52; // under the top bar: the box never covers it, wherever it is put
  function setBarPos(left, top) {
    const b = $('edit-bar');
    const w = b.offsetWidth || 320, h = b.offsetHeight || 120;
    b.style.transform = 'none';
    b.style.bottom = 'auto';
    b.style.left = Math.round(Math.max(4, Math.min(Math.max(4, innerWidth - w - 4), left))) + 'px';
    b.style.top = Math.round(Math.min(Math.max(BAR_TOP_MIN, innerHeight - h - 4), Math.max(BAR_TOP_MIN, top))) + 'px';
  }
  function defaultBarPos() {
    const b = $('edit-bar');
    setBarPos((innerWidth - (b.offsetWidth || 320)) / 2, innerHeight - (b.offsetHeight || 120) - 8);
  }
  function setCollapsed(on, persist = true) {
    const b = $('edit-bar');
    b.classList.toggle('collapsed', on);
    const btn = $('edit-bar-collapse');
    btn.setAttribute('aria-label', on ? t('Open the settings box') : t('Collapse the settings box'));
    btn.title = on ? t('Open') : t('Collapse');
    const use = btn.querySelector('use');
    if (use) use.setAttribute('href', on ? '#i-chevron-up' : '#i-chevron-down');
    if (persist) ebSave();
  }
  function restoreBar() {
    const b = $('edit-bar');
    const s = ebStore();
    setCollapsed(!!(s && s.collapsed), false);
    if (s && typeof s.x === 'number' && typeof s.y === 'number') setBarPos(s.x * innerWidth, s.y * innerHeight);
    else defaultBarPos();
    barRestored = true;
  }
  // A box over the chosen control: it steps aside to the side with room (right, left, above, below).
  function avoidSelected() {
    const b = $('edit-bar');
    if (!sel || b.hidden || b.classList.contains('collapsed')) return;
    const el = unitEl(sel);
    if (!el) return;
    const br = b.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const gap = 8;
    if (!(br.left < r.right && br.right > r.left && br.top < r.bottom && br.bottom > r.top)) return;
    const vw = innerWidth, vh = innerHeight, bw = br.width, bh = br.height;
    const spots = [
      [r.right + gap, br.top],
      [r.left - bw - gap, br.top],
      [br.left, r.top - bh - gap],
      [br.left, r.bottom + gap],
    ];
    const fits = ([x, y]) => x >= gap && y >= BAR_TOP_MIN && x + bw <= vw - gap && y + bh <= vh - gap;
    const spot = spots.find(fits);
    if (spot) setBarPos(spot[0], spot[1]);
    else {
      // No room anywhere: the side with the most space.
      const room = [
        [r.right + gap, br.top, vw - r.right - gap - bw],
        [r.left - bw - gap, br.top, r.left - gap - bw],
        [br.left, r.top - bh - gap, r.top - gap - bh],
        [br.left, r.bottom + gap, vh - r.bottom - gap - bh],
      ].sort((a, c) => c[2] - a[2])[0];
      setBarPos(room[0], room[1]);
    }
    // Not saved: the spot the person chose stays theirs; this is only a step aside.
    placeNudge();
  }
  // The nudge pad: its own small card beside the chosen control, on the side with room — never over
  // the control, and off the settings box when there is room for that too.
  function placeNudge() {
    const p = $('nudge');
    if (!sel || p.hidden) return;
    const el = unitEl(sel);
    if (!el) return;
    const w = p.offsetWidth, h = p.offsetHeight;
    if (!w || !h) return;
    const r = el.getBoundingClientRect();
    const bar = $('edit-bar');
    const br = bar && !bar.hidden ? bar.getBoundingClientRect() : null;
    const gap = 10, edge = 6;
    const fits = (x, y) => x >= edge && y >= BAR_TOP_MIN && x + w <= innerWidth - edge && y + h <= innerHeight - edge;
    const onBox = (x, y) => !!(br && x < br.right - 2 && x + w > br.left + 2 && y < br.bottom - 2 && y + h > br.top + 2);
    const spots = [
      [r.right + gap, r.top],
      [r.left - w - gap, r.top],
      [r.left, r.bottom + gap],
      [r.left, r.top - h - gap],
    ];
    const spot = spots.find(([x, y]) => fits(x, y) && !onBox(x, y)) || spots.find(([x, y]) => fits(x, y))
      || [Math.min(Math.max(edge, r.right + gap), innerWidth - w - edge), Math.min(Math.max(BAR_TOP_MIN, r.top), innerHeight - h - edge)];
    p.style.left = Math.round(spot[0]) + 'px';
    p.style.top = Math.round(spot[1]) + 'px';
  }
  const barHead = $('edit-bar-head');
  let barDrag = null; // {pid, dx, dy, moved}
  barHead.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    const b = $('edit-bar');
    barDrag = { pid: e.pointerId, dx: e.clientX - b.offsetLeft, dy: e.clientY - b.offsetTop, moved: false };
    try { barHead.setPointerCapture(e.pointerId); } catch (_) { /* gone */ }
    barHead.classList.add('dragging');
  });
  barHead.addEventListener('pointermove', (e) => {
    if (!barDrag || e.pointerId !== barDrag.pid) return;
    barDrag.moved = true;
    setBarPos(e.clientX - barDrag.dx, e.clientY - barDrag.dy);
  });
  const barEnd = (e) => {
    if (!barDrag || e.pointerId !== barDrag.pid) return;
    const moved = barDrag.moved;
    barDrag = null;
    barHead.classList.remove('dragging');
    if (moved) { barMovedAt = performance.now(); ebSave(); }
    placeNudge();
  };
  barHead.addEventListener('pointerup', barEnd);
  barHead.addEventListener('pointercancel', barEnd);
  // Folded, a tap on the header opens the box again (a drag just before it does not).
  barHead.addEventListener('click', (e) => {
    if (e.target.closest('button') || performance.now() - barMovedAt < 300) return;
    if ($('edit-bar').classList.contains('collapsed')) setCollapsed(false);
  });
  barHead.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if ($('edit-bar').classList.contains('collapsed')) setCollapsed(false);
  });
  $('edit-bar-collapse').onclick = () => {
    const b = $('edit-bar');
    setCollapsed(!b.classList.contains('collapsed'));
    if (!b.classList.contains('collapsed')) avoidSelected();
  };
  $('edit-vk-btn').onclick = () => {
    vkOpen = !vkOpen;
    $('edit-vk-wrap').hidden = !vkOpen || !sel || !isCustom(sel) || (itemOf(sel).target || 'key') !== 'key';
    if (vkOpen) { $('edit-vk').value = ''; setTimeout(() => $('edit-vk').focus(), 30); }
  };
  $('edit-kb-btn').onclick = () => { if (!sel) return; $('kb-panel').hidden = false; kbFill(); };
  window.addEventListener('resize', () => { placeNudge(); if ($('edit-bar').hidden) return; ebSave(); avoidSelected(); });

  // The bar under a selected control: its size, key, label, Hide (or Show), Delete (one of yours).
  function select(id) {
    for (const el of document.querySelectorAll('#game [data-unit].sel')) el.classList.remove('sel');
    sel = id;
    $('edit-bar').hidden = !id;
    $('nudge').hidden = !(editing && id); // the pixel nudge moves the chosen control only
    if (!id) { $('kb-panel').hidden = true; redraw(); return; }
    const el = unitEl(id);
    el.classList.add('sel');
    const it = itemOf(id);
    const custom = isCustom(id);
    $('edit-name').textContent = custom ? (it.label || typeName(it.type || 'button')) : UNITS[id];
    const keyed = custom || KEYED.includes(id);
    const isKey = custom && (it.target || 'key') === 'key';
    $('edit-key-row').hidden = !keyed;
    $('edit-combo-btn').hidden = !custom;
    $('edit-label-row').hidden = !keyed;
    if (keyed) {
      fillTargets();
      // A built-in control is a Gamepad key: the type still shows, and does not change.
      $('edit-target').disabled = !custom;
      $('edit-target').value = custom ? (it.target || 'key') : 'pad';
      fillKeys(custom ? it.target || 'key' : 'pad');
      $('edit-key').value = custom ? (it.key || '') : padKey(id);
      $('edit-vk-btn').hidden = !isKey;
      $('kb-panel').hidden = false; // the keys right in the panel, no window over the gamepad
      kbFill();
      $('edit-label').value = (typeof it.label === 'string' && it.label) || el.dataset.def || '';
    }
    vkOpen = false;
    $('edit-vk-wrap').hidden = true;
    $('edit-del').hidden = false; // any control goes, a template's too
    $('edit-color-row').hidden = !custom;
    $('edit-icon').hidden = !custom;
    $('edit-fit').hidden = !custom || !it.icon;
    if (custom) {
      $('edit-color').value = /^#[0-9a-f]{6}$/i.test(it.color || '') ? it.color : '#1c1c1e';
      $('edit-down').value = /^#[0-9a-f]{6}$/i.test(it.down || '') ? it.down : '#0a84ff';
      $('edit-fit').textContent = it.fit === 'fill' ? t('Fill') : t('Fit');
    }
    // Its own settings, by type (and only for that type).
    const type = custom ? (it.type || 'button') : '';
    const has = (...kinds) => kinds.includes(type);
    $('eb-row-type').hidden = !has('joystick', 'dpad', 'wheel', 'steering');
    $('edit-side-row').hidden = !has('joystick');
    $('edit-dmode-row').hidden = !has('dpad');
    $('edit-axis-row').hidden = !has('wheel');
    $('edit-orient-row').hidden = !(type === 'wheel' && it.axis && it.axis !== 'scroll');
    $('edit-waxis-row').hidden = !has('steering');
    if (has('joystick')) $('edit-side').value = it.side === 'right' ? 'right' : 'left';
    if (has('dpad')) $('edit-dmode').value = it.dmode === 'keys' ? 'keys' : 'pad';
    if (has('wheel')) { $('edit-axis').value = it.axis || 'scroll'; $('edit-orient').value = it.orient === 'h' ? 'h' : 'v'; }
    if (has('steering')) $('edit-waxis').value = it.waxis === 'rightX' ? 'rightX' : 'leftX';
    redraw();
    if (!barRestored) restoreBar();
    avoidSelected();
    placeNudge();
  }

  $('edit-key').onchange = () => {
    if (!sel) return;
    const code = $('edit-key').value;
    if (isCustom(sel)) { const it = itemOf(sel); it.key = code; unitEl(sel).dataset.key = code; place(unitEl(sel), it); save(); }
    else { TD.setPad(sel, code); opts.pad = { ...opts.pad, [sel]: code }; }
  };
  $('edit-target').onchange = () => {
    if (!sel || !isCustom(sel)) return;
    const it = itemOf(sel);
    it.target = $('edit-target').value;
    unitEl(sel).dataset.target = it.target;
    fillKeys(it.target);
    $('edit-key').value = it.key || '';
    $('edit-vk-btn').hidden = it.target !== 'key';
    vkOpen = false;
    $('edit-vk-wrap').hidden = true;
    save();
  };
  // VK: 1 to 254 only. Anything else is refused and cleared (the old check still showed 55555).
  $('edit-vk').oninput = () => { $('edit-vk').classList.remove('bad'); };
  $('edit-vk').onchange = () => {
    const el = $('edit-vk');
    const raw = String(el.value).trim();
    const vk = Number(raw);
    const bad = () => {
      el.value = '';
      el.classList.add('bad');
      setTimeout(() => el.classList.remove('bad'), 1200);
    };
    if (!sel || !isCustom(sel) || (itemOf(sel).target || 'key') !== 'key' || !raw || !Number.isInteger(vk) || vk < 1 || vk > 254) return bad();
    const code = vkCode(vk);
    if (!code) return bad();
    const it = itemOf(sel);
    it.key = code;
    unitEl(sel).dataset.key = code;
    fillKeys('key');
    $('edit-key').value = code;
    save();
  };
  $('kb-close').onclick = () => { $('kb-panel').hidden = true; };

  // ---- a control's look: its colour, its pressed colour, its icon (fitted or stretched) ----
  const refresh = () => { const it = itemOf(sel); place(unitEl(sel), it); $('edit-fit').hidden = !it.icon; save(); glowApply(); };
  $('edit-color').onchange = () => { if (sel && isCustom(sel)) { itemOf(sel).color = $('edit-color').value; refresh(); } };
  $('edit-down').onchange = () => { if (sel && isCustom(sel)) { itemOf(sel).down = $('edit-down').value; refresh(); } };
  $('edit-fit').onclick = () => {
    if (!sel || !isCustom(sel)) return;
    const it = itemOf(sel);
    it.fit = it.fit === 'fill' ? 'fit' : 'fill';
    $('edit-fit').textContent = it.fit === 'fill' ? t('Fill') : t('Fit');
    refresh();
  };
  // A button's icon: 23 drawn icons, no icon, an imported picture, or remove it.
  const ICON_NAMES = ['star', 'heart', 'shield', 'sword', 'flame', 'bolt', 'target', 'arrow', 'check', 'cross', 'play', 'pause', 'gear', 'house', 'flag', 'key', 'lock', 'map', 'bag', 'book', 'chat', 'eye', 'clock'];
  function iconSheet() {
    if (!sel || !isCustom(sel)) return;
    const it = itemOf(sel);
    const grid = document.createElement('div');
    grid.className = 'icon-grid';
    for (const name of ICON_NAMES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.icon = name;
      const label = t(name.charAt(0).toUpperCase() + name.slice(1));
      b.setAttribute('aria-label', label);
      b.title = label;
      if (it.icon === 'sym:' + name) b.classList.add('on');
      b.append(iconEl('c-' + name));
      b.addEventListener('click', () => { it.icon = 'sym:' + name; refresh(); sheetClose(); });
      grid.append(b);
    }
    sheet(t('Icon'), t('Pick a drawn icon, import a picture, or keep the button plain.'), [
      grid,
      row(t('No icon'), '', () => { delete it.icon; refresh(); sheetClose(); }),
      row(t('Import an image…'), '', () => { sheetClose(); $('edit-icon-file').click(); }),
      row(t('Remove icon'), '', () => { delete it.icon; refresh(); sheetClose(); }, !it.icon),
    ]);
  }
  $('edit-icon').onclick = () => { if (sel && isCustom(sel)) iconSheet(); };
  $('edit-icon-file').onchange = () => {
    const f = $('edit-icon-file').files && $('edit-icon-file').files[0];
    $('edit-icon-file').value = '';
    if (!f || !sel || !isCustom(sel)) return;
    const rd = new FileReader();
    rd.onload = () => {
      const im = new Image();
      im.onload = () => {
        // At most 64 × 64, so a profile stays small (Remote.kt keeps it).
        const k = Math.min(1, 64 / Math.max(im.width, im.height));
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(im.width * k));
        cv.height = Math.max(1, Math.round(im.height * k));
        cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
        const it = itemOf(sel);
        it.icon = cv.toDataURL('image/png');
        refresh();
      };
      im.src = rd.result;
    };
    rd.readAsDataURL(f);
  };
  $('edit-label').oninput = () => {
    if (!sel) return;
    const it = itemOf(sel);
    it.label = $('edit-label').value.slice(0, 16);
    place(unitEl(sel), it);
    if (isCustom(sel)) $('edit-name').textContent = it.label || typeName(it.type || 'button');
  };
  $('edit-label').onchange = save;
  // Deleting any control, undoable right after (from a template too).
  let lastDel = null;
  const undoBtn = () => { $('edit-undo').hidden = !lastDel; };
  $('edit-del').onclick = () => {
    if (!sel) return;
    const id = sel;
    if (isCustom(id)) {
      const c = layout.custom.find((x) => x.id === id);
      if (!c) return;
      lastDel = { id, custom: true, data: JSON.parse(JSON.stringify(c)) };
      unitEl(id).remove();
      layout.custom = layout.custom.filter((x) => x.id !== id);
    } else {
      const it = layout.items[id] || {};
      lastDel = { id, custom: false, data: JSON.parse(JSON.stringify(it)) };
      it.hide = true;
      place(unitEl(id), it);
    }
    select(null);
    save();
    undoBtn();
  };
  $('edit-undo').onclick = () => {
    if (!lastDel) return;
    if (lastDel.custom) { layout.custom.push(lastDel.data); makeCustom(lastDel.data); }
    else { layout.items[lastDel.id] = lastDel.data; place(unitEl(lastDel.id), lastDel.data); }
    lastDel = null;
    save();
    undoBtn();
  };
  undoBtn();

  // ---- its own settings by type: written on the control, which is built again to take them ----
  const typeChanged = () => {
    if (!sel || !isCustom(sel)) return;
    const id = sel;
    const it = itemOf(id);
    unitEl(id).remove();
    makeCustom(it);
    select(id);
    glowApply();
    save();
  };
  $('edit-side').onchange = () => { if (sel && isCustom(sel)) { itemOf(sel).side = $('edit-side').value; typeChanged(); } };
  $('edit-dmode').onchange = () => { if (sel && isCustom(sel)) { itemOf(sel).dmode = $('edit-dmode').value; typeChanged(); } };
  $('edit-axis').onchange = () => { if (sel && isCustom(sel)) { itemOf(sel).axis = $('edit-axis').value; typeChanged(); } };
  $('edit-orient').onchange = () => { if (sel && isCustom(sel)) { itemOf(sel).orient = $('edit-orient').value; typeChanged(); } };
  $('edit-waxis').onchange = () => { if (sel && isCustom(sel)) { itemOf(sel).waxis = $('edit-waxis').value; typeChanged(); } };

  // ---- the pixel nudge: arrows and a step, held to repeat ----
  const nudgeStep = () => Number(((document.querySelector('#nudge-steps .active') || {}).dataset || {}).nstep) || 5;
  function nudge(dx, dy) {
    if (!sel || !editing) return;
    const it = itemOf(sel);
    const step = nudgeStep();
    const x0 = typeof it.x === 'number' ? it.x : 0.5;
    const y0 = typeof it.y === 'number' ? it.y : 0.5;
    it.x = clamp(x0 + dx * step / Math.max(1, innerWidth));
    it.y = clamp(y0 + dy * step / Math.max(1, innerHeight));
    place(unitEl(sel), it);
    redraw();
    save();
    placeNudge(); // the pad follows the control it moves
  }
  let holdTimer = 0, holdRepeat = 0;
  const stopHold = () => { clearTimeout(holdTimer); clearInterval(holdRepeat); holdTimer = holdRepeat = 0; };
  for (const b of document.querySelectorAll('#nudge-pad [data-nmove]')) {
    const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[b.dataset.nmove];
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { b.setPointerCapture(e.pointerId); } catch (_) { /* gone */ }
      b.classList.add('down');
      nudge(dx, dy);
      holdTimer = setTimeout(() => { holdRepeat = setInterval(() => nudge(dx, dy), 70); }, 380);
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      b.addEventListener(ev, () => { b.classList.remove('down'); stopHold(); });
    }
  }
  $('nudge-steps').addEventListener('click', (e) => {
    const b = e.target.closest('[data-nstep]');
    if (!b) return;
    for (const c of document.querySelectorAll('#nudge-steps [data-nstep]')) c.classList.toggle('active', c === b);
  });

  $('edit-add').onclick = () => { $('type-panel').hidden = false; typeList(); };

  // A new control goes to the free place nearest the middle, on a 4 % grid, never over another
  // control or the top bars. No free place: the middle.
  function freeSpot(el) {
    const r = el.getBoundingClientRect();
    const w = Math.max(0.02, (r.width || 60) / innerWidth), h = Math.max(0.02, (r.height || 60) / innerHeight);
    const boxes = [];
    for (const e of document.querySelectorAll('#game [data-unit]')) {
      if (e === el || e.classList.contains('off')) continue;
      const b = e.getBoundingClientRect();
      if (b.width > 0 && b.height > 0) boxes.push([b.left - 4, b.top - 4, b.right + 4, b.bottom + 4]);
    }
    const STEP = 0.04, pad = 0.02;
    const top = Math.max(h / 2 + pad, (BAR_TOP_MIN + 4) / innerHeight + h / 2);
    let best = null, bestD = Infinity;
    for (let y = top; y <= 1 - h / 2 - pad + 1e-6; y += STEP) {
      for (let x = w / 2 + pad; x <= 1 - w / 2 - pad + 1e-6; x += STEP) {
        const cx = x * innerWidth, cy = y * innerHeight;
        const l = cx - r.width / 2, t = cy - r.height / 2, rr = cx + r.width / 2, bb = cy + r.height / 2;
        if (boxes.some(([bl, bt, br, btm]) => l < br && rr > bl && t < btm && bb > bt)) continue;
        const d = (x - 0.5) * (x - 0.5) + (y - 0.55) * (y - 0.55);
        if (d < bestD) { bestD = d; best = { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 }; }
      }
    }
    return best;
  }
  function typeList() {
    const box = $('type-list');
    box.textContent = '';
    for (const [type, label] of TYPES) {
      const b = document.createElement('button');
      b.dataset.type = type;
      b.textContent = label;
      b.onclick = () => {
        if (layout.custom.length >= 24) return;
        const c = { id: `c${Date.now().toString(36)}`, type, label: type === 'button' ? 'Btn' : '', key: '', x: 0.5, y: 0.55, s: 1 };
        layout.custom.push(c);
        const el = makeCustom(c);
        const pos = freeSpot(el);
        if (pos) { c.x = pos.x; c.y = pos.y; place(el, c); }
        $('type-panel').hidden = true;
        select(c.id);
        glowApply();
        save();
      };
      box.append(b);
    }
  }
  $('type-close').onclick = () => { $('type-panel').hidden = true; };
  $('edit-reset').onclick = () => {
    layoutApply({ items: {}, custom: [] });
    select(null);
    save();
  };

  // A sheet's slider row: its name, the slider, and its value beside it.
  function rangeRow(label, min, max, step, value, onInput, suffix) {
    const wrap = document.createElement('label');
    wrap.className = 'set-row';
    const name = document.createElement('span');
    name.textContent = label;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min); input.max = String(max); input.step = String(step);
    input.value = String(value);
    input.setAttribute('aria-label', label);
    const out = document.createElement('b');
    const show = (v) => { out.textContent = v + (suffix || ''); };
    show(value);
    input.oninput = () => { show(input.value); onInput(Number(input.value)); };
    wrap.append(name, input, out);
    return wrap;
  }
  // Vibration (Edit › Vibration): on or off, strength, duration, double pulse, touchpad, Test.
  const hapticLabel = () => { $('edit-haptic').textContent = t('Vibration'); $('edit-haptic').classList.toggle('on', haptic); };
  const hapticSet = (on) => {
    haptic = on;
    try { localStorage.setItem(HAPTIC_KEY, haptic ? '1' : '0'); } catch (_) { /* this session */ }
    hapticLabel();
  };
  function hapticSheet() {
    const rows = [
      row(t('Vibration') + ': ' + t(haptic ? 'On' : 'Off'), 'primary', () => { hapticSet(!haptic); hapticSheet(); }),
      rangeRow(t('Strength'), 0, 100, 1, hapticCfg.amp, (v) => { hapticCfg.amp = v; hapticSave(); }, ''),
      rangeRow(t('Duration'), 8, 40, 1, hapticCfg.ms, (v) => { hapticCfg.ms = v; hapticSave(); }, ' ms'),
      row(t('Double pulse') + ': ' + t(hapticCfg.dbl ? 'On' : 'Off'), hapticCfg.dbl ? 'primary' : '', () => { hapticCfg.dbl = !hapticCfg.dbl; hapticSave(); hapticSheet(); }),
      row(t('Touchpad vibration') + ': ' + t(hapticCfg.pad ? 'On' : 'Off'), hapticCfg.pad ? 'primary' : '', () => { hapticCfg.pad = !hapticCfg.pad; hapticSave(); hapticSheet(); }),
      row(t('Test'), '', () => { const was = haptic; haptic = true; buzz(false); haptic = was; }),
    ];
    sheet(t('Vibration'), t('The feel of every press on this device.'), rows);
  }
  $('edit-haptic').onclick = () => { setMenu(false); hapticSheet(); };
  hapticLabel();

  // Glow (Edit › Glow): per key, uniform or off; strength, radius and how long it stays after a press.
  const glowLabel = () => { $('edit-glow').textContent = t('Glow'); $('edit-glow').classList.toggle('on', glowCfg.mode !== 'off'); };
  const GLOW_TONES = { a: '48, 209, 88', b: '255, 105, 97', x: '100, 210, 255', y: '255, 214, 10', lt: '255, 159, 10', rt: '255, 159, 10', lb: '191, 90, 242', rb: '191, 90, 242' };
  function hexRgb(hex) {
    const m = /^#([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '';
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(', ');
  }
  function glowColor(el) {
    if (glowCfg.mode === 'uniform') return '10, 132, 255';
    const id = el.dataset.unit || el.dataset.id || '';
    if (GLOW_TONES[id]) return GLOW_TONES[id];
    if (el.classList.contains('custom')) {
      const it = itemOf(id) || {};
      return hexRgb(it.down) || hexRgb(it.color) || '10, 132, 255';
    }
    return '10, 132, 255';
  }
  function glowApply() {
    const b = document.body;
    b.classList.toggle('glow', glowCfg.mode !== 'off');
    const r = Math.max(0, Math.min(32, Number(glowCfg.radius) || 0));
    const a = Math.max(0, Math.min(100, Number(glowCfg.amp) || 0)) / 100;
    const hold = Math.max(0, Math.min(400, Number(glowCfg.hold) || 0));
    b.style.setProperty('--glow-r', r + 'px');
    b.style.setProperty('--glow-a', String(a));
    b.style.setProperty('--glow-ms', Math.max(60, Math.min(400, hold || 160)) + 'ms');
    for (const el of document.querySelectorAll('#game [data-unit], #game [data-id]')) {
      el.style.setProperty('--glow-c', glowColor(el));
    }
  }
  function glowSheet() {
    const picks = [['key', t('Per key')], ['uniform', t('Uniform')], ['off', t('No glow')]];
    const rows = picks.map(([m, label]) => row(label, glowCfg.mode === m ? 'primary' : '', () => {
      glowCfg.mode = m;
      glowSave();
      glowApply();
      glowLabel();
      glowSheet();
    }));
    rows.push(rangeRow(t('Strength'), 0, 100, 1, glowCfg.amp, (v) => { glowCfg.amp = v; glowSave(); glowApply(); }, ''));
    rows.push(rangeRow(t('Radius'), 0, 32, 1, glowCfg.radius, (v) => { glowCfg.radius = v; glowSave(); glowApply(); }, ' px'));
    rows.push(rangeRow(t('Hold'), 0, 400, 10, glowCfg.hold, (v) => { glowCfg.hold = v; glowSave(); glowApply(); }, ' ms'));
    sheet(t('Glow'), t('A glow on a control while it is pressed.'), rows);
  }
  $('edit-glow').onclick = () => { setMenu(false); glowSheet(); };
  glowLabel();

  // Presets by game (gamepad.presets): this layout saved under a name, to switch back in one tap.
  const PRESETS_KEY = 'gamepad.presets';
  const presets = () => {
    try {
      const l = JSON.parse(localStorage.getItem(PRESETS_KEY) || '[]');
      return Array.isArray(l) ? l.filter((p) => p && typeof p.name === 'string' && p.layout && typeof p.layout === 'object').slice(0, 20) : [];
    } catch (_) { return []; }
  };
  const keepPresets = (l) => { try { localStorage.setItem(PRESETS_KEY, JSON.stringify(l.slice(0, 20))); } catch (_) { /* full */ } };
  function presetShow(on) {
    $('preset-panel').hidden = !on;
    if (on) presetList();
  }
  function presetList() {
    const box = $('preset-list');
    box.textContent = '';
    const list = presets();
    if (!list.length) {
      const p = document.createElement('span');
      p.className = 'hint';
      p.textContent = t('No presets yet: name the layout and Save.');
      box.append(p);
      return;
    }
    for (const p of list) {
      const row = document.createElement('div');
      row.className = 'preset';
      const name = document.createElement('span');
      name.textContent = p.name;
      const use = document.createElement('button');
      use.textContent = t('Use');
      use.onclick = () => { layoutApply(p.layout); select(null); save(); presetShow(false); };
      const del = document.createElement('button');
      del.setAttribute('aria-label', t('Delete preset'));
      del.title = t('Delete preset');
      del.append(iconEl('close'));
      del.onclick = () => { keepPresets(presets().filter((x) => x.name !== p.name)); presetList(); };
      row.append(name, use, del);
      box.append(row);
    }
  }
  $('edit-presets').onclick = () => presetShow($('preset-panel').hidden);
  // The whole screen as a touchpad (per profile): a touch anywhere off the controls moves the mouse.
  const surfaceLabel = () => { $('edit-surface').classList.toggle('on', layout.surface === true); };
  $('edit-surface').onclick = () => { layout.surface = !layout.surface; surfaceApply(); surfaceLabel(); save(); };
  // Thème de la manette (Edit › Thème) : sombre, clair ou néon.
  function themeSheet() {
    const cur = layout.theme === 'light' || layout.theme === 'neon' ? layout.theme : 'dark';
    const pick = (v, label) => row(label, cur === v ? 'primary' : '', () => { layout.theme = v; themeApply(); save(); themeSheet(); });
    sheet('Thème', 'Le thème visuel de la manette.', [pick('dark', 'Sombre'), pick('light', 'Clair'), pick('neon', 'Néon')]);
  }
  $('edit-theme').onclick = () => { setMenu(false); themeSheet(); };
  // Sensibilité des sticks et du pavé (Edit › Sensibilité), en %.
  function sensSheet() {
    const rows = [
      rangeRow('Pavé tactile', 25, 200, 5, sensPct('pad'), (v) => { sens.pad = v; sensSave(); }, ' %'),
      rangeRow('Stick gauche', 25, 200, 5, sensPct('ls'), (v) => { sens.ls = v; sensSave(); }, ' %'),
      rangeRow('Stick droit', 25, 200, 5, sensPct('rs'), (v) => { sens.rs = v; sensSave(); }, ' %'),
    ];
    sheet('Sensibilité', 'La vitesse du pavé tactile et des sticks.', rows);
  }
  $('edit-sens').onclick = () => { setMenu(false); sensSheet(); };
  $('edit-landscape').onclick = () => {
    landscapeOn = !landscapeOn;
    try { localStorage.setItem(ORIENT_KEY, landscapeOn ? '1' : '0'); } catch (_) { /* this session */ }
    orientLabel();
    orientApply();
  };
  $('edit-snap').onclick = () => {
    snapOn = !snapOn;
    try { localStorage.setItem(SNAP_KEY, snapOn ? '1' : '0'); } catch (_) { /* this session */ }
    snapApply();
  };
  // Combinaison de touches d'un bouton personnalisé : 2 à 4 codes envoyés en même temps.
  function comboSheet() {
    if (!sel || !isCustom(sel)) return;
    const it = itemOf(sel);
    const cur = Array.isArray(it.combo) ? it.combo.slice() : [];
    const grid = document.createElement('div');
    grid.className = 'combo-grid';
    for (const [code, label] of COMBO_CODES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'combo-key' + (cur.includes(code) ? ' on' : '');
      b.textContent = label;
      b.setAttribute('aria-pressed', cur.includes(code) ? 'true' : 'false');
      b.onclick = () => {
        const i = cur.indexOf(code);
        if (i >= 0) cur.splice(i, 1);
        else if (cur.length < 4) cur.push(code);
        b.classList.toggle('on', cur.includes(code));
        b.setAttribute('aria-pressed', cur.includes(code) ? 'true' : 'false');
      };
      grid.append(b);
    }
    const ok = row('Enregistrer', 'primary', () => {
      if (cur.length >= 2) it.combo = cur.slice(0, 4); else delete it.combo;
      place(unitEl(sel), it);
      save();
      sheetClose();
    });
    const clear = row('Effacer', '', () => { delete it.combo; place(unitEl(sel), it); save(); sheetClose(); });
    sheet('Combinaison', 'Choisis 2 à 4 touches envoyées en même temps.', [grid, ok, clear]);
  }
  $('edit-combo-btn').onclick = () => comboSheet();
  $('preset-name').placeholder = t('Game name');
  $('preset-close').onclick = () => presetShow(false);
  $('preset-save').onclick = () => {
    const name = ($('preset-name').value || '').trim().slice(0, 40);
    if (!name) return;
    keepPresets([{ name, layout }, ...presets().filter((p) => p.name !== name)]);
    $('preset-name').value = '';
    presetList();
  };

  // ---- the gamepad library: one profile per game (mode "library", from the Gamepad page and the
  // Deck's Gamepad tile). Profiles are kept by Remote.kt (TD.profiles / TD.saveProfiles /
  // TD.setProfile): this page lists them with a preview, plays one on the gamepad above, and makes,
  // names, copies, resets and deletes them. A game template is only a starting point: every button
  // and key stays the person's to change.
  const UNIT_TXT = { lt: 'LT', lb: 'LB', rb: 'RB', rt: 'RT', back: 'B', start: 'S', l3: 'L3', r3: 'R3', ls: '', rs: '', dpad: '\u271b', abxy: 'AB' };
  // Where each control sits on a tile's preview (a share of its frame): a small picture of the
  // gamepad, in the order the hands find it. A profile's own place for a control, or for a button
  // of the person's own, is used instead when it has one.
  const POS = {
    lt: { x: 0.09, y: 0.2 }, lb: { x: 0.09, y: 0.38 }, rb: { x: 0.91, y: 0.38 }, rt: { x: 0.91, y: 0.2 },
    back: { x: 0.41, y: 0.14 }, start: { x: 0.59, y: 0.14 },
    ls: { x: 0.17, y: 0.58 }, rs: { x: 0.62, y: 0.58 },
    l3: { x: 0.3, y: 0.87 }, r3: { x: 0.7, y: 0.87 },
    dpad: { x: 0.4, y: 0.8 }, abxy: { x: 0.79, y: 0.8 },
  };
  // The six starting points, with this page's own keys and labels: the same kinds of command any
  // gamepad has (move, look, jump, dash, skill, item, menu, the mouse's buttons).
  const TEMPLATES = [
    {
      id: 'genshin-pad', name: 'Genshin (gamepad)', tone: 0,
      hide: ['l3', 'r3', 'up', 'down', 'left', 'right', 'back', 'rb'],
      pad: { lsUp: 'KeyW', lsLeft: 'KeyA', lsDown: 'KeyS', lsRight: 'KeyD', a: 'Space', b: 'ShiftLeft', x: 'KeyE', y: 'KeyQ', lb: 'KeyF', lt: 'Mouse1', rt: 'Mouse0', start: 'KeyM' },
    },
    {
      id: 'genshin', name: 'Genshin (20 commands)', tone: 1,
      pad: {
        lsUp: 'KeyW', lsLeft: 'KeyA', lsDown: 'KeyS', lsRight: 'KeyD',
        l3: 'ShiftLeft', r3: 'KeyV',
        a: 'Space', b: 'ControlLeft', x: 'KeyR', y: 'KeyE',
        lb: 'KeyQ', rb: 'KeyF', lt: 'Mouse1', rt: 'Mouse0',
        up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
        back: 'Escape', start: 'KeyM',
      },
    },
    {
      id: 'minecraft', name: 'Minecraft', tone: 2,
      pad: {
        lsUp: 'KeyW', lsLeft: 'KeyA', lsDown: 'KeyS', lsRight: 'KeyD',
        l3: 'ControlLeft', r3: 'KeyC',
        a: 'Space', b: 'KeyE', x: 'KeyQ', y: 'KeyF',
        lb: 'ShiftLeft', rb: 'KeyR', lt: 'Mouse0', rt: 'Mouse1',
        up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
        back: 'Tab', start: 'Escape',
      },
      custom: [
        { id: 'c-hotbar1', label: '1', key: 'Digit1', x: 0.46, y: 0.14, s: 1 },
        { id: 'c-hotbar2', label: '2', key: 'Digit2', x: 0.54, y: 0.14, s: 1 },
      ],
    },
    {
      id: 'pubg', name: 'PUBG', tone: 3,
      pad: {
        lsUp: 'KeyW', lsLeft: 'KeyA', lsDown: 'KeyS', lsRight: 'KeyD',
        l3: 'ShiftLeft', r3: 'KeyV',
        a: 'Space', b: 'ControlLeft', x: 'KeyF', y: 'KeyR',
        lb: 'KeyQ', rb: 'KeyE', lt: 'Mouse1', rt: 'Mouse0',
        up: 'Digit1', down: 'Digit2', left: 'Digit3', right: 'Digit4',
        back: 'Tab', start: 'KeyM',
      },
      custom: [{ id: 'c-inv', label: 'B', key: 'KeyB', x: 0.5, y: 0.14, s: 1 }],
    },
    {
      id: 'fortnite', name: 'Fortnite', tone: 4,
      pad: {
        lsUp: 'KeyW', lsLeft: 'KeyA', lsDown: 'KeyS', lsRight: 'KeyD',
        l3: 'KeyC', r3: 'KeyV',
        a: 'Space', b: 'ControlLeft', x: 'KeyE', y: 'KeyR',
        lb: 'ShiftLeft', rb: 'KeyF', lt: 'Mouse1', rt: 'Mouse0',
        up: 'Digit4', down: 'Digit5', left: 'Digit6', right: 'Digit7',
        back: 'Tab', start: 'KeyM',
      },
      custom: [
        { id: 'c-build1', label: '1', key: 'Digit1', x: 0.44, y: 0.14, s: 1 },
        { id: 'c-build2', label: '2', key: 'Digit2', x: 0.5, y: 0.14, s: 1 },
        { id: 'c-build3', label: '3', key: 'Digit3', x: 0.56, y: 0.14, s: 1 },
      ],
    },
    {
      id: 'rocket', name: 'Rocket League', tone: 5,
      hide: ['l3', 'r3', 'up', 'down', 'left', 'right', 'start'],
      pad: {
        lsUp: 'KeyW', lsLeft: 'KeyA', lsDown: 'KeyS', lsRight: 'KeyD',
        a: 'Space', b: 'ShiftLeft', x: 'ControlLeft', y: 'KeyB',
        lb: 'KeyQ', rb: 'KeyE', lt: 'KeyR', rt: 'KeyF', back: 'KeyC',
      },
    },
  ];
  let lib = null; // {v, current, profiles: [], deleted: []}
  let libView = 'grid';
  try { libView = localStorage.getItem('gamepad.lib.view') === 'list' ? 'list' : 'grid'; } catch (_) { /* grid */ }
  const newId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = (o) => JSON.parse(JSON.stringify(o));

  function libLoad() {
    if (lib) return lib;
    if (typeof TD.profiles === 'function') {
      try { const j = JSON.parse(TD.profiles()); if (j && Array.isArray(j.profiles) && j.profiles.length) lib = j; } catch (_) { /* older app */ }
    }
    if (!lib) { // no app behind the page (a browser): kept here
      try { const j = JSON.parse(localStorage.getItem('gamepad.lib') || 'null'); if (j && Array.isArray(j.profiles) && j.profiles.length) lib = j; } catch (_) { /* none */ }
    }
    if (!lib) {
      lib = { v: 1, current: '', deleted: [], profiles: [{ id: newId(), name: t('My gamepad'), tone: 0, updated: Date.now(), pad: clone(opts.pad || {}), layout: clone(opts.layout || {}) }] };
    }
    if (!lib.profiles.some((p) => p.id === lib.current)) lib.current = lib.profiles[0].id;
    if (!Array.isArray(lib.deleted)) lib.deleted = [];
    return lib;
  }
  function libSave() {
    lib = libLoad();
    if (typeof TD.saveProfiles === 'function') { try { TD.saveProfiles(JSON.stringify(lib)); } catch (_) { /* older app */ } }
    else { try { localStorage.setItem('gamepad.lib', JSON.stringify(lib)); } catch (_) { /* full */ } }
  }

  // The gamepad's controls (the app lists them in opts.controls), or the preview's for a browser.
  function commands(p) {
    if (typeof p.n === 'number') return p.n;
    const items = (p.layout && p.layout.items) || {};
    const units = (opts.controls || []).length ? opts.controls.map((c) => c[0]) : Object.keys(POS);
    let n = 0;
    for (const id of units) if (!items[id] || items[id].hide !== true) n++;
    for (const c of (p.layout && p.layout.custom) || []) if (!c.hide) n++;
    return n;
  }

  // A preview dot for a group of controls (a stick, the d-pad, A B X Y) shows unless every control in
  // it is hidden (a game that hides the arrow keys hides the d-pad).
  const CLUSTER = { ls: ['lsUp', 'lsLeft', 'lsDown', 'lsRight'], dpad: ['up', 'down', 'left', 'right'], abxy: ['a', 'b', 'x', 'y'] };
  // Every control a layout can name: the buttons on the pad and the four keys of each stick, cross
  // and A B X Y group.
  const ALL_IDS = [...Object.keys(UNITS), ...Object.values(CLUSTER).flat()];
  const hiddenItem = (it) => it && it.hide === true;
  // Placed: a control shows only once it was explicitly put somewhere (edited, or made by a
  // template). A blank profile has nothing, so nothing shows until the person places it.
  const placed = (it) => !!it && (typeof it.x === 'number' || typeof it.y === 'number' || typeof it.s === 'number' || it.label != null);
  // Shown: placed by the person, or marked as shown by the template the profile came from
  // ({ hide: false }); a blank profile marks every control hidden, so nothing shows there.
  const shown = (it) => !!it && it.hide !== true && (placed(it) || it.hide === false);
  function shownUnit(items, id) {
    if (!shown(items[id])) return false;
    const group = CLUSTER[id];
    return group ? group.some((g) => shown(items[g])) : true;
  }

  // The profile's tone: the colour its keys take in the tile's picture (six, as the templates have).
  const TONES = ['#0a84ff', '#30d158', '#ff9f0a', '#bf5af2', '#ff375f', '#64d2ff'];

  // One piece of the picture: a shape at its place on the pad, in the preview's frame.
  function shape(box, cls, x, y, text) {
    const el = document.createElement('span');
    el.className = 'pb' + (cls ? ' ' + cls : '');
    el.style.left = `${Math.max(4, Math.min(96, x * 100))}%`;
    el.style.top = `${Math.max(8, Math.min(92, y * 100))}%`;
    if (text) el.textContent = text;
    box.append(el);
    return el;
  }
  const ACROSS = ['#30d158', '#ff453a', '#0a84ff', '#ffd60a']; // A, B, X, Y
  function abxyShapes(box, el) {
    const spots = [['A', 50, 84], ['B', 84, 50], ['X', 16, 50], ['Y', 50, 16]];
    spots.forEach(([txt, left, top], i) => {
      const c = document.createElement('i');
      c.textContent = txt;
      c.style.left = left + '%';
      c.style.top = top + '%';
      c.style.transform = 'translate(-50%, -50%)';
      c.style.background = ACROSS[i];
      el.append(c);
    });
  }

  // A real picture of the pad, not a dot: the shape of each control, its colour, and its size when the
  // person changed it. The person's own controls show their picture too, by their kind.
  function preview(p) {
    fixTemplateLayout(p);
    const box = document.createElement('div');
    box.className = 'lb-prev';
    box.style.setProperty('--tone', TONES[Number(p.tone) || 0] || TONES[0]);
    const items = (p.layout && p.layout.items) || {};
    const scale = (it) => Math.max(0.7, Math.min(1.5, Number(it.s) || 1));
    const unit = (id, cls, text) => {
      const it = items[id] || {};
      const el = shape(box, cls, typeof it.x === 'number' ? it.x : POS[id].x, typeof it.y === 'number' ? it.y : POS[id].y, text);
      const f = scale(it);
      if (f !== 1) el.style.transform = `translate(-50%, -50%) scale(${f.toFixed(2)})`;
      return el;
    };
    for (const id of Object.keys(POS)) {
      if (!shownUnit(items, id)) continue;
      if (id === 'ls' || id === 'rs') unit(id, 'stick').append(document.createElement('i'));
      else if (id === 'dpad') { const el = unit('dpad', 'dpad'); el.append(document.createElement('b'), document.createElement('u')); }
      else if (id === 'abxy') abxyShapes(box, unit('abxy', 'abxy'));
      else unit(id, 'key', UNIT_TXT[id] || '');
    }
    for (const c of (p.layout && p.layout.custom) || []) {
      if (c.hide) continue;
      const x = typeof c.x === 'number' ? c.x : 0.5, y = typeof c.y === 'number' ? c.y : 0.55;
      const text = (c.label || '').slice(0, 3);
      let el = null;
      if (c.type === 'joystick' || c.type === 'steering') {
        el = shape(box, 'stick', x, y);
        el.append(document.createElement('i'));
      } else if (c.type === 'dpad') {
        el = shape(box, 'dpad', x, y);
        el.append(document.createElement('b'), document.createElement('u'));
      } else if (c.type === 'abxy') {
        el = shape(box, 'abxy', x, y);
        abxyShapes(box, el);
      } else if (c.type === 'trackpad') {
        el = shape(box, 'touch', x, y);
      } else if (c.type === 'wheel' || c.type === 'pedals') {
        el = shape(box, 'bar', x, y, c.type === 'pedals' ? text : '');
      } else {
        el = shape(box, 'own', x, y, text);
      }
      const f = Math.max(0.7, Math.min(1.5, Number(c.s) || 1));
      if (el && f !== 1) el.style.transform = `translate(-50%, -50%) scale(${f.toFixed(2)})`;
    }
    return box;
  }

  // The library's own state: what the person typed, which gamepads (all, made here, from a template),
  // and which mode. A mode is a group: it never changes how a gamepad sends its controls.
  let libQuery = '';
  let libFilter = 'all'; // all | mine | models
  let libMode = ''; // '' | kb | xinput | zqsd
  const libModeOf = (p) => (p.mode === 'xinput' || p.mode === 'zqsd' ? p.mode : 'kb');
  const libIsModel = (p) => !!(p.tpl || p.builtin);
  function libMatch(p) {
    if (libFilter === 'mine' && libIsModel(p)) return false;
    if (libFilter === 'models' && !libIsModel(p)) return false;
    if (libMode && libModeOf(p) !== libMode) return false;
    const q = libQuery.trim().toLowerCase();
    return !q || String(p.name || '').toLowerCase().includes(q);
  }

  function libRender() {
    const box = $('lib-tiles');
    if (!box) return;
    const l = libLoad();
    box.textContent = '';
    box.className = libView;
    $('lib-grid').classList.toggle('on', libView === 'grid');
    $('lib-listview').classList.toggle('on', libView === 'list');
    const list = l.profiles.filter(libMatch);
    for (const p of list) box.append(libTile(p, l.current));
    if (!list.length) {
      const p = document.createElement('p');
      p.className = 'lb-empty';
      p.textContent = t('No gamepad matches. Clear the search, or pick another filter.');
      box.append(p);
    }
    box.append(libNew());
    for (const b of document.querySelectorAll('#lib-chips .chip')) b.classList.toggle('on', b.dataset.filter === libFilter);
    for (const b of document.querySelectorAll('#lib-modes .mode')) b.classList.toggle('on', b.dataset.mode === libMode);
    $('lib-q-clear').hidden = !libQuery;
  }

  function libTile(p, current) {
    const el = document.createElement('div');
    el.className = 'lb-tile';
    el.classList.toggle('current', p.id === current);
    const name = document.createElement('b');
    name.textContent = p.name || t('Gamepad');
    const meta = document.createElement('span');
    meta.className = 'lb-meta';
    const n = commands(p);
    meta.textContent = n === 1 ? t('1 command') : t('{count} commands', { count: n });
    const more = document.createElement('button');
    more.className = 'lb-more';
    more.append(iconEl('menu'));
    more.setAttribute('aria-label', t('Actions'));
    more.title = t('Actions');
    more.addEventListener('click', (e) => { e.stopPropagation(); libMenu(p.id); });
    let hold = 0, held = false;
    el.addEventListener('pointerdown', () => {
      held = false;
      hold = setTimeout(() => { hold = 0; held = true; libMenu(p.id); }, 550);
    });
    for (const e2 of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(e2, () => { clearTimeout(hold); hold = 0; });
    el.addEventListener('click', () => { if (held) { held = false; return; } play(p.id); });
    el.append(preview(p), name, meta, more);
    return el;
  }

  function libNew() {
    const el = document.createElement('button');
    el.className = 'lb-tile lb-new';
    const plus = document.createElement('span');
    plus.append(iconEl('plus'));
    const label = document.createElement('b');
    label.textContent = t('New profile');
    el.append(plus, label);
    el.addEventListener('click', newSheet);
    return el;
  }

  // A sheet from the bottom: a title, a hint, and rows (buttons, a text field).
  function sheet(title, hint, rows) {
    $('lib-sheet-title').textContent = title;
    $('lib-sheet-hint').textContent = hint || '';
    $('lib-sheet-hint').hidden = !hint;
    const box = $('lib-sheet-rows');
    box.textContent = '';
    for (const r of rows) box.append(r);
    $('lib-sheet').hidden = false;
  }
  const sheetClose = () => { $('lib-sheet').hidden = true; };
  function row(label, cls, fn, off) {
    const b = document.createElement('button');
    b.className = 'lb-row' + (cls ? ' ' + cls : '');
    b.textContent = label;
    if (off) { b.disabled = true; b.classList.add('off'); } else b.addEventListener('click', () => fn(b));
    return b;
  }

  function libMenu(id) {
    const p = libLoad().profiles.find((x) => x.id === id);
    if (!p) return;
    const rows = [
      row(t('Play'), 'primary', () => { sheetClose(); play(id); }),
      // Edit opens the layout here, without going through Play and its Edit button first.
      row(t('Edit'), '', () => { sheetClose(); editProfile(id); }),
      row(t('Test bench'), '', () => { sheetClose(); bench(id); }),
      row(t('Mode'), '', () => modeSheet(p)),
      row(t('Rename'), '', () => nameSheet(p)),
      row(t('Duplicate'), '', () => duplicate(p)),
      row(t('Reset'), '', () => reset(p)),
      row(t('Export'), '', () => exportSheet(p)),
      row(t('Delete'), 'danger', (b) => {
        if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = t('Tap again to delete'); return; }
        sheetClose();
        remove(p);
      }),
    ];
    sheet(p.name || t('Gamepad'), '', rows);
  }

  function nameSheet(p) {
    const input = document.createElement('input');
    input.className = 'lb-name';
    input.maxLength = 40;
    input.value = p.name || '';
    input.setAttribute('autocomplete', 'off');
    const save = row(t('Save'), 'primary', () => {
      const name = (input.value || '').trim().slice(0, 40);
      if (!name) { input.focus(); return; }
      p.name = name;
      p.updated = Date.now();
      libSave();
      sheetClose();
      libRender();
    });
    sheet(t('Name'), t('A name you know the game by.'), [input, save]);
    setTimeout(() => input.focus(), 60);
  }

  // Export and import a profile as JSON: the exported text pastes back in any version.
  function jsonBox(text) {
    const ta = document.createElement('textarea');
    ta.className = 'lb-json';
    ta.value = text || '';
    ta.setAttribute('autocomplete', 'off');
    ta.setAttribute('spellcheck', 'false');
    return ta;
  }
  function exportSheet(p) {
    const ta = jsonBox(JSON.stringify(p, null, 2));
    const copy = row(t('Copy'), 'primary', (b) => {
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
      b.textContent = ok ? t('Copied') : t('Copy');
    });
    sheet(t('Export'), '', [ta, copy]);
    setTimeout(() => ta.focus(), 60);
  }
  function importSheet() {
    const ta = jsonBox('');
    const go = row(t('Import'), 'primary', () => {
      let p = null;
      try { p = JSON.parse(ta.value || 'null'); } catch (_) { p = null; }
      if (!p || typeof p !== 'object' || !p.layout || typeof p.layout !== 'object') { ta.classList.add('bad'); return; }
      const l = libLoad();
      p.id = newId();
      p.name = String(p.name || t('Gamepad')).slice(0, 40);
      p.updated = Date.now();
      l.profiles.push(p);
      libSave();
      sheetClose();
      libRender();
    });
    sheet(t('Import'), '', [ta, go]);
    setTimeout(() => ta.focus(), 60);
  }

  function newSheet() {
    const rows = [row(t('Blank profile'), 'primary', () => create(null))];
    for (const tpl of TEMPLATES) rows.push(row(tpl.name, '', () => create(tpl)));
    sheet(t('New gamepad profile'), t('Start blank, or from a game template: its buttons and keys are a starting point, and every one stays yours to change.'), rows);
  }

  // A template has no places of its own: each control takes the app's default place (the one in
  // opts.layout) or the preview's place (POS), so the pad matches the model and the library tile.
  function defaultPlace(id) {
    const src = (opts.layout && opts.layout.items && opts.layout.items[id]) || {};
    const pos = POS[id] || {};
    const x = typeof src.x === 'number' ? src.x : pos.x;
    const y = typeof src.y === 'number' ? src.y : pos.y;
    const out = {};
    if (typeof x === 'number' && typeof y === 'number') { out.x = x; out.y = y; }
    for (const k of ['s', 'w', 'h', 'r']) if (typeof src[k] === 'number') out[k] = src[k];
    return out;
  }
  function applyTemplate(p, tpl) {
    p.pad = clone(tpl.pad || {});
    const hide = new Set(tpl.hide || []);
    const items = {};
    // Every control the template shows is marked shown and given its place: without them it stayed
    // hidden, and without x and y the pad fell back to the stylesheet's old places.
    for (const id of ALL_IDS) items[id] = { hide: false, ...(POS[id] ? defaultPlace(id) : {}) };
    for (const id of hide) items[id] = { ...(items[id] || {}), hide: true };
    for (const [g, keys] of Object.entries(CLUSTER)) if (keys.every((k) => hide.has(k))) items[g] = { ...(items[g] || {}), hide: true };
    p.layout = { items, custom: clone(tpl.custom || []) };
    p.tone = tpl.tone;
    p.mode = tpl.mode || 'kb';
    p.tpl = tpl.id;
  }

  // A profile made from a template before this fix has no mark for the controls it shows, so its
  // pad and its tile were empty. Put the marks in, once, from its template.
  function fixTemplateLayout(p) {
    if (!p || !p.tpl || !p.layout || !p.layout.items) return;
    const tpl = TEMPLATES.find((x) => x.id === p.tpl);
    if (!tpl) return;
    const items = p.layout.items;
    for (const id of ALL_IDS) {
      if (!(id in items)) items[id] = { hide: false, ...(POS[id] ? defaultPlace(id) : {}) };
      else if (POS[id] && items[id] && typeof items[id] === 'object' && typeof items[id].x !== 'number' && typeof items[id].y !== 'number') {
        Object.assign(items[id], defaultPlace(id));
      }
    }
    const hide = new Set(tpl.hide || []);
    for (const [g, keys] of Object.entries(CLUSTER)) if (keys.every((k) => hide.has(k))) items[g] = { ...(items[g] && typeof items[g] === 'object' ? items[g] : {}), ...(POS[g] ? defaultPlace(g) : {}), hide: true };
  }

  function create(tpl) {
    const l = libLoad();
    const p = { id: newId(), name: tpl ? tpl.name : t('Gamepad'), tone: tpl ? tpl.tone : 0, mode: tpl ? (tpl.mode || 'kb') : 'kb', updated: Date.now(), pad: {}, layout: { items: {}, custom: [] } };
    // Blank: nothing on screen, so every control is hidden until the person places it themselves.
    if (!tpl) for (const id of Object.keys(UNITS)) p.layout.items[id] = { hide: true };
    if (tpl) applyTemplate(p, tpl);
    l.profiles.push(p);
    l.current = p.id;
    libSave();
    sheetClose();
    if (pageMode === 'gamepad') { pageMode = 'library'; editEnd(); render(); }
    libRender();
    if (typeof TD.setProfile === 'function') { try { TD.setProfile(p.id); } catch (_) { /* older app */ } }
  }

  // A mode is a group the library shows: it says what a gamepad is for, so the person finds it again.
  function modeSheet(p) {
    const pick = (m, label) => row(label, libModeOf(p) === m ? 'primary' : '', () => {
      p.mode = m;
      p.updated = Date.now();
      libSave();
      sheetClose();
      libRender();
    });
    sheet(t('Mode'), t('How this gamepad is grouped in the library. It does not change its keys.'), [
      pick('kb', t('Keyboard & mouse')),
      pick('xinput', t('Xbox gamepad')),
      pick('zqsd', t('ZQSD')),
    ]);
  }

  function duplicate(p) {
    const l = libLoad();
    const c = clone(p);
    c.id = newId();
    c.name = `${(p.name || t('Gamepad')).slice(0, 31)} · ${t('copy')}`.slice(0, 40);
    c.builtin = false;
    c.updated = Date.now();
    delete c.n;
    l.profiles.splice(l.profiles.indexOf(p) + 1, 0, c);
    l.current = c.id;
    libSave();
    sheetClose();
    libRender();
    if (typeof TD.setProfile === 'function') { try { TD.setProfile(c.id); } catch (_) { /* older app */ } }
  }

  function reset(p) {
    const tpl = TEMPLATES.find((x) => x.id === p.tpl);
    if (tpl) applyTemplate(p, tpl);
    else { p.pad = {}; p.layout = { items: {}, custom: [] }; }
    p.updated = Date.now();
    libSave();
    sheetClose();
    libRender();
  }

  function remove(p) {
    const l = libLoad();
    if (l.profiles.length <= 1) {
      sheet(t('Delete'), t('Keep at least one profile: the gamepad always has one.'), [row(t('Close'), '', sheetClose)]);
      return;
    }
    const wasCurrent = l.current === p.id;
    l.profiles = l.profiles.filter((x) => x.id !== p.id);
    if (p.tpl && l.deleted.indexOf(p.tpl) < 0) l.deleted.push(p.tpl);
    if (wasCurrent) l.current = l.profiles[0].id;
    libSave();
    sheetClose();
    libRender();
    if (wasCurrent && typeof TD.setProfile === 'function') { try { TD.setProfile(l.current); } catch (_) { /* older app */ } }
  }

  // A profile played: its layout and keys on the gamepad above, the phone held sideways.
  function play(id) {
    const l = libLoad();
    const p = l.profiles.find((x) => x.id === id);
    if (!p) return;
    fixTemplateLayout(p);
    l.current = id;
    sheetClose();
    pageMode = 'gamepad';
    lastProfile = id;
    layoutIn = true;
    layoutApply(clone(p.layout || { items: {}, custom: [] }));
    editEnd();
    render();
    if (typeof TD.setProfile === 'function') { try { TD.setProfile(id); } catch (_) { /* older app */ } }
    orientApply();
  }
  function editProfile(id) {
    play(id);
    editStart();
  }
  function toLibrary() {
    releaseAll();
    editEnd();
    sheetClose();
    layoutIn = false;
    pageMode = 'library';
    render();
    TD.event('library');
    lib = null; // Edit may have changed it: read the library again
    libRender();
  }

  $('lib-grid').onclick = () => {
    libView = 'grid';
    try { localStorage.setItem('gamepad.lib.view', 'grid'); } catch (_) { /* this session */ }
    libRender();
  };
  $('lib-listview').onclick = () => {
    libView = 'list';
    try { localStorage.setItem('gamepad.lib.view', 'list'); } catch (_) { /* this session */ }
    libRender();
  };
  $('lib-close').onclick = () => { if (modeNow() === 'gamepad') toLibrary(); else TD.event('close'); };
  $('lib-sheet-cancel').onclick = sheetClose;
  // The library's help: what the gamepad is, and the Bluetooth gamepad card (the app shows it).
  $('lib-help').onclick = () => {
    const p = document.createElement('p');
    p.className = 'hint';
    p.textContent = t("One gamepad per game: open a game's profile and the phone is a controller. The left stick acts as WASD and the right stick as the mouse; Keys sets what each button presses.");
    sheet(t('Help'), '', [
      p,
      row(t('As a Bluetooth gamepad'), '', () => { sheetClose(); TD.event('btpad'); }),
    ]);
  };
  $('lib-import').onclick = () => importSheet();
  // The search, the filters and the modes: they only choose what the tiles show.
  $('lib-q').addEventListener('input', (e) => { libQuery = e.target.value || ''; libRender(); });
  $('lib-q-clear').onclick = () => { libQuery = ''; $('lib-q').value = ''; $('lib-q').focus(); libRender(); };
  for (const b of document.querySelectorAll('#lib-chips .chip')) {
    b.addEventListener('click', () => { libFilter = b.dataset.filter || 'all'; libRender(); });
  }
  for (const b of document.querySelectorAll('#lib-modes .mode')) {
    b.addEventListener('click', () => {
      libMode = libMode === b.dataset.mode ? '' : (b.dataset.mode || '');
      libRender();
    });
  }

  function editStart() {
    releaseAll();
    $('map').hidden = true;
    $('preset-panel').hidden = true;
    surfaceLabel();
    editing = true;
    barRestored = false; // the box reads its saved place again, per profile
    document.body.classList.add('editing');
    $('edit-top').hidden = false;
    $('edit-add').hidden = false;
    $('edit-profile').textContent = (currentProfile() || {}).name || '';
    histReset();
  }
  function editEnd() {
    if (!editing) return;
    editing = false;
    barRestored = false;
    $('preset-panel').hidden = true;
    setMenu(false);
    $('kb-panel').hidden = true;
    $('edit-add').hidden = true;
    select(null);
    document.body.classList.remove('editing');
    $('edit-top').hidden = true;
    $('edit-bar').hidden = true;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
  $('b-edit').onclick = editStart;
  $('edit-done').onclick = editEnd;
  // The top bar: back, the profile's name, Done. The rest (Reset, Presets, Whole screen, Vibration,
  // Export, Import) is in the ⋮ menu.
  const currentProfile = () => { const l = libLoad(); return l.profiles.find((p) => p.id === l.current) || null; };
  // The ⋮ menu: opened by its button, and closed by its Close, by any entry, or by a tap elsewhere.
  const setMenu = (on) => {
    $('edit-menu').hidden = !on;
    $('edit-menu-btn').setAttribute('aria-expanded', on ? 'true' : 'false');
  };
  $('edit-menu-btn').onclick = (e) => { e.stopPropagation(); setMenu($('edit-menu').hidden); };
  $('edit-menu-btn').addEventListener('pointerdown', (e) => e.preventDefault()); // one tap, not two
  $('edit-menu-close').onclick = () => setMenu(false);
  $('edit-menu-rows').addEventListener('click', (e) => { if (e.target.closest('button')) setMenu(false); });
  document.addEventListener('pointerdown', (e) => {
    if ($('edit-menu').hidden || e.target.closest('#edit-menu, #edit-menu-btn')) return;
    setMenu(false);
  }, true);
  $('edit-back').onclick = () => { if (opts.mode === 'library') toLibrary(); else editEnd(); };
  $('edit-export').onclick = () => { const p = currentProfile(); if (!p) return; setMenu(false); exportSheet(p); };
  $('edit-import').onclick = () => { setMenu(false); importSheet(); };
  // Testing from the editor: the profile live (its real feedback); Done is back in the editor, with
  // the same layout (it is saved as it changes).
  $('edit-test').onclick = () => { benchFrom = null; editEnd(); $('test-read').textContent = ''; $('test-bar').hidden = false; };
  // Done: back in the editor it was started from, or back in the library for a tile's test bench.
  $('test-stop').onclick = () => {
    $('test-bar').hidden = true;
    $('test-read').textContent = '';
    if (benchFrom === 'library') { benchFrom = null; toLibrary(); return; }
    editStart();
  };
  // A tile's test bench: the gamepad live, from the list, without the editor's tools.
  function bench(id) {
    benchFrom = modeNow() === 'library' ? 'library' : null;
    play(id);
    $('test-read').textContent = '';
    $('test-bar').hidden = false;
    render();
  }
  let benchFrom = null; // 'library' when a bench was opened from a tile

  // While editing, a touch on a control moves it (or, without moving, selects it) and presses nothing:
  // caught on its way down to the control, before the control's own handlers.
  const game = $('game');
  // The bench's read-out: the name of the control the person touches (the pad itself lights it).
  game.addEventListener('pointerdown', (e) => {
    if ($('test-bar').hidden) return;
    const el = e.target.closest('[data-unit]');
    if (!el) { $('test-read').textContent = ''; return; }
    // A button inside a group (A, B, X, Y, the D-pad arrows): its own name, not the group's.
    const sub = e.target.closest('button[data-id]');
    const id = sub && sub !== el && el.contains(sub) ? sub.dataset.id : el.dataset.unit;
    const it = itemOf(id) || {};
    const own = (layout.custom || []).find((c) => c.id === id);
    const fallback = sub ? ((sub.getAttribute('aria-label') || sub.textContent || '').trim()) : '';
    $('test-read').textContent = it.label || UNIT_TXT[id] || (own && own.type) || fallback || '';
  }, true);
  // ---- appui long sur un contrôle: le déplacer (grille magnétique si active) ----
  let drag = null; // {id, el, pid, sx, sy, cx, cy, moved, ready, timer}
  const LONG_MOVE_MS = 450;
  game.addEventListener('pointerdown', (e) => {
    if (!editing || e.target.closest('#handles')) return;
    e.stopPropagation();
    e.preventDefault();
    if (drag) return;
    const el = e.target.closest('[data-unit]');
    if (!el) return select(null);
    const r = el.getBoundingClientRect();
    const id = el.dataset.unit;
    if (sel !== id) select(id);
    drag = { id, el, pid: e.pointerId, sx: e.clientX, sy: e.clientY, cx: r.left + r.width / 2, cy: r.top + r.height / 2, moved: false, ready: false, timer: 0 };
    drag.timer = setTimeout(() => {
      if (!drag || drag.pid !== e.pointerId) return;
      drag.ready = true;
      drag.timer = 0;
      drag.el.classList.add('moving');
      buzz(false);
    }, LONG_MOVE_MS);
    try { game.setPointerCapture(e.pointerId); } catch (_) { /* gone */ }
  }, true);
  game.addEventListener('pointermove', (e) => {
    // Only a control drag is handled here: a handle drag must reach #handles, below #game.
    if (!editing || !drag || e.pointerId !== drag.pid) return;
    e.stopPropagation();
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.ready) {
      if (Math.hypot(dx, dy) > 8) { clearTimeout(drag.timer); drag.timer = 0; }
      return;
    }
    drag.moved = true;
    const it = itemOf(drag.id);
    it.x = clamp(snapV((drag.cx + dx) / window.innerWidth));
    it.y = clamp(snapV((drag.cy + dy) / window.innerHeight));
    place(drag.el, it);
    redraw();
    placeNudge(); // the pad follows the control being dragged
  }, true);
  const dragEnd = (e) => {
    if (!editing || !drag || e.pointerId !== drag.pid) return;
    e.stopPropagation();
    const d = drag;
    drag = null;
    clearTimeout(d.timer);
    d.el.classList.remove('moving');
    if (d.moved) save();
    placeNudge();
  };
  game.addEventListener('pointerup', dragEnd, true);
  game.addEventListener('pointercancel', dragEnd, true);

  // ---- the phone's motion: how far it turned, as the pointer's move ----
  // tdMotion(ax, ay, az, ux, uy, uz): radians turned about the device's x, y and z since the last call,
  // and which way is up (a unit vector), in the device's frame (x to its right, y to its top, z out of
  // the screen); tdMotion(null): no gyroscope. Left and right is the turn about up, whichever way the
  // phone is held; up and down is the turn about the screen's horizontal (its right, made level).
  const nativeMotion = typeof TD.motion === 'function';
  const clutch = new Set(); // what holds the pointer to the phone now (the air area, a click, Hold to point)
  let motionOn = false;
  let motionNone = false; // no gyroscope here
  let motionSeen = false; // a reading came
  let motionAt = 0;
  let airDx = 0, airDy = 0; // the last smoothed move
  let turnPx = 0; // how far the pointer went while the air area was held (a tap moves it hardly at all)
  let up = [0, 0, 1];
  const AIR = 1100; // pixels a radian at speed 1, turned slowly; up to 2.4× turned fast
  function screenAngle() {
    const a = screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : Number(window.orientation) || 0;
    return ((a % 360) + 360) % 360;
  }
  window.tdMotion = (ax, ay, az, ux, uy, uz) => {
    if (ax == null) { if (!motionNone) { motionNone = true; render(); } return; }
    if (!motionSeen) { motionSeen = true; if (motionNone) { motionNone = false; render(); } }
    if (ux != null) up = [ux, uy, uz];
    const now = performance.now();
    const dt = Math.max(0.004, Math.min(0.1, (now - motionAt) / 1000));
    motionAt = now;
    if (!clutch.size) { airDx = airDy = 0; return; }
    const [x, y, z] = up;
    const yaw = ax * x + ay * y + az * z; // + turning left
    const r = screenAngle() * Math.PI / 180;
    const rx = Math.cos(r), ry = -Math.sin(r); // the screen's right, in the device's frame
    const d = rx * x + ry * y;
    const hx = rx - d * x, hy = ry - d * y, hz = -d * z;
    const n = Math.hypot(hx, hy, hz);
    const pitch = n > 0.3 ? (ax * hx + ay * hy + az * hz) / n : ax * rx + ay * ry; // + the far end going up
    const rate = Math.hypot(yaw, pitch) / dt; // radians a second
    if (rate < 0.02) return; // a still hand: the sensor's own noise
    const soft = rate < 0.07 ? (rate - 0.02) / 0.05 : 1; // fine aim eases in
    const g = soft * opts.speed * AIR * (1 + Math.min(1.4, rate / 2.5));
    turnPx += Math.hypot(yaw, pitch) * g;
    // Smoothed by how fast it turns: a slow aim is steadied (the hand's tremor), a quick flick
    // passes almost as it is, so the pointer doesn't lag behind it.
    const k = Math.min(0.9, 0.3 + rate / 3);
    airDx += (-yaw * g - airDx) * k;
    airDy += (-pitch * g - airDy) * k;
    move(airDx, airDy);
  };

  // In a browser: rotationRate (degrees a second about z, x, y as alpha, beta, gamma) and the tilt
  // (beta, gamma) for which way is up. An iPhone asks first, from a tap (Allow motion).
  let webAt = 0;
  let webAsk = null;
  const onDM = (e) => {
    const r = e.rotationRate;
    if (!r || r.alpha == null) return;
    const t = e.timeStamp || performance.now();
    const dt = webAt ? Math.min(0.1, Math.max(0, (t - webAt) / 1000)) : 0;
    webAt = t;
    if (!dt) return;
    const k = (Math.PI / 180) * dt;
    window.tdMotion((r.beta || 0) * k, (r.gamma || 0) * k, (r.alpha || 0) * k);
  };
  const onDO = (e) => {
    if (e.beta == null || e.gamma == null) return;
    const b = (e.beta * Math.PI) / 180, g = (e.gamma * Math.PI) / 180;
    up = [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
  };
  function webStart() {
    webAt = 0;
    window.addEventListener('devicemotion', onDM);
    window.addEventListener('deviceorientation', onDO);
    clearTimeout(webAsk);
    webAsk = setTimeout(() => { // nothing came: it asks first (iPhone), or there's no gyroscope
      if (motionSeen || !motionOn) return;
      const DM = window.DeviceMotionEvent;
      if (DM && typeof DM.requestPermission === 'function') askMotion();
      else if (!motionNone) { motionNone = true; render(); }
    }, 900);
  }
  function webStop() {
    clearTimeout(webAsk);
    window.removeEventListener('devicemotion', onDM);
    window.removeEventListener('deviceorientation', onDO);
  }
  function askMotion() {
    $('motion-ask-text').textContent = t('The air mouse turns the pointer as you turn this device. Allow it to read the device’s motion.');
    $('motion-ask').hidden = false;
  }
  $('motion-ok').onclick = async () => {
    $('motion-ask').hidden = true;
    try {
      const a = await window.DeviceMotionEvent.requestPermission();
      if (window.DeviceOrientationEvent && typeof window.DeviceOrientationEvent.requestPermission === 'function') await window.DeviceOrientationEvent.requestPermission().catch(() => {});
      if (a !== 'granted') { motionNone = true; render(); return; }
    } catch (_) { /* asked again on the next open */ }
    if (motionOn) { webStop(); webStart(); }
  };

  function motionWant(on) {
    on = on && !document.hidden;
    if (on === motionOn) return;
    motionOn = on;
    motionAt = performance.now();
    if (nativeMotion) { try { TD.motion(on); } catch (_) { /* older app */ } } else if (on) webStart(); else webStop();
    if (!on) { clutch.clear(); $('motion-ask').hidden = true; try { unlock(); } catch (_) { /* not set up yet */ } }
  }

  // Held, the pointer follows the phone; let go, it stays where it is. It takes hold only after
  // `wait` ms with the finger still down, so a tap (onUp with tap = true) never moves the pointer.
  function hold(el, key, onUp, wait = 0) {
    let id = null, t0 = 0, timer = 0, on = false;
    const grab = () => { timer = 0; if (id == null) return; on = true; turnPx = 0; motionAt = performance.now(); clutch.add(key); el.classList.add('live'); };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (id != null) return;
      id = e.pointerId;
      try { el.setPointerCapture(id); } catch (_) { /* gone */ }
      t0 = performance.now();
      on = false;
      if (wait > 0) { el.classList.add('touch'); timer = setTimeout(grab, wait); } else grab();
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      clearTimeout(timer); timer = 0;
      clutch.delete(key);
      el.classList.remove('live', 'touch');
      if (onUp && e.type === 'pointerup') onUp(performance.now() - t0, !on);
      on = false;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  // ---- air mouse ----
  // The big area: a tap clicks where the pointer is; held a moment, the pointer follows the phone.
  // Left click: a tap clicks; held, it locks down (a drag: hold the big area and point to select),
  // and a tap on it or on the big area lets go. Right click: a tap. The buttons never move the pointer.
  const AIR_WAIT = 180;
  let leftLocked = false;
  const unlock = () => { if (!leftLocked) return false; leftLocked = false; press('Mouse0', false); $('a-left').classList.remove('on'); render(); return true; };
  hold($('air'), 'air', (ms, tap) => { if (tap && ms < TAP_MS) { if (!unlock()) tapKey('Mouse0'); tick(); } }, AIR_WAIT);
  (() => {
    const el = $('a-left');
    let id = null, timer = 0, locked = false;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (id != null) return;
      id = e.pointerId;
      try { el.setPointerCapture(id); } catch (_) { /* gone */ }
      el.classList.add('down');
      locked = false;
      if (!leftLocked) timer = setTimeout(() => { timer = 0; locked = true; leftLocked = true; press('Mouse0', true); el.classList.add('on'); tick(); render(); }, HOLD_MS);
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      el.classList.remove('down');
      clearTimeout(timer); timer = 0;
      if (e.type !== 'pointerup' || locked) return;
      if (!unlock()) tapKey('Mouse0');
      tick();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  })();
  $('a-right').addEventListener('pointerdown', (e) => { e.preventDefault(); $('a-right').classList.add('down'); });
  $('a-right').addEventListener('pointerup', () => { $('a-right').classList.remove('down'); tapKey('Mouse1'); tick(); });
  $('a-right').addEventListener('pointercancel', () => $('a-right').classList.remove('down'));
  // The strip: slide to scroll (the page follows the finger, as on the touchpad).
  (() => {
    const w = $('air-wheel');
    let id = null, ly = 0;
    w.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id != null) return; id = e.pointerId; ly = e.clientY; try { w.setPointerCapture(id); } catch (_) { /* gone */ } w.classList.add('live'); });
    w.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; scroll(0, (ly - e.clientY) * 3); ly = e.clientY; });
    const end = (e) => { if (e.pointerId === id) { id = null; w.classList.remove('live'); } };
    w.addEventListener('pointerup', end);
    w.addEventListener('pointercancel', end);
  })();

  // ---- presentation remote ----
  // Start: F5 (PowerPoint, LibreOffice Impress); on a Mac ⌥⌘P (Keynote's Play).
  let timerFrom = 0; // when the talk started (the timer), 0: not started
  function timerShow() {
    const el = $('p-timer');
    const s = timerFrom ? Math.floor((Date.now() - timerFrom) / 1000) : 0;
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    el.textContent = `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(sec).padStart(2, '0')}`;
    el.classList.toggle('idle', !timerFrom);
  }
  const timerGo = () => { if (!timerFrom) { timerFrom = Date.now(); timerShow(); } };
  setInterval(() => { if (opts.mode === 'present' && timerFrom) timerShow(); }, 1000);
  $('p-timer').onclick = () => { timerFrom = 0; timerShow(); tick(); }; // tap: back to 0:00
  function slide(dir) {
    timerGo();
    tapKey(dir > 0 ? 'PageDown' : 'PageUp');
    tick();
  }
  function combo(mods, code) {
    for (const m of mods) press(m, true);
    tapKey(code);
    for (const m of [...mods].reverse()) press(m, false);
  }
  const pkey = (id, fn) => $(id).addEventListener('click', () => { tick(); fn(); });
  pkey('p-start', () => { timerGo(); if (opts.os === 'mac') combo(['MetaLeft', 'AltLeft'], 'KeyP'); else tapKey('F5'); });
  pkey('p-black', () => tapKey('KeyB'));
  pkey('p-exit', () => tapKey('Escape'));
  for (const [id, dir] of [['p-next', 1], ['p-prev', -1]]) {
    const b = $(id);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.classList.add('down'); slide(dir); });
    const up = () => b.classList.remove('down');
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
  }
  hold($('p-point'), 'point');
  // Laser (on unless turned off; kept on this device): while pointing, the computer shows a red dot
  // that follows the pointer (remote.laser), gone again when the finger lifts.
  let laser = true;
  try { laser = localStorage.getItem('remote.laser') !== '0'; } catch (_) { /* default */ }
  let lasing = false;
  const laserTo = (on) => { if (on === lasing) return; lasing = on; send({ t: 'remote.laser', on }); };
  const laserShow = () => { $('p-laser').classList.toggle('on', laser); $('p-point').textContent = laser ? t('Hold to point the laser') : t('Hold to point'); };
  $('p-laser').addEventListener('click', () => {
    laser = !laser;
    try { localStorage.setItem('remote.laser', laser ? '1' : '0'); } catch (_) { /* this session */ }
    laserShow();
    tick();
  });
  laserShow();
  $('p-point').addEventListener('pointerdown', () => { $('p-point').classList.add('down'); TD.haptic(); if (laser) laserTo(true); });
  for (const ev of ['pointerup', 'pointercancel']) $('p-point').addEventListener(ev, () => { $('p-point').classList.remove('down'); laserTo(false); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) laserTo(false); });
  timerShow();

  glowApply();
  themeApply();
  snapApply();
  orientLabel();
  histButtons();
  render();
  TD.ready();
})();
