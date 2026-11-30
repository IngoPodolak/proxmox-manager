"""Proxmox Manager – Einstiegspunkt: Hintergrund-Abfrage, HA-Entitäten und Weboberfläche (Ingress)."""
import asyncio
import json
import logging
import os
import re
import signal
import sys

from aiohttp import web

from . import config
from .actions import Actions
from .console import Consoles
from .mqtt import MqttBridge
from .pve import Pve, PveError
from .remote import Remote
from .external import External
from .backups import Backups
from .hostinfo import HostInfo
from .idle import Idle
from .notify import Notifier
from . import ssh
from .scripts import Scripts
from .state import State
from .setup import Setup

VERSION = "0.7.0"
WEB_DIR = os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "web"))
INGRESS_IP = "172.30.32.2"

log = logging.getLogger("pvm")


class RecentLog(logging.Handler):
    """Letzte Warnungen/Fehler für die Diagnose (ohne Zugangsdaten)."""

    def __init__(self):
        super().__init__(logging.WARNING)
        self.items = []

    def emit(self, record):
        try:
            self.items.append(f"{record.levelname} {self.format(record)}"[:400])
            del self.items[:-40]
        except Exception:  # noqa: BLE001
            pass


RECENT = RecentLog()


def _mask(text, opts):
    """IP-Adressen und Zugangsdaten aus Diagnosetexten entfernen."""
    text = str(text)
    for k in ("password", "token_secret", "token_id", "username"):
        v = str(opts.get(k) or "")
        if len(v) >= 3:
            text = text.replace(v, f"<{k}>")
    return re.sub(r"\b(\d{1,3}\.\d{1,3}\.\d{1,3})\.\d{1,3}\b", r"\1.x", text)


