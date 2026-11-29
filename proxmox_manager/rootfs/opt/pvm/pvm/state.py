"""Laufender Zustand: Knoten, VMs, Container, Speicher – regelmäßig von Proxmox abgefragt.

Erkennt außerdem, welche VM das eigene Home Assistant ist (über MAC-/IP-Adressen),
damit diese VM besonders geschützt werden kann.
"""
import asyncio
import json
import logging
import os
import re
import time
import urllib.request

from .pve import PveError

log = logging.getLogger("pvm")

MAC_RE = re.compile(r"([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5})")


def _supervisor(path):
    token = os.environ.get("SUPERVISOR_TOKEN")
    if not token:
        return None
    req = urllib.request.Request("http://supervisor" + path, headers={"Authorization": f"Bearer {token}"})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return (json.loads(resp.read()) or {}).get("data")
    except Exception as err:  # noqa: BLE001
        log.debug("Supervisor %s: %s", path, err)
        return None


def own_addresses():
    """MAC- und IP-Adressen dieses Home Assistant (vom Supervisor)."""
    macs, ips = set(), set()
    info = _supervisor("/network/info") or {}
    for itf in info.get("interfaces") or []:
        if itf.get("mac"):
            macs.add(itf["mac"].lower())
        for fam in ("ipv4", "ipv6"):
            for a in ((itf.get(fam) or {}).get("address") or []):
                ips.add(a.split("/")[0].lower())
    return macs, ips


