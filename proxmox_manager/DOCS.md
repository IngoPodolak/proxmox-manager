# Proxmox Manager

## Einrichtung

1. Unter **Konfiguration** eintragen:
   - **Proxmox-Host**: IP-Adresse des Proxmox-Servers, z. B. `192.168.0.10`
   - **Anmeldung** `password`, **Benutzer** `root@pam`, **Passwort**
2. App starten und **In der Seitenleiste anzeigen** einschalten.

### Benutzer/Passwort oder API-Token?

| | Benutzer + Passwort (`root@pam`) | API-Token |
|---|---|---|
| VMs/Container steuern, anlegen, ändern | ✓ | ✓ (je nach Rechten) |
| Konsole (noVNC), Container-Terminal | ✓ | ✓ |
| **Host-Shell und Community Scripts** | ✓ | ✗ (Proxmox erlaubt das nur für root@pam) |
| PCI-Durchreichung | ✓ | eingeschränkt |

Empfehlung: `root@pam` mit Passwort. Zwei-Faktor-Anmeldung wird nicht unterstützt.

### Zugangsdaten in der secrets.yaml

Statt des Passworts kann in der Konfiguration ein Verweis auf die `secrets.yaml` von Home Assistant
stehen – **mit Anführungszeichen**:

```yaml
password: "!secret proxmox_password"
```

und in `/homeassistant/secrets.yaml`:

```yaml
proxmox_password: "mein-passwort"
```

Das geht auch für `token_secret`, `username`, `token_id` und `host`.

Zugangsdaten für **RDP, VNC und SSH** (je VM bzw. externem Server) legt die App automatisch in der
`secrets.yaml` ab – als Einträge `pvm_…` unter der Überschrift „Proxmox Manager (automatisch verwaltet)“.
Die App merkt sich nur den Verweis. Eigene Einträge der Datei bleiben unverändert. In die Passwortfelder
kann man auch selbst `!secret mein_eintrag` schreiben, um einen vorhandenen Eintrag zu nutzen.
Bereits in der App gespeicherte Passwörter (Version 0.2.0) werden beim Start automatisch dorthin verschoben.

**API-Token anlegen** (falls gewünscht): Proxmox → Rechenzentrum → Berechtigungen → API-Token →
Hinzufügen, Benutzer `root@pam`, Token-ID z. B. `homeassistant`, Haken „Privilege Separation“ entfernen.
In der App: `auth_method: token`, `token_id: root@pam!homeassistant`, `token_secret: <Geheimnis>`.

### Cluster

Die App liest den ganzen Cluster über einen Knoten. Unter **Weitere Cluster-Knoten** können zusätzliche
Adressen stehen – fällt der erste Knoten aus, wird automatisch der nächste benutzt.

## Schutz der Home-Assistant-VM

Die App erkennt selbst, in welcher VM dieses Home Assistant läuft (über MAC- bzw. IP-Adresse; dafür
sollte in der HA-VM der QEMU-Gast-Agent aktiv sein – bei HAOS ist er eingebaut). Alternativ die ID unter
**ID der Home-Assistant-VM** eintragen.

Für diese VM gilt:
- Neustart, Herunterfahren, Ausschalten, Reset, Snapshot-Rücksprung, Wiederherstellen und Entfernen von
  Hardware nur mit **doppelter Bestätigung** (Hinweis abhaken + Namen der VM eintippen).
- **Löschen** und **In Vorlage umwandeln** sind gesperrt.
- In Home Assistant gibt es für diese VM **nur Sensoren**, keine Schalter oder Tasten – so kann sich HA
  nicht versehentlich per Automation selbst ausschalten.
- Achtung: Nach **Herunterfahren** kann HA die VM nicht selbst wieder starten – dann nur über die
  Proxmox-Oberfläche (Port 8006) oder am Server.

## Home-Assistant-Entitäten

Voraussetzung: Mosquitto-Broker-Add-on und MQTT-Integration. Die App legt automatisch an:

- **Proxmox Manager**: Verbunden, VMs laufend, Container laufend, (Cluster-Quorum)
- **je Knoten**: Online, CPU, RAM, RAM belegt/gesamt, Laufzeit, Last, Updates verfügbar, PVE-Version,
  Kernel, Belegung und freier Platz je Speicher
