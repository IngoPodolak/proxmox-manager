"""Konsole (noVNC), Terminal (xterm.js) und Host-Shell – als Websocket-Weiterleitung zu Proxmox.

Ablauf: Die Oberfläche fordert über die API eine Sitzung an (vncproxy/termproxy bei Proxmox),
bekommt eine Sitzungs-ID und öffnet damit einen Websocket zu dieser App. Die App verbindet sich
mit Proxmox und reicht die Daten in beide Richtungen durch. So funktioniert die Konsole auch über
HA-Ingress und von unterwegs, ohne dass Proxmox selbst von außen erreichbar sein muss.
"""
import asyncio
import logging
import secrets
import time

import aiohttp
from aiohttp import web

from .pve import PveError

log = logging.getLogger("pvm")

SESSION_TTL = 60


class Consoles:
    def __init__(self, app):
        self.app = app
        self.pve = app.pve
        self.sessions = {}
        self.active = 0

    def _cleanup(self):
        now = time.time()
        for k in [k for k, s in self.sessions.items() if now - s["created"] > SESSION_TTL]:
            self.sessions.pop(k, None)

    async def open(self, body):
        """body: kind=vnc|term, node, optional type+vmid (Gast), optional script (Community Script)."""
        self._cleanup()
        kind = body.get("kind", "vnc")
        script_cmd = None
        if body.get("vmid"):
            g = self.app.state.guest(body["type"], body["vmid"])
            node = g["node"]
            base = f"/nodes/{node}/{g['type']}/{g['vmid']}"
            title = f"{g['name']} ({g['vmid']})"
            if g["status"] != "running":
                raise PveError("Die Konsole ist nur bei laufender VM bzw. laufendem Container verfügbar", 409)
            if kind == "term" and g["type"] == "qemu":
                kind = "term"            # serielle Konsole (nur wenn die VM serial0 hat)
        else:
            node = body["node"]
            if node not in self.app.state.nodes:
                raise KeyError(node)
            base = f"/nodes/{node}"
            title = f"Shell {node}"
            kind = "term"
            if self.pve.token:
                raise PveError("Die Host-Shell (und damit die Community Scripts) braucht die Anmeldung mit "
                               "Benutzer und Passwort (root@pam) – mit API-Token erlaubt Proxmox keine Shell.", 400)
            if body.get("script"):
                script_cmd = self.app.scripts.command(body["script"])
                title = f"Skript {body['script']} auf {node}"
            elif body.get("command") == "update":
                script_cmd = "apt-get update && apt-get dist-upgrade"
                title = f"Updates auf {node}"
            elif body.get("command") == "ct_upgrade":
                vmid = int(body["ct"])
                g = self.app.state.guest("lxc", vmid)
                script_cmd = (f"pct exec {vmid} -- sh -c 'if command -v apt-get >/dev/null; then apt-get update && "
                              f"apt-get -y dist-upgrade; elif command -v apk >/dev/null; then apk update && apk upgrade; "
                              f"elif command -v dnf >/dev/null; then dnf -y upgrade; fi'")
                title = f"Paket-Updates {g['name']} ({vmid})"
            elif body.get("command") == "ct_app_update":
                vmid = int(body["ct"])
                g = self.app.state.guest("lxc", vmid)
                # „update“ ist der Update-Befehl der Community Scripts im Container (interaktiv)
                script_cmd = f"pct exec {vmid} -- bash -c 'command -v update >/dev/null && update || echo Kein Update-Befehl gefunden'"
                title = f"App-Update {g['name']} ({vmid})"
            elif body.get("command") == "install_sensors":
                script_cmd = "apt-get update && apt-get install -y lm-sensors && sensors-detect --auto && sensors"
                title = f"lm-sensors auf {node}"
        if kind == "vnc":
            data = await self.pve.post(f"{base}/vncproxy", {"websocket": 1})
        else:
            data = await self.pve.post(f"{base}/termproxy", {})
        sid = secrets.token_urlsafe(18)
        self.sessions[sid] = {
            "kind": kind, "path": f"{base}/vncwebsocket", "port": data["port"], "ticket": data["ticket"],
            "user": data.get("user") or self.pve.user, "created": time.time(), "cmd": script_cmd, "title": title,
        }
        out = {"id": sid, "kind": kind, "title": title}
        if kind == "vnc":
            out["password"] = data["ticket"]
        return out

    async def ws(self, request):
        sid = request.query.get("id", "")
        sess = self.sessions.pop(sid, None)
        if not sess:
            raise web.HTTPNotFound(text="Sitzung abgelaufen – bitte Konsole neu öffnen")
        client = web.WebSocketResponse(protocols=("binary",), max_msg_size=0, heartbeat=30)
        await client.prepare(request)
        try:
            upstream = await self.pve.ws_connect(sess["path"], sess["port"], sess["ticket"])
        except Exception as err:  # noqa: BLE001
            log.warning("Konsole: Verbindung zu Proxmox fehlgeschlagen: %s", err)
            await client.close(code=1011, message=b"Proxmox-Verbindung fehlgeschlagen")
            return client
        self.active += 1
        try:
            if sess["kind"] == "term":
                await upstream.send_str(f"{sess['user']}:{sess['ticket']}\n")
                first = await asyncio.wait_for(upstream.receive(), 15)
                data = first.data if first.type in (aiohttp.WSMsgType.TEXT, aiohttp.WSMsgType.BINARY) else b""
                if isinstance(data, str):
                    data = data.encode()
                if not data.startswith(b"OK"):
                    await client.close(code=1011, message=b"Anmeldung am Terminal fehlgeschlagen")
                    return client
                if len(data) > 2:
                    await client.send_bytes(data[2:])
                if sess.get("cmd"):
                    async def later(cmd=sess["cmd"]):
                        await asyncio.sleep(1.5)
                        line = cmd + "\n"
                        await upstream.send_str(f"0:{len(line.encode())}:{line}")
                    asyncio.ensure_future(later())

            async def up_to_client():
                async for msg in upstream:
                    if msg.type == aiohttp.WSMsgType.BINARY:
                        await client.send_bytes(msg.data)
                    elif msg.type == aiohttp.WSMsgType.TEXT:
                        await client.send_str(msg.data)
                    else:
                        break

            async def client_to_up():
                async for msg in client:
                    if msg.type == aiohttp.WSMsgType.BINARY:
                        await upstream.send_bytes(msg.data)
                    elif msg.type == aiohttp.WSMsgType.TEXT:
                        await upstream.send_str(msg.data)
                    else:
                        break

            tasks = [asyncio.ensure_future(up_to_client()), asyncio.ensure_future(client_to_up())]
            done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for t in pending:
                t.cancel()
        except (asyncio.TimeoutError, ConnectionResetError, aiohttp.ClientError) as err:
            log.info("Konsole beendet: %s", err)
        finally:
            self.active -= 1
            await upstream.close()
            if not client.closed:
                await client.close()
        return client
