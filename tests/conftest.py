import os
import sys

ROOT = os.path.join(os.path.dirname(__file__), "..", "proxmox_manager", "rootfs", "opt", "pvm")
sys.path.insert(0, os.path.abspath(ROOT))
os.environ.setdefault("PVM_DEV", "1")
os.environ.setdefault("PVM_ROOT", "/tmp/pvm-test-root")

# Lokal ohne die App-Abhängigkeiten testbar: fehlende Pakete durch Platzhalter ersetzen
# (in der CI werden die echten Pakete installiert).
import importlib.util  # noqa: E402
from unittest import mock  # noqa: E402

_missing = {t for t in ("aiohttp", "yarl", "paho", "paramiko") if importlib.util.find_spec(t) is None}
for _name in ("aiohttp", "aiohttp.web", "yarl", "paho", "paho.mqtt", "paho.mqtt.client", "paramiko"):
    if _name.split(".")[0] in _missing:
        sys.modules[_name] = mock.MagicMock()
