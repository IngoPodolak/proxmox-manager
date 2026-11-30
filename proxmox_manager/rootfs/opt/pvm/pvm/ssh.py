"""SSH-Befehle auf dem Proxmox-Host und auf externen Servern (paramiko).

Host-Schlüssel werden beim ersten Kontakt gemerkt (/data/known_hosts). Ändert sich ein Schlüssel,
wird die Verbindung abgelehnt (Schutz vor Angreifern im Netz).
"""
import asyncio
import io
import logging
import os
import threading

from . import config

log = logging.getLogger("pvm")
KNOWN_HOSTS = config.DATA_DIR + "/known_hosts"
_lock = threading.Lock()


class SshError(Exception):
    pass


def _load_key(text):
    import paramiko  # noqa: PLC0415
    for cls in (paramiko.Ed25519Key, paramiko.ECDSAKey, paramiko.RSAKey):
        try:
            return cls.from_private_key(io.StringIO(text))
        except Exception:  # noqa: BLE001
            continue
    raise SshError("Privater SSH-Schlüssel nicht lesbar (unterstützt: ed25519, ecdsa, rsa ohne Passphrase)")


def _run(host, port, user, password, key, command, timeout):
    try:
        import paramiko  # noqa: PLC0415
    except ImportError as err:
        raise SshError("paramiko fehlt") from err
    client = paramiko.SSHClient()
    with _lock:
        os.makedirs(config.DATA_DIR, exist_ok=True)
        if not os.path.exists(KNOWN_HOSTS):
            open(KNOWN_HOSTS, "a").close()
        client.load_host_keys(KNOWN_HOSTS)
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())   # erster Kontakt: merken
    streams = ()
    try:
        client.connect(host, port=int(port or 22), username=user, password=password or None,
                       pkey=_load_key(key) if key else None, timeout=10, banner_timeout=10, auth_timeout=10,
                       look_for_keys=False, allow_agent=False)
        with _lock:
            client.save_host_keys(KNOWN_HOSTS)
        streams = client.exec_command(command, timeout=timeout)
        _, out, err = streams
        o = out.read().decode("utf-8", "replace")
        e = err.read().decode("utf-8", "replace")
        code = out.channel.recv_exit_status()
        return code, o, e
    except paramiko.BadHostKeyException as err:
        raise SshError(f"SSH-Schlüssel von {host} hat sich geändert – Verbindung abgelehnt. Wenn das gewollt ist "
                       f"(z. B. Neuinstallation), in der App unter „Wartung“ den gemerkten Schlüssel zurücksetzen.") from err
    except paramiko.AuthenticationException as err:
        raise SshError(f"SSH-Anmeldung an {host} fehlgeschlagen") from err
    except Exception as err:  # noqa: BLE001
        raise SshError(f"SSH zu {host}: {err}") from err
    finally:
        # Datenströme vor der Verbindung schließen – sonst meldet paramiko beim Aufräumen einen Fehler
        for st in streams:
            try:
                st.close()
            except Exception:  # noqa: BLE001
                pass
        client.close()


async def run(host, command, user="root", password=None, key=None, port=22, timeout=60):
    return await asyncio.get_running_loop().run_in_executor(
        None, _run, host, port, user, password, key, command, timeout)


def forget(host):
    """Gemerkten Host-Schlüssel entfernen."""
    with _lock:
        try:
            with open(KNOWN_HOSTS, encoding="utf-8") as fh:
                lines = fh.read().splitlines()
        except FileNotFoundError:
            return
        keep = [ln for ln in lines if not any(h.strip("[]").split("]:")[0] == host
                                              for h in ln.split(" ", 1)[0].split(","))]
        with open(KNOWN_HOSTS, "w", encoding="utf-8") as fh:
            fh.write("\n".join(keep) + ("\n" if keep else ""))
