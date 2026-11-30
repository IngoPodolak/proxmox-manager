# Security / Sicherheit

Proxmox Manager logs in to your Proxmox server – usually as `root@pam` – and can control every VM, container
and the host itself. Please report security issues **privately** via
[GitHub Security Advisories](https://github.com/IngoPodolak/proxmox-manager/security/advisories/new), not as a
public issue.

Der Proxmox Manager meldet sich – meist als `root@pam` – an deinem Proxmox-Server an und kann alle VMs,
Container und den Host selbst steuern. Sicherheitslücken bitte **nicht öffentlich**, sondern über
[GitHub Security Advisories](https://github.com/IngoPodolak/proxmox-manager/security/advisories/new) melden.

## Design notes

- The web interface is only reachable through Home Assistant ingress (HA login, admin users only).
  Requests from other addresses are rejected.
- Changing requests need a custom header (`X-PVM: 1`) that foreign web pages cannot set (CSRF protection).
  Console and remote-desktop websockets need a one-time session id that is only issued via such a request.
- Credentials are stored in Home Assistant's `secrets.yaml` (`pvm_…` entries); the app configuration only
  holds `!secret …` references. Only entries starting with `pvm_` are ever written or removed.
- The Proxmox TLS certificate is remembered on first contact (trust on first use) and the password is no longer
  sent if it changes. Optionally the fingerprint can be pinned (`ssl_fingerprint`) or full verification enabled.
- SSH host keys of the Proxmox nodes are remembered on first contact as well.
- The VM that runs this Home Assistant is detected and protected: power actions need a double confirmation,
  deletion is blocked, and no switches/buttons are exposed as entities for it.
- Node, storage and type parameters are validated before they are used in Proxmox API paths.
- Diagnostics for bug reports remove passwords, user names and the last octet of IP addresses.

## Hinweise zum Aufbau

- Die Oberfläche ist nur über Home Assistant (Ingress, nur Administratoren) erreichbar.
- Ändernde Anfragen brauchen eine eigene Kopfzeile – fremde Webseiten können keine Aktionen auslösen.
- Zugangsdaten liegen in der `secrets.yaml` von Home Assistant; die App schreibt nur Einträge mit `pvm_`.
- Das Proxmox-Zertifikat wird beim ersten Kontakt gemerkt; ändert es sich, sendet die App das Passwort nicht mehr.
- Die VM dieses Home Assistant ist geschützt (doppelte Bestätigung, Löschen gesperrt).
