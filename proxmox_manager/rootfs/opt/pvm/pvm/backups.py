"""Backup-Überblick (letztes Backup je Gast), Backup-Zeitpläne (Proxmox-Jobs) und Proxmox Backup Server."""
import asyncio
import logging
import re
import time

from .pve import PveError

log = logging.getLogger("pvm")

JOB_KEYS = ("schedule", "storage", "mode", "compress", "enabled", "comment", "all", "vmid", "exclude", "node",
            "notes-template", "prune-backups", "mailnotification", "mailto", "protected", "repeat-missed")
VZDUMP_KEYS = ("storage", "mode", "compress", "all", "vmid", "exclude", "notes-template", "prune-backups",
               "mailnotification", "mailto")


class Backups:
    def __init__(self, app):
        self.app = app
        self.pve = app.pve
        self.last = {}            # vmid -> {"ctime", "size", "storage", "count"}
        self.checked = 0

    async def loop(self):
        await asyncio.sleep(20)
        while True:
            try:
                await self.scan()
            except Exception:  # noqa: BLE001
                log.exception("Backup-Übersicht")
            await asyncio.sleep(1800)

    async def scan(self):
        """Alle Backup-Speicher durchsuchen (gemeinsame Speicher nur einmal)."""
        st = self.app.state
        seen_shared = set()
        last = {}
        for s in list(st.storages.values()):
            if "backup" not in s["content"] or s.get("status") not in (None, "available"):
                continue
            if s["shared"]:
                if s["storage"] in seen_shared:
                    continue
                seen_shared.add(s["storage"])
            try:
                items = await self.pve.get(f"/nodes/{s['node']}/storage/{s['storage']}/content", content="backup") or []
            except PveError:
                continue
            for it in items:
                try:
                    vmid = int(it.get("vmid") or 0)
                except (TypeError, ValueError):
                    continue
                if not vmid:
                    continue
                cur = last.setdefault(vmid, {"ctime": 0, "size": 0, "storage": None, "count": 0})
                cur["count"] += 1
                if (it.get("ctime") or 0) > cur["ctime"]:
                    cur.update(ctime=it.get("ctime") or 0, size=it.get("size") or 0, storage=s["storage"])
        self.last = last
        self.checked = time.time()

    def overview(self):
        out = []
        now = time.time()
        for g in sorted(self.app.state.guests.values(), key=lambda x: x["vmid"]):
            if g["template"]:
                continue
            b = self.last.get(g["vmid"])
            out.append({"vmid": g["vmid"], "name": g["name"], "type": g["type"], "node": g["node"],
                        "last": b["ctime"] if b else None, "size": b["size"] if b else None,
                        "storage": b["storage"] if b else None, "count": b["count"] if b else 0,
                        "age_days": round((now - b["ctime"]) / 86400, 1) if b and b["ctime"] else None})
        return {"guests": out, "checked": self.checked}

    # ------------------------------------------------------------ Zeitpläne
    async def jobs(self, _q=None):
        return await self.pve.get("/cluster/backup") or []

    def _job_data(self, body):
        data = {}
        for k in JOB_KEYS:
            if k in body and body[k] not in (None, ""):
                v = body[k]
                if isinstance(v, list):
                    v = ",".join(str(x) for x in v)
                data[k] = v
        if data.get("all") in (True, 1, "1"):
            data["all"] = 1
            data.pop("vmid", None)
        if "schedule" in data and not re.match(r"^[\w*/:,. -]+$", str(data["schedule"])):
            raise PveError("Ungültiger Zeitplan", 400)
        return data

    async def save_job(self, body):
        data = self._job_data(body.get("job") or {})
        jid = (body.get("id") or "").strip()
        if jid:
            dels = [k for k in ("vmid", "exclude", "comment", "node", "notes-template", "prune-backups")
                    if k not in data and k in (body.get("job") or {})]
            if dels:
                data["delete"] = ",".join(dels)
            await self.pve.put(f"/cluster/backup/{jid}", data)
        else:
            if not data.get("schedule") or not data.get("storage"):
                raise PveError("Zeitplan und Speicher angeben", 400)
            await self.pve.post("/cluster/backup", data)
        return {"ok": True}

    async def delete_job(self, body):
        await self.pve.delete(f"/cluster/backup/{body['id']}")
        return {"ok": True}

    async def run_job(self, body):
        """Job sofort ausführen (auf allen Knoten bzw. dem eingestellten Knoten)."""
        jobs = {j["id"]: j for j in await self.jobs()}
        j = jobs.get(body["id"])
        if not j:
            raise KeyError(body["id"])
        data = {k: j[k] for k in VZDUMP_KEYS if k in j}
        nodes = [j["node"]] if j.get("node") else [n for n, nd in self.app.state.nodes.items()
                                                    if nd["status"] == "online"]
        upids = []
        for n in nodes:
            if not data.get("all"):
                ids = [int(x) for x in str(j.get("vmid", "")).split(",") if x.strip().isdigit()]
                local = [str(i) for i in ids if any(g["vmid"] == i and g["node"] == n
                                                    for g in self.app.state.guests.values())]
                if not local:
                    continue
                d = dict(data, vmid=",".join(local))
            else:
                d = data
            upids.append(await self.pve.post(f"/nodes/{n}/vzdump", d))
        return {"ok": True, "upids": upids}

    # ------------------------------------------------------------ Proxmox Backup Server
    async def add_pbs(self, b):
        sid = str(b.get("storage") or "").strip()
        if not re.match(r"^[A-Za-z][A-Za-z0-9_.-]*$", sid):
            raise PveError("Name des Speichers: mit Buchstaben beginnen, nur Buchstaben, Ziffern, . _ -", 400)
        data = {"storage": sid, "type": "pbs", "server": b["server"], "datastore": b["datastore"],
                "username": b["username"], "password": b["password"], "content": "backup"}
        if b.get("fingerprint"):
            data["fingerprint"] = b["fingerprint"]
        if b.get("namespace"):
            data["namespace"] = b["namespace"]
        if b.get("port"):
            data["port"] = int(b["port"])
        if b.get("prune"):
            data["prune-backups"] = b["prune"]
        await self.pve.post("/storage", data)
        return {"ok": True}
