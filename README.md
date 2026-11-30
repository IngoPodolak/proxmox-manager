# Proxmox Manager for Home Assistant (Beta)

Manage Proxmox VE right from Home Assistant – with its own sidebar panel and Home Assistant
entities for every VM and container.

**[Deutsch weiter unten](#deutsch)**

[![Add repository to Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FIngoPodolak%2Fproxmox-manager)

> **Beta / private project.** Built for my own homelab and shared as-is, without any support promise.
> The app gets root access to Proxmox – read the [security notes](proxmox_manager/DOCS.md#security) first.

![Overview](docs/screenshots/overview.png)

| | |
|---|---|
| ![VM details](docs/screenshots/vm.png) | ![Hardware](docs/screenshots/hardware.png) |
| ![Create a VM](docs/screenshots/create.png) | ![Backups](docs/screenshots/backups.png) |
| ![Maintenance](docs/screenshots/maintenance.png) | ![Setup wizard](docs/screenshots/setup.png) |
| ![Light mode](docs/screenshots/overview-light.png) | ![Protection of the HA VM](docs/screenshots/ha-protection.png) |

<sub>Screenshots with example data.</sub>

## Features

- **Overview** of nodes, storage, VMs and containers with live usage
- **Control**: start, shut down, reboot, stop, reset, pause – with result feedback and "force stop"
- **Create**: wizard for VMs (Windows 11/10, Linux, NAS systems …) and LXC containers
- **Edit hardware**: CPU, RAM, disks (add, grow, move), CD/ISO, network, USB and PCI passthrough, BIOS/UEFI, TPM
- **RDP, VNC and SSH in the browser** straight into the guest OS (Apache Guacamole) – one click from the overview
- **External servers** (PCs, NAS, other servers) with status, Wake-on-LAN and remote access, marked "external"
- **Proxmox console** (noVNC), container terminal and host shell – also remotely through Home Assistant
- **Snapshots and backups**: create, roll back, restore
- **Community Scripts** (community-scripts.org): browse and run in the host shell with one click
- **ISO files**: upload, or let Proxmox download them from a URL
- **Home Assistant entities** via MQTT: status, CPU, RAM, network, IP, switches and buttons – no extra Proxmox integration needed
- **Protection of the Home Assistant VM**: reboot/shutdown only with double confirmation, deletion blocked
- **Cluster aware**: all nodes, migration between nodes
- **Setup wizard**: tests the connection, shows the certificate fingerprint, stores credentials in `secrets.yaml`
- **Maintenance**: CPU/disk temperatures, SMART, ZFS, package updates in containers, notifications
- **Backups**: last backup per guest, schedules, Proxmox Backup Server
- **Dashboard card** `custom:proxmox-manager-card`
- **Credentials in `secrets.yaml`**, certificate fingerprint check, CSRF protection
- Look in the style of Bubble Card, light and dark mode, works on phones

UI languages: German and English (automatic, or option `language`). Translations live in
`web/lang/<language>.json` – new languages are welcome.

## Getting started

1. Add the repository with the button above and install **Proxmox Manager**.
2. Start it and open it from the sidebar – the setup wizard guides you through the connection.

## Bugs and ideas

Please use the [issue forms](https://github.com/IngoPodolak/proxmox-manager/issues/new/choose). The app creates
ready-to-paste diagnostics under *Home Assistant → Diagnostics for bug report* (without passwords).
Security issues: see [SECURITY.md](SECURITY.md).

---

## Deutsch

Proxmox VE direkt aus Home Assistant verwalten – mit eigener Oberfläche in der Seitenleiste und
HA-Entitäten für jede VM und jeden Container.

> **Beta / privates Projekt** – für das eigene Homelab gebaut und so wie es ist geteilt, ohne Support-Versprechen.
> Die App bekommt Root-Zugriff auf Proxmox – bitte vorher die [Sicherheitshinweise](proxmox_manager/DOCS.md#sicherheit) lesen.

- **Übersicht** über Knoten, Speicher, VMs und Container mit Live-Auslastung
- **Steuern**, **Neu anlegen** (VM/LXC), **Hardware ändern**
- **RDP, VNC und SSH im Browser** direkt zum Gastsystem – mit einem Klick aus der Übersicht
- **Externe Server** mit Status, Wake-on-LAN und Fernzugang, als „extern“ gekennzeichnet
- **Proxmox-Konsole**, Container-Terminal und Host-Shell
- **Snapshots und Backups**, **Community Scripts**, **ISO-Dateien** hochladen oder per URL laden
- **HA-Entitäten** über MQTT – keine weitere Proxmox-Integration nötig
- **Schutz der eigenen HA-VM**, **Cluster-fähig**, **Zugangsdaten in der `secrets.yaml`**
- **Einrichtungsassistent**, **Wartung** (Temperaturen, SMART, ZFS, Container-Updates), **Benachrichtigungen**,
  **Backup-Überblick und Zeitpläne**, **Dashboard-Karte**
- Optik im Bubble-Card-Stil, hell und dunkel, auch auf dem Handy; Oberfläche Deutsch und Englisch

**Loslegen:** Repository mit dem Knopf oben hinzufügen, **Proxmox Manager** installieren, starten und in der
Seitenleiste öffnen – der Einrichtungsassistent führt durch die Verbindung.

**Fehler und Ideen:** über die [Issue-Formulare](https://github.com/IngoPodolak/proxmox-manager/issues/new/choose);
die App erzeugt dafür unter *Home Assistant → Diagnose für Fehlermeldung* fertige Angaben ohne Passwörter.

Details: [DOCS.md](proxmox_manager/DOCS.md)

## Lizenz / License

MIT. Enthält / includes: noVNC (MPL-2.0), Apache Guacamole client (Apache-2.0), xterm.js (MIT, downloaded at build time),
logos from Simple Icons (CC0) and Material Design Icons (Apache-2.0). All trademarks belong to their owners.
