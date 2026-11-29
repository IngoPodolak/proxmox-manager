"""Automatisches Ausschalten ungenutzter VMs/Container (z. B. Testsysteme).

Je Gast einstellbar: nach wie vielen Stunden Leerlauf, und was als Leerlauf gilt (CPU unter x %,
Netzwerk unter y kB/s). Die eigene HA-VM ist ausgenommen.
"""
import logging
import time

log = logging.getLogger("pvm")


class Idle:
    def __init__(self, app):
        self.app = app
        self.since = {}           # vmid -> Zeitpunkt, seit dem Leerlauf
        self.recent = {}          # vmid -> Zeitpunkt der letzten Abschaltung

    def _all(self):
        return self.app.settings.data.setdefault("idle", {})

    def cfg(self, vmid):
        return dict(self._all().get(str(int(vmid))) or {})

    async def save(self, body):
        vmid = int(body["vmid"])
        g = self.app.state.find_vmid(vmid)
        if self.app.state.is_ha(g):
            raise ValueError("Die HA-VM kann nicht automatisch ausgeschaltet werden")
        c = {"enabled": bool(body.get("enabled")), "hours": max(0.25, float(body.get("hours") or 2)),
             "cpu": max(0.5, float(body.get("cpu") or 5)), "net": max(0.0, float(body.get("net") or 50)),
             "action": "shutdown" if body.get("action") != "stop" else "stop"}
        with self.app.settings.lock:
            self._all()[str(vmid)] = c
            self.app.settings.save()
        self.since.pop(vmid, None)
        return {"ok": True}

    def status(self, vmid):
        c = self.cfg(vmid)
        s = self.since.get(int(vmid))
        return {**c, "idle_since": s, "idle_for": (time.time() - s) if s else 0}

    async def check(self):
        now = time.time()
        for g in list(self.app.state.guests.values()):
            c = self.cfg(g["vmid"])
            if not c.get("enabled") or g["status"] != "running" or g["template"] or self.app.state.is_ha(g):
                self.since.pop(g["vmid"], None)
                continue
            r = g.get("rates") or {}
            busy = g["cpu"] * 100 >= c["cpu"] or (r.get("netin", 0) + r.get("netout", 0)) / 1000 >= c["net"]
            if busy:
                self.since.pop(g["vmid"], None)
                continue
            start = self.since.setdefault(g["vmid"], now)
            if now - start >= c["hours"] * 3600:
                self.since.pop(g["vmid"], None)
                self.recent[g["vmid"]] = now
                try:
                    await self.app.actions.power({"type": g["type"], "vmid": g["vmid"], "action": c["action"]})
                    await self.app.notifier.send(
                        "idle_shutdown", f"{g['name']} wegen Leerlauf ausgeschaltet",
                        f"{g['name']} war {c['hours']:g} h ungenutzt (CPU < {c['cpu']:g} %, Netzwerk < {c['net']:g} kB/s) "
                        f"und wurde {'heruntergefahren' if c['action'] == 'shutdown' else 'ausgeschaltet'}.",
                        {"id": g["vmid"], "name": g["name"]}, notify=self.app.opts.get("notify_idle", True))
                except Exception as err:  # noqa: BLE001
                    log.warning("Leerlauf-Abschaltung von %s fehlgeschlagen: %s", g["name"], err)
