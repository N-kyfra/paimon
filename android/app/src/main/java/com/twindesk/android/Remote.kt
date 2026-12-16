// TwinDesk — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
// This device as the computer's remote (the Remote page): a touchpad and keyboard, or a gamepad
// whose sticks and buttons press the computer's keys. RemoteActivity shows remote.html, which
// sends remote.* straight to the computer; the computer moves its pointer and types while it lets
// this device control it (remote.state says whether it does, and why not). Windows, Mac and Linux;
// an older TwinDesk on a Mac or Linux doesn't answer, and the page says so.
package com.twindesk.android

import android.content.pm.ActivityInfo
import android.os.Bundle
import android.os.SystemClock
import android.view.KeyEvent
import android.view.WindowManager
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.ViewCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

class Remote(core: Core) : Feature(core) {
    @Volatile var allowed: Boolean? = null; private set // the computer's last answer; null: not asked yet (or no answer)
    @Volatile var why = ""; private set // why it doesn't take it now (the computer says), "" when it does
    @Volatile var active = false; private set // RemoteActivity is in front
    @Volatile var locked = false; private set // the gamepad opened from the Deck: leaving it takes a held Back
    private var host: WebHost? = null
    private var mode = "pad"
    @Volatile private var ble: Boolean? = null // what the page was last told (through Bluetooth it sends moves less often)

    // The touchpad's pointer speed (also the gamepad's right stick and the screen viewer's touchpad).
    val speed: Float get() = core.store.prefsString("remote.speed", "1.0").toFloatOrNull()?.coerceIn(0.3f, 3f) ?: 1f
    fun setSpeed(v: Float) { core.store.setPrefsString("remote.speed", String.format(Locale.ROOT, "%.2f", v)); push() }

    // The computer eases each move out over about a frame (even motion, a frame later) instead of jumping.
    val smooth: Boolean get() = core.store.flag("remote.smooth", true)
    fun setSmooth(on: Boolean) { core.store.setFlag("remote.smooth", on); push() }

    // A quick tap left-clicks (a slide never does). Off: only the click buttons click.
    val tapClick: Boolean get() = core.store.flag("remote.tapClick", true)
    fun setTapClick(on: Boolean) { core.store.setFlag("remote.tapClick", on); push() }
    val flipScroll: Boolean get() = core.store.flag("remote.flipScroll", false) // the touchpad's and air mouse's scrolling the other way
    fun setFlipScroll(on: Boolean) { core.store.setFlag("remote.flipScroll", on); push() }

    // An older TwinDesk on a Mac or Linux doesn't take the remote (it never answers remote.hello).
    val unsupported: Boolean get() = allowed == null && active && core.host?.os.let { it == "mac" || it == "linux" }

    // ---- the gamepad's profiles: one per game (the library, Remote › Gamepad) ----
    // Kept here as one versioned value: {v: 1, current: "id", profiles: [{id, name, tone, mode, tpl,
    // builtin, updated, pad: {control: key}, layout: {items, custom}}], deleted: [template ids]}.
    // The first read migrates the old single preset (remote.pad and remote.layout) into one profile,
    // after copying both keys as they were into a backup. The old keys are never changed or removed:
    // the preset is still there if this ever goes wrong. A profile one already had never goes away: a
    // saved list with no profile in it is refused. A deleted profile is remembered in deleted, so a
    // template it came from doesn't come back.
    private fun library(): JSONObject {
        val raw = core.store.prefsString(KEY, "")
        if (raw.isNotEmpty()) {
            runCatching { JSONObject(raw) }.getOrNull()?.let { if ((it.optJSONArray("profiles")?.length() ?: 0) > 0) return it }
        }
        return migrate()
    }