class App:
    def __init__(self):
        self.opts = config.load_options()
        logging.basicConfig(level=getattr(logging, str(self.opts["log_level"]).upper(), logging.INFO),
                            format="%(asctime)s %(levelname)s %(message)s", stream=sys.stdout)
        logging.getLogger("aiohttp.access").setLevel(logging.WARNING)
        logging.getLogger("paramiko").setLevel(logging.WARNING)
        logging.getLogger().addHandler(RECENT)
        self.version = VERSION
        self.settings = config.Settings()
        self.pve = Pve(self.opts)
        self.pve.settings = self.settings
        self.state = State(self)
        self.actions = Actions(self)
        self.consoles = Consoles(self)
        self.remote = Remote(self)
        self.external = External(self)
        self.hostinfo = HostInfo(self)
        self.backups = Backups(self)
        self.idle = Idle(self)
        self.notifier = Notifier(self)
        self.state.listeners.append(lambda: self.bg(self.after_poll()))
        self.scripts = Scripts(self)
        self.mqtt = MqttBridge(self)
        self.setup = Setup(self)
        self.state.listeners.append(self.mqtt.publish)
        self._bg = set()
        self.addon_info = config.ADDON_INFO

    _after_busy = False

    async def after_poll(self):
        """Nach jeder Abfrage: Meldungen und Leerlauf-Abschaltung prüfen."""
        if self._after_busy:
            return
        self._after_busy = True
        try:
            await self.notifier.check()
            await self.idle.check()
        except Exception:  # noqa: BLE001
            log.exception("Prüfung nach Abfrage")
        finally:
            self._after_busy = False

    def raw_opts_secret(self):
        """Steht das Passwort in der Konfiguration als !secret (oder gar nicht)?
        Der Supervisor löst !secret in options.json bereits auf – daher die Rohwerte aus seinen App-Infos."""
        raw = config.ADDON_INFO.get("options")
        if not isinstance(raw, dict):
            try:
                with open(config.OPTIONS_FILE, encoding="utf-8") as fh:
                    raw = json.load(fh)
            except Exception:  # noqa: BLE001
                return True
        from . import secrets  # noqa: PLC0415
        vals = [raw.get("password"), raw.get("token_secret")]
        return all(not v or secrets.is_ref(v) for v in vals)

    def idle_recent(self, vmid):
        import time  # noqa: PLC0415
        return time.time() - self.idle.recent.get(int(vmid), 0) < 900

    def bg(self, coro):
        t = asyncio.ensure_future(coro)
        self._bg.add(t)
        t.add_done_callback(self._bg.discard)

    def kick(self, delay=1.5):
        """Nach einer Aktion den Zustand schnell auffrischen (Oberfläche + HA-Entitäten)."""
        async def run():
            for d in (delay, 4):
                await asyncio.sleep(d)
                try:
                    await self.state.poll()
                    self.mqtt.publish()
                except Exception as err:  # noqa: BLE001
                    log.debug("Auffrischen: %s", err)
        self.bg(run())

    def diagnostics(self):
        import platform  # noqa: PLC0415
        snap = self.state.snapshot()
        gs = snap.get("guests") or []
        lines = [
            f"Proxmox Manager {VERSION} ({platform.machine()}, Python {platform.python_version()})",
            f"Proxmox VE: {snap.get('version') or '?'} · Knoten: {len(snap.get('nodes') or [])}"
            f" · Cluster: {'ja' if snap.get('cluster') else 'nein'}",
            f"Anmeldung: {'API-Token' if self.pve.token else 'Benutzer/Passwort'}"
            f" ({'Root' if str(self.pve.user or '').startswith('root@pam') else 'anderer Benutzer'})"
            f" · Passwort per !secret: {'ja' if self.raw_opts_secret() else 'nein'}",
            f"Zertifikat: {'angepinnt' if self.pve.pin else 'gemerkt'}{' · WARNUNG geändert' if self.pve.cert_warning else ''}",
            f"Gäste: {sum(1 for g in gs if g.get('type') == 'qemu')} VMs, {sum(1 for g in gs if g.get('type') == 'lxc')} Container"
            f" · HA-VM erkannt: {'ja' if any(g.get('is_ha') for g in gs) else 'nein'}",
            f"Externe Server: {len(self.external.public())}",
            f"MQTT: {'verbunden' if self.mqtt.status().get('connected') else 'nicht verbunden'}"
            f" · Entitäten: {self.mqtt.status().get('entities', 0)}",
            f"SSH zum Host: {'möglich' if not self.pve.token and str(self.pve.user or '').startswith('root@pam') else 'nicht möglich'}",
            f"Sprache: {self.opts.get('language')} · Abfrage alle {self.opts.get('poll_seconds')} s",
            f"Letzter Fehler: {snap.get('error') or '–'}",
            "",
            "Letzte Warnungen:",
        ] + (RECENT.items[-20:] or ["–"])
        return _mask("\n".join(lines), self.opts)

    # ------------------------------------------------------------ API
    async def api_get(self, path, q):
        a = self.actions
        if path == "overview":
            snap = self.state.snapshot()
            snap.update(mqtt=self.mqtt.status(), scripts=self.scripts.status(), app_version=VERSION,
                        consoles=self.consoles.active, hidden_entities=self.settings.data.get("hidden_entities"),
                        entity_actions=self.opts.get("entity_actions", True), external=self.external.public(),
                        remote_sessions=self.remote.active, cert_warning=self.pve.cert_warning,
                        cert_fingerprints={h: Pve.fmt_fp(f) for h, f in self.pve.fingerprints.items()},
                        cert_pinned=bool(self.pve.pin), ct_updates=self.hostinfo.ct_updates,
                        last_backup={k: v["ctime"] for k, v in self.backups.last.items()},
                        idle={k: v for k, v in (self.settings.data.get("idle") or {}).items() if v.get("enabled")},
                        language=self.opts.get("language", "auto"),
                        password_plain=not self.raw_opts_secret(),
                        hw={n: {"cpu_temp": d.get("cpu_temp")} for n, d in (self.hostinfo.data or {}).items()})
            return snap
        if path == "setup/info":
            return self.setup.info()
        if path == "diagnostics":
            return {"text": self.diagnostics()}
        routes = {
            "guest": a.detail, "guest/rrd": a.rrd, "guest/backups": a.backups,
            "node/rrd": a.node_rrd, "node/info": a.node_info, "node/isos": a.isos, "node/hardware": a.hardware,
            "node/templates": a.templates, "storage/content": a.storage_content, "nextid": a.nextid,
            "tasks": a.tasks, "task": a.task_log, "remote": self.remote.get,
            "backups/jobs": self.backups.jobs,
        }
        if path in routes:
            return await routes[path](q)
        if path == "node/updates":
            n = self.state.nodes.get(q["node"]) or {}
            return {"updates": n.get("updates"), "list": n.get("update_list") or []}
        if path == "hardware":
            return self.hostinfo.snapshot()
        if path == "backups/overview":
            return self.backups.overview()
        if path == "idle":
            return self.idle.status(int(q["vmid"]))
        if path == "notifications":
            return {"history": self.notifier.history}
        if path == "scripts":
            self.bg(self.scripts.ensure())
            return {"status": self.scripts.status(), "items": self.scripts.list()}
        raise KeyError(path)

    async def api_post(self, path, body):
        a = self.actions
        routes = {
            "power": a.power, "config": a.set_config, "resize": a.resize, "move_disk": a.move_disk,
            "unlink_disk": a.unlink_disk, "snapshot": a.snapshot, "backup": a.backup, "restore": a.restore,
            "volume/delete": a.delete_volume, "clone": a.clone, "migrate": a.migrate, "delete": a.delete_guest,
            "template": a.template, "create/vm": a.create_vm, "create/ct": a.create_ct,
            "template/download": a.download_template, "download_url": a.download_url, "node/power": a.node_power,
            "node/refresh_updates": a.refresh_updates,
        }
        if path in routes:
            res = await routes[path](body)
            self.kick()
            return res
        if path == "console":
            return await self.consoles.open(body)
        more = {"backups/job/save": self.backups.save_job, "backups/job/delete": self.backups.delete_job,
                "backups/job/run": self.backups.run_job, "backups/pbs": self.backups.add_pbs,
                "idle/save": self.idle.save, "external/shutdown": self.external.shutdown}
        if path in more:
            res = await more[path](body)
            self.kick()
            return res
        if path == "backups/rescan":
            await self.backups.scan()
            return {"ok": True}
        if path == "hardware/refresh":
            await self.hostinfo.poll(force=True)
            self.mqtt.publish()
            return {"ok": True}
        if path == "hardware/ct_check":
            self.bg(self.hostinfo.check_ct_updates())
            return {"ok": True}
        if path == "hardware/forget_hostkey":
            ssh.forget(self.hostinfo.node_host(body["node"]))
            return {"ok": True}
        if path == "settings/store_proxmox_secret":
            # Proxmox-Passwort/Token in die secrets.yaml schreiben; danach in der Konfiguration
            # "!secret pvm_proxmox_password" bzw. "!secret pvm_proxmox_token" eintragen
            from . import secrets  # noqa: PLC0415
            out = {}
            if self.opts.get("password"):
                out["password"] = secrets.set_secret("pvm_proxmox_password", self.opts["password"])
            if self.opts.get("token_secret"):
                out["token_secret"] = secrets.set_secret("pvm_proxmox_token", self.opts["token_secret"])
            log.info("Proxmox-Zugangsdaten in die secrets.yaml geschrieben: %s", ", ".join(out.values()) or "–")
            return {"ok": True, "refs": out}
        if path == "setup/test":
            return await self.setup.test(body)
        if path == "setup/save":
            return await self.setup.save(body)
        if path == "notifications/test":
            await self.notifier.send("test", "Testmeldung", "Benachrichtigungen vom Proxmox Manager funktionieren.")
            return {"ok": True}
        ext = {"external/add": self.external.add, "external/delete": self.external.delete,
               "external/wake": self.external.wake}
        if path in ext:
            res = await ext[path](body)
            self.mqtt.publish()
            return res
        if path == "external/update":
            res = await self.external.update(body["id"], body.get("cfg") or {})
            self.mqtt.publish()
            return res
        if path == "remote/open":
            return await self.remote.open(body)
        if path == "remote/save":
            res = await self.remote.save(body)
            self.state._ips_time = 0          # Ports bald neu prüfen
            return res
        if path == "settings/accept_cert":
            await self.pve.check_certs()
            self.pve.accept_certs()
            return {"ok": True}
        if path == "scripts/refresh":
            self.bg(self.scripts.ensure(force=True))
            return {"ok": True}
        if path == "settings/entities":
            vmid = int(body["vmid"])
            with self.settings.lock:
                hidden = set(self.settings.data.get("hidden_entities") or [])
                if body.get("enabled"):
                    hidden.discard(vmid)
                else:
                    hidden.add(vmid)
                self.settings.data["hidden_entities"] = sorted(hidden)
                self.settings.save()
            self.mqtt.publish()
            return {"ok": True}
        raise KeyError(path)


