import json
import os

import pytest

from pvm import setup
from pvm.actions import Actions
from pvm.hostinfo import parse_sensors
from pvm.pve import PveError, _form

WEB = os.path.join(os.path.dirname(__file__), "..", "proxmox_manager", "rootfs", "opt", "pvm", "web")


@pytest.mark.parametrize("raw,host,port", [
    ("192.168.0.2", "192.168.0.2", 8006),
    ("https://pve.local:8006/", "pve.local", 8006),
    ("pve:8443", "pve", 8443),
    (" 10.0.0.5 ", "10.0.0.5", 8006),
])
def test_setup_clean(raw, host, port):
    o = setup._clean({"host": raw})
    assert (o["host"], o["port"]) == (host, port)
    assert o["auth_method"] == "password" and o["username"] == "root@pam"


def test_setup_clean_token():
    o = setup._clean({"host": "x", "auth_method": "token", "token_id": " a@pam!t ", "extra_hosts": ["b", " ", "c"]})
    assert o["auth_method"] == "token" and o["token_id"] == "a@pam!t" and o["extra_hosts"] == ["b", "c"]


class FakeState:
    def __init__(self, ha):
        self.ha = ha

    def is_ha(self, g):
        return g["vmid"] == self.ha


def _actions(ha=100):
    a = Actions.__new__(Actions)
    a.state = FakeState(ha)
    return a


def test_ha_guard_requires_double_confirmation():
    a = _actions()
    g = {"vmid": 100, "name": "HomeAssistant"}
    with pytest.raises(PveError):
        a._guard(g, {}, "Neustarten")
    with pytest.raises(PveError):
        a._guard(g, {"confirm_ha": True, "confirm_name": "falsch"}, "Neustarten")
    with pytest.raises(PveError):
        a._guard(g, {"confirm_ha": "true", "confirm_name": "homeassistant"}, "Neustarten")
    a._guard(g, {"confirm_ha": True, "confirm_name": " homeassistant "}, "Neustarten")


def test_guard_ignores_other_guests():
    _actions()._guard({"vmid": 101, "name": "win"}, {}, "Neustarten")


def test_check_names():
    from pvm.__main__ import check_names
    check_names({"node": "pve-1", "storage": "local-lvm", "type": "qemu"})
    for bad in ({"node": "../etc"}, {"storage": "a/b"}, {"node": "x y"}, {"type": "evil"}):
        with pytest.raises(ValueError):
            check_names(bad)


def test_form():
    assert _form({"a": True, "b": False, "c": None, "d": 5}) == {"a": "1", "b": "0", "d": "5"}


def test_parse_sensors():
    data = {"coretemp-isa-0000": {"Package id 0": {"temp1_input": 51.0}, "Core 0": {"temp2_input": 49.0}},
            "nvme-pci-0100": {"Composite": {"temp1_input": 41.85}}}
    cpu, all_t = parse_sensors(data)
    assert cpu == 51.0 and all_t["nvme Composite"] == 41.9


def test_language_files_valid():
    for name in os.listdir(os.path.join(WEB, "lang")):
        d = json.load(open(os.path.join(WEB, "lang", name), encoding="utf-8"))
        assert d and all(isinstance(k, str) and isinstance(v, str) for k, v in d.items())


def test_diagnostics_mask():
    from pvm.__main__ import _mask
    out = _mask("Login root@pam mit Geheim123 an 192.168.0.2 fehlgeschlagen", {"password": "Geheim123", "username": "root@pam"})
    assert "Geheim123" not in out and "192.168.0.x" in out and "root@pam" not in out