    private fun migrate(): JSONObject {
        val pad = core.store.prefsString("remote.pad", "{}")
        val layout = core.store.prefsString("remote.layout", "{}")
        if (core.store.prefsString(BACKUP, "").isEmpty()) {
            core.store.setPrefsString(BACKUP, JSONObject().put("pad", pad).put("layout", layout).put("at", System.currentTimeMillis()).toString())
        }
        val p = JSONObject().put("id", newId()).put("name", "My gamepad").put("tone", 0)
            .put("updated", System.currentTimeMillis())
            .put("pad", runCatching { JSONObject(pad) }.getOrDefault(JSONObject()))
            .put("layout", runCatching { JSONObject(layout) }.getOrDefault(JSONObject()))
        val lib = JSONObject().put("v", 1).put("current", p.optString("id"))
            .put("profiles", JSONArray().put(p)).put("deleted", JSONArray())
        core.store.setPrefsString(KEY, lib.toString())
        return lib
    }

    private fun keep(lib: JSONObject) = core.store.setPrefsString(KEY, lib.toString())
    private fun newId() = "p" + System.currentTimeMillis().toString(36) + (0..1295).random().toString(36)

    // The profile that plays: the current one, or the first (one always is).
    private fun active(): JSONObject {
        val lib = library()
        val ps = lib.optJSONArray("profiles") ?: JSONArray()
        for (i in 0 until ps.length()) ps.optJSONObject(i)?.let { if (it.optString("id") == lib.optString("current")) return it }
        return ps.optJSONObject(0) ?: JSONObject()
    }
    private fun saveActive(p: JSONObject) {
        val lib = library()
        val ps = lib.optJSONArray("profiles") ?: return
        for (i in 0 until ps.length()) if (ps.optJSONObject(i)?.optString("id") == p.optString("id")) { ps.put(i, p); keep(lib); return }
    }

    // How many commands a profile has: the controls that press something (their default key when the
    // profile sets none, as the gamepad does), and the person's own buttons.
    private fun commands(p: JSONObject): Int {
        val pad = p.optJSONObject("pad") ?: JSONObject()
        val items = p.optJSONObject("layout")?.optJSONObject("items") ?: JSONObject()
        // A button inside a hidden cluster is hidden too (the sticks, the D-pad, ABXY).
        val cluster = mapOf("lsUp" to "ls", "lsLeft" to "ls", "lsDown" to "ls", "lsRight" to "ls", "up" to "dpad", "down" to "dpad", "left" to "dpad", "right" to "dpad", "a" to "abxy", "b" to "abxy", "x" to "abxy", "y" to "abxy")
        var n = 0
        for ((id, _) in CONTROLS) {
            if (items.optJSONObject(id)?.optBoolean("hide") == true) continue
            val owner = cluster[id]
            if (owner != null && items.optJSONObject(owner)?.optBoolean("hide") == true) continue
            if (pad.optString(id, DEFAULTS[id] ?: "").isNotEmpty()) n++
        }
        val custom = p.optJSONObject("layout")?.optJSONArray("custom") ?: JSONArray()
        for (i in 0 until custom.length()) {
            val c = custom.optJSONObject(i) ?: continue
            if (!c.optBoolean("hide") && (c.optString("key").isNotEmpty() || c.optString("label").isNotEmpty())) n++
        }
        return n
    }

    // The library as the page reads it, each profile with its command count (n) for its tile.
    fun profilesJson(): String {
        val out = JSONObject(library().toString())
        val ps = out.optJSONArray("profiles") ?: JSONArray()
        for (i in 0 until ps.length()) ps.optJSONObject(i)?.let { it.put("n", commands(it)) }
        return out.toString()
    }

