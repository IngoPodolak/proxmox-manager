# Änderungen

## 0.2.0
- Fernzugang per **RDP, VNC und SSH** im Browser (Apache Guacamole) – Schnellzugriff direkt auf den Kacheln
  der Übersicht, automatische Erkennung offener Ports, Zugangsdaten je VM speicherbar
- **Externe Server** (außerhalb von Proxmox): Status, Wake-on-LAN, RDP/VNC/SSH, eigene HA-Geräte
- Basis-Image jetzt `guacamole/guacd:1.6.0`; App läuft im Host-Netzwerk (für Wake-on-LAN)

## 0.1.0
- Erste Version: Übersicht, Steuern, Anlegen (VM/LXC), Hardware, Optionen, Snapshots, Backups,
  noVNC-Konsole, Terminal/Host-Shell, Community Scripts, ISO-Upload/-Download, Aufgaben,
  MQTT-Entitäten, Schutz der eigenen HA-VM, Cluster-Unterstützung.
