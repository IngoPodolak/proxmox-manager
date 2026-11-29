"""Externe Server (nicht in Proxmox): Status, Wake-on-LAN und Fernzugang per RDP/VNC/SSH.

Ein externer Server ist z. B. ein Windows-PC, ein NAS, ein Raspberry Pi oder ein anderer Server.
Der Status wird über die eingetragenen Ports geprüft (RDP/VNC/SSH bzw. ein frei wählbarer Port),
gestartet wird per Wake-on-LAN (MAC-Adresse nötig).
"""
import asyncio
import logging
import re
import secrets
import socket
import time

from . import secrets
from .pve import PveError
from .remote import DEFAULT_PORT, PROTOS, probe

log = logging.getLogger("pvm")

MAC_RE = re.compile(r"^([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$")
HOST_RE = re.compile(r"^[A-Za-z0-9.:\-\[\]]+$")


def wol(mac, broadcast="255.255.255.255", port=9):
    raw = bytes.fromhex(re.sub(r"[^0-9A-Fa-f]", "", mac))
    pkt = b"\xff" * 6 + raw * 16
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_BROADCAST, 1)
        s.sendto(pkt, (broadcast, port))
        s.sendto(pkt, (broadcast, 7))


class External:
    def __init__(self, app):
        self.app = app
        self.status = {}          # id -> {"online": bool, "ports": {...}, "checked": t, "since": t}

    def _list(self):
        return self.app.settings.data.setdefault("external", [])

    def get(self, sid):
        return next((e for e in self._list() if e["id"] == sid), None)

    def public(self):
        out = []
        for e in self._list():
            d = {k: v for k, v in e.items() if k not in self.app.remote.SECRETS}
            for k in self.app.remote.SECRETS:
                d["has_" + k] = bool(e.get(k))
                d["secret_" + k] = secrets.ref_name(e[k]) if secrets.is_ref(e.get(k)) else None
            st = self.status.get(e["id"]) or {}
            d.update(online=st.get("online"), ports=st.get("ports") or {}, since=st.get("since"),
                     remote={p: bool(e.get(p)) for p in PROTOS}, key=f"ext:{e['id']}")
            out.append(d)
        return sorted(out, key=lambda x: x["name"].lower())

    def _validate(self, e):
        e["name"] = str(e.get("name") or "").strip()
        e["host"] = str(e.get("host") or "").strip()
        if not e["name"]:
            raise PveError("Bitte einen Namen angeben", 400)
        if not e["host"] or not HOST_RE.match(e["host"]):
            raise PveError("Bitte eine gültige IP-Adresse oder einen Hostnamen angeben", 400)
        if e.get("mac") and not MAC_RE.match(e["mac"].strip()):
            raise PveError("MAC-Adresse im Format AA:BB:CC:DD:EE:FF angeben", 400)
        if e.get("mac"):
            e["mac"] = e["mac"].strip().upper().replace("-", ":")
        if not any(e.get(p) for p in PROTOS) and not e.get("check_port"):
            e["check_port"] = None
        return e

    async def add(self, body):
        cfg = body.get("cfg") or {}
        e = {"id": secrets.token_hex(4), "name": cfg.get("name"), "host": cfg.get("host"), "mac": cfg.get("mac") or "",
             "kind": cfg.get("kind") or "server", "notes": cfg.get("notes") or "", "check_port": cfg.get("check_port"),
             "broadcast": cfg.get("broadcast") or "", "os": cfg.get("os") or "", "shutdown_cmd": cfg.get("shutdown_cmd") or ""}
        self._validate(e)
        self.app.remote.merge(e, cfg, f"ext:{e['id']}", e["name"])
        with self.app.settings.lock:
            self._list().append(e)
            self.app.settings.save()
        self.app.bg(self.check_one(e))
        return {"ok": True, "id": e["id"]}

    async def update(self, sid, cfg):
        with self.app.settings.lock:
            e = self.get(sid)
            if not e:
                raise KeyError(sid)
            new = dict(e)
            for k in ("name", "host", "mac", "kind", "notes", "check_port", "broadcast", "os", "shutdown_cmd"):
                if k in cfg:
                    new[k] = cfg[k]
            self._validate(new)
            self.app.remote.merge(new, cfg, f"ext:{sid}", new["name"])
            e.clear()
            e.update(new)
            self.app.settings.save()
        self.app.bg(self.check_one(e))
        return {"ok": True}

    async def delete(self, body):
        sid = body["id"]
        with self.app.settings.lock:
            lst = self._list()
            for e in lst:
                if e["id"] == sid:
                    for k in self.app.remote.SECRETS:
                        if secrets.is_ref(e.get(k)):
                            secrets.delete_secret(secrets.ref_name(e[k]))
            lst[:] = [e for e in lst if e["id"] != sid]
            self.app.settings.save()
        self.status.pop(sid, None)
        self.app.mqtt.publish()
        return {"ok": True}

    async def wake(self, body):
        e = self.get(body["id"])
        if not e:
            raise KeyError(body["id"])
        if not e.get("mac"):
            raise PveError("Für Wake-on-LAN bitte die MAC-Adresse eintragen", 400)
        bc = (e.get("broadcast") or "").strip() or "255.255.255.255"
        await asyncio.get_running_loop().run_in_executor(None, wol, e["mac"], bc)
        log.info("Wake-on-LAN an %s (%s) gesendet", e["name"], e["mac"])
        return {"ok": True}

    async def shutdown(self, body):
        """Per SSH herunterfahren (Linux: shutdown/poweroff, Windows mit OpenSSH: shutdown /s)."""
        from . import ssh  # noqa: PLC0415
        e = self.get(body["id"])
        if not e:
            raise KeyError(body["id"])
        user = e.get("ssh_username")
        pw = secrets.resolve(e.get("ssh_password") or "")
        key = secrets.resolve(e.get("ssh_key") or "")
        if not user or not (pw or key):
            raise PveError("Zum Herunterfahren bitte SSH mit Benutzer und Passwort oder Schlüssel einrichten", 400)
        cmd = (e.get("shutdown_cmd") or "").strip() or (
            "shutdown /s /t 0" if e.get("kind") == "pc" and e.get("os") == "windows" else
            ("shutdown -h now" if user == "root" else "sudo -n shutdown -h now"))
        try:
            code, out, err = await ssh.run(e["host"], cmd, user=user, password=pw or None, key=key or None,
                                           port=e.get("ssh_port") or 22, timeout=20)
        except ssh.SshError as err2:
            if "closed" in str(err2).lower() or "EOF" in str(err2):
                code, out, err = 0, "", ""        # Verbindung bricht beim Herunterfahren oft ab
            else:
                raise PveError(str(err2), 502) from err2
        if code not in (0, -1):
            raise PveError(f"Befehl fehlgeschlagen ({code}): {(err or out).strip()[:200]}", 502)
        log.info("Herunterfahren an %s gesendet", e["name"])
        return {"ok": True}

    # ------------------------------------------------------------ Status
    async def check_one(self, e):
        ports = {}
        for p in PROTOS:
            if e.get(p):
                ports[p] = await probe(e["host"], int(e.get(f"{p}_port") or DEFAULT_PORT[p]))
        online = any(ports.values())
        if e.get("check_port"):
            online = online or await probe(e["host"], int(e["check_port"]))
        elif not ports:
            # nichts eingetragen: gängige Ports durchprobieren
            for port in (3389, 22, 5900, 80, 443, 445):
                if await probe(e["host"], port, 0.7):
                    online = True
                    break
        old = self.status.get(e["id"]) or {}
        self.status[e["id"]] = {"online": online, "ports": ports, "checked": time.time(),
                                "since": old.get("since") if old.get("online") == online else time.time()}

    async def loop(self):
        while True:
            try:
                await asyncio.gather(*(self.check_one(e) for e in list(self._list())))
            except Exception:  # noqa: BLE001
                log.exception("Status externer Server")
            await asyncio.sleep(30)