    // What the page saved, checked before it's kept: a profile stays (60 at most), names 40
    // characters, keys ones the gamepad has, and a layout of 32 KB at most.
    fun saveProfiles(json: String) {
        if (json.length > 400_000) return
        val o = runCatching { JSONObject(json) }.getOrNull() ?: return
        val a = o.optJSONArray("profiles") ?: return
        if (a.length() == 0 || a.length() > 60) return // a profile one already had never goes away
        val ids = mutableSetOf<String>()
        val list = JSONArray()
        for (i in 0 until a.length()) {
            val p = a.optJSONObject(i) ?: return
            val id = p.optString("id").take(64)
            if (id.isEmpty() || !ids.add(id)) return
            val pad = p.optJSONObject("pad") ?: JSONObject()
            val clean = JSONObject()
            for (k in pad.keys()) if (CONTROLS.any { it.first == k }) clean.put(k, pad.optString(k).take(32))
            val lay = p.optJSONObject("layout") ?: JSONObject()
            if (lay.toString().length > 32_000) return
            list.put(JSONObject().put("id", id)
                .put("name", p.optString("name").trim().take(40).ifEmpty { "Gamepad" })
                .put("tone", p.optInt("tone", 0).coerceIn(0, 5))
                .put("mode", p.optString("mode").let { if (it == "xinput" || it == "zqsd") it else "kb" })
                .put("tpl", p.optString("tpl").take(40))
                .put("builtin", p.optBoolean("builtin"))
                .put("updated", p.optLong("updated", System.currentTimeMillis()))
                .put("pad", clean).put("layout", lay))
        }
        val old = library()
        val current = o.optString("current").take(64).takeIf { it in ids } ?: list.optJSONObject(0).optString("id")
        val d = o.optJSONArray("deleted") ?: old.optJSONArray("deleted") ?: JSONArray()
        val deleted = JSONArray()
        for (i in 0 until minOf(d.length(), 200)) deleted.put(d.optString(i).take(40))
        keep(JSONObject().put("v", 1).put("current", current).put("profiles", list).put("deleted", deleted))
        push()
    }

    // Which profile plays: the page sets it when a game's tile is opened.
    fun setProfile(id: String) {
        val lib = library()
        val ps = lib.optJSONArray("profiles") ?: return
        if ((0 until ps.length()).none { ps.optJSONObject(it)?.optString("id") == id }) return
        lib.put("current", id)
        keep(lib)
        push()
    }
    fun profileId(): String = library().optString("current")
    val profileCount: Int get() = library().optJSONArray("profiles")?.length() ?: 0

    // What each gamepad control presses in the playing profile: a KeyboardEvent.code, "Mouse0/1/2", or "".
    fun padKey(id: String): String = overrides().optString(id, DEFAULTS[id] ?: "")
    fun setPad(id: String, code: String) {
        if (CONTROLS.none { it.first == id } || KEYS.none { it.first == code }) return
        val p = active()
        p.put("pad", (p.optJSONObject("pad") ?: JSONObject()).put(id, code)).put("updated", System.currentTimeMillis())
        saveActive(p)
        push()
    }
    fun resetPad() {
        val p = active()
        p.put("pad", JSONObject()).put("updated", System.currentTimeMillis())
        saveActive(p)
        push()
    }

    // The playing profile's layout (its Edit, remote.js): {items: {id: {x, y, s, hide, label}}, custom: [{id, label, key, x, y, s}]},
    // x and y the control's middle as a share of the screen. Kept as the page wrote it (JSON, 256 KB at most: imported icons).
    fun layout(): JSONObject = active().optJSONObject("layout") ?: JSONObject()
    fun setLayout(json: String) {
        if (json.length > 256_000) return
        val o = runCatching { JSONObject(json) }.getOrNull() ?: return
        val p = active()
        p.put("layout", o).put("updated", System.currentTimeMillis())
        saveActive(p)
    }
    private fun overrides(): JSONObject = active().optJSONObject("pad") ?: JSONObject()
    private fun padMap(): JSONObject = JSONObject().also { o -> for ((id, _) in CONTROLS) o.put(id, padKey(id)) }

    fun opts(): JSONObject {
        ble = core.link.ble
        return msg("opts", "mode" to mode, "name" to (core.host?.name ?: tr("the computer")), "me" to core.store.deviceName, "connected" to (core.host != null),
            "os" to (core.host?.os ?: ""), "ble" to core.link.ble, "speed" to speed.toDouble(), "tap" to tapClick, "flip" to flipScroll, "smooth" to smooth, "pad" to padMap(), "layout" to layout(),
            "profile" to profileId(), // the game playing: the page shows its layout and keys
            "locked" to locked, // opened from the Deck: the page asks a held press to close
            "bt" to (core.btPadMade && core.btPad.connected), "btName" to (if (core.btPadMade) core.btPad.hostName else ""),
            // The gamepad's Keys: its controls and what each can press.
            "controls" to org.json.JSONArray(CONTROLS.map { org.json.JSONArray(listOf(it.first, it.second)) }),
            "keys" to org.json.JSONArray(KEYS.map { org.json.JSONArray(listOf(it.first, it.second)) }))
    }

