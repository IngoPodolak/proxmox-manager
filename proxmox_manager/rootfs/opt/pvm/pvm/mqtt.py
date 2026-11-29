"""HA-Entitäten über MQTT-Discovery – damit ist keine weitere Proxmox-Integration nötig.

Geräte:
  • „Proxmox Manager“ (Verbindung, Anzahl laufender Gäste, Cluster-Quorum)
  • je Knoten (CPU, RAM, Last, Laufzeit, Updates, Version) und je Speicher (belegt/frei)
  • je VM bzw. Container (Läuft, Status, CPU, RAM, Netzwerk, Datenträger, Laufzeit, IP,
    Schalter Ein/Aus, Tasten Neustart/Herunterfahren/Ausschalten/Zurücksetzen)
Die eigene HA-VM bekommt nur Sensoren – schalten lässt sie sich nur in der Oberfläche
(mit doppelter Bestätigung).
"""
import asyncio
import json
import logging
import os
import re
import threading
import time
import urllib.request
from datetime import datetime, timezone

log = logging.getLogger("pvm")

PREFIX = "homeassistant"
BASE = "proxmox_manager"
AVAIL = f"{BASE}/status"
STATUS_DE = {"running": "läuft", "stopped": "gestoppt", "paused": "pausiert", "suspended": "angehalten",
             "prelaunch": "startet", "unknown": "unbekannt"}


def _slug(text):
    return re.sub(r"[^a-z0-9]+", "_", str(text).lower()).strip("_") or "x"


def supervisor_mqtt():
    token = os.environ.get("SUPERVISOR_TOKEN")
    if not token:
        return None
    req = urllib.request.Request("http://supervisor/services/mqtt", headers={"Authorization": f"Bearer {token}"})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return (json.loads(resp.read()) or {}).get("data") or None
    except Exception as err:  # noqa: BLE001
        log.info("Kein MQTT-Broker vom Supervisor: %s", err)
        return None


