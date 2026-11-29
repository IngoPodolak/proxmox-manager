# Proxmox Manager für Home Assistant

Proxmox VE direkt aus Home Assistant verwalten – mit eigener Oberfläche in der Seitenleiste und
HA-Entitäten für jede VM und jeden Container.

[![Repository zu Home Assistant hinzufügen](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FIngoPodolak%2Fproxmox-manager)

## Funktionen

- **Übersicht** über Knoten, Speicher, VMs und Container mit Live-Auslastung
- **Steuern**: Starten, Herunterfahren, Neustarten, Ausschalten, Reset, Pausieren
- **Neu anlegen**: Assistent für VMs (Windows 11/10, Linux, NAS-Systeme …) und Container
- **Hardware ändern**: CPU, RAM, Festplatten (hinzufügen, vergrößern, verschieben), CD/ISO, Netzwerk, USB- und PCI-Durchreichung, BIOS/UEFI, TPM
- **RDP, VNC und SSH im Browser** direkt zum Gastsystem – mit einem Klick aus der Übersicht
- **Externe Server** (PCs, NAS, andere Server) mit Status, Wake-on-LAN und Fernzugang, als „extern“ gekennzeichnet
- **Proxmox-Konsole im Browser**: Bildschirm (noVNC) mit Strg+Alt+Entf, Terminal für Container, Host-Shell – auch von unterwegs über HA
- **Snapshots und Backups** anlegen, zurückspringen, wiederherstellen
- **Community Scripts** (community-scripts.org) durchsuchen und mit einem Klick in der Host-Shell starten
- **ISO-Dateien** hochladen oder direkt per Internetadresse auf Proxmox laden
- **Home-Assistant-Entitäten** über MQTT: Status, CPU, RAM, Netzwerk, IP, Schalter und Tasten – keine weitere Proxmox-Integration nötig
- **Schutz der eigenen HA-VM**: Neustart/Herunterfahren nur mit doppelter Bestätigung, Löschen gesperrt
- **Cluster-fähig**: alle Knoten, Verschieben (Migration) zwischen Knoten

Details siehe [DOCS.md](proxmox_manager/DOCS.md).
