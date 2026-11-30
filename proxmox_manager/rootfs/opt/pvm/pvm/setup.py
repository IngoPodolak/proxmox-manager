"""Einrichtungsassistent: Verbindung zu Proxmox testen und die Zugangsdaten sicher speichern.

Ablauf: Zugangsdaten testen (Zertifikat-Fingerabdruck anzeigen) -> Passwort bzw. Token in die
secrets.yaml schreiben -> App-Optionen über den Supervisor mit „!secret …“ setzen -> App neu starten.
"""
import asyncio
import logging
import os
import time

import aiohttp

from . import secrets
from .pve import Pve, PveError

log = logging.getLogger("pvm")

SECRET_PASSWORD = "pvm_proxmox_password"
SECRET_TOKEN = "pvm_proxmox_token"


def _clean(body):
    host = str(body.get("host") or "").strip()
    for pre in ("https://", "http://"):
        if host.lower().startswith(pre):
            host = host[len(pre):]
    host = host.split("/")[0]
    port = 8006
    if host.count(":") == 1:               # host:port (kein IPv6)
        host, p = host.split(":")
        port = int(p or 8006)
    port = int(body.get("port") or port)
    method = "token" if body.get("auth_method") == "token" else "password"
    return {
        "host": host, "port": port, "auth_method": method,
        "username": str(body.get("username") or "root@pam").strip(),
        "password": str(body.get("password") or ""),
        "token_id": str(body.get("token_id") or "").strip(),
        "token_secret": str(body.get("token_secret") or "").strip(),
        "extra_hosts": [h.strip() for h in (body.get("extra_hosts") or []) if str(h).strip()],
    }


async def _supervisor(method, path, json_body=None):
    token = os.environ.get("SUPERVISOR_TOKEN")
    if not token:
        raise PveError("Nur als Home-Assistant-App möglich (kein Supervisor erreichbar).", 400)
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=30)) as s:
        async with s.request(method, "http://supervisor" + path, json=json_body,
                             headers={"Authorization": f"Bearer {token}"}) as r:
            data = await r.json(content_type=None)
            if r.status >= 400 or (data or {}).get("result") == "error":
                raise PveError((data or {}).get("message") or f"Supervisor: HTTP {r.status}", 400)
            return (data or {}).get("data") or {}


