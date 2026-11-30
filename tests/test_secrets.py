import pytest

from pvm import secrets


@pytest.fixture
def sfile(tmp_path, monkeypatch):
    f = tmp_path / "secrets.yaml"
    f.write_text("# meine Datei\nwlan: geheim # Kommentar\nmqtt_pw: 'a''b'\n", encoding="utf-8")
    monkeypatch.setattr(secrets, "SECRETS_FILE", str(f))
    return f


def test_set_keeps_foreign_entries(sfile):
    ref = secrets.set_secret("pvm_proxmox_password", "pa:ss #1 \"x\" 'y'")
    assert ref == "!secret pvm_proxmox_password"
    text = sfile.read_text(encoding="utf-8")
    assert text.startswith("# meine Datei\nwlan: geheim # Kommentar\n")
    assert secrets.resolve(ref) == "pa:ss #1 \"x\" 'y'"
    assert secrets.get("wlan") == "geheim"
    assert secrets.get("mqtt_pw") == "a'b"


def test_update_and_delete(sfile):
    secrets.set_secret("pvm_a", "1")
    secrets.set_secret("pvm_b", "2")
    secrets.set_secret("pvm_a", "3")
    assert secrets.get("pvm_a") == "3"
    assert sfile.read_text(encoding="utf-8").count("pvm_a:") == 1
    secrets.delete_secret("pvm_a")
    secrets.delete_secret("pvm_b")
    text = sfile.read_text(encoding="utf-8")
    assert "pvm_" not in text and secrets.HEADER not in text
    assert secrets.get("wlan") == "geheim"


def test_never_touches_foreign(sfile):
    with pytest.raises(ValueError):
        secrets.set_secret("wlan", "x")
    secrets.delete_secret("wlan")
    assert secrets.get("wlan") == "geheim"


def test_resolve_missing_and_plain(sfile):
    assert secrets.resolve("!secret gibts_nicht") == ""
    assert secrets.resolve("klartext") == "klartext"
    assert secrets.is_ref(" !secret x ")
