"""Fernzugang zu VMs/Containern per RDP und VNC – direkt zum Gastsystem, im Browser.

Technik: Apache Guacamole. Der Dienst guacd (läuft in dieser App) baut die RDP-/VNC-Verbindung
zum Gast auf, die Weboberfläche (guacamole-common-js) spricht über einen Websocket dieser App mit
guacd. Zugangsdaten werden nur in dieser App gespeichert (wenn gewünscht) und nie in die
Adresszeile geschrieben.
"""
import asyncio
import codecs
import logging
import secrets
import time

import aiohttp
from aiohttp import web

from . import secrets
from .pve import PveError

log = logging.getLogger("pvm")

GUACD = ("127.0.0.1", 48222)   # eigener Port, damit ein evtl. vorhandenes Guacamole-Add-on nicht stört
SESSION_TTL = 120
DEFAULT_PORT = {"rdp": 3389, "vnc": 5900, "ssh": 22}
PROTOS = ("rdp", "vnc", "ssh")
LAYOUTS = {"de": "de-de-qwertz", "de-ch": "de-ch-qwertz", "en": "en-us-qwerty", "en-gb": "en-gb-qwerty",
           "fr": "fr-fr-azerty", "it": "it-it-qwerty", "es": "es-es-qwerty"}


def instr(*elements):
    """Guacamole-Anweisung bauen (Längen in Unicode-Zeichen)."""
    return ",".join(f"{len(str(e))}.{e}" for e in elements) + ";"


def split_complete(buf):
    """Gibt (vollständige Anweisungen, Rest) zurück."""
    pos = 0
    last = 0
    n = len(buf)
    while pos < n:
        dot = buf.find(".", pos)
        if dot < 0:
            break
        try:
            length = int(buf[pos:dot])
        except ValueError:
            raise ValueError("Ungültige Daten von guacd") from None
        end = dot + 1 + length
        if end >= n:
            break
        term = buf[end]
        pos = end + 1
        if term == ";":
            last = pos
        elif term != ",":
            raise ValueError("Ungültige Daten von guacd")
    return buf[:last], buf[last:]


def parse_one(buf):
    """Erste vollständige Anweisung als Liste von Elementen, oder None."""
    out = []
    pos = 0
    while True:
        dot = buf.find(".", pos)
        if dot < 0:
            return None, buf
        length = int(buf[pos:dot])
        end = dot + 1 + length
        if end >= len(buf):
            return None, buf
        out.append(buf[dot + 1:end])
        pos = end + 1
        if buf[end] == ";":
            return out, buf[pos:]


