"""Katalog der Proxmox VE Community Scripts (community-scripts/ProxmoxVE).

Die Liste kommt direkt aus dem GitHub-Repository (ct/, vm/, tools/). Name, Tags und
Standard-Ressourcen werden aus dem Kopf jedes Skripts gelesen und zwischengespeichert;
bei einer Aktualisierung werden nur geänderte Skripte neu geladen.
Ausgeführt wird ein Skript in der Host-Shell – genau wie beim Einfügen in die Proxmox-Shell,
die Abfragen des Skripts beantwortet man dort im Terminal.
"""
import asyncio
import json
import logging
import os
import re
import time

import aiohttp

from . import config

log = logging.getLogger("pvm")

REPO = "community-scripts/ProxmoxVE"
BRANCH = "main"
TREE_URL = f"https://api.github.com/repos/{REPO}/git/trees/{BRANCH}?recursive=1"
RAW = f"https://raw.githubusercontent.com/{REPO}/{BRANCH}/"
MAX_AGE = 12 * 3600

KINDS = [
    ("ct/", "ct", "Container (LXC)"),
    ("vm/", "vm", "Virtuelle Maschine"),
    ("tools/pve/", "pve", "Proxmox-Werkzeug"),
]


def _title(slug):
    return " ".join(w.capitalize() for w in re.split(r"[-_]", slug))


def parse_header(text):
    meta = {}
    m = re.search(r'^APP="([^"]+)"', text, re.M)
    if m:
        meta["name"] = m.group(1)
    for key in ("tags", "cpu", "ram", "disk", "os", "version", "unprivileged"):
        m = re.search(rf'^var_{key}="\$\{{var_{key}:-([^}}]*)\}}"', text, re.M) or \
            re.search(rf'^var_{key}="([^"$]*)"', text, re.M)
        if m:
            meta[key] = m.group(1)
    m = re.search(r"^# Source:\s*(\S+)", text, re.M)
    if m:
        meta["source"] = m.group(1)
    if "tags" in meta:
        meta["tags"] = [t for t in re.split(r"[;,]", meta["tags"]) if t]
    return meta


class Scripts:
    def __init__(self, app):
        self.app = app
        self.items = {}          # path -> meta
        self.updated = 0
        self.error = None
        self.running = False
        try:
            with open(config.SCRIPTS_CACHE, encoding="utf-8") as fh:
                data = json.load(fh)
            self.items = data.get("items") or {}
            self.updated = data.get("updated") or 0
        except FileNotFoundError:
            pass
        except Exception as err:  # noqa: BLE001
            log.warning("Skript-Zwischenspeicher nicht lesbar: %s", err)

    def _save(self):
        os.makedirs(config.DATA_DIR, exist_ok=True)
        tmp = config.SCRIPTS_CACHE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            json.dump({"updated": self.updated, "items": self.items}, fh, ensure_ascii=False)
        os.replace(tmp, config.SCRIPTS_CACHE)

    def status(self):
        return {"updated": self.updated, "error": self.error, "running": self.running, "count": len(self.items)}

    def list(self):
        out = []
        for path, m in self.items.items():
            d = {k: v for k, v in m.items() if k != "sha"}
            d["path"] = path
            out.append(d)
        return sorted(out, key=lambda x: x.get("name", "").lower())

    def command(self, path):
        if path not in self.items:
            raise KeyError(f"Skript {path}")
        if not re.match(r"^[\w./-]+\.sh$", path) or ".." in path:
            raise ValueError("Ungültiger Skriptpfad")
        return f'bash -c "$(curl -fsSL {RAW}{path})"'

    async def ensure(self, force=False):
        if self.running:
            return
        if not force and self.items and time.time() - self.updated < MAX_AGE:
            return
        self.running = True
        try:
            await self._refresh()
            self.error = None
        except Exception as err:  # noqa: BLE001
            self.error = f"Skriptliste konnte nicht geladen werden: {err}"
            log.warning(self.error)
        finally:
            self.running = False

    async def _refresh(self):
        headers = {"User-Agent": "ha-proxmox-manager", "Accept": "application/vnd.github+json"}
        async with aiohttp.ClientSession(headers=headers, timeout=aiohttp.ClientTimeout(total=60)) as s:
            async with s.get(TREE_URL) as r:
                if r.status != 200:
                    raise RuntimeError(f"GitHub antwortet mit HTTP {r.status}")
                tree = (await r.json()).get("tree") or []
            wanted = {}
            for t in tree:
                p = t.get("path", "")
                if t.get("type") != "blob" or not p.endswith(".sh"):
                    continue
                for prefix, kind, label in KINDS:
                    if p.startswith(prefix) and "/" not in p[len(prefix):]:
                        wanted[p] = (t.get("sha"), kind, label)
            sem = asyncio.Semaphore(12)
            new = {}

            async def fetch(path, sha, kind, label):
                old = self.items.get(path)
                slug = path.rsplit("/", 1)[-1][:-3]
                if old and old.get("sha") == sha:
                    new[path] = old
                    return
                meta = {}
                async with sem:
                    try:
                        async with s.get(RAW + path, headers={"Range": "bytes=0-4000"}) as r:
                            if r.status in (200, 206):
                                meta = parse_header(await r.text(errors="replace"))
                    except (aiohttp.ClientError, asyncio.TimeoutError):
                        pass
                meta.setdefault("name", _title(slug.replace("-vm", "") if kind == "vm" else slug))
                if kind == "vm" and "vm" not in meta["name"].lower():
                    meta["name"] += " VM"
                meta.update(sha=sha, slug=slug, kind=kind, kind_label=label)
                new[path] = meta

            await asyncio.gather(*(fetch(p, *v) for p, v in wanted.items()))
            if not new:
                raise RuntimeError("keine Skripte gefunden")
            self.items = new
            self.updated = time.time()
            await asyncio.get_running_loop().run_in_executor(None, self._save)
            log.info("Community Scripts aktualisiert: %d Skripte", len(new))
