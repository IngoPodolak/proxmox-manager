"""Benachrichtigungen und HA-Ereignisse.

Erkennt nach jeder Abfrage:
  • VM/Container unerwartet gestoppt (ohne Befehl zum Ausschalten)
  • Backup fehlgeschlagen (oder erfolgreich – nur als Ereignis)
  • Speicher fast voll (≥ 90 %, Entwarnung unter 85 %)
  • neue Proxmox-Updates
  • Hardware: CPU-/Plattentemperatur zu hoch, SMART-Fehler, ZFS-Pool nicht ONLINE
  • automatisches Ausschalten wegen Leerlauf

Jede Meldung geht als HA-Ereignis `proxmox_manager` (für eigene Automationen) und – je nach
Konfiguration – als Benachrichtigung (persistente Meldung in HA und/oder notify-Dienst, z. B. Handy).
"""
import asyncio
import json
import logging
import os
import time
import urllib.request

log = logging.getLogger("pvm")

STOP_TASKS = {"qmstop", "qmshutdown", "qmreboot", "qmreset", "qmsuspend", "qmdestroy", "qmmigrate", "qmrollback",
              "vzstop", "vzshutdown", "vzreboot", "vzsuspend", "vzdestroy", "vzmigrate", "vzrollback", "qmrestore",
              "vzrestore", "vzdump", "qmtemplate", "vztemplate"}


