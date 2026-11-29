"""Host-Hardware (Temperaturen, Festplatten/SMART, ZFS) und Paket-Updates der Container.

- Festplatten, SMART und ZFS kommen aus der Proxmox-API.
- CPU-/Board-Temperaturen und Container-Updates per SSH auf dem Proxmox-Host (nur bei Anmeldung mit
  Benutzer + Passwort). Für Temperaturen muss auf dem Host lm-sensors installiert sein – das lässt sich
  in der App per Knopf erledigen.
"""
import asyncio
import json
import logging
import re
import time

from . import ssh
from .pve import PveError

log = logging.getLogger("pvm")

CT_UPDATE_CMD = (
    "for id in {ids}; do "
    "n=$(pct exec $id -- sh -c '"
    "if command -v apt-get >/dev/null 2>&1; then apt-get update -qq >/dev/null 2>&1; "
    "apt list --upgradable 2>/dev/null | grep -c upgradable; "
    "elif command -v apk >/dev/null 2>&1; then apk update -q >/dev/null 2>&1; apk version -l \"<\" 2>/dev/null | tail -n +2 | wc -l; "
    "elif command -v dnf >/dev/null 2>&1; then dnf -q check-update 2>/dev/null | grep -c . ; "
    "else echo -1; fi' 2>/dev/null); echo \"$id ${{n:--1}}\"; done"
)


def parse_sensors(data):
    """Aus `sensors -j` die CPU-Temperatur und alle Werte holen."""
    all_t = {}
    cpu = None
    for chip, vals in (data or {}).items():
        if not isinstance(vals, dict):
            continue
        for label, sub in vals.items():
            if not isinstance(sub, dict):
                continue
            for k, v in sub.items():
                if k.startswith("temp") and k.endswith("_input") and isinstance(v, (int, float)) and -40 < v < 150:
                    name = f"{chip.split('-')[0]} {label}"
                    all_t[name] = round(float(v), 1)
                    if cpu is None and (chip.startswith(("coretemp", "k10temp", "zenpower")) and
                                        any(x in label for x in ("Package", "Tctl", "Tdie"))):
                        cpu = round(float(v), 1)
    if cpu is None:
        core = [v for k, v in all_t.items() if k.startswith(("coretemp", "k10temp", "zenpower", "cpu_thermal"))]
        if core:
            cpu = max(core)
    return cpu, all_t


def smart_temp(sm):
    for a in (sm or {}).get("attributes") or []:
        if str(a.get("id")) in ("194", "190") or "Temperature" in str(a.get("name", "")):
            m = re.match(r"\s*(\d+)", str(a.get("raw", "")))
            if m and 0 < int(m.group(1)) < 100:
                return int(m.group(1))
    m = re.search(r"Temperature:\s+(\d+)\s*Celsius", str((sm or {}).get("text", "")))
    return int(m.group(1)) if m else None


