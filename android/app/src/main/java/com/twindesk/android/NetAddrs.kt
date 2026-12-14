// Paimon — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
// A computer's addresses, each with its family, as its welcome sends them (shared/netaddrs.js):
// "tailscale" answers from any network (4G too, through Tailscale), "local" only on the same
// network, "usb" only while this phone is on the cable. Tailscale first, then local, then USB.
package com.twindesk.android

import org.json.JSONArray
import org.json.JSONObject

// The families, in the order to try and to show.
object AddrKind {
    const val TAILSCALE = "tailscale"
    const val LOCAL = "local"
    const val USB = "usb"

    fun of(address: String): String = when {
        address == "127.0.0.1" || address == "localhost" -> USB
        Tailnet.isTailnet(address) -> TAILSCALE
        else -> LOCAL
    }

    fun label(kind: String): String = when (kind) {
        TAILSCALE -> tr("Tailscale")
        USB -> tr("USB cable")
        else -> tr("Local network")
    }

    fun rank(kind: String): Int = when (kind) {
        TAILSCALE -> 0
        USB -> 2
        else -> 1
    }
}

// One address of a paired computer.
data class NetAddr(val address: String, val kind: String = AddrKind.of(address), val name: String = "") {
    fun json(): JSONObject = JSONObject().put("a", address).put("k", kind).apply { if (name.isNotEmpty()) put("n", name) }

    companion object {
        fun from(o: JSONObject): NetAddr? {
            val a = o.optString("a")
            if (a.isBlank()) return null
            val k = o.optString("k").takeIf { it == AddrKind.TAILSCALE || it == AddrKind.LOCAL || it == AddrKind.USB } ?: AddrKind.of(a)
            return NetAddr(a, k, o.optString("n"))
        }
    }
}

object NetAddrs {
    private const val MAX = 6

    // welcome "addrs": [{a, k}], cleaned and in the order to try. An older computer sends none.
    fun clean(a: JSONArray?): List<NetAddr> {
        if (a == null) return emptyList()
        val out = ArrayList<NetAddr>()
        for (i in 0 until a.length()) {
            val o = a.optJSONObject(i) ?: continue
            val n = NetAddr.from(o) ?: continue
            if (out.none { it.address == n.address }) out += n
        }
        return order(out)
    }

    // Tailscale, then the local network, then USB; within a family, the order the computer sent.
    fun order(list: List<NetAddr>): List<NetAddr> =
        list.sortedBy { AddrKind.rank(it.kind) }.distinctBy { it.address }.take(MAX)

    // What an older welcome allows: its Tailscale addresses, its LAN addresses, and the address of
    // this session — with each one's family.
    fun fallback(session: String, tail: List<String>, lan: List<String>): List<NetAddr> {
        val out = ArrayList<NetAddr>()
        for (a in tail) out += NetAddr(a, AddrKind.TAILSCALE)
        for (a in lan) out += NetAddr(a, AddrKind.LOCAL)
        if (session.isNotBlank() && session != "127.0.0.1" && out.none { it.address == session }) out += NetAddr(session, AddrKind.of(session))
        if (session == "127.0.0.1") out += NetAddr(session, AddrKind.USB)
        return order(out)
    }
}

// Test one address: a TCP connection to the session's port, timed. No message is sent: a computer
// that isn't ours could answer too, so this only says whether something listens there. The session
// itself still checks the computer's pinned certificate.
object AddrTest {
    const val TIMEOUT_MS = 4000

    // null: no answer within TIMEOUT_MS. Else the time the connection took.
    fun probe(address: String, port: Int): Long? = runCatching {
        val started = System.nanoTime()
        java.net.Socket().use { s ->
            s.tcpNoDelay = true
            s.connect(java.net.InetSocketAddress(address, port), TIMEOUT_MS)
            (System.nanoTime() - started) / 1_000_000
        }
    }.getOrNull()
}
