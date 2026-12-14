// Paimon — Copyright (C) 2026 inukaasith. GPL-3.0, see LICENSE.
// This computer's IPv4 addresses, each with the family a phone cares about:
//   'tailscale'  an address in 100.64.0.0/10 (Tailscale): answers from any network, even on 4G
//   'local'      192.168.x, 10.x, 172.16-31.x: the home or office network only
//   'usb'        the loopback the phone reaches through the USB cable (adb reverse)
// Virtual adapters a phone can never reach are left out: VirtualBox, VMware, Hyper-V, WSL, docker,
// tun/tap, WireGuard (not Tailscale), ZeroTier, OpenVPN, loopback. Tailscale's own adapter is kept:
// it is the point of this list.
// The order is the one to try and to announce: Tailscale, local network, USB.
'use strict';
const os = require('os');
const { execFileSync } = require('child_process');

// Names that are never a network a phone can use. Tailscale is not in this list on purpose.
const VIRTUAL = /vEthernet|Hyper-V|WSL|VirtualBox|VMware|Virtual Machine|docker|^br-|^veth|virbr|vmnet|vboxnet|^tun\d|^tap\d|TAP-|WireGuard|NordLynx|OpenVPN|ZeroTier|Npcap|Loopback|Bluetooth|^isatap|^teredo/i;

// Windows names a VirtualBox or VMware adapter like any other ("Ethernet 2"): ask the system which
// adapters are virtual, once, and keep the answer for a while. Only there is it needed; elsewhere the
// names above tell. Never waited for long: a failure leaves the set empty.
const VIRTUAL_DESC = 'VirtualBox|VMware|Hyper-V|WSL|Virtual Machine|TAP-|WireGuard|OpenVPN|ZeroTier|Loopback|Npcap';
let virtualCache = new Set();
let virtualAt = 0;
let virtualOk = false;
function virtualNames() {
  if (process.platform !== 'win32') return virtualCache;
  // Kept for five minutes; a failure is retried after five seconds (PowerShell can be slow to start).
  if (virtualAt && Date.now() - virtualAt < (virtualOk ? 300000 : 5000)) return virtualCache;
  virtualAt = Date.now();
  try {
    const out = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command',
      `Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { $_.Virtual -or $_.InterfaceDescription -match '${VIRTUAL_DESC}' } | Select-Object -ExpandProperty Name`,
    ], { windowsHide: true, timeout: 20000, encoding: 'utf8', maxBuffer: 1 << 20 });
    virtualCache = new Set(String(out).split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
    virtualOk = true;
  } catch (e) {
    // PowerShell refused or too slow: the name rule stays the only one.
    virtualOk = false;
  }
  return virtualCache;
}
const TAILSCALE_NAME = /tailscale/i;

const isIPv4 = (s) => typeof s === 'string' && /^(\d{1,3})(\.\d{1,3}){3}$/.test(s) && s.split('.').every((o) => Number(o) < 256);

// 100.64.0.0/10 as Tailscale uses it (CGNAT range).
function isTailnet(a) {
  if (!isIPv4(a)) return false;
  const m = /^100\.(\d{1,3})\./.exec(a);
  return !!m && Number(m[1]) >= 64 && Number(m[1]) <= 127;
}

// The private ranges a home or office network uses (RFC 1918).
function isLan(a) {
  if (!isIPv4(a)) return false;
  const [b1, b2] = a.split('.').map(Number);
  return b1 === 10 || (b1 === 172 && b2 >= 16 && b2 <= 31) || (b1 === 192 && b2 === 168);
}

// 'tailscale' | 'local' | '' (a public address: not announced)
function kindOf(a) {
  if (isTailnet(a)) return 'tailscale';
  return isLan(a) ? 'local' : '';
}

// ifaces: os.networkInterfaces()'s shape. usb: the phone is on the cable now (127.0.0.1 works).
// Returns [{address, name, kind}] — kind is 'tailscale', 'local' or 'usb'.
function list({ ifaces = null, usb = false } = {}) {
  const tail = [];
  const lan = [];
  const virt = ifaces ? null : virtualNames(); // given interfaces: the caller's own names only
  for (const [name, all] of Object.entries(ifaces || os.networkInterfaces())) {
    for (const n of all || []) {
      const v4 = n.family === 'IPv4' || n.family === 4;
      if (!v4 || n.internal) continue;
      if (/^169\.254\./.test(n.address)) continue; // link-local: nobody to find
      const k = kindOf(n.address);
      if (!k) continue;
      // Tailscale's range wins over the name: its adapter is called "Tailscale" on Windows and
      // "tailscale0" on Linux, and a tunnelled address is still Tailscale's.
      const looksVirtual = VIRTUAL.test(name) || !!(virt && virt.has(name));
      if (looksVirtual && !(k === 'tailscale' || TAILSCALE_NAME.test(name))) continue;
      const row = { address: n.address, name, kind: k };
      const into = k === 'tailscale' ? tail : lan;
      if (!into.some((r) => r.address === row.address)) into.push(row);
    }
  }
  const out = [...tail, ...lan];
  if (usb) out.push({ address: '127.0.0.1', name: 'USB cable', kind: 'usb' });
  return out;
}

// The same list as plain addresses, in the same order (Tailscale first).
const addresses = (opts) => list(opts).map((r) => r.address);

// Is this adapter one a phone can't use (a VM, a container, a tunnel)? By its name here, and on
// Windows also by what the system says ("Ethernet 2" is VirtualBox's).
function virtual(name) {
  if (VIRTUAL.test(name)) return true;
  return process.platform === 'win32' && virtualNames().has(name) && !TAILSCALE_NAME.test(name);
}

module.exports = { list, addresses, virtual, kindOf, isTailnet, isLan, isIPv4 };