- **je VM/Container**: Läuft, Status, CPU, RAM, RAM belegt, Netzwerk empfangen/gesendet, Datenträger
  lesen/schreiben, Laufzeit, IP-Adresse, Knoten – plus Schalter **Eingeschaltet** und Tasten **Starten,
  Neustart, Herunterfahren, Ausschalten erzwingen, Zurücksetzen**

Die Entitäts-IDs beginnen mit `pvm_<ID>_…`, z. B. `button.pvm_101_neustart`, `sensor.pvm_101_cpu`.
Einzelne Gäste lassen sich unter **Home Assistant** in der Oberfläche ausblenden. Schalter und Tasten
können in der Konfiguration ganz abgeschaltet werden (**Schalter und Tasten anlegen**).

Beispiel – Test-VM jede Nacht herunterfahren:

```yaml
triggers:
  - trigger: time
    at: "02:00:00"
actions:
  - action: button.press
    target:
      entity_id: button.pvm_103_herunterfahren
```

## Proxmox-Konsole und Shell

- **VMs**: Bildschirm per noVNC, mit Strg+Alt+Entf, Windows-Taste, F-Tasten, Vollbild. Das
  Tastaturlayout im Gast sollte zum eigenen passen (Optionen → Tastaturlayout, z. B. `de`).
- **Container**: Terminal (xterm.js) mit Einfügen aus der Zwischenablage.
- **Host-Shell**: Übersicht → Knoten → **Shell**.
- Alles läuft über Home Assistant (Ingress) – Proxmox muss dafür nicht von außen erreichbar sein.

## Community Scripts

Unter **Community Scripts** sind alle Skripte von [community-scripts.org](https://community-scripts.org)
(Container, VMs, Proxmox-Werkzeuge) durchsuchbar. **In Shell ausführen** öffnet die Host-Shell und gibt
den Befehl automatisch ein; die Fragen des Skripts beantwortet man im Terminal. Die Liste wird alle
12 Stunden aus GitHub aktualisiert.

## ISO-Dateien

**Speicher → ISO hinzufügen**: entweder direkt per Internetadresse auf Proxmox laden (am schnellsten)
oder vom eigenen Rechner hochladen. Für Windows-VMs zusätzlich das VirtIO-Treiber-ISO laden:
`https://fedorapeople.org/groups/virt/virtio-win/direct-downloads/stable-virtio/virtio-win.iso`

## Fernzugang: RDP, VNC und SSH

Neben der Proxmox-Konsole gibt es den direkten Zugang zum Betriebssystem im Gast – wie ein
Remotedesktop-Programm, aber im Browser (Technik: Apache Guacamole, läuft in der App):

- **RDP** für Windows (volle Auflösung, passt sich dem Fenster an, Zwischenablage, Ton)
- **VNC** für Linux-Desktops, Macs, NAS-Systeme
- **SSH** als Terminal

Die App prüft jede Minute, welche dieser Ports in einer laufenden VM offen sind. Die passenden Knöpfe
(**RDP**, **VNC**, **SSH**) erscheinen dann direkt auf der Kachel in der Übersicht – ein Klick öffnet
das Fenster. Unter **VM → Fernzugang** lassen sich Adresse, Ports, Benutzer, Passwort, Tastaturlayout
und der Standard-Zugang festlegen. Ohne gespeichertes Passwort fragt das Fenster beim Verbinden.

Im Gast muss der Dienst aktiv sein: Windows → Einstellungen → System → Remotedesktop (Windows Pro/Server),
Linux → `openssh-server` bzw. ein VNC-Server.

## Externe Server

Unter **Übersicht → Externe Server → Server hinzufügen** lassen sich Rechner außerhalb von Proxmox
eintragen (PCs, NAS, andere Server). Sie erscheinen in der Übersicht mit der Kennzeichnung **extern** und bieten:

- **Status** online/offline (Prüfung alle 30 Sekunden über die eingetragenen Ports)
- **Wecken** per Wake-on-LAN (MAC-Adresse eintragen; im BIOS/Netzwerkkarte muss WOL aktiv sein)
- **RDP, VNC, SSH** im Browser wie bei den VMs
- In Home Assistant ein Gerät „<Name> (extern)“ mit **Online**-Sensor und Taste **Einschalten (Wake-on-LAN)**

Herunterfahren externer Rechner ist (noch) nicht eingebaut.

## Noch nicht enthalten

- Firewall-, Benutzer- und Speicherverwaltung von Proxmox selbst (dafür weiter die Proxmox-Oberfläche)