class Setup:
    def __init__(self, app):
        self.app = app
        self.job = {"state": "idle"}

    def info(self):
        o = self.app.opts
        return {
            "configured": self.app.pve.configured,
            "host": o.get("host") or "", "port": o.get("port") or 8006, "auth_method": o.get("auth_method"),
            "username": o.get("username") or "root@pam", "token_id": o.get("token_id") or "",
            "extra_hosts": o.get("extra_hosts") or [],
            "has_password": bool(o.get("password")), "has_token": bool(o.get("token_secret")),
            "supervisor": bool(os.environ.get("SUPERVISOR_TOKEN")),
            "secrets_available": secrets.available(),
            "job": self.job,
        }

    def _fill_known(self, opts):
        """Leere Passwort-/Token-Felder bedeuten: das bisher gespeicherte behalten."""
        if not opts["password"] and opts["auth_method"] == "password":
            opts["password"] = self.app.opts.get("password") or ""
        if not opts["token_secret"] and opts["auth_method"] == "token":
            opts["token_secret"] = self.app.opts.get("token_secret") or ""
        return opts

    async def test(self, body):
        opts = self._fill_known(_clean(body))
        if not opts["host"]:
            raise PveError("Bitte die Adresse des Proxmox-Servers angeben.", 400)
        pve = Pve(dict(opts, verify_ssl=False))
        out = {"ok": False, "host": opts["host"], "port": opts["port"], "warnings": []}
        try:
            out["fingerprint"] = Pve.fmt_fp(await pve.fingerprint(opts["host"]))
        except (OSError, asyncio.TimeoutError) as err:
            raise PveError(f"{opts['host']}:{opts['port']} ist nicht erreichbar ({err}). Adresse und Port prüfen – "
                           "die Proxmox-Weboberfläche läuft normalerweise auf Port 8006.", 502) from err
        known = (self.app.settings.data.get("cert_fingerprints") or {}).get(opts["host"])
        if known:
            out["fingerprint_known"] = Pve.fmt_fp(known) == out["fingerprint"]
        await pve.start()
        try:
            if not pve.configured:
                raise PveError("Bitte Benutzer und Passwort bzw. Token-ID und Token-Geheimnis angeben.", 400)
            ver = await pve.request("GET", "/version")
            nodes = await pve.request("GET", "/nodes")
            try:
                perms = await pve.request("GET", "/access/permissions", params={"path": "/"})
            except PveError:
                perms = {}
            root = (perms or {}).get("/") or {}
            out.update(ok=True, version=(ver or {}).get("version"), user=pve.user,
                       nodes=[{"name": n.get("node"), "status": n.get("status")} for n in nodes or []])
            if not root.get("VM.PowerMgmt") and not root.get("Sys.Audit"):
                out["warnings"].append("Der Benutzer hat kaum Rechte – VMs lassen sich damit nicht steuern. "
                                       "Empfohlen: root@pam oder ein Benutzer mit der Rolle Administrator.")
            if opts["auth_method"] == "token":
                out["warnings"].append("Mit einem API-Token gehen Host-Shell, Community Scripts, Temperaturen und "
                                       "Container-Updates nicht – dafür ist die Anmeldung mit Benutzer/Passwort nötig.")
            elif not (pve.user or "").startswith("root@pam"):
                out["warnings"].append("Host-Shell, Community Scripts und Temperaturen brauchen root@pam.")
        finally:
            await pve.close()
        return out

    async def save(self, body):
        if self.job.get("state") == "running":
            raise PveError("Die Einrichtung läuft bereits.", 409)
        res = await self.test(body)          # nur gültige Zugangsdaten speichern
        opts = self._fill_known(_clean(body))
        self.job = {"state": "running", "step": "secrets", "started": time.time()}
        self.app.bg(self._save(opts, res, bool(body.get("pin"))))
        return {"ok": True, "test": res}

    async def _save(self, opts, res, pin):
        try:
            new = {"host": opts["host"], "port": opts["port"], "auth_method": opts["auth_method"],
                   "extra_hosts": opts["extra_hosts"]}
            if opts["auth_method"] == "password":
                ref = secrets.set_secret(SECRET_PASSWORD, opts["password"]) if secrets.available() else opts["password"]
                new.update(username=opts["username"], password=ref)
            else:
                ref = secrets.set_secret(SECRET_TOKEN, opts["token_secret"]) if secrets.available() else opts["token_secret"]
                new.update(token_id=opts["token_id"], token_secret=ref)
            fp = res.get("fingerprint", "").replace(":", "").lower()
            if fp:
                with self.app.settings.lock:
                    self.app.settings.data.setdefault("cert_fingerprints", {})[opts["host"]] = fp
                    self.app.settings.save()
            if pin and fp:
                new["ssl_fingerprint"] = res["fingerprint"]
            self.job.update(step="options")
            info = await _supervisor("GET", "/addons/self/info")
            merged = dict(info.get("options") or {})
            merged.update(new)
            # Der Supervisor liest die secrets.yaml nur alle paar Sekunden neu ein – bis dahin kennt er
            # den neuen Eintrag nicht („Unknown secret“). Deshalb geduldig wiederholen.
            deadline = time.time() + 150
            while True:
                try:
                    await _supervisor("POST", "/addons/self/options", {"options": merged})
                    break
                except PveError as err:
                    if "secret" not in str(err).lower() or time.time() > deadline:
                        raise
                    self.job.update(step="wait_secret")
                    await asyncio.sleep(10)
            log.info("Einrichtung gespeichert (%s, %s) – App startet neu", opts["host"], opts["auth_method"])
            self.job.update(state="done", step="restart")
            await asyncio.sleep(1.5)
            await _supervisor("POST", "/addons/self/restart")
        except Exception as err:  # noqa: BLE001
            log.warning("Einrichtung fehlgeschlagen: %s", err)
            self.job = {"state": "error", "error": str(err)}