class MqttBridge:
    def __init__(self, app):
        self.app = app
        self.loop = None
        self.client = None
        self.connected = False
        self.error = None
        self.stop = threading.Event()
        self.lock = threading.Lock()
        self.published = set(app.settings.data.get("mqtt_topics") or [])
        self.last_state = {}
        self.commands = {}

    def start(self, loop):
        self.loop = loop
        if not self.app.opts.get("publish_entities", True):
            self.error = "HA-Entitäten sind in der Konfiguration ausgeschaltet"
            return
        threading.Thread(target=self._run, daemon=True, name="mqtt").start()

    # ------------------------------------------------------------ Verbindung
    def _run(self):
        try:
            import paho.mqtt.client as mqtt  # noqa: PLC0415
        except ImportError:
            self.error = "paho-mqtt nicht installiert"
            return
        info = None
        while not self.stop.is_set() and not info:
            info = supervisor_mqtt()
            if not info:
                self.error = "Kein MQTT-Broker gefunden – bitte das Mosquitto-Broker-Add-on installieren"
                if self.stop.wait(120):
                    return
        try:
            cb = getattr(mqtt, "CallbackAPIVersion", None)
            self.client = mqtt.Client(cb.VERSION2, client_id="ha-proxmox-manager") if cb else \
                mqtt.Client(client_id="ha-proxmox-manager")
        except TypeError:
            self.client = mqtt.Client(client_id="ha-proxmox-manager")
        c = self.client
        if info.get("username"):
            c.username_pw_set(info["username"], info.get("password") or "")
        if info.get("ssl"):
            c.tls_set()
        c.will_set(AVAIL, "offline", retain=True)
        c.on_connect = self._on_connect
        c.on_disconnect = self._on_disconnect
        c.on_message = self._on_message
        c.reconnect_delay_set(2, 60)
        while not self.stop.is_set():
            try:
                c.connect(info["host"], int(info.get("port", 1883)), keepalive=60)
                break
            except Exception as err:  # noqa: BLE001
                self.error = f"MQTT-Verbindung fehlgeschlagen: {err}"
                self.stop.wait(30)
        c.loop_forever(retry_first_connection=True)

    def shutdown(self):
        self.stop.set()
        if self.client:
            try:
                self.client.publish(AVAIL, "offline", retain=True)
                self.client.disconnect()
            except Exception:  # noqa: BLE001
                pass

    def _on_connect(self, client, userdata, flags, rc, *args):
        ok = (rc == 0) if isinstance(rc, int) else not getattr(rc, "is_failure", False)
        if not ok:
            self.error = f"MQTT-Anmeldung abgelehnt ({rc})"
            return
        self.connected = True
        self.error = None
        log.info("MQTT verbunden – Entitäten werden in Home Assistant angelegt")
        client.subscribe(f"{BASE}/cmd/#")
        client.subscribe(f"{PREFIX}/status")
        client.publish(AVAIL, "online", retain=True)
        self._schedule_publish(discovery=True)

    def _on_disconnect(self, *args):
        self.connected = False

    def _schedule_publish(self, discovery=False):
        if self.loop:
            self.loop.call_soon_threadsafe(lambda: self.publish(discovery=discovery))

    def _on_message(self, client, userdata, msg):
        payload = msg.payload.decode("utf-8", "replace")
        if msg.topic == f"{PREFIX}/status":
            if payload == "online":
                self._schedule_publish(discovery=True)
            return
        fn = self.commands.get(msg.topic)
        if not fn or not self.loop:
            return
        fut = asyncio.run_coroutine_threadsafe(fn(payload), self.loop)

        def done(f):
            try:
                f.result()
                log.info("HA-Befehl %s: %s", msg.topic, payload)
            except Exception as err:  # noqa: BLE001
                log.warning("HA-Befehl %s fehlgeschlagen: %s", msg.topic, err)
        fut.add_done_callback(done)

    def _pub(self, topic, payload, retain=False):
        if self.client is None:
            return
        if not isinstance(payload, str):
            payload = json.dumps(payload, ensure_ascii=False)
        self.client.publish(topic, payload, qos=1 if retain else 0, retain=retain)

    # ------------------------------------------------------------ Entitäten
    def entities(self):
        st = self.app.state
        acts = self.app.actions
        allow_actions = self.app.opts.get("entity_actions", True)
        hidden = set(int(x) for x in self.app.settings.data.get("hidden_entities") or [])
        ents, cmds = [], {}
        main = {"identifiers": ["pvm_main"], "name": "Proxmox Manager", "manufacturer": "Podolan",
                "model": "HA-App", "sw_version": self.app.version}

        def add(comp, oid, name, dev, state=None, **cfg):
            ents.append((comp, oid, dict(name=name, device=dev, **cfg), state))

        def button(oid, name, dev, coro_fn, icon=None, **cfg):
            topic = f"{BASE}/cmd/{oid}"

            async def run(_payload, fn=coro_fn):
                await fn()
                await asyncio.sleep(2)
                await st.poll()
                self.publish()
            cmds[topic] = run
            add("button", oid, name, dev, None, command_topic=topic, payload_press="PRESS", icon=icon, **cfg)

        def switch(oid, name, dev, is_on, on_fn, off_fn, icon=None):
            topic = f"{BASE}/cmd/{oid}"

            async def run(payload):
                await (on_fn() if payload.upper() == "ON" else off_fn())
                await asyncio.sleep(2)
                await st.poll()
                self.publish()
            cmds[topic] = run
            add("switch", oid, name, dev, "ON" if is_on else "OFF", command_topic=topic, payload_on="ON",
                payload_off="OFF", state_on="ON", state_off="OFF", icon=icon)

        pct = dict(unit_of_measurement="%", state_class="measurement", suggested_display_precision=1)
        gb = dict(unit_of_measurement="GB", device_class="data_size", state_class="measurement",
                  suggested_display_precision=2)
        rate = dict(unit_of_measurement="kB/s", device_class="data_rate", state_class="measurement",
                    suggested_display_precision=1)
        dur = dict(unit_of_measurement="s", device_class="duration", state_class="measurement")

        # ---- Hauptgerät
        running = [g for g in st.guests.values() if g["status"] == "running" and not g["template"]]
        add("binary_sensor", "pvm_verbunden", "Verbunden", main, "ON" if not st.error else "OFF",
            device_class="connectivity", payload_on="ON", payload_off="OFF", entity_category="diagnostic")
        add("sensor", "pvm_vms_laufend", "VMs laufend", main, sum(1 for g in running if g["type"] == "qemu"),
            state_class="measurement", icon="mdi:monitor")
        add("sensor", "pvm_container_laufend", "Container laufend", main,
            sum(1 for g in running if g["type"] == "lxc"), state_class="measurement", icon="mdi:package-variant")
        add("sensor", "pvm_uebersicht", "Übersicht", main, len(running), icon="mdi:server",
            json_attributes_topic=f"{BASE}/attr/pvm_uebersicht", unit_of_measurement="laufend")
        stale = [g for g in st.guests.values() if not g["template"]
                 and (time.time() - (self.app.backups.last.get(g["vmid"]) or {}).get("ctime", 0)) > 7 * 86400]
        if self.app.backups.checked:
            add("sensor", "pvm_backups_veraltet", "Gäste ohne Backup (7 Tage)", main, len(stale),
                icon="mdi:backup-restore", state_class="measurement")
        if st.cluster:
            add("binary_sensor", "pvm_cluster_quorum", "Cluster-Quorum", main,
                "ON" if st.cluster["quorate"] else "OFF", payload_on="ON", payload_off="OFF",
                icon="mdi:server-network")

        # ---- Knoten
        for n in st.nodes.values():
            o = f"pvm_node_{_slug(n['name'])}"
            dev = {"identifiers": [o], "name": f"Proxmox {n['name']}", "manufacturer": "Proxmox",
                   "model": "Proxmox VE", "sw_version": (n.get("pveversion") or "").replace("pve-manager/", "")
                   or None, "via_device": "pvm_main"}
            dev = {k: v for k, v in dev.items() if v}
            online = n["status"] == "online"
            add("binary_sensor", f"{o}_online", "Online", dev, "ON" if online else "OFF",
                device_class="connectivity", payload_on="ON", payload_off="OFF")
            add("sensor", f"{o}_cpu", "CPU", dev, round(n["cpu"] * 100, 1), icon="mdi:cpu-64-bit", **pct)
            add("sensor", f"{o}_ram", "RAM", dev, round(100 * n["mem"] / n["maxmem"], 1) if n["maxmem"] else 0,
                icon="mdi:memory", **pct)
            add("sensor", f"{o}_ram_belegt", "RAM belegt", dev, round(n["mem"] / 1e9, 2), **gb)
            add("sensor", f"{o}_ram_gesamt", "RAM gesamt", dev, round(n["maxmem"] / 1e9, 2),
                entity_category="diagnostic", **gb)
            add("sensor", f"{o}_laufzeit", "Laufzeit", dev, n["uptime"], **dur)
            if n.get("loadavg"):
                add("sensor", f"{o}_last", "Last (1 min)", dev, n["loadavg"][0], state_class="measurement",
                    icon="mdi:speedometer", suggested_display_precision=2)
            if n.get("updates") is not None:
                add("sensor", f"{o}_updates", "Updates verfügbar", dev, n["updates"], state_class="measurement",
                    icon="mdi:package-up")
                add("binary_sensor", f"{o}_update", "Update verfügbar", dev, "ON" if n["updates"] else "OFF",
                    device_class="update", payload_on="ON", payload_off="OFF")
            if n.get("pveversion"):
                add("sensor", f"{o}_version", "PVE-Version", dev, n["pveversion"].split("/")[1]
                    if "/" in n["pveversion"] else n["pveversion"], entity_category="diagnostic", icon="mdi:tag")
            if n.get("kversion"):
                add("sensor", f"{o}_kernel", "Kernel", dev, n["kversion"].split(" ")[1]
                    if " " in n["kversion"] else n["kversion"], entity_category="diagnostic", icon="mdi:linux")
            hw = self.app.hostinfo.data.get(n["name"]) or {}
            if hw.get("cpu_temp") is not None:
                add("sensor", f"{o}_cpu_temp", "CPU-Temperatur", dev, hw["cpu_temp"], unit_of_measurement="°C",
                    device_class="temperature", state_class="measurement")
            for x in hw.get("disks") or []:
                ds = _slug(str(x.get("devpath", "")).replace("/dev/", ""))
                label = str(x.get("devpath", "")).replace("/dev/", "")
                if x.get("temp") is not None:
                    add("sensor", f"{o}_disk_{ds}_temp", f"Festplatte {label} Temperatur", dev, x["temp"],
                        unit_of_measurement="°C", device_class="temperature", state_class="measurement")
                if x.get("health"):
                    bad = str(x["health"]).upper() not in ("PASSED", "OK", "UNKNOWN")
                    add("binary_sensor", f"{o}_disk_{ds}_smart", f"Festplatte {label} SMART", dev,
                        "ON" if bad else "OFF", device_class="problem", payload_on="ON", payload_off="OFF")
                if x.get("wearout") not in (None, "N/A", ""):
                    try:
                        add("sensor", f"{o}_disk_{ds}_wear", f"Festplatte {label} Lebensdauer", dev,
                            int(x["wearout"]), unit_of_measurement="%", icon="mdi:harddisk", state_class="measurement")
                    except (TypeError, ValueError):
                        pass
            for z in hw.get("zfs") or []:
                add("binary_sensor", f"{o}_zfs_{_slug(z.get('name'))}", f"ZFS {z.get('name')}", dev,
                    "OFF" if str(z.get("health")).upper() == "ONLINE" else "ON", device_class="problem",
                    payload_on="ON", payload_off="OFF")
            for s in st.storages.values():
                if s["node"] != n["name"] or not s["maxdisk"]:
                    continue
                so = f"{o}_speicher_{_slug(s['storage'])}"
                add("sensor", so, f"Speicher {s['storage']} belegt", dev,
                    round(100 * s["disk"] / s["maxdisk"], 1), icon="mdi:database", **pct)
                add("sensor", f"{so}_frei", f"Speicher {s['storage']} frei", dev,
                    round((s["maxdisk"] - s["disk"]) / 1e9, 2), **gb)

        # ---- Externe Server
        for e in self.app.external.public():
            o = f"pvm_ext_{_slug(e['name'])}_{e['id']}"
            dev = {"identifiers": [f"pvm_ext_{e['id']}"], "name": f"{e['name']} (extern)", "manufacturer": "Extern",
                   "model": {"server": "Server", "pc": "PC", "nas": "NAS", "other": "Gerät"}.get(e.get("kind"), "Server"),
                   "via_device": "pvm_main"}
            add("binary_sensor", f"{o}_online", "Online", dev, "ON" if e.get("online") else "OFF",
                device_class="connectivity", payload_on="ON", payload_off="OFF")
            add("sensor", f"{o}_ip", "Adresse", dev, e["host"], icon="mdi:ip-network", entity_category="diagnostic")
            if e.get("mac") and allow_actions:
                button(f"{o}_wol", "Einschalten (Wake-on-LAN)", dev,
                       lambda sid=e["id"]: self.app.external.wake({"id": sid}), icon="mdi:power")
            if e.get("ssh_username") and (e.get("has_ssh_password") or e.get("has_ssh_key")) and allow_actions:
                button(f"{o}_aus", "Herunterfahren", dev,
                       lambda sid=e["id"]: self.app.external.shutdown({"id": sid}), icon="mdi:power-standby")

        # ---- Gäste
        for g in st.guests.values():
            if g["template"] or g["vmid"] in hidden:
                continue
            is_ha = st.is_ha(g)
            vmid = g["vmid"]
            o = f"pvm_{vmid}"
            dev = {"identifiers": [f"pvm_guest_{vmid}"], "name": g["name"],
                   "manufacturer": "Proxmox", "model": f"{'VM (QEMU)' if g['type'] == 'qemu' else 'Container (LXC)'}"
                   f" · ID {vmid}",
                   "via_device": f"pvm_node_{_slug(g['node'])}"}
            dev = {k: v for k, v in dev.items() if v}
            is_run = g["status"] == "running"
            add("binary_sensor", f"{o}_laeuft", "Läuft", dev, "ON" if is_run else "OFF", device_class="running",
                payload_on="ON", payload_off="OFF")
            status = STATUS_DE.get(g.get("qmpstatus") or g["status"], g["status"])
            if g.get("lock"):
                status += f" ({g['lock']})"
            add("sensor", f"{o}_status", "Status", dev, status, icon="mdi:list-status")
            add("sensor", f"{o}_cpu", "CPU", dev, round(g["cpu"] * 100, 1) if is_run else 0, icon="mdi:cpu-64-bit",
                **pct)
            add("sensor", f"{o}_ram", "RAM", dev,
                round(100 * g["mem"] / g["maxmem"], 1) if g["maxmem"] and is_run else 0, icon="mdi:memory", **pct)
            add("sensor", f"{o}_ram_belegt", "RAM belegt", dev, round(g["mem"] / 1e9, 2) if is_run else 0, **gb)
            add("sensor", f"{o}_ram_zugewiesen", "RAM zugewiesen", dev, round(g["maxmem"] / 1e9, 2),
                entity_category="diagnostic", **gb)
            add("sensor", f"{o}_kerne", "CPU-Kerne", dev, g["maxcpu"], entity_category="diagnostic",
                icon="mdi:cpu-64-bit")
            if g["type"] == "lxc" and g["maxdisk"]:
                add("sensor", f"{o}_disk", "Speicher belegt", dev, round(100 * g["disk"] / g["maxdisk"], 1),
                    icon="mdi:harddisk", **pct)
            add("sensor", f"{o}_disk_groesse", "Festplatte", dev, round(g["maxdisk"] / 1e9, 1),
                entity_category="diagnostic", **gb)
            r = g.get("rates") or {}
            add("sensor", f"{o}_net_in", "Netzwerk empfangen", dev, round(r.get("netin", 0) / 1000, 1),
                icon="mdi:download-network", **rate)
            add("sensor", f"{o}_net_out", "Netzwerk gesendet", dev, round(r.get("netout", 0) / 1000, 1),
                icon="mdi:upload-network", **rate)
            add("sensor", f"{o}_disk_read", "Datenträger lesen", dev, round(r.get("diskread", 0) / 1000, 1),
                icon="mdi:harddisk", **rate)
            add("sensor", f"{o}_disk_write", "Datenträger schreiben", dev, round(r.get("diskwrite", 0) / 1000, 1),
                icon="mdi:harddisk", **rate)
            add("sensor", f"{o}_laufzeit", "Laufzeit", dev, g["uptime"] if is_run else 0, **dur)
            add("sensor", f"{o}_ip", "IP-Adresse", dev, (g.get("ips") or ["–"])[0], icon="mdi:ip-network",
                json_attributes_topic=f"{BASE}/attr/{o}_ip")
            add("sensor", f"{o}_knoten", "Knoten", dev, g["node"], entity_category="diagnostic", icon="mdi:server")
            lb = (self.app.backups.last.get(vmid) or {}).get("ctime")
            if self.app.backups.checked:
                add("sensor", f"{o}_letztes_backup", "Letztes Backup", dev,
                    datetime.fromtimestamp(lb, timezone.utc).isoformat() if lb else "unknown",
                    device_class="timestamp", icon="mdi:backup-restore")
            if g["type"] == "lxc" and vmid in self.app.hostinfo.ct_updates:
                add("sensor", f"{o}_paket_updates", "Paket-Updates", dev, max(0, self.app.hostinfo.ct_updates[vmid]),
                    icon="mdi:package-up", state_class="measurement")
            if is_ha:
                add("binary_sensor", f"{o}_ha", "Home-Assistant-VM", dev, "ON", payload_on="ON", payload_off="OFF",
                    entity_category="diagnostic", icon="mdi:home-assistant")
                continue
            if not allow_actions:
                continue
            t = g["type"]
            switch(f"{o}_power", "Eingeschaltet", dev, is_run,
                   lambda v=vmid: acts.power_by_vmid(v, "start"),
                   lambda v=vmid: acts.power_by_vmid(v, "shutdown"), icon="mdi:power")
            button(f"{o}_neustart", "Neustart", dev, lambda v=vmid: acts.power_by_vmid(v, "reboot"),
                   icon="mdi:restart", device_class="restart")
            button(f"{o}_herunterfahren", "Herunterfahren", dev, lambda v=vmid: acts.power_by_vmid(v, "shutdown"),
                   icon="mdi:power-standby")
            button(f"{o}_ausschalten", "Ausschalten erzwingen", dev, lambda v=vmid: acts.power_by_vmid(v, "stop"),
                   icon="mdi:power-off", entity_category="config")
            button(f"{o}_starten", "Starten", dev, lambda v=vmid: acts.power_by_vmid(v, "start"), icon="mdi:play")
            if t == "qemu":
                button(f"{o}_reset", "Zurücksetzen (Reset)", dev, lambda v=vmid: acts.power_by_vmid(v, "reset"),
                       icon="mdi:backup-restore", entity_category="config")
        return ents, cmds

    def attributes(self):
        st = self.app.state
        out = {}
        for g in st.guests.values():
            out[f"{BASE}/attr/pvm_{g['vmid']}_ip"] = {"alle": g.get("ips") or []}
        # Alles für die Dashboard-Karte in einer Entität
        hidden = set(int(x) for x in self.app.settings.data.get("hidden_entities") or [])
        guests = []
        for g in sorted(st.guests.values(), key=lambda x: x["vmid"]):
            if g["template"] or g["vmid"] in hidden:
                continue
            rs = self.app.remote.summary(g["vmid"])
            protos = [p for p in ("rdp", "vnc", "ssh") if rs.get(p) or (g.get("ports") or {}).get(p)]
            guests.append({"id": g["vmid"], "name": g["name"], "type": g["type"], "node": g["node"],
                           "status": g["status"], "cpu": round(g["cpu"] * 100, 1),
                           "mem": round(100 * g["mem"] / g["maxmem"], 1) if g["maxmem"] else 0,
                           "mem_used": g["mem"], "mem_total": g["maxmem"], "uptime": g["uptime"],
                           "ip": (g.get("ips") or [None])[0], "ha": st.is_ha(g), "remote": protos,
                           "default": rs.get("default"), "tags": g.get("tags") or [],
                           "backup": (self.app.backups.last.get(g["vmid"]) or {}).get("ctime")})
        ext = [{"id": e["id"], "name": e["name"], "host": e["host"], "online": e.get("online"), "kind": e.get("kind"),
                "wol": bool(e.get("mac")), "remote": [p for p in ("rdp", "vnc", "ssh") if e.get(p)],
                "entity": f"pvm_ext_{_slug(e['name'])}_{e['id']}"} for e in self.app.external.public()]
        nodes = [{"name": n["name"], "status": n["status"], "cpu": round(n["cpu"] * 100, 1),
                  "mem": round(100 * n["mem"] / n["maxmem"], 1) if n["maxmem"] else 0,
                  "temp": (self.app.hostinfo.data.get(n["name"]) or {}).get("cpu_temp"),
                  "updates": n.get("updates")} for n in st.nodes.values()]
        out[f"{BASE}/attr/pvm_uebersicht"] = {"guests": guests, "external": ext, "nodes": nodes,
                                               "ingress": self.app.addon_info.get("ingress_url") or "",
                                               "slug": self.app.addon_info.get("slug") or "",
                                               "actions": bool(self.app.opts.get("entity_actions", True))}
        return out

    # ------------------------------------------------------------ Veröffentlichen
    def publish(self, discovery=False):
        if not self.connected or self.client is None:
            return
        with self.lock:
            try:
                ents, cmds = self.entities()
            except Exception:  # noqa: BLE001
                log.exception("Entitäten erzeugen")
                return
            self.commands = cmds
            topics = set()
            for comp, oid, cfg, state in ents:
                topic = f"{PREFIX}/{comp}/{oid}/config"
                topics.add(topic)
                st_topic = f"{BASE}/state/{oid}"
                if discovery or topic not in self.published:
                    full = {k: v for k, v in cfg.items() if v is not None}
                    full.update(unique_id=oid, default_entity_id=f"{comp}.{oid}", availability_topic=AVAIL,
                                has_entity_name=True)
                    if comp != "button":
                        full["state_topic"] = st_topic
                    self._pub(topic, full, retain=True)
                    self.last_state.pop(st_topic, None)
                if state is not None and self.last_state.get(st_topic) != str(state):
                    self.last_state[st_topic] = str(state)
                    self._pub(st_topic, str(state), retain=True)
            for t, attrs in self.attributes().items():
                val = json.dumps(attrs, ensure_ascii=False)
                if discovery or self.last_state.get(t) != val:
                    self.last_state[t] = val
                    self._pub(t, val, retain=True)
            removed = self.published - topics
            for old in removed:
                self._pub(old, "", retain=True)
            changed = topics != self.published
            self.published = topics
        if changed:
            with self.app.settings.lock:
                self.app.settings.data["mqtt_topics"] = sorted(topics)
                self.app.settings.save()

    def remove_all(self):
        """Alle Entitäten aus HA entfernen (z. B. beim Abschalten in der Oberfläche)."""
        with self.lock:
            for old in self.published:
                self._pub(old, "", retain=True)
            self.published = set()

    def status(self):
        return {"connected": self.connected, "error": self.error, "entities": len(self.published)}