class State:
    def __init__(self, app):
        self.app = app
        self.pve = app.pve
        self.opts = app.opts
        self.guests = {}          # "qemu/101" -> dict
        self.nodes = {}           # name -> dict
        self.storages = {}        # "node/storage" -> dict
        self.cluster = None       # {"name", "quorate", "nodes"} oder None (Einzelserver)
        self.version = None
        self.error = None
        self.updated = 0
        self.ha_vmid = int(self.opts.get("ha_vmid") or 0) or None
        self.ha_detect = "manuell" if self.ha_vmid else None
        self._prev = {}           # Zählerstände für Raten
        self._ips = {}            # key -> [ip]
        self._ports = {}          # key -> {"rdp": bool, "vnc": bool}
        self._ips_time = 0
        self._node_detail_time = 0
        self._updates_time = 0
        self._ha_check_time = 0
        self.listeners = []
        self.changed = asyncio.Event()
        self._tasks = set()

    # ------------------------------------------------------------ Hilfen
    def _bg(self, coro):
        t = asyncio.ensure_future(coro)
        self._tasks.add(t)
        t.add_done_callback(self._tasks.discard)

    def guest(self, gtype, vmid):
        g = self.guests.get(f"{gtype}/{int(vmid)}")
        if not g:
            raise KeyError(f"{gtype}/{vmid}")
        return g

    def find_vmid(self, vmid):
        for g in self.guests.values():
            if g["vmid"] == int(vmid):
                return g
        raise KeyError(f"VM {vmid}")

    def is_ha(self, g):
        return bool(self.ha_vmid) and g["type"] == "qemu" and g["vmid"] == self.ha_vmid

    # ------------------------------------------------------------ Abfrage
    async def loop(self):
        while True:
            try:
                await self.poll()
                self.error = None
            except PveError as err:
                self.error = str(err)
                log.warning("Abfrage fehlgeschlagen: %s", err)
            except Exception as err:  # noqa: BLE001
                self.error = str(err)
                log.exception("Abfrage fehlgeschlagen")
            for fn in list(self.listeners):
                try:
                    fn()
                except Exception:  # noqa: BLE001
                    log.exception("Listener")
            self.changed.set()
            self.changed = asyncio.Event()
            await asyncio.sleep(self.opts["poll_seconds"])

    async def poll(self):
        if not self.pve.configured:
            raise PveError("Proxmox ist noch nicht eingerichtet – bitte in der App-Konfiguration Host und "
                           "Zugangsdaten eintragen.", 400)
        now = time.time()
        res = await self.pve.get("/cluster/resources")
        if self.version is None:
            try:
                self.version = (await self.pve.get("/version") or {}).get("version")
            except PveError:
                self.version = ""
        guests, nodes, storages = {}, {}, {}
        for r in res or []:
            t = r.get("type")
            if t in ("qemu", "lxc"):
                key = f"{t}/{r['vmid']}"
                g = {
                    "key": key, "type": t, "vmid": int(r["vmid"]), "node": r.get("node"),
                    "name": r.get("name") or f"{'VM' if t == 'qemu' else 'CT'} {r['vmid']}",
                    "status": r.get("status", "unknown"), "template": bool(r.get("template")),
                    "cpu": float(r.get("cpu") or 0), "maxcpu": r.get("maxcpu") or 0,
                    "mem": r.get("mem") or 0, "maxmem": r.get("maxmem") or 0,
                    "disk": r.get("disk") or 0, "maxdisk": r.get("maxdisk") or 0,
                    "uptime": r.get("uptime") or 0, "tags": [x for x in re.split(r"[;, ]", r.get("tags") or "") if x],
                    "lock": r.get("lock"), "hastate": r.get("hastate"),
                    "netin": r.get("netin") or 0, "netout": r.get("netout") or 0,
                    "diskread": r.get("diskread") or 0, "diskwrite": r.get("diskwrite") or 0,
                }
                prev = self._prev.get(key)
                rates = {}
                for c in ("netin", "netout", "diskread", "diskwrite"):
                    if prev and now > prev["t"] and g[c] >= prev[c] and g["status"] == "running":
                        rates[c] = (g[c] - prev[c]) / (now - prev["t"])
                    else:
                        rates[c] = 0.0
                g["rates"] = rates
                self._prev[key] = {"t": now, **{c: g[c] for c in rates}}
                g["ips"] = self._ips.get(key, [])
                g["ports"] = self._ports.get(key, {}) if g["status"] == "running" else {}
                old = self.guests.get(key) or {}
                g["qmpstatus"] = old.get("qmpstatus")
                guests[key] = g
            elif t == "node":
                n = r.get("node")
                old = self.nodes.get(n) or {}
                nodes[n] = {
                    "name": n, "status": r.get("status", "unknown"), "cpu": float(r.get("cpu") or 0),
                    "maxcpu": r.get("maxcpu") or 0, "mem": r.get("mem") or 0, "maxmem": r.get("maxmem") or 0,
                    "disk": r.get("disk") or 0, "maxdisk": r.get("maxdisk") or 0, "uptime": r.get("uptime") or 0,
                    "loadavg": old.get("loadavg"), "pveversion": old.get("pveversion"),
                    "kversion": old.get("kversion"), "cpumodel": old.get("cpumodel"),
                    "updates": old.get("updates"), "swap": old.get("swap"),
                }
            elif t == "storage":
                key = f"{r.get('node')}/{r.get('storage')}"
                storages[key] = {
                    "key": key, "node": r.get("node"), "storage": r.get("storage"), "status": r.get("status"),
                    "type": r.get("plugintype"), "content": (r.get("content") or "").split(","),
                    "shared": bool(r.get("shared")), "disk": r.get("disk") or 0, "maxdisk": r.get("maxdisk") or 0,
                }
        for k in list(self._prev):
            if k not in guests:
                self._prev.pop(k, None)
        self.guests, self.nodes, self.storages = guests, nodes, storages

        # Knoten-Details (Last, Versionen) alle 30 s
        if now - self._node_detail_time > 30:
            self._node_detail_time = now
            await self._node_details()
        # Zertifikate stündlich prüfen
        if now - getattr(self, "_cert_time", 0) > 3600:
            self._cert_time = now
            self._bg(self.pve.check_certs())
        # Updates stündlich
        if now - self._updates_time > 3600:
            self._updates_time = now
            self._bg(self._check_updates())
        # IP-Adressen alle 60 s (Gast-Agent bzw. LXC-Schnittstellen)
        if now - self._ips_time > 60:
            self._ips_time = now
            self._bg(self._fetch_ips())
        # Cluster-Status
        try:
            cs = await self.pve.get("/cluster/status") or []
            cl = next((x for x in cs if x.get("type") == "cluster"), None)
            self.cluster = ({"name": cl.get("name"), "quorate": bool(cl.get("quorate")), "nodes": cl.get("nodes")}
                            if cl else None)
            for x in cs:
                if x.get("type") == "node" and x.get("name") in self.nodes:
                    self.nodes[x["name"]]["ip"] = x.get("ip")
        except PveError:
            pass
        # Eigene HA-VM erkennen
        if not self.opts.get("ha_vmid") and now - self._ha_check_time > (600 if self.ha_vmid else 60):
            self._ha_check_time = now
            self._bg(self._detect_ha())
        self.updated = now

    async def _node_details(self):
        for n, nd in list(self.nodes.items()):
            if nd["status"] != "online":
                continue
            try:
                st = await self.pve.get(f"/nodes/{n}/status") or {}
                nd["loadavg"] = [float(x) for x in (st.get("loadavg") or [])]
                nd["pveversion"] = st.get("pveversion")
                nd["kversion"] = st.get("kversion")
                ci = st.get("cpuinfo") or {}
                nd["cpumodel"] = ci.get("model")
                nd["cpus"] = ci.get("cpus")
                nd["swap"] = st.get("swap")
                nd["rootfs"] = st.get("rootfs")
            except PveError as err:
                log.debug("Knotenstatus %s: %s", n, err)

    async def _check_updates(self):
        for n, nd in list(self.nodes.items()):
            if nd["status"] != "online":
                continue
            try:
                ups = await self.pve.get(f"/nodes/{n}/apt/update") or []
                nd["updates"] = len(ups)
                nd["update_list"] = [{"package": u.get("Package"), "old": u.get("OldVersion"),
                                      "new": u.get("Version")} for u in ups][:200]
            except PveError as err:
                log.debug("Updates %s: %s", n, err)

    async def _fetch_ips(self):
        out = {}
        for key, g in list(self.guests.items()):
            if g["status"] != "running" or g["template"]:
                continue
            try:
                if g["type"] == "qemu":
                    data = await self.pve.get(f"/nodes/{g['node']}/qemu/{g['vmid']}/agent/network-get-interfaces")
                    ips = []
                    for itf in (data or {}).get("result") or []:
                        if itf.get("name") in ("lo", "Loopback Pseudo-Interface 1"):
                            continue
                        for a in itf.get("ip-addresses") or []:
                            ip = a.get("ip-address", "")
                            if ip and not ip.startswith(("127.", "::1", "fe80", "169.254")) and \
                                    not ip.startswith("172.17.") and not ip.startswith("172.30.") and \
                                    not ip.startswith("172.31."):
                                ips.append(ip)
                    out[key] = ips
                else:
                    data = await self.pve.get(f"/nodes/{g['node']}/lxc/{g['vmid']}/interfaces")
                    ips = []
                    for itf in data or []:
                        if itf.get("name") == "lo":
                            continue
                        for fam in ("inet", "inet6"):
                            v = itf.get(fam)
                            if v and not v.startswith(("fe80", "::1")):
                                ips.append(v.split("/")[0])
                    out[key] = ips
            except PveError:
                continue           # kein Gast-Agent
        self._ips = out
        for key, ips in out.items():
            if key in self.guests:
                self.guests[key]["ips"] = ips
        # RDP/VNC im Gast erreichbar? (für die Schnellzugriffe in der Übersicht)
        from .remote import DEFAULT_PORT, probe  # noqa: PLC0415
        ports = {}

        async def check(key, g):
            c = self.app.remote.cfg(g["vmid"])
            host = (c.get("host") or "").strip() or (out.get(key) or [None])[0]
            if not host:
                return
            res = {}
            for proto in ("rdp", "vnc", "ssh"):
                res[proto] = await probe(host, int(c.get(f"{proto}_port") or DEFAULT_PORT[proto]))
            ports[key] = res
        await asyncio.gather(*(check(k, g) for k, g in list(self.guests.items())
                               if g["status"] == "running" and not g["template"]))
        self._ports = ports
        for key, p in ports.items():
            if key in self.guests:
                self.guests[key]["ports"] = p

    async def _detect_ha(self):
        macs, ips = await asyncio.get_running_loop().run_in_executor(None, own_addresses)
        if not macs and not ips:
            return
        for g in list(self.guests.values()):
            if g["type"] != "qemu":
                continue
            if ips and any(ip.lower() in ips for ip in g.get("ips") or []):
                self._set_ha(g, "IP-Adresse")
                return
        if not macs:
            return
        for g in list(self.guests.values()):
            if g["type"] != "qemu":
                continue
            try:
                cfg = await self.pve.get(f"/nodes/{g['node']}/qemu/{g['vmid']}/config") or {}
            except PveError:
                continue
            for k, v in cfg.items():
                if re.match(r"net\d+$", k):
                    m = MAC_RE.search(str(v))
                    if m and m.group(1).lower() in macs:
                        self._set_ha(g, "MAC-Adresse")
                        return

    def _set_ha(self, g, how):
        if self.ha_vmid != g["vmid"]:
            log.info("Home Assistant läuft in VM %s (%s) – erkannt über %s; diese VM ist geschützt",
                     g["vmid"], g["name"], how)
        self.ha_vmid = g["vmid"]
        self.ha_detect = how

    # ------------------------------------------------------------ Ausgabe
    def snapshot(self):
        guests = []
        for g in sorted(self.guests.values(), key=lambda x: x["vmid"]):
            d = dict(g)
            d["is_ha"] = self.is_ha(g)
            d["remote"] = self.app.remote.summary(g["vmid"])
            guests.append(d)
        return {
            "error": self.error, "updated": self.updated, "version": self.version,
            "configured": self.pve.configured, "host": self.pve.host if self.pve.hosts else None,
            "user": self.pve.user, "auth": "token" if self.pve.token else "password",
            "cluster": self.cluster, "nodes": sorted(self.nodes.values(), key=lambda n: n["name"]),
            "storages": sorted(self.storages.values(), key=lambda s: s["key"]),
            "guests": guests, "ha_vmid": self.ha_vmid, "ha_detect": self.ha_detect,
        }
