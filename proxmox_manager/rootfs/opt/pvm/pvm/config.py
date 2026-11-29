"""Pfade, App-Optionen und gespeicherte Einstellungen."""
import json
import logging
import os
import threading

DEV = os.environ.get("PVM_DEV") == "1"
ROOT = os.environ.get("PVM_ROOT", "/tmp/pvmdev" if DEV else "")

OPTIONS_FILE = ROOT + "/data/options.json"
DATA_DIR = ROOT + "/data"
SETTINGS_FILE = DATA_DIR + "/settings.json"
SCRIPTS_CACHE = DATA_DIR + "/scripts.json"

DEFAULT_OPTIONS = {
    "host": "",
    "port": 8006,
    "extra_hosts": [],
    "auth_method": "password",
    "username": "root@pam",
    "password": "",
    "token_id": "",
    "token_secret": "",
    "verify_ssl": False,
    "ssl_fingerprint": "",
    "ha_vmid": 0,
    "poll_seconds": 10,
    "publish_entities": True,
    "entity_actions": True,
    "language": "auto",
    "ssh_port": 22,
    "notify_service": "",
    "notify_persistent": True,
    "notify_crash": True,
    "notify_backup": True,
    "notify_storage": True,
    "notify_updates": True,
    "notify_hardware": True,
    "notify_idle": True,
    "temp_cpu_max": 85,
    "temp_disk_max": 55,
    "log_level": "info",
}

log = logging.getLogger("pvm")
ADDON_INFO = {}          # Infos des Supervisors über diese App (Ingress-Adresse usw.)


def load_options():
    opts = dict(DEFAULT_OPTIONS)
    try:
        with open(OPTIONS_FILE, encoding="utf-8") as fh:
            opts.update(json.load(fh))
    except FileNotFoundError:
        pass
    except Exception as err:  # noqa: BLE001
        log.warning("options.json nicht lesbar: %s", err)
    # „!secret name“ selbst auflösen (falls der Supervisor es nicht schon getan hat)
    from . import secrets  # noqa: PLC0415
    for k in ("host", "username", "password", "token_id", "token_secret"):
        if secrets.is_ref(opts.get(k)):
            opts[k] = secrets.resolve(opts[k])
    opts["extra_hosts"] = [secrets.resolve(h).strip() for h in (opts.get("extra_hosts") or []) if str(h).strip()]
    opts["poll_seconds"] = max(5, int(opts.get("poll_seconds") or 10))
    return opts


class Settings:
    """In der Weboberfläche gepflegte Einstellungen (z. B. ausgeblendete Gäste, MQTT-Topics)."""

    def __init__(self):
        self.lock = threading.RLock()
        self.data = {}
        try:
            with open(SETTINGS_FILE, encoding="utf-8") as fh:
                self.data = json.load(fh)
        except FileNotFoundError:
            pass
        except Exception as err:  # noqa: BLE001
            log.warning("settings.json nicht lesbar: %s", err)
        self.data.setdefault("hidden_entities", [])   # vmids ohne HA-Entitäten
        self.data.setdefault("mqtt_topics", [])

    def save(self):
        with self.lock:
            os.makedirs(DATA_DIR, exist_ok=True)
            tmp = SETTINGS_FILE + ".tmp"
            with open(tmp, "w", encoding="utf-8") as fh:
                json.dump(self.data, fh, indent=2, ensure_ascii=False)
            os.replace(tmp, SETTINGS_FILE)
