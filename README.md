# Proxmox Manager for Home Assistant (Beta)

Manage Proxmox VE right from Home Assistant – with its own sidebar panel and Home Assistant
entities for every VM and container.

**[Deutsch weiter unten](#deutsch)**

[![Add repository to Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FIngoPodolak%2Fproxmox-manager)

> **Beta / private project.** Built for my own homelab and shared as-is, without any support promise.
> The app gets root access to Proxmox – read the [security notes](proxmox_manager/DOCS.md#security) first.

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
- **Credentials in `secrets.yaml`**, certificate fingerprint check, CSRF protection

UI language: German (English planned).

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

Details: [DOCS.md](proxmox_manager/DOCS.md)

## Lizenz / License

MIT. Enthält / includes: noVNC (MPL-2.0), Apache Guacamole client (Apache-2.0), xterm.js (MIT, downloaded at build time).
