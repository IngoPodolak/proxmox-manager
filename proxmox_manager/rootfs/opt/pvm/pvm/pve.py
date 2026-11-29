"""Zugriff auf die Proxmox-VE-API (Einzelserver oder Cluster).

Anmeldung wahlweise mit Benutzer/Passwort (Ticket, nötig für die Host-Shell und damit für die
Community Scripts) oder mit API-Token. Bei mehreren Hosts (Cluster) wird automatisch auf den
nächsten erreichbaren Host gewechselt.
"""
import asyncio
import hashlib
import logging
import ssl
import time
from urllib.parse import quote

import aiohttp
from yarl import URL

log = logging.getLogger("pvm")

TICKET_LIFETIME = 90 * 60      # Proxmox-Tickets gelten 2 h, wir erneuern nach 90 min


class PveError(Exception):
    def __init__(self, msg, status=500):
        super().__init__(msg)
        self.status = status


def _form(data):
    """Werte für die Proxmox-API aufbereiten (bool -> 0/1, None weglassen)."""
    out = {}
    for k, v in (data or {}).items():
        if v is None:
            continue
        if isinstance(v, bool):
            v = 1 if v else 0
        out[k] = str(v)
    return out


class Pve:
    def __init__(self, opts):
        self.opts = opts
        self.hosts = [h for h in [opts.get("host", "").strip()] + list(opts.get("extra_hosts") or []) if h]
        self.port = int(opts.get("port") or 8006)
        self.host_idx = 0
        self.session = None
        self.ticket = None
        self.csrf = None
        self.ticket_time = 0
        self.user = None
        self.token = opts.get("auth_method") == "token"
        self.login_lock = asyncio.Lock()
        self.last_error = None
        self.settings = None            # wird von der App gesetzt (gemerkte Zertifikate)
        self.cert_warning = None
        self.fingerprints = {}          # host -> aktueller Fingerabdruck
        pin = "".join(c for c in str(opts.get("ssl_fingerprint") or "") if c in "0123456789abcdefABCDEF")
        self.pin = pin.lower() if len(pin) == 64 else None
        if opts.get("verify_ssl"):
            self.ssl = ssl.create_default_context()
        elif self.pin:
            self.ssl = aiohttp.Fingerprint(bytes.fromhex(self.pin))   # nur genau dieses Zertifikat
        else:
            self.ssl = False

    @property
    def configured(self):
        if not self.hosts:
            return False
        if self.token:
            return bool(self.opts.get("token_id") and self.opts.get("token_secret"))
        return bool(self.opts.get("username") and self.opts.get("password"))

    @property
    def host(self):
        return self.hosts[self.host_idx % len(self.hosts)]

    def base(self, host=None, scheme="https"):
        h = host or self.host
        if ":" in h and not h.startswith("["):
            h = f"[{h}]"           # IPv6
        return f"{scheme}://{h}:{self.port}/api2/json"

    async def start(self):
        self.session = aiohttp.ClientSession(
            connector=aiohttp.TCPConnector(ssl=self.ssl, limit=20),
            timeout=aiohttp.ClientTimeout(total=60, sock_connect=8))

    async def close(self):
        if self.session:
            await self.session.close()

    # ------------------------------------------------------------ Zertifikat
    @staticmethod
    def fmt_fp(hexstr):
        return ":".join(hexstr[i:i + 2] for i in range(0, len(hexstr), 2)).upper()

    async def fingerprint(self, host):
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        _, w = await asyncio.wait_for(asyncio.open_connection(host, self.port, ssl=ctx), 8)
        try:
            der = w.get_extra_info("ssl_object").getpeercert(binary_form=True)
        finally:
            w.close()
        return hashlib.sha256(der).hexdigest()

    async def check_certs(self):
        """Merkt sich beim ersten Kontakt den Zertifikat-Fingerabdruck jedes Hosts und warnt, wenn er sich
        ändert (möglicher Angreifer im Netz – oder ein neues Zertifikat nach einem Proxmox-Update)."""
        if self.opts.get("verify_ssl") or self.settings is None:
            return
        known = self.settings.data.setdefault("cert_fingerprints", {})
        warn = []
        for h in self.hosts:
            try:
                fp = await self.fingerprint(h)
            except Exception as err:  # noqa: BLE001
                log.debug("Zertifikat von %s nicht lesbar: %s", h, err)
                continue
            self.fingerprints[h] = fp
            if self.pin:
                continue
            if h not in known:
                known[h] = fp
                self.settings.save()
                log.info("Zertifikat von Proxmox %s gemerkt – Fingerabdruck (SHA-256): %s", h, self.fmt_fp(fp))
            elif known[h] != fp:
                warn.append(h)
                log.warning("ACHTUNG: Das Zertifikat von Proxmox %s hat sich geändert! Gemerkt: %s – jetzt: %s",
                            h, self.fmt_fp(known[h]), self.fmt_fp(fp))
        self.cert_warning = warn or None

    def accept_certs(self):
        if self.settings is None:
            return
        with self.settings.lock:
            self.settings.data.setdefault("cert_fingerprints", {}).update(self.fingerprints)
            self.settings.save()
        self.cert_warning = None
        log.info("Neue Proxmox-Zertifikate bestätigt")

    # ------------------------------------------------------------ Anmeldung
    def _auth_headers(self, write=False):
        if self.token:
            return {"Authorization": f"PVEAPIToken={self.opts['token_id']}={self.opts['token_secret']}"}
        h = {"Cookie": f"PVEAuthCookie={self.ticket}"}
        if write and self.csrf:
            h["CSRFPreventionToken"] = self.csrf
        return h

    async def _login(self, force=False):
        if self.token:
            self.user = self.opts["token_id"].split("!")[0]
            return
        async with self.login_lock:
            if not force and self.ticket and time.time() - self.ticket_time < TICKET_LIFETIME:
                return
            if self.cert_warning:
                raise PveError("Das Zertifikat von Proxmox hat sich geändert – zur Sicherheit wird das Passwort "
                               "nicht gesendet. Bitte in der App unter „Home Assistant“ prüfen und bestätigen.", 495)
            last = None
            for i in range(len(self.hosts)):
                idx = (self.host_idx + i) % len(self.hosts)
                url = self.base(self.hosts[idx]) + "/access/ticket"
                try:
                    async with self.session.post(url, data={"username": self.opts["username"],
                                                            "password": self.opts["password"]}) as r:
                        if r.status == 401:
                            raise PveError("Anmeldung an Proxmox abgelehnt – Benutzername/Passwort prüfen "
                                           "(Format z. B. root@pam). Zwei-Faktor-Anmeldung wird nicht unterstützt.", 401)
                        if r.status >= 400:
                            raise PveError(f"Anmeldung fehlgeschlagen: HTTP {r.status}", r.status)
                        data = (await r.json()).get("data") or {}
                        if data.get("NeedTFA") or "ticket" not in data:
                            raise PveError("Für diesen Benutzer ist Zwei-Faktor-Anmeldung aktiv – bitte einen "
                                           "Benutzer ohne 2FA oder ein API-Token verwenden.", 401)
                        self.ticket = data["ticket"]
                        self.csrf = data.get("CSRFPreventionToken")
                        self.user = data.get("username") or self.opts["username"]
                        self.ticket_time = time.time()
                        self.host_idx = idx
                        log.info("Bei Proxmox %s als %s angemeldet", self.hosts[idx], self.user)
                        return
                except PveError:
                    raise
                except (aiohttp.ClientError, asyncio.TimeoutError, OSError) as err:
                    last = err
                    continue
            raise PveError(f"Proxmox nicht erreichbar ({', '.join(self.hosts)}): {last}", 502)

    # ------------------------------------------------------------ Anfragen
    async def request(self, method, path, params=None, data=None, timeout=None, _retry=True):
        if not self.configured:
            raise PveError("Proxmox ist noch nicht eingerichtet – bitte in der App-Konfiguration "
                           "Host und Zugangsdaten eintragen.", 400)
        if self.cert_warning:
            raise PveError("Das Zertifikat von Proxmox hat sich geändert – Verbindung gesperrt, bis die Änderung "
                           "in der App unter „Home Assistant“ bestätigt wurde.", 495)
        await self._login()
        write = method != "GET"
        last = None
        for i in range(len(self.hosts)):
            idx = (self.host_idx + i) % len(self.hosts)
            url = self.base(self.hosts[idx]) + path
            kw = {"headers": self._auth_headers(write)}
            if params:
                kw["params"] = _form(params)
            if data is not None:
                kw["data"] = _form(data)
            if timeout:
                kw["timeout"] = aiohttp.ClientTimeout(total=timeout)
            try:
                async with self.session.request(method, url, **kw) as r:
                    if r.status == 401 and _retry and not self.token:
                        await self._login(force=True)
                        return await self.request(method, path, params, data, timeout, _retry=False)
                    try:
                        body = await r.json(content_type=None)
                    except Exception:  # noqa: BLE001
                        body = {}
                    if r.status >= 400:
                        msg = r.reason or f"HTTP {r.status}"
                        errs = (body or {}).get("errors")
                        if errs:
                            msg += ": " + "; ".join(f"{k}: {v}" for k, v in errs.items())
                        elif (body or {}).get("message"):
                            msg += ": " + str(body["message"]).strip()
                        raise PveError(msg, r.status if r.status < 500 else 502)
                    self.host_idx = idx
                    self.last_error = None
                    return (body or {}).get("data")
            except PveError:
                raise
            except (aiohttp.ClientError, asyncio.TimeoutError, OSError) as err:
                last = err              # nächsten Host versuchen (Tickets gelten clusterweit)
                continue
        self.last_error = str(last)
        raise PveError(f"Proxmox nicht erreichbar: {last}", 502)

    async def get(self, path, **params):
        return await self.request("GET", path, params=params)

    async def post(self, path, data=None, timeout=None):
        return await self.request("POST", path, data=data or {}, timeout=timeout)

    async def put(self, path, data=None):
        return await self.request("PUT", path, data=data or {})

    async def delete(self, path, **params):
        return await self.request("DELETE", path, params=params)

    async def wait_task(self, node, upid, timeout=600):
        """Auf einen Proxmox-Task warten, Fehler als PveError melden."""
        if not upid or not isinstance(upid, str) or not upid.startswith("UPID:"):
            return {"status": "stopped", "exitstatus": "OK"}
        end = time.time() + timeout
        while time.time() < end:
            st = await self.get(f"/nodes/{node}/tasks/{quote(upid, safe='')}/status")
            if st and st.get("status") == "stopped":
                if st.get("exitstatus") not in ("OK", None) and not str(st.get("exitstatus")).startswith("WARNINGS"):
                    raise PveError(f"Aufgabe fehlgeschlagen: {st.get('exitstatus')}", 400)
                return st
            await asyncio.sleep(1)
        raise PveError("Zeitüberschreitung beim Warten auf Proxmox", 504)

    # ------------------------------------------------------------ Websocket (Konsole/Shell)
    async def ws_connect(self, path, port, vncticket):
        await self._login()
        url = (self.base(scheme="wss") + path + f"?port={quote(str(port))}&vncticket={quote(vncticket, safe='')}")
        return await self.session.ws_connect(URL(url, encoded=True), protocols=("binary",),
                                             headers=self._auth_headers(), heartbeat=30, max_msg_size=0)

    async def upload(self, node, storage, content, filename, stream, size):
        """ISO/Vorlage hochladen: der Datenstrom wird ohne Zwischenspeicher an Proxmox weitergereicht."""
        await self._login()
        boundary = "----pvm" + str(int(time.time() * 1000))
        head = (f'--{boundary}\r\nContent-Disposition: form-data; name="content"\r\n\r\n{content}\r\n'
                f'--{boundary}\r\nContent-Disposition: form-data; name="filename"; filename="{filename}"\r\n'
                f'Content-Type: application/octet-stream\r\n\r\n').encode()
        tail = f"\r\n--{boundary}--\r\n".encode()

        async def gen():
            yield head
            async for chunk in stream:
                yield chunk
            yield tail

        headers = self._auth_headers(write=True)
        headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
        headers["Content-Length"] = str(len(head) + size + len(tail))
        url = self.base() + f"/nodes/{node}/storage/{storage}/upload"
        async with self.session.post(url, data=gen(), headers=headers,
                                     timeout=aiohttp.ClientTimeout(total=None, sock_read=600)) as r:
            body = await r.json(content_type=None) if r.content_type == "application/json" else {}
            if r.status >= 400:
                raise PveError(f"Hochladen fehlgeschlagen: {r.reason}", 502)
            return (body or {}).get("data")