class HostInfo:
    def __init__(self, app):
        self.app = app
        self.pve = app.pve
        self.data = {}            # node -> {"cpu_temp", "sensors", "disks", "zfs", "ssh_error", "sensors_missing"}
        self.ct_updates = {}      # vmid -> Anzahl (oder -1 unbekannt)
        self.ct_checked = 0
        self._t = {"disks": 0, "smart": 0, "zfs": 0, "temp": 0, "ct": 0}
        self.busy = False

    @property
    def ssh_possible(self):
        return not self.pve.token and bool(self.app.opts.get("password"))

    def node_host(self, node):
        nd = self.app.state.nodes.get(node) or {}
        return nd.get("ip") or self.pve.host

    async def ssh_node(self, node, cmd, timeout=120):
        return await ssh.run(self.node_host(node), cmd, user=self.app.opts.get("username", "root@pam").split("@")[0],
                             password=self.app.opts.get("password"), port=self.app.opts.get("ssh_port") or 22,
                             timeout=timeout)

    async def loop(self):
        await asyncio.sleep(15)
        while True:
            try:
                await self.poll()
            except Exception:  # noqa: BLE001
                log.exception("Hardware-Abfrage")
            await asyncio.sleep(60)

    async def poll(self, force=False):
        now = time.time()
        nodes = [n for n, nd in self.app.state.nodes.items() if nd.get("status") == "online"]
        for node in nodes:
            d = self.data.setdefault(node, {"disks": [], "zfs": [], "sensors": {}})
            if force or now - self._t["disks"] > 600:
                try:
                    disks = await self.pve.get(f"/nodes/{node}/disks/list") or []
                    old = {x["devpath"]: x for x in d.get("disks") or []}
                    d["disks"] = [{"devpath": x.get("devpath"), "model": x.get("model"), "serial": x.get("serial"),
                                   "size": x.get("size"), "type": x.get("type"), "health": x.get("health"),
                                   "wearout": x.get("wearout"), "used": x.get("used"),
                                   "temp": (old.get(x.get("devpath")) or {}).get("temp")} for x in disks]
                except PveError as err:
                    d["disks_error"] = str(err)
            if force or now - self._t["smart"] > 1800:
                for x in d.get("disks") or []:
                    try:
                        sm = await self.pve.get(f"/nodes/{node}/disks/smart", disk=x["devpath"])
                        x["temp"] = smart_temp(sm)
                        x["health"] = (sm or {}).get("health") or x.get("health")
                    except PveError:
                        pass
            if force or now - self._t["zfs"] > 300:
                try:
                    d["zfs"] = [{"name": z.get("name"), "health": z.get("health"), "size": z.get("size"),
                                 "alloc": z.get("alloc"), "free": z.get("free"), "frag": z.get("frag")}
                                for z in await self.pve.get(f"/nodes/{node}/disks/zfs") or []]
                except PveError:
                    d["zfs"] = []
            if self.ssh_possible and (force or now - self._t["temp"] > 55):
                try:
                    code, out, _ = await self.ssh_node(node, "command -v sensors >/dev/null 2>&1 && sensors -j 2>/dev/null "
                                                             "|| echo NOSENSORS", 30)
                    if "NOSENSORS" in out:
                        d["sensors_missing"] = True
                        d["cpu_temp"], d["sensors"] = None, {}
                    else:
                        d["sensors_missing"] = False
                        d["cpu_temp"], d["sensors"] = parse_sensors(json.loads(out or "{}"))
                    d["ssh_error"] = None
                except ssh.SshError as err:
                    d["ssh_error"] = str(err)
                except ValueError:
                    d["ssh_error"] = "Temperaturen nicht lesbar"
        for k in ("disks", "smart", "zfs", "temp"):
            limit = {"disks": 600, "smart": 1800, "zfs": 300, "temp": 55}[k]
            if force or now - self._t[k] > limit:
                self._t[k] = now
        if self.ssh_possible and (force or now - self._t["ct"] > 6 * 3600):
            self._t["ct"] = now
            await self.check_ct_updates()

    async def check_ct_updates(self):
        """Anzahl verfügbarer Paket-Updates je laufendem Container (apt/apk/dnf)."""
        if self.busy:
            return
        self.busy = True
        try:
            by_node = {}
            for g in self.app.state.guests.values():
                if g["type"] == "lxc" and g["status"] == "running":
                    by_node.setdefault(g["node"], []).append(g["vmid"])
            res = {}
            for node, ids in by_node.items():
                try:
                    _, out, _ = await self.ssh_node(node, CT_UPDATE_CMD.format(ids=" ".join(map(str, ids))), 900)
                    for line in out.splitlines():
                        p = line.split()
                        if len(p) == 2 and p[0].isdigit():
                            try:
                                res[int(p[0])] = int(p[1])
                            except ValueError:
                                res[int(p[0])] = -1
                except ssh.SshError as err:
                    log.info("Container-Updates auf %s nicht prüfbar: %s", node, err)
            self.ct_updates = res
            self.ct_checked = time.time()
            log.info("Container-Updates geprüft: %s", ", ".join(f"{k}: {v}" for k, v in res.items()) or "keine")
        finally:
            self.busy = False

    def snapshot(self):
        return {"nodes": self.data, "ct_updates": self.ct_updates, "ct_checked": self.ct_checked,
                "ssh_possible": self.ssh_possible, "busy": self.busy}
