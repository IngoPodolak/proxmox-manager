"""Zugangsdaten in der secrets.yaml von Home Assistant.

Die App speichert Passwörter und Schlüssel nicht selbst, sondern legt sie als Einträge
`pvm_…` in /homeassistant/secrets.yaml ab und merkt sich nur den Verweis „!secret pvm_…“.
Eigene Verweise („!secret mein_name“) auf vorhandene Einträge sind ebenso möglich.

Die Datei wird zeilenweise bearbeitet: nur die Einträge dieser App werden geändert,
alles andere (Kommentare, Reihenfolge, eigene Einträge) bleibt unverändert.
"""
import json
import logging
import os
import re
import threading

from . import config

log = logging.getLogger("pvm")

SECRETS_FILE = os.environ.get("PVM_SECRETS", config.ROOT + "/homeassistant/secrets.yaml")
HEADER = "# --- Proxmox Manager (automatisch verwaltet) ---"
PREFIX = "pvm_"
KEY_RE = re.compile(r"^([A-Za-z0-9_.-]+)\s*:(.*)$")
_lock = threading.RLock()


def is_ref(val):
    return isinstance(val, str) and val.strip().startswith("!secret ")


def ref_name(val):
    return val.strip()[len("!secret "):].strip()


def _parse_value(raw):
    v = raw.strip()
    if not v:
        return ""
    if v.startswith('"'):
        end = v.rfind('"')
        try:
            return json.loads(v[:end + 1])
        except ValueError:
            return v[1:end]
    if v.startswith("'"):
        end = v.rfind("'")
        return v[1:end].replace("''", "'")
    if " #" in v:
        v = v.split(" #", 1)[0].rstrip()
    return v


def _read_lines():
    try:
        with open(SECRETS_FILE, encoding="utf-8") as fh:
            return fh.read().splitlines()
    except FileNotFoundError:
        return []


def read_all():
    out = {}
    for line in _read_lines():
        if line[:1] in (" ", "\t", "#", "-") or not line.strip():
            continue
        m = KEY_RE.match(line)
        if m:
            out[m.group(1)] = _parse_value(m.group(2))
    return out


def get(name):
    return read_all().get(name)


def resolve(val):
    """„!secret name“ auflösen; andere Werte unverändert zurückgeben."""
    if not is_ref(val):
        return val
    name = ref_name(val)
    v = get(name)
    if v is None:
        log.warning("Eintrag „%s“ fehlt in der secrets.yaml", name)
        return ""
    return str(v)


def _write(lines):
    os.makedirs(os.path.dirname(SECRETS_FILE), exist_ok=True)
    tmp = SECRETS_FILE + ".pvm.tmp"
    mode = None
    try:
        mode = os.stat(SECRETS_FILE).st_mode & 0o777
    except FileNotFoundError:
        pass
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines).rstrip("\n") + "\n")
    if mode is not None:
        os.chmod(tmp, mode)
    os.replace(tmp, SECRETS_FILE)


def set_secret(name, value):
    """Eintrag anlegen oder ändern (nur Schlüssel mit Präfix pvm_ werden von der App geschrieben)."""
    if not name.startswith(PREFIX) or not re.match(r"^[A-Za-z0-9_]+$", name):
        raise ValueError("Ungültiger Name für secrets.yaml")
    line_new = f"{name}: {json.dumps(str(value), ensure_ascii=False)}"
    with _lock:
        lines = _read_lines()
        for i, line in enumerate(lines):
            m = KEY_RE.match(line)
            if m and m.group(1) == name and line[:1] not in (" ", "\t"):
                lines[i] = line_new
                _write(lines)
                return f"!secret {name}"
        if HEADER not in lines:
            if lines and lines[-1].strip():
                lines.append("")
            lines.append(HEADER)
        idx = lines.index(HEADER) + 1
        while idx < len(lines) and KEY_RE.match(lines[idx]) and lines[idx].startswith(PREFIX):
            idx += 1
        lines.insert(idx, line_new)
        _write(lines)
    return f"!secret {name}"


def delete_secret(name):
    if not name.startswith(PREFIX):
        return                    # fremde Einträge nie löschen
    with _lock:
        lines = _read_lines()
        new = [ln for ln in lines if not ((KEY_RE.match(ln) or [None, None])[1] == name and ln[:1] not in (" ", "\t"))]
        if len(new) != len(lines):
            # leeren Abschnitt samt Überschrift entfernen
            if HEADER in new:
                i = new.index(HEADER)
                if i + 1 >= len(new) or not new[i + 1].startswith(PREFIX):
                    new.pop(i)
                    if i > 0 and i - 1 < len(new) and not new[i - 1].strip():
                        new.pop(i - 1)
            _write(new)


def available():
    """Ist die secrets.yaml erreichbar (Ordner eingebunden)?"""
    return os.path.isdir(os.path.dirname(SECRETS_FILE))


def slug(text):
    return re.sub(r"[^a-z0-9]+", "_", str(text).lower()).strip("_")