    // As a Bluetooth gamepad (BtPad) connected or not: an open page follows.
    fun btChanged() {
        host?.post(opts())
        core.changed()
    }

    private fun push() {
        host?.post(opts())
        core.screen.repost()
        core.changed()
    }

    // The session moved between Bluetooth and Wi-Fi (Core.onChange): an open page follows.
    fun linkChanged() {
        if (host != null && ble != core.link.ble) host?.post(opts())
    }

    private fun hello() { if (core.link.connected) core.send(msg(Proto.T.REMOTE_HELLO)) }

    fun attach(h: WebHost, mode: String, locked: Boolean = false) {
        host = h
        this.mode = mode
        this.locked = locked
        active = true
        h.post(opts())
        allowed?.let { h.post(msg(Proto.T.REMOTE_STATE, "allowed" to it)) }
        hello()
        core.changed()
    }

    fun detach(h: WebHost) {
        if (host !== h) return
        host = null
        active = false
        locked = false
        if (core.link.connected) core.send(msg(Proto.T.REMOTE_RELEASE))
        core.changed()
    }

    override fun onWelcome(host: Host) {
        allowed = null
        this.host?.post(opts())
        if (active) hello()
    }

    override fun onClosed() {
        allowed = null
        host?.post(opts())
    }

    override fun onMessage(t: String, m: JSONObject): Boolean {
        if (t != Proto.T.REMOTE_STATE) return false
        allowed = m.optBoolean("allowed", false)
        why = m.optString("why")
        host?.post(m)
        core.changed()
        return true
    }

    companion object {
        private const val KEY = "remote.profiles" // the gamepad's profiles (the library above)
        private const val BACKUP = "remote.profiles.backup" // remote.pad and remote.layout as they were before the migration

        // The gamepad's controls, in the order the Remote page lists them.
        val CONTROLS get() = listOf(
            "lsUp" to tr("Left stick up"), "lsLeft" to tr("Left stick left"), "lsDown" to tr("Left stick down"), "lsRight" to tr("Left stick right"),
            "l3" to "L3", "r3" to "R3",
            "a" to "A", "b" to "B", "x" to "X", "y" to "Y",
            "lb" to "LB", "rb" to "RB", "lt" to "LT", "rt" to "RT",
            "up" to tr("D-pad up"), "down" to tr("D-pad down"), "left" to tr("D-pad left"), "right" to tr("D-pad right"),
            "back" to tr("gamepad|Back"), "start" to tr("gamepad|Start"),
        )

        // Common PC game keys: move on WASD, jump on A, aim and fire on the triggers.
        val DEFAULTS = mapOf(
            "lsUp" to "KeyW", "lsLeft" to "KeyA", "lsDown" to "KeyS", "lsRight" to "KeyD",
            "l3" to "ShiftLeft", "r3" to "KeyV",
            "a" to "Space", "b" to "ControlLeft", "x" to "KeyR", "y" to "KeyE",
            "lb" to "KeyQ", "rb" to "KeyF", "lt" to "Mouse1", "rt" to "Mouse0",
            "up" to "ArrowUp", "down" to "ArrowDown", "left" to "ArrowLeft", "right" to "ArrowRight",
            "back" to "Tab", "start" to "Escape",
        )

        // What a control can press (the picker's list).
        val KEYS: List<Pair<String, String>> get() = buildList {
            add("" to tr("Nothing"))
            add("Mouse0" to tr("Left click")); add("Mouse1" to tr("Right click")); add("Mouse2" to tr("Middle click"))
            for (c in 'A'..'Z') add("Key$c" to "$c")
            for (d in 0..9) add("Digit$d" to "$d")
            addAll(listOf(
                "Space" to tr("Space"), "Enter" to "Enter", "Escape" to "Esc", "Tab" to "Tab", "Backspace" to "Backspace",
                "ShiftLeft" to "Shift", "ControlLeft" to "Ctrl", "AltLeft" to "Alt",
                "ArrowUp" to tr("Up arrow"), "ArrowDown" to tr("Down arrow"), "ArrowLeft" to tr("Left arrow"), "ArrowRight" to tr("Right arrow"),
                "Minus" to "-", "Equal" to "=", "BracketLeft" to "[", "BracketRight" to "]", "Semicolon" to ";", "Quote" to "'",
                "Comma" to ",", "Period" to ".", "Slash" to "/", "Backquote" to "`",
            ))
            for (f in 1..12) add("F$f" to "F$f")
            addAll(listOf("Insert" to "Insert", "Delete" to "Delete", "Home" to "Home", "End" to "End", "PageUp" to "Page Up", "PageDown" to "Page Down"))
            // Actions média : lecture, pause, pistes, arrêt et volume.
            addAll(listOf(
                "MediaPlayPause" to "Lecture / pause", "MediaPause" to "Pause", "MediaStop" to "Arrêt",
                "MediaTrackNext" to "Piste suivante", "MediaTrackPrevious" to "Piste précédente",
                "AudioVolumeUp" to "Volume +", "AudioVolumeDown" to "Volume −", "AudioVolumeMute" to "Muet",
            ))
        }

        fun keyName(code: String): String = KEYS.firstOrNull { it.first == code }?.second ?: code
    }
}