NAME_OK = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$")


def check_names(d):
    """Knoten-/Speichernamen und Typ prüfen, bevor sie in Proxmox-Adressen landen."""
    for k in ("node", "storage", "target"):
        v = d.get(k)
        if v not in (None, "") and not NAME_OK.match(str(v)):
            raise ValueError(f"Ungültiger Wert für {k}")
    if d.get("type") not in (None, "", "qemu", "lxc"):
        raise ValueError("Ungültiger Typ")


def build_web(app):
    @web.middleware
    async def guard(request, handler):
        if not config.DEV and request.remote not in (INGRESS_IP, "127.0.0.1"):
            raise web.HTTPForbidden(text="Nur über Home Assistant (Ingress) erreichbar")
        # Schutz vor Cross-Site-Anfragen: ändernde Anfragen nur mit eigener Kopfzeile, die fremde Seiten
        # ohne CORS-Freigabe nicht setzen können
        if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("X-PVM") != "1":
            raise web.HTTPForbidden(text="Anfrage ohne gültige Kennung abgelehnt")
        if request.method == "OPTIONS":
            raise web.HTTPForbidden()
        # Websockets (Konsole/Fernzugang) brauchen eine einmalige Sitzungs-ID, die es nur über eine
        # geschützte POST-Anfrage gibt – dadurch sind auch sie gegen fremde Seiten abgesichert.
        return await handler(request)

    def jresp(data, status=200):
        return web.json_response(data, status=status, dumps=lambda o: json.dumps(o, ensure_ascii=False, default=str),
                                 headers={"Cache-Control": "no-store"})

    async def call(fn, *args):
        what = (args[0] if args and isinstance(args[0], str) else getattr(fn, "__name__", ""))
        try:
            for a in args:
                if isinstance(a, dict):
                    check_names(a)
            return jresp(await fn(*args))
        except PveError as e:
            log.warning("Aktion %s abgelehnt: %s", what, e)
            return jresp({"error": str(e)}, e.status)
        except KeyError as e:
            log.warning("Aktion %s: nicht gefunden: %s", what, e)
            return jresp({"error": f"Nicht gefunden: {e}"}, 404)
        except (ValueError, TypeError) as e:
            log.warning("Aktion %s: ungültige Eingabe: %s", what, e)
            return jresp({"error": str(e)}, 400)
        except Exception as e:  # noqa: BLE001
            log.exception("API-Fehler")
            return jresp({"error": str(e)}, 500)

    async def api_get(request):
        return await call(app.api_get, request.match_info["path"], dict(request.query))

    async def api_post(request):
        try:
            body = await request.json() if request.can_read_body else {}
        except json.JSONDecodeError:
            return jresp({"error": "Ungültiges JSON"}, 400)
        return await call(app.api_post, request.match_info["path"], body or {})

    async def upload(request):
        q = request.query
        size = request.content_length or int(q.get("size") or 0)
        name = q.get("filename", "")
        if not size or not re.match(r"^[\w.+-]+$", name):
            return jresp({"error": "Datei oder Dateiname fehlt"}, 400)

        async def stream():
            async for chunk in request.content.iter_chunked(1 << 20):
                yield chunk
        try:
            check_names(dict(q))
        except ValueError as e:
            return jresp({"error": str(e)}, 400)
        if q.get("content", "iso") not in ("iso", "vztmpl", "import"):
            return jresp({"error": "Ungültiger Inhaltstyp"}, 400)
        return await call(app.pve.upload, q["node"], q["storage"], q.get("content", "iso"), name, stream(), size)

    async def console_ws(request):
        return await app.consoles.ws(request)

    async def static(request):
        name = request.match_info.get("name") or "index.html"
        full = os.path.realpath(os.path.join(WEB_DIR, name))
        if not full.startswith(WEB_DIR + os.sep) or not os.path.isfile(full):
            raise web.HTTPNotFound()
        if name.endswith(".html"):
            with open(full, "rb") as fh:
                body = fh.read()
            # Versionsnummer an eigene Skripte/Styles hängen, damit nach Updates neu geladen wird
            body = re.sub(rb'(src|href)="((?!vendor/)[\w./-]+\.(?:js|css))"',
                          lambda m: m.group(1) + b'="' + m.group(2) + b"?v=" + VERSION.encode() + b'"', body)
            return web.Response(body=body, content_type="text/html", charset="utf-8",
                                headers={"Cache-Control": "no-cache"})
        resp = web.FileResponse(full, headers={"Cache-Control": "public, max-age=86400"})
        if full.endswith(".js"):
            resp.content_type = "text/javascript"
        return resp

    w = web.Application(middlewares=[guard], client_max_size=1024 ** 2 * 8)
    w.router.add_get("/api/{path:.+}", api_get)
    w.router.add_post("/api/{path:.+}", api_post)
    w.router.add_put("/upload", upload)
    w.router.add_get("/ws/console", console_ws)
    w.router.add_get("/ws/remote", app.remote.ws)
    w.router.add_get("/", static)
    w.router.add_get("/{name:.+}", static)
    return w