class Remote:
    def __init__(self, app):
        self.app = app
        self.sessions = {}
        self.active = 0

    # ------------------------------------------------------------ Einstellungen je Gast
    def _all(self):
        return self.app.settings.data.setdefault("remote", {})

    @staticmethod
    def key(ref):
        """Schlüssel für Einstellungen: VM-ID oder „ext:<id>“ für externe Server."""
        s = str(ref)
        return s if s.startswith("ext:") else str(int(s))

    def cfg(self, ref):
        k = self.key(ref)
        if k.startswith("ext:"):
            return dict(self.app.external.get(k[4:]) or {})
        return dict(self._all().get(k) or {})

    def public_cfg(self, vmid):
        c = self.cfg(vmid)
        out = {k: v for k, v in c.items() if k not in self.SECRETS}
        for k in self.SECRETS:
            out["has_" + k] = bool(c.get(k))
            out["secret_" + k] = secrets.ref_name(c[k]) if secrets.is_ref(c.get(k)) else None
        return out

    def secret(self, c, k):
        """Zugangsdaten lesen – aus der secrets.yaml, falls dort abgelegt."""
        return secrets.resolve(c.get(k) or "")

    def secret_name(self, ref, k, label=""):
        field = {"password": "rdp_password"}.get(k, k)
        base = str(ref).replace("ext:", "ext_")
        return f"pvm_{secrets.slug(base + ('_' + label if label else ''))}_{field}"

    def summary(self, vmid):
        c = self.cfg(vmid)
        return {p: bool(c.get(p)) for p in PROTOS} | {"default": c.get("default")}

    async def get(self, q):
        ref = self.key(q.get("ref") or q["vmid"])
        out = self.public_cfg(ref)
        if ref.startswith("ext:"):
            e = self.app.external.get(ref[4:])
            if not e:
                raise KeyError(ref)
            out["ips"] = [e["host"]]
            out["ports"] = e.get("ports") or {}
        else:
            g = self.app.state.find_vmid(int(ref))
            out["ips"] = g.get("ips") or []
            out["ports"] = g.get("ports") or {}
        return out

    FIELDS = ("rdp", "vnc", "ssh", "default", "host", "rdp_port", "vnc_port", "ssh_port", "username", "domain",
              "security", "layout", "ignore_cert", "vnc_username", "ssh_username", "audio", "wallpaper")
    SECRETS = ("password", "vnc_password", "ssh_password", "ssh_key")

    def merge(self, cur, new, ref=None, label=""):
        for k in self.FIELDS:
            if k in new:
                cur[k] = new[k]
        for k in self.SECRETS:
            if new.get(f"clear_{k}"):
                old = cur.pop(k, None)
                if secrets.is_ref(old):
                    secrets.delete_secret(secrets.ref_name(old))
            if new.get(k):
                cur[k] = self.store_secret(new[k], ref, k, label)
        return cur

    def store_secret(self, value, ref, k, label=""):
        """Passwort in die secrets.yaml schreiben und nur den Verweis zurückgeben."""
        value = str(value)
        if secrets.is_ref(value):
            return value.strip()                  # eigener Verweis auf vorhandenen Eintrag
        if ref is None or not secrets.available():
            log.warning("secrets.yaml nicht erreichbar – Zugangsdaten werden in der App gespeichert")
            return value
        try:
            return secrets.set_secret(self.secret_name(ref, k, label), value)
        except Exception as err:  # noqa: BLE001
            log.warning("secrets.yaml konnte nicht geschrieben werden (%s) – Speicherung in der App", err)
            return value

    def migrate(self):
        """Bisher in der App gespeicherte Passwörter in die secrets.yaml verschieben."""
        if not secrets.available():
            return
        changed = 0
        with self.app.settings.lock:
            for ref, c in list(self._all().items()):
                label = ""
                try:
                    label = self.app.state.find_vmid(int(ref))["name"]
                except Exception:  # noqa: BLE001
                    pass
                for k in self.SECRETS:
                    if c.get(k) and not secrets.is_ref(c[k]):
                        c[k] = self.store_secret(c[k], ref, k, label)
                        changed += 1
            for e in self.app.settings.data.get("external") or []:
                for k in self.SECRETS:
                    if e.get(k) and not secrets.is_ref(e[k]):
                        e[k] = self.store_secret(e[k], f"ext:{e['id']}", k, e.get("name", ""))
                        changed += 1
            if changed:
                self.app.settings.save()
                log.info("%d Zugangsdaten in die secrets.yaml verschoben", changed)

    async def save(self, body):
        ref = self.key(body.get("ref") or body["vmid"])
        new = body.get("cfg") or {}
        if ref.startswith("ext:"):
            return await self.app.external.update(ref[4:], new)
        self.app.state.find_vmid(int(ref))
        label = self.app.state.find_vmid(int(ref))["name"]
        with self.app.settings.lock:
            self._all()[ref] = self.merge(self._all().get(ref) or {}, new, ref, label)
            self.app.settings.save()
        return {"ok": True}

    # ------------------------------------------------------------ Sitzung öffnen
    async def open(self, body):
        self.sessions = {k: v for k, v in self.sessions.items() if time.time() - v["created"] < SESSION_TTL}
        ref = self.key(body.get("ref") or body["vmid"])
        if ref.startswith("ext:"):
            e = self.app.external.get(ref[4:])
            if not e:
                raise KeyError(ref)
            name, ips = e["name"], [e["host"]]
        else:
            g = self.app.state.find_vmid(int(ref))
            name, ips = g["name"], g.get("ips") or []
        proto = body.get("proto") or "rdp"
        if proto not in PROTOS:
            raise PveError("Unbekanntes Protokoll", 400)
        c = self.cfg(ref)
        host = (c.get("host") or "").strip() or (ips or [None])[0]
        if not host:
            raise PveError("Keine IP-Adresse bekannt – bitte unter „Fernzugang“ die Adresse eintragen "
                           "(oder den QEMU-Gast-Agent im Gast installieren).", 400)
        port = int(c.get(f"{proto}_port") or DEFAULT_PORT[proto])
        w = max(320, min(int(body.get("width") or 1280), 7680))
        h = max(240, min(int(body.get("height") or 800), 4320))
        dpi = max(72, min(int(body.get("dpi") or 96), 300))
        if proto == "rdp":
            params = {
                "hostname": host, "port": str(port),
                "username": body.get("username") or c.get("username") or "",
                "password": body.get("password") or self.secret(c, "password"),
                "domain": body.get("domain") if body.get("domain") is not None else (c.get("domain") or ""),
                "security": c.get("security") or "any",
                "ignore-cert": "true" if c.get("ignore_cert", True) else "false",
                "server-layout": LAYOUTS.get(c.get("layout") or "de", "de-de-qwertz"),
                "resize-method": "display-update",
                "enable-wallpaper": "true" if c.get("wallpaper") else "false",
                "enable-font-smoothing": "true",
                "enable-theming": "true",
                "disable-audio": "false" if c.get("audio", True) else "true",
                "timezone": "Europe/Berlin",
                "client-name": "HomeAssistant",
            }
        elif proto == "ssh":
            params = {
                "hostname": host, "port": str(port),
                "username": body.get("username") or c.get("ssh_username") or "",
                "password": body.get("password") or self.secret(c, "ssh_password"),
                "private-key": self.secret(c, "ssh_key"),
                "font-size": "12", "color-scheme": "gray-black", "terminal-type": "xterm-256color",
                "scrollback": "2000", "timezone": "Europe/Berlin",
            }
        else:
            params = {
                "hostname": host, "port": str(port),
                "username": c.get("vnc_username") or "",
                "password": body.get("password") or self.secret(c, "vnc_password"),
                "autoretry": "3",
                "color-depth": "24",
            }
        if body.get("save") and body.get("password"):
            if proto == "rdp":
                new = {"username": body.get("username"), "password": body["password"],
                       "domain": body.get("domain") or "", "rdp": True}
            elif proto == "ssh":
                new = {"ssh_username": body.get("username"), "ssh_password": body["password"], "ssh": True}
            else:
                new = {"vnc_password": body["password"], "vnc": True}
            await self.save({"ref": ref, "cfg": new})
        sid = secrets.token_urlsafe(18)
        self.sessions[sid] = {"proto": proto, "params": params, "size": (w, h, dpi), "created": time.time(),
                              "title": f"{name} ({proto.upper()})"}
        log.info("Fernzugang %s zu %s (%s:%s)", proto.upper(), name, host, port)
        return {"id": sid, "host": host, "port": port}

    # ------------------------------------------------------------ Websocket-Tunnel
    async def ws(self, request):
        sess = self.sessions.pop(request.query.get("id", ""), None)
        client = web.WebSocketResponse(protocols=("guacamole",), max_msg_size=0, heartbeat=30)
        await client.prepare(request)
        if not sess:
            await client.close(code=1008, message=b"Sitzung abgelaufen")
            return client
        try:
            reader, writer = await asyncio.wait_for(asyncio.open_connection(*GUACD), 5)
        except Exception as err:  # noqa: BLE001
            log.warning("guacd nicht erreichbar: %s", err)
            await client.send_str(instr("error", "Der Fernzugangsdienst (guacd) läuft nicht", "519"))
            await client.close()
            return client
        dec = codecs.getincrementaldecoder("utf-8")(errors="replace")
        buf = ""

        async def read_instruction():
            nonlocal buf
            while True:
                ins, rest = parse_one(buf)
                if ins is not None:
                    buf = rest
                    return ins
                data = await asyncio.wait_for(reader.read(65536), 15)
                if not data:
                    raise ConnectionError("guacd hat die Verbindung beendet")
                buf += dec.decode(data)

        self.active += 1
        try:
            # Handshake mit guacd
            writer.write(instr("select", sess["proto"]).encode())
            await writer.drain()
            args = await read_instruction()
            if args[0] != "args":
                raise ConnectionError(f"Unerwartete Antwort von guacd: {args[0]}")
            names = args[1:]
            w, h, dpi = sess["size"]
            writer.write((instr("size", w, h, dpi)
                          + instr("audio", "audio/L8", "audio/L16")
                          + instr("video")
                          + instr("image", "image/png", "image/jpeg", "image/webp")
                          + instr("timezone", "Europe/Berlin")).encode())
            values = []
            for n in names:
                if n.startswith("VERSION_"):
                    values.append(n)                  # gleiche Protokollversion bestätigen
                else:
                    values.append(sess["params"].get(n, ""))
            writer.write(instr("connect", *values).encode())
            await writer.drain()
            ready = await read_instruction()
            if ready[0] == "error":
                raise ConnectionError(ready[1] if len(ready) > 1 else "Verbindung abgelehnt")
            if ready[0] != "ready":
                raise ConnectionError(f"Unerwartete Antwort von guacd: {ready[0]}")
            await client.send_str(instr("", ready[1] if len(ready) > 1 else "pvm"))   # Tunnel-UUID
            if buf:
                done, buf = split_complete(buf)
                if done:
                    await client.send_str(done)

            async def guacd_to_client():
                nonlocal buf
                while True:
                    data = await reader.read(65536)
                    if not data:
                        break
                    buf += dec.decode(data)
                    done, buf = split_complete(buf)
                    if done:
                        await client.send_str(done)

            async def client_to_guacd():
                async for msg in client:
                    if msg.type != aiohttp.WSMsgType.TEXT:
                        break
                    data = msg.data
                    if data.startswith("0.,"):
                        # interne Tunnel-Nachricht (Ping) – direkt beantworten, nicht an guacd
                        if data.startswith("0.,4.ping,"):
                            await client.send_str(data)
                        continue
                    writer.write(data.encode())
                    await writer.drain()

            tasks = [asyncio.ensure_future(guacd_to_client()), asyncio.ensure_future(client_to_guacd())]
            done_t, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for t in pending:
                t.cancel()
        except (ConnectionError, asyncio.TimeoutError, ValueError, OSError) as err:
            log.info("Fernzugang beendet: %s", err)
            if not client.closed:
                try:
                    await client.send_str(instr("error", str(err), "512"))
                except Exception:  # noqa: BLE001
                    pass
        finally:
            self.active -= 1
            try:
                writer.write(instr("disconnect").encode())
                writer.close()
            except Exception:  # noqa: BLE001
                pass
            if not client.closed:
                await client.close()
        return client


async def probe(host, port, timeout=1.0):
    """Ist ein TCP-Port erreichbar? (für die automatische RDP-/VNC-Erkennung)"""
    try:
        _, w = await asyncio.wait_for(asyncio.open_connection(host, port), timeout)
        w.close()
        return True
    except Exception:  # noqa: BLE001
        return False