// Full screen: the touchpad and keyboard (any way up), the gamepad (held sideways), or voice typing.
class RemoteActivity : ComponentActivity() {
    private var host: WebHost? = null
    private var mode = "pad"
    // Opened from the Deck's Gamepad tile: while a gamepad plays, no accidental way out. The ✕ is held
    // down (remote.js) and Back is too: held for HOLD_MS, or pressed twice for a gesture Back no key
    // event reaches. The library itself closes normally.
    private var locked = false
    private var backLock: OnBackPressedCallback? = null
    private var backAt = 0L
    // The library's Help › As a Bluetooth gamepad: the app's card, in a dialog over the page.
    private val btSheet = androidx.compose.runtime.mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        mode = when (val m = intent.getStringExtra("mode")) { "gamepad", "voice", "air", "present", "library" -> m; else -> "pad" }
        locked = intent.getBooleanExtra("locked", false)
        backLock = object : OnBackPressedCallback(locked && mode == "gamepad") {
            private var last = 0L
            override fun handleOnBackPressed() {
                val now = SystemClock.uptimeMillis()
                if (now - last < 2000) { finish(); return }
                last = now
                Toast.makeText(this@RemoteActivity, tr("Hold Back to leave the gamepad"), Toast.LENGTH_SHORT).show()
            }
        }.also { if (locked) onBackPressedDispatcher.addCallback(this, it) }
        if (mode == "gamepad") requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        // The library of profiles: any way up (a tile is played sideways, and the page asks for it).
        if (mode == "library") requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        // Voice typing keeps the system bars, and the page sits inside them and above the keyboard
        // (edge to edge is enforced, so by the insets: below), its box and keys in sight while
        // Gboard's microphone listens.
        if (mode != "voice") {
            WindowCompat.setDecorFitsSystemWindows(window, false)
            WindowInsetsControllerCompat(window, window.decorView).apply {
                hide(WindowInsetsCompat.Type.systemBars())
                systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        }
        val h = WebHost(this, "remote.html", Core.get(this)) { ev, _ ->
            when (ev) {
                "close" -> finish()
                // The touchpad's Rotate: sideways and back (the gamepad is always sideways).
                "rotate" -> requestedOrientation =
                    if (resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_LANDSCAPE) ActivityInfo.SCREEN_ORIENTATION_USER_PORTRAIT
                    else ActivityInfo.SCREEN_ORIENTATION_USER_LANDSCAPE
                "keyboard" -> host?.keyboard(true)
                "padReset" -> Core.get(this).remote.resetPad() // the gamepad's Keys › Reset
                "keyboardOff" -> host?.keyboard(false)
                // A profile played from the library: held sideways (and locked when the Deck opened it);
                // back in the library: any way up, a normal exit.
                "landscape" -> { requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE; backLock?.isEnabled = locked }
                "portrait" -> requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_USER_PORTRAIT
                "free" -> requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
                "library" -> { requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED; backLock?.isEnabled = false }
                // The library's Help › As a Bluetooth gamepad: the card in a dialog.
                "btpad" -> btSheet.value = true
            }
        }
        host = h
        if (mode == "voice") {
            val frame = android.widget.FrameLayout(this).apply { setBackgroundColor(android.graphics.Color.rgb(11, 11, 13)) }
            frame.addView(h.view, android.widget.FrameLayout.LayoutParams(-1, -1))
            androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(frame) { v, ins ->
                val b = ins.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime() or WindowInsetsCompat.Type.displayCutout())
                v.setPadding(b.left, b.top, b.right, b.bottom)
                WindowInsetsCompat.CONSUMED
            }
            setContentView(frame)
        } else {
            val root = android.widget.FrameLayout(this)
            androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(root) { v, ins ->
                val b = ins.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
                v.setPadding(b.left, b.top, b.right, b.bottom)
                WindowInsetsCompat.CONSUMED
            }
            root.addView(h.view, android.widget.FrameLayout.LayoutParams(-1, -1))
            // Zero-sized on purpose: the dialog is a window of its own, and the page keeps every touch.
            root.addView(androidx.compose.ui.platform.ComposeView(this).apply {
                setContent {
                    Theme {
                        if (btSheet.value) androidx.compose.material3.AlertDialog(
                            onDismissRequest = { btSheet.value = false },
                            confirmButton = { androidx.compose.material3.TextButton(onClick = { btSheet.value = false }) { androidx.compose.material3.Text(tr("Done")) } },
                            text = { BtPadCard(Core.get(this@RemoteActivity)) },
                        )
                    }
                }
            }, android.widget.FrameLayout.LayoutParams(0, 0))
            setContentView(root)
        }
    }

    // The presentation remote: the volume keys go back (up) and forward (down) a slide, as on a clicker.
    // The locked gamepad: Back leaves only held down, and only while it plays.
    override fun dispatchKeyEvent(e: android.view.KeyEvent): Boolean {
        if (locked && backLock?.isEnabled == true && e.keyCode == KeyEvent.KEYCODE_BACK) {
            when (e.action) {
                KeyEvent.ACTION_DOWN -> { if (e.repeatCount == 0) backAt = SystemClock.uptimeMillis(); return true }
                KeyEvent.ACTION_UP -> {
                    if (SystemClock.uptimeMillis() - backAt >= HOLD_MS) finish()
                    else Toast.makeText(this, tr("Hold Back to leave the gamepad"), Toast.LENGTH_SHORT).show()
                    return true
                }
                else -> return true
            }
        }
        val dir = when (e.keyCode) { android.view.KeyEvent.KEYCODE_VOLUME_UP -> 1; android.view.KeyEvent.KEYCODE_VOLUME_DOWN -> -1; else -> 0 }
        if (mode != "present" || dir == 0) return super.dispatchKeyEvent(e)
        if (e.action == android.view.KeyEvent.ACTION_DOWN && e.repeatCount == 0) host?.post(JSONObject().put("t", "volkey").put("dir", dir))
        return true
    }

    override fun onStart() {
        super.onStart()
        host?.let { Core.get(this).remote.attach(it, mode, locked) }
    }

    override fun onStop() {
        super.onStop()
        host?.let { Core.get(this).remote.detach(it) }
    }

    override fun onDestroy() {
        host?.destroy()
        host = null
        super.onDestroy()
    }

    companion object { private const val HOLD_MS = 1200L }
}