def ingress_port():
    """Port für die Weboberfläche: vom Supervisor zugewiesen (ingress_port: 0), sonst 8097."""
    import urllib.request  # noqa: PLC0415
    token = os.environ.get("SUPERVISOR_TOKEN")
    if token:
        try:
            req = urllib.request.Request("http://supervisor/addons/self/info",
                                         headers={"Authorization": f"Bearer {token}"})
            with urllib.request.urlopen(req, timeout=10) as resp:
                config.ADDON_INFO.update(json.loads(resp.read()).get("data") or {})
        except Exception as err:  # noqa: BLE001
            log.warning("App-Infos nicht ermittelbar: %s", err)
    if os.environ.get("PVM_PORT"):
        return int(os.environ["PVM_PORT"])
    return int(config.ADDON_INFO.get("ingress_port") or 8097)


def install_card():
    """Dashboard-Karte nach /homeassistant/www/proxmox-manager/ kopieren (erreichbar als /local/…)."""
    import shutil  # noqa: PLC0415
    src = os.path.join(os.path.dirname(WEB_DIR), "card", "proxmox-manager-card.js")
    dst_dir = config.ROOT + "/homeassistant/www/proxmox-manager"
    try:
        if not os.path.isdir(config.ROOT + "/homeassistant"):
            return
        os.makedirs(dst_dir, exist_ok=True)
        dst = os.path.join(dst_dir, "proxmox-manager-card.js")
        if not os.path.exists(dst) or open(src, "rb").read() != open(dst, "rb").read():
            shutil.copyfile(src, dst)
            log.info("Dashboard-Karte bereitgestellt: /local/proxmox-manager/proxmox-manager-card.js")
    except OSError as err:
        log.warning("Dashboard-Karte konnte nicht kopiert werden: %s", err)