def _core(method, path, data=None):
    token = os.environ.get("SUPERVISOR_TOKEN")
    if not token:
        return None
    req = urllib.request.Request("http://supervisor/core/api" + path, method=method,
                                 data=json.dumps(data or {}).encode(),
                                 headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as resp:
        return resp.read()


class Notifier:
    def __init__(self, app):
        self.app = app
        self.prev = {}            # key -> status
        self.task_seen = time.time()
        self.flags = set()        # aktive Warnungen (nicht wiederholen)
        self.history = []         # letzte Meldungen für die Oberfläche

    def opt(self, k, default=True):
        return self.app.opts.get(k, default)

    async def send(self, kind, title, message, data=None, notify=True):
        entry = {"time": time.time(), "kind": kind, "title": title, "message": message}
        self.history = ([entry] + self.history)[:100]
        log.info("Meldung [%s] %s – %s", kind, title, message)
        loop = asyncio.get_running_loop()
        try:
            await loop.run_in_executor(None, _core, "POST", "/events/proxmox_manager",
                                       {"type": kind, "title": title, "message": message, **(data or {})})
        except Exception as err:  # noqa: BLE001
            log.debug("HA-Ereignis: %s", err)
        if not notify:
            return
        svc = (self.app.opts.get("notify_service") or "").strip()
        try:
            if self.opt("notify_persistent", True):
                await loop.run_in_executor(None, _core, "POST", "/services/persistent_notification/create",
                                           {"title": f"Proxmox: {title}", "message": message,
                                            "notification_id": f"pvm_{kind}_{(data or {}).get('id', '')}"})
            if svc:
                domain, _, service = svc.partition(".")
                if not service:
                    domain, service = "notify", domain
                await loop.run_in_executor(None, _core, "POST", f"/services/{domain}/{service}",
                                           {"title": f"Proxmox: {title}", "message": message})
        except Exception as err:  # noqa: BLE001
            log.warning("Benachrichtigung konnte nicht gesendet werden: %s", err)

    def _once(self, flag, active):
        """True, wenn eine Warnung neu auftritt; setzt sie zurück, wenn sie vorbei ist."""
        if active and flag not in self.flags:
            self.flags.add(flag)
            return True
        if not active:
            self.flags.discard(flag)
        return False

    async def check(self):
        st = self.app.state
        if st.error:
            return
        tasks = []
        try:
            tasks = await self.app.pve.get("/cluster/tasks") or []
        except Exception:  # noqa: BLE001
            pass
        now = time.time()

        # ---- unerwartet gestoppt
        if self.opt("notify_crash"):
            for key, g in st.guests.items():
                before = self.prev.get(key)
                if before == "running" and g["status"] == "stopped":
                    intended = any(t.get("id") == str(g["vmid"]) and t.get("type") in STOP_TASKS
                                   and now - (t.get("starttime") or 0) < 600 for t in tasks)
                    intended = intended or self.app.idle_recent(g["vmid"])
                    if not intended:
                        await self.send("crash", f"{g['name']} wurde unerwartet beendet",
                                        f"{'VM' if g['type'] == 'qemu' else 'Container'} {g['vmid']} auf {g['node']} "
                                        f"ist nicht mehr gestartet – ohne Befehl zum Ausschalten (Absturz, "
                                        f"Speichermangel oder im Gast heruntergefahren).",
                                        {"id": g["vmid"], "name": g["name"], "node": g["node"]})
        self.prev = {k: g["status"] for k, g in st.guests.items()}

        # ---- Backups
        newest = self.task_seen
        for t in tasks:
            end = t.get("endtime") or 0
            if t.get("type") != "vzdump" or not end or end <= self.task_seen:
                continue
            newest = max(newest, end)
            ok = t.get("status") == "OK"
            name = st.guests.get(f"qemu/{t.get('id')}", st.guests.get(f"lxc/{t.get('id')}", {})).get("name") \
                if t.get("id") else None
            what = f"{name} ({t.get('id')})" if name else (f"ID {t.get('id')}" if t.get("id") else "alle Gäste")
            if ok:
                await self.send("backup_ok", f"Backup erfolgreich: {what}", f"Backup auf {t.get('node')} abgeschlossen.",
                                {"id": t.get("id"), "node": t.get("node")}, notify=False)
            elif self.opt("notify_backup"):
                await self.send("backup_failed", f"Backup fehlgeschlagen: {what}",
                                f"Backup auf {t.get('node')}: {t.get('status')}", {"id": t.get("id"), "node": t.get("node")})
        self.task_seen = newest

        # ---- Speicher
        if self.opt("notify_storage"):
            for s in st.storages.values():
                if not s["maxdisk"]:
                    continue
                pct = 100 * s["disk"] / s["maxdisk"]
                flag = f"storage:{s['key']}"
                if pct >= 90 and self._once(flag, True):
                    await self.send("storage_full", f"Speicher {s['storage']} fast voll",
                                    f"{s['storage']} auf {s['node']} ist zu {pct:.0f} % belegt.",
                                    {"id": s["key"], "percent": round(pct, 1)})
                elif pct < 85:
                    self._once(flag, False)

        # ---- Updates
        if self.opt("notify_updates"):
            for n in st.nodes.values():
                cnt = n.get("updates") or 0
                if cnt and self._once(f"updates:{n['name']}", True):
                    await self.send("updates", f"{cnt} Updates für {n['name']}",
                                    f"Für Proxmox {n['name']} stehen {cnt} Paket-Updates bereit. Installieren über "
                                    f"die App (Übersicht → Updates).", {"id": n["name"], "count": cnt})
                elif not cnt:
                    self._once(f"updates:{n['name']}", False)

        # ---- Hardware
        if self.opt("notify_hardware"):
            cpu_max = float(self.app.opts.get("temp_cpu_max") or 85)
            disk_max = float(self.app.opts.get("temp_disk_max") or 55)
            for node, d in self.app.hostinfo.data.items():
                t = d.get("cpu_temp")
                if t is not None:
                    if t >= cpu_max and self._once(f"cputemp:{node}", True):
                        await self.send("temperature", f"CPU auf {node} zu warm",
                                        f"CPU-Temperatur {t:.0f} °C (Grenze {cpu_max:.0f} °C).", {"id": node, "temp": t})
                    elif t < cpu_max - 5:
                        self._once(f"cputemp:{node}", False)
                for x in d.get("disks") or []:
                    dev = x.get("devpath")
                    if x.get("temp") is not None:
                        if x["temp"] >= disk_max and self._once(f"disktemp:{node}:{dev}", True):
                            await self.send("temperature", f"Festplatte {dev} auf {node} zu warm",
                                            f"{x.get('model') or dev}: {x['temp']} °C (Grenze {disk_max:.0f} °C).",
                                            {"id": f"{node}:{dev}", "temp": x["temp"]})
                        elif x["temp"] < disk_max - 3:
                            self._once(f"disktemp:{node}:{dev}", False)
                    bad = str(x.get("health") or "").upper() not in ("", "PASSED", "OK", "UNKNOWN")
                    if self._once(f"smart:{node}:{dev}", bad) and bad:
                        await self.send("smart", f"SMART-Warnung: {dev} auf {node}",
                                        f"{x.get('model') or dev} meldet „{x.get('health')}“ – Festplatte prüfen/tauschen!",
                                        {"id": f"{node}:{dev}"})
                for z in d.get("zfs") or []:
                    bad = str(z.get("health") or "ONLINE").upper() != "ONLINE"
                    if self._once(f"zfs:{node}:{z.get('name')}", bad) and bad:
                        await self.send("zfs", f"ZFS-Pool {z.get('name')} auf {node}: {z.get('health')}",
                                        "Der ZFS-Pool ist nicht mehr ONLINE – Festplatten prüfen.", {"id": z.get("name")})
