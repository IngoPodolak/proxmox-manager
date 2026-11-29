"""Alle Aktionen auf Proxmox: Ein/Aus, Anlegen, Hardware, Snapshots, Backups, Klonen, Speicher.

Die eigene Home-Assistant-VM ist geschützt: Ein-/Ausschalten, Neustart und Snapshot-Rücksprung
nur mit doppelter Bestätigung (Name der VM + Bestätigungshaken), Löschen ist gesperrt.
"""
import logging
import re
from urllib.parse import quote

from .pve import PveError

log = logging.getLogger("pvm")

POWER = {
    "qemu": {"start", "shutdown", "reboot", "stop", "reset", "suspend", "resume"},
    "lxc": {"start", "shutdown", "reboot", "stop", "suspend", "resume"},
}
NAME_RE = re.compile(r"^[A-Za-z0-9]([A-Za-z0-9.-]{0,61}[A-Za-z0-9])?$")
SNAP_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_-]{1,39}$")
DEVICE_KEY = re.compile(r"^(scsi|sata|ide|virtio|net|usb|hostpci|serial|unused|mp|efidisk|tpmstate|rng|audio)\d*$")


class Actions:
    def __init__(self, app):
        self.app = app
        self.pve = app.pve
        self.state = app.state

    # ------------------------------------------------------------ Hilfen
    def _g(self, body):
        g = self.state.guest(body["type"], body["vmid"])
        return g, f"/nodes/{g['node']}/{g['type']}/{g['vmid']}"

    def _guard(self, g, body, what):
        """Schutz der eigenen HA-VM: verlangt doppelte Bestätigung."""
        if not self.state.is_ha(g):
            return
        if body.get("confirm_ha") is True and str(body.get("confirm_name", "")).strip().lower() == g["name"].lower():
            log.warning("Geschützte HA-VM %s: %s (bestätigt)", g["vmid"], what)
            return
        raise PveError(f"„{g['name']}“ ist die VM, in der dieses Home Assistant läuft. "
                       f"{what} muss doppelt bestätigt werden.", 409)

    async def _task(self, node, upid, wait=False, timeout=600):
        if wait:
            await self.pve.wait_task(node, upid, timeout)
        return {"ok": True, "upid": upid if isinstance(upid, str) else None, "node": node}

    # ------------------------------------------------------------ Ein/Aus
    async def power(self, body):
        g, base = self._g(body)
        action = body["action"]
        if action not in POWER[g["type"]]:
            raise PveError(f"Aktion {action} ist hier nicht möglich", 400)
        if action != "start" and action != "resume":
            self._guard(g, body, {"shutdown": "Herunterfahren", "reboot": "Neustarten", "stop": "Ausschalten",
                                  "reset": "Zurücksetzen", "suspend": "Pausieren"}.get(action, action))
        data = {}
        if action == "shutdown" and body.get("force_after"):
            data = {"forceStop": 1, "timeout": int(body.get("force_after"))}
        if action == "suspend" and g["type"] == "qemu" and body.get("todisk"):
            data = {"todisk": 1}
        log.info("%s: %s (%s %s)", {"start": "Starten", "shutdown": "Herunterfahren", "reboot": "Neustart",
                                    "stop": "Ausschalten", "reset": "Zurücksetzen", "suspend": "Pausieren",
                                    "resume": "Fortsetzen"}.get(action, action), g["name"], g["type"], g["vmid"])
        upid = await self.pve.post(f"{base}/status/{action}", data)
        return await self._task(g["node"], upid)

    async def power_by_vmid(self, vmid, action):
        """Für HA-Entitäten (MQTT): eigene HA-VM ist hier generell ausgenommen."""
        g = self.state.find_vmid(vmid)
        if self.state.is_ha(g) and action not in ("start",):
            raise PveError("Die HA-VM kann nicht über Entitäten geschaltet werden", 409)
        return await self.power({"type": g["type"], "vmid": g["vmid"], "action": action})

    # ------------------------------------------------------------ Lesen
    async def detail(self, q):
        g, base = self._g(q)
        cfg = await self.pve.get(f"{base}/config") or {}
        pending = []
        try:
            for p in await self.pve.get(f"{base}/pending") or []:
                if "pending" in p or p.get("delete"):
                    pending.append(p)
        except PveError:
            pass
        status = {}
        try:
            status = await self.pve.get(f"{base}/status/current") or {}
        except PveError:
            pass
        snaps = []
        try:
            snaps = [s for s in (await self.pve.get(f"{base}/snapshot") or []) if s.get("name") != "current"]
        except PveError:
            pass
        out = dict(g)
        out.update(config=cfg, pending=pending, current=status, snapshots=snaps, is_ha=self.state.is_ha(g))
        return out

    async def rrd(self, q):
        g, base = self._g(q)
        tf = q.get("timeframe", "hour")
        if tf not in ("hour", "day", "week", "month", "year"):
            tf = "hour"
        return await self.pve.get(f"{base}/rrddata", timeframe=tf, cf="AVERAGE") or []

    async def node_rrd(self, q):
        tf = q.get("timeframe", "hour")
        return await self.pve.get(f"/nodes/{q['node']}/rrddata", timeframe=tf, cf="AVERAGE") or []

    async def nextid(self, _q=None):
        return {"vmid": int(await self.pve.get("/cluster/nextid"))}

    async def node_info(self, q):
        """Alles, was der Anlege-Assistent und der Hardware-Editor für einen Knoten brauchen."""
        node = q["node"]
        out = {"node": node}
        try:
            out["storages"] = await self.pve.get(f"/nodes/{node}/storage", enabled=1) or []
        except PveError:
            out["storages"] = []
        try:
            out["bridges"] = [n for n in (await self.pve.get(f"/nodes/{node}/network") or [])
                              if n.get("type") in ("bridge", "OVSBridge")]
        except PveError:
            out["bridges"] = []
        return out

    async def storage_content(self, q):
        params = {}
        if q.get("content"):
            params["content"] = q["content"]
        items = await self.pve.get(f"/nodes/{q['node']}/storage/{q['storage']}/content", **params) or []
        return sorted(items, key=lambda x: x.get("volid", ""))

    async def isos(self, q):
        """Alle ISO-Dateien aller Speicher eines Knotens."""
        node = q["node"]
        out = []
        for s in await self.pve.get(f"/nodes/{node}/storage", enabled=1, content=q.get("content", "iso")) or []:
            try:
                for it in await self.pve.get(f"/nodes/{node}/storage/{s['storage']}/content",
                                             content=q.get("content", "iso")) or []:
                    it["storage"] = s["storage"]
                    out.append(it)
            except PveError:
                continue
        return sorted(out, key=lambda x: x.get("volid", "").lower())

    async def hardware(self, q):
        node = q["node"]
        out = {"usb": [], "pci": []}
        try:
            out["usb"] = await self.pve.get(f"/nodes/{node}/hardware/usb") or []
        except PveError:
            pass
        try:
            out["pci"] = await self.pve.get(f"/nodes/{node}/hardware/pci") or []
        except PveError as err:
            out["pci_error"] = str(err)
        return out

    async def templates(self, q):
        """Herunterladbare LXC-Vorlagen (Proxmox-Liste)."""
        return await self.pve.get(f"/nodes/{q['node']}/aplinfo") or []

    async def tasks(self, q):
        lst = await self.pve.get("/cluster/tasks") or []
        return lst[:int(q.get("limit", 100))]

    async def task_log(self, q):
        upid = q["upid"]
        node = q.get("node") or upid.split(":")[1]
        st = await self.pve.get(f"/nodes/{node}/tasks/{quote(upid, safe='')}/status") or {}
        lines = await self.pve.get(f"/nodes/{node}/tasks/{quote(upid, safe='')}/log", limit=500) or []
        return {"status": st, "log": [ln.get("t", "") for ln in lines]}

    async def backups(self, q):
        g, _ = self._g(q)
        out = []
        for s in await self.pve.get(f"/nodes/{g['node']}/storage", enabled=1, content="backup") or []:
            try:
                for it in await self.pve.get(f"/nodes/{g['node']}/storage/{s['storage']}/content",
                                             content="backup", vmid=g["vmid"]) or []:
                    it["storage"] = s["storage"]
                    out.append(it)
            except PveError:
                continue
        return sorted(out, key=lambda x: x.get("ctime", 0), reverse=True)

    # ------------------------------------------------------------ Ändern
    async def set_config(self, body):
        """Hardware/Optionen ändern. body.set = {key: value}, body.delete = [keys]."""
        g, base = self._g(body)
        sets = {k: v for k, v in (body.get("set") or {}).items() if v is not None and v != ""}
        dels = [k for k in (body.get("delete") or []) if k]
        for k in list(sets) + dels:
            if not re.match(r"^[a-z][a-z0-9_-]*$", k):
                raise PveError(f"Ungültiger Schlüssel {k}", 400)
        if "name" in sets and not NAME_RE.match(str(sets["name"])):
            raise PveError("Name darf nur Buchstaben, Ziffern, Punkt und Bindestrich enthalten", 400)
        if "hostname" in sets and not NAME_RE.match(str(sets["hostname"])):
            raise PveError("Hostname darf nur Buchstaben, Ziffern, Punkt und Bindestrich enthalten", 400)
        if self.state.is_ha(g) and any(DEVICE_KEY.match(k) for k in dels):
            self._guard(g, body, "Das Entfernen von Geräten")
        data = dict(sets)
        if dels:
            data["delete"] = ",".join(dels)
        if body.get("digest"):
            data["digest"] = body["digest"]
        if not data:
            return {"ok": True}
        if g["type"] == "qemu":
            upid = await self.pve.post(f"{base}/config", data)       # asynchron, liefert Task
            await self.pve.wait_task(g["node"], upid, 600)
        else:
            await self.pve.put(f"{base}/config", data)
        return {"ok": True}

    async def resize(self, body):
        g, base = self._g(body)
        size = str(body["size"]).strip()
        if not re.match(r"^\+?\d+(\.\d+)?[KMGT]?$", size):
            raise PveError("Größe z. B. +10G", 400)
        upid = await self.pve.put(f"{base}/resize", {"disk": body["disk"], "size": size})
        return await self._task(g["node"], upid, wait=True)

    async def move_disk(self, body):
        g, base = self._g(body)
        if g["type"] == "qemu":
            upid = await self.pve.post(f"{base}/move_disk", {"disk": body["disk"], "storage": body["storage"],
                                                             "delete": 1 if body.get("delete", True) else 0})
        else:
            upid = await self.pve.post(f"{base}/move_volume", {"volume": body["disk"], "storage": body["storage"],
                                                               "delete": 1 if body.get("delete", True) else 0})
        return await self._task(g["node"], upid)

    async def unlink_disk(self, body):
        """Unbenutzte Festplatte endgültig löschen."""
        g, base = self._g(body)
        if not re.match(r"^unused\d+$", body["disk"]):
            raise PveError("Nur unbenutzte Festplatten können gelöscht werden", 400)
        self._guard(g, body, "Das Löschen einer Festplatte")
        if g["type"] == "qemu":
            await self.pve.put(f"{base}/unlink", {"idlist": body["disk"], "force": 1})
        else:
            await self.pve.put(f"{base}/config", {"delete": body["disk"]})
        return {"ok": True}

    # ------------------------------------------------------------ Snapshots & Backups
    async def snapshot(self, body):
        g, base = self._g(body)
        op = body["op"]
        if op == "create":
            name = body["name"].strip()
            if not SNAP_RE.match(name):
                raise PveError("Snapshot-Name: mit Buchstaben beginnen, nur Buchstaben, Ziffern, _ und -", 400)
            data = {"snapname": name, "description": body.get("description") or ""}
            if g["type"] == "qemu" and body.get("vmstate"):
                data["vmstate"] = 1
            upid = await self.pve.post(f"{base}/snapshot", data)
        elif op == "rollback":
            self._guard(g, body, "Der Rücksprung auf einen Snapshot")
            data = {"start": 1} if body.get("start") else {}
            upid = await self.pve.post(f"{base}/snapshot/{quote(body['name'])}/rollback", data)
        elif op == "delete":
            upid = await self.pve.delete(f"{base}/snapshot/{quote(body['name'])}")
        else:
            raise PveError("unbekannte Snapshot-Aktion", 400)
        return await self._task(g["node"], upid)

    async def backup(self, body):
        g, _ = self._g(body)
        data = {"vmid": g["vmid"], "storage": body["storage"], "mode": body.get("mode", "snapshot"),
                "compress": body.get("compress", "zstd")}
        if body.get("notes"):
            data["notes-template"] = body["notes"]
        if body.get("protected"):
            data["protected"] = 1
        upid = await self.pve.post(f"/nodes/{g['node']}/vzdump", data)
        return await self._task(g["node"], upid)

    async def restore(self, body):
        g, base = self._g(body)
        self._guard(g, body, "Das Wiederherstellen eines Backups")
        if g["status"] == "running":
            raise PveError("Zum Wiederherstellen muss die VM bzw. der Container ausgeschaltet sein", 409)
        if g["type"] == "qemu":
            upid = await self.pve.post(f"/nodes/{g['node']}/qemu", {"vmid": g["vmid"], "archive": body["volid"],
                                                                     "force": 1})
        else:
            upid = await self.pve.post(f"/nodes/{g['node']}/lxc", {"vmid": g["vmid"], "ostemplate": body["volid"],
                                                                    "restore": 1, "force": 1})
        return await self._task(g["node"], upid)

    async def delete_volume(self, body):
        await self.pve.delete(f"/nodes/{body['node']}/storage/{body['storage']}/content/{quote(body['volid'], safe='')}")
        return {"ok": True}

    # ------------------------------------------------------------ Klonen, Migrieren, Löschen, Vorlage
    async def clone(self, body):
        g, base = self._g(body)
        data = {"newid": int(body["newid"])}
        if g["type"] == "qemu":
            data["name"] = body.get("name") or None
            data["full"] = 1 if body.get("full", True) else 0
        else:
            data["hostname"] = body.get("name") or None
            data["full"] = 1 if body.get("full", True) else 0
        if body.get("target"):
            data["target"] = body["target"]
        if body.get("storage") and data["full"]:
            data["storage"] = body["storage"]
        upid = await self.pve.post(f"{base}/clone", data)
        return await self._task(g["node"], upid)

    async def migrate(self, body):
        g, base = self._g(body)
        self._guard(g, body, "Das Verschieben auf einen anderen Knoten")
        data = {"target": body["target"]}
        if g["status"] == "running":
            if g["type"] == "qemu":
                data["online"] = 1
                if body.get("with_local_disks"):
                    data["with-local-disks"] = 1
            else:
                data["restart"] = 1
        upid = await self.pve.post(f"{base}/migrate", data)
        return await self._task(g["node"], upid)

    async def delete_guest(self, body):
        g, base = self._g(body)
        if self.state.is_ha(g):
            raise PveError("Die VM, in der dieses Home Assistant läuft, kann hier nicht gelöscht werden.", 409)
        if str(body.get("confirm_name", "")).strip() != str(g["vmid"]):
            raise PveError("Zum Löschen bitte die ID der VM bzw. des Containers eingeben", 400)
        if g["status"] == "running":
            raise PveError("Bitte zuerst ausschalten", 409)
        upid = await self.pve.delete(base, purge=1, **{"destroy-unreferenced-disks": 1})
        return await self._task(g["node"], upid)

    async def template(self, body):
        g, base = self._g(body)
        if self.state.is_ha(g):
            raise PveError("Die HA-VM kann nicht in eine Vorlage umgewandelt werden", 409)
        if g["status"] == "running":
            raise PveError("Bitte zuerst ausschalten", 409)
        upid = await self.pve.post(f"{base}/template")
        return await self._task(g["node"], upid)

    # ------------------------------------------------------------ Anlegen
    async def create_vm(self, b):
        node = b["node"]
        vmid = int(b["vmid"])
        name = b["name"].strip()
        if not NAME_RE.match(name):
            raise PveError("Name darf nur Buchstaben, Ziffern, Punkt und Bindestrich enthalten (keine Leerzeichen)", 400)
        ostype = b.get("ostype", "l26")
        windows = ostype.startswith("win")
        bios = b.get("bios") or ("ovmf" if ostype in ("win11", "win10") or b.get("uefi") else "seabios")
        bus = b.get("disk_bus") or "scsi"
        disk_opts = []
        if bus in ("scsi", "virtio"):
            disk_opts.append("iothread=1")
        if b.get("ssd", True) and bus != "virtio":
            disk_opts.append("ssd=1")
        disk_opts.append("discard=on")
        data = {
            "vmid": vmid, "name": name, "ostype": ostype,
            "memory": int(b.get("memory", 2048)), "cores": int(b.get("cores", 2)), "sockets": int(b.get("sockets", 1)),
            "cpu": b.get("cpu") or "host", "machine": b.get("machine") or "q35", "bios": bios,
            "scsihw": "virtio-scsi-single", "agent": "1" if b.get("agent", True) else "0",
            "onboot": bool(b.get("onboot")), "numa": 0,
            f"{bus}0": f"{b['disk_storage']}:{int(b.get('disk_size', 32))}," + ",".join(disk_opts),
            "net0": f"{b.get('net_model', 'virtio')},bridge={b.get('bridge', 'vmbr0')}"
                    + (f",tag={int(b['vlan'])}" if b.get("vlan") else "") + (",firewall=1" if b.get("firewall") else ""),
        }
        if b.get("balloon") is not None and b.get("balloon") != "":
            data["balloon"] = int(b["balloon"])
        boot = [f"{bus}0"]
        if b.get("iso"):
            data["ide2"] = f"{b['iso']},media=cdrom"
            boot.append("ide2")
        if b.get("virtio_iso"):
            data["ide3"] = f"{b['virtio_iso']},media=cdrom"
        boot.append("net0")
        data["boot"] = "order=" + ";".join(boot)
        if bios == "ovmf":
            data["efidisk0"] = f"{b['disk_storage']}:1,efitype=4m" + (",pre-enrolled-keys=1" if windows else "")
        if ostype == "win11" or b.get("tpm"):
            data["tpmstate0"] = f"{b['disk_storage']}:1,version=v2.0"
        if b.get("display"):
            data["vga"] = b["display"]
        if b.get("description"):
            data["description"] = b["description"]
        if b.get("tags"):
            data["tags"] = ";".join(t.strip() for t in re.split(r"[;, ]", b["tags"]) if t.strip())
        upid = await self.pve.post(f"/nodes/{node}/qemu", data)
        await self.pve.wait_task(node, upid, 300)
        if b.get("start"):
            await self.pve.post(f"/nodes/{node}/qemu/{vmid}/status/start")
        return {"ok": True, "vmid": vmid, "node": node}

    async def create_ct(self, b):
        node = b["node"]
        vmid = int(b["vmid"])
        name = b["hostname"].strip()
        if not NAME_RE.match(name):
            raise PveError("Hostname darf nur Buchstaben, Ziffern, Punkt und Bindestrich enthalten", 400)
        if not b.get("password") and not b.get("ssh_keys"):
            raise PveError("Bitte ein root-Passwort oder einen SSH-Schlüssel angeben", 400)
        if b.get("password") and len(b["password"]) < 5:
            raise PveError("Das Passwort muss mindestens 5 Zeichen haben", 400)
        net = f"name=eth0,bridge={b.get('bridge', 'vmbr0')}"
        if b.get("ip") and b["ip"] != "dhcp":
            net += f",ip={b['ip']}" + (f",gw={b['gw']}" if b.get("gw") else "")
        else:
            net += ",ip=dhcp"
        if b.get("ip6", "auto"):
            net += f",ip6={b.get('ip6', 'auto')}"
        if b.get("vlan"):
            net += f",tag={int(b['vlan'])}"
        if b.get("firewall"):
            net += ",firewall=1"
        features = []
        if b.get("nesting", True):
            features.append("nesting=1")
        if b.get("keyctl"):
            features.append("keyctl=1")
        data = {
            "vmid": vmid, "hostname": name, "ostemplate": b["template"],
            "cores": int(b.get("cores", 1)), "memory": int(b.get("memory", 512)), "swap": int(b.get("swap", 512)),
            "rootfs": f"{b['disk_storage']}:{int(b.get('disk_size', 8))}", "net0": net,
            "unprivileged": bool(b.get("unprivileged", True)), "onboot": bool(b.get("onboot")),
            "password": b.get("password") or None, "ssh-public-keys": b.get("ssh_keys") or None,
            "features": ",".join(features) or None,
            "nameserver": b.get("nameserver") or None,
            "description": b.get("description") or None,
            "start": bool(b.get("start")),
        }
        if b.get("tags"):
            data["tags"] = ";".join(t.strip() for t in re.split(r"[;, ]", b["tags"]) if t.strip())
        upid = await self.pve.post(f"/nodes/{node}/lxc", data)
        return await self._task(node, upid)

    async def download_template(self, b):
        upid = await self.pve.post(f"/nodes/{b['node']}/aplinfo", {"storage": b["storage"], "template": b["template"]})
        return await self._task(b["node"], upid)

    async def download_url(self, b):
        """ISO/Vorlage direkt von einer Internetadresse auf den Proxmox-Speicher laden."""
        url = b["url"].strip()
        if not url.startswith(("http://", "https://")):
            raise PveError("Bitte eine http(s)-Adresse angeben", 400)
        filename = (b.get("filename") or url.split("?")[0].rstrip("/").split("/")[-1]).strip()
        if not re.match(r"^[\w.+-]+$", filename):
            raise PveError("Ungültiger Dateiname", 400)
        content = b.get("content", "iso")
        if content == "iso" and not filename.lower().endswith((".iso", ".img")):
            raise PveError("ISO-Dateien müssen auf .iso oder .img enden", 400)
        data = {"url": url, "filename": filename, "content": content, "verify-certificates": 1}
        if b.get("checksum"):
            data["checksum"] = b["checksum"]
            data["checksum-algorithm"] = b.get("checksum_algorithm", "sha256")
        upid = await self.pve.post(f"/nodes/{b['node']}/storage/{b['storage']}/download-url", data)
        return await self._task(b["node"], upid)

    # ------------------------------------------------------------ Knoten
    async def node_power(self, b):
        """Proxmox-Host neu starten/herunterfahren – stoppt auch Home Assistant, daher doppelt bestätigen."""
        node = b["node"]
        if b.get("command") not in ("reboot", "shutdown"):
            raise PveError("unbekannter Befehl", 400)
        if b.get("confirm_ha") is not True or str(b.get("confirm_name", "")).strip() != node:
            raise PveError("Bitte den Namen des Knotens zur Bestätigung eingeben", 409)
        await self.pve.post(f"/nodes/{node}/status", {"command": b["command"]})
        return {"ok": True}

    async def refresh_updates(self, b):
        upid = await self.pve.post(f"/nodes/{b['node']}/apt/update")
        return await self._task(b["node"], upid)