async def main_async():
    app = App()
    loop = asyncio.get_running_loop()
    await app.pve.start()
    try:
        await app.pve.check_certs()
    except Exception as err:  # noqa: BLE001
        log.debug("Zertifikatsprüfung: %s", err)
    app.mqtt.start(loop)
    install_card()
    if not app.pve.configured:
        log.warning("Proxmox ist noch nicht eingerichtet – bitte in der App-Konfiguration Host und Zugangsdaten "
                    "eintragen und die App neu starten.")
    try:
        await app.state.poll()
    except Exception as err:  # noqa: BLE001
        log.debug("Erste Abfrage: %s", err)
    await loop.run_in_executor(None, app.remote.migrate)
    poller = asyncio.ensure_future(app.state.loop())
    ext_loop = asyncio.ensure_future(app.external.loop())
    hw_loop = asyncio.ensure_future(app.hostinfo.loop())
    bk_loop = asyncio.ensure_future(app.backups.loop())
    app.bg(app.scripts.ensure())
    runner = web.AppRunner(build_web(app), access_log=None)
    await runner.setup()
    port = ingress_port()
    site = web.TCPSite(runner, "0.0.0.0", port)
    await site.start()
    log.info("Proxmox Manager %s – Weboberfläche auf Port %s bereit", VERSION, port)
    try:
        with open("/tmp/pvm_ready", "w", encoding="utf-8") as fh:   # für die Docker-Statusprüfung
            fh.write(str(port))
    except OSError:
        pass
    stop = asyncio.Event()
    for sig in (signal.SIGTERM, signal.SIGINT):
        try:
            loop.add_signal_handler(sig, stop.set)
        except NotImplementedError:
            pass
    await stop.wait()
    log.info("Beende …")
    try:
        os.remove("/tmp/pvm_ready")
    except OSError:
        pass
    poller.cancel()
    ext_loop.cancel()
    hw_loop.cancel()
    bk_loop.cancel()
    app.mqtt.shutdown()
    await runner.cleanup()
    await app.pve.close()


def main():
    asyncio.run(main_async())


if __name__ == "__main__":
    main()
