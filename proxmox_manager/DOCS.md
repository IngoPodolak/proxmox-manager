# Proxmox Manager (Beta)

*English: see [below](#english).*

> Privates Projekt, ohne Support-Versprechen. Fehler und Wünsche gern als
> [Issue auf GitHub](https://github.com/IngoPodolak/proxmox-manager/issues).

## Einrichtung

1. App installieren, starten und **In der Seitenleiste anzeigen** einschalten.
2. Proxmox Manager öffnen – beim ersten Start erscheint der **Einrichtungsassistent**:
   Adresse des Proxmox-Servers, Benutzer (`root@pam`) und Passwort eingeben, **Verbindung testen**,
   Zertifikat-Fingerabdruck vergleichen, **Speichern**. Der Assistent legt das Passwort in der
   `secrets.yaml` ab, trägt `!secret pvm_proxmox_password` in die Konfiguration ein und startet die App neu.
3. Später ändern: **Home Assistant → Verbindung ändern**.

Wer lieber von Hand einträgt: unter **Konfiguration** `host`, `auth_method`, `username` und `password`
setzen (siehe unten) und die App neu starten.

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

## Wartung, Benachrichtigungen, Backups, Auto-Aus

- **Wartung:** Temperaturen (CPU per SSH zum Host – dort muss `lm-sensors` installiert sein, Knopf in der App),
  Festplatten mit SMART, Temperatur und Lebensdauer, ZFS-Zustand. Container-Updates (apt/apk/dnf) werden alle
  6 Stunden geprüft und lassen sich im Terminal installieren; Community-Script-Container zusätzlich per „App aktualisieren“.
- **Benachrichtigungen:** einstellbar in der Konfiguration (`notify_*`). Mit `notify_service: notify.mobile_app_…`
  kommen sie zusätzlich aufs Handy. Jede Meldung löst das HA-Ereignis `proxmox_manager` aus (Felder `type`, `title`,
  `message`, `id`) – z. B. für eigene Automationen.
- **Backups:** Reiter „Backups“ – letztes Backup je Gast, Zeitpläne (laufen in Proxmox selbst), Proxmox Backup Server.
- **Auto-Aus:** je VM unter „Optionen“ – nach X Stunden mit wenig CPU- und Netzwerklast herunterfahren.

## Dashboard-Karte

Die App legt die Karte unter `/local/proxmox-manager/proxmox-manager-card.js` ab. Einmal als Dashboard-Ressource
(JavaScript-Modul) hinzufügen, dann:

```yaml
type: custom:proxmox-manager-card
title: Server
show_nodes: true
show_external: true
hide_stopped: false
# guests: [101, 103]
```

RDP/VNC/SSH-Knöpfe in der Karte öffnen den Fernzugang direkt (nur für Administratoren).

## Häufige Fragen

**Die VM startet nicht / „Festplatte nicht gefunden“.** Meist hängt noch eine Platte oder ein USB-/PCI-Gerät
an der VM, das es nicht mehr gibt oder das schon an eine andere VM durchgereicht ist. Unter
*VM → Hardware* entfernen.

**Herunterfahren tut nichts (vor allem Windows).** Ohne QEMU-Gast-Agent bekommt das Betriebssystem das
Signal oft nicht. Gast-Agent in der VM installieren (Windows: VirtIO-Treiber-ISO → `virtio-win-guest-tools`)
und unter *Optionen* einschalten. Bis dahin bietet die App nach der Wartezeit **Ausschalten erzwingen** an.

**Keine IP-Adresse / kein RDP-Knopf.** Die IP kommt vom Gast-Agent (VMs) bzw. von Proxmox (Container).
RDP/VNC/SSH-Knöpfe erscheinen, sobald der Port erreichbar ist (Prüfung jede Minute).

**Keine Temperaturen.** Brauchen die Anmeldung als `root@pam` mit Passwort und das Paket `lm-sensors` auf
dem Host – *Wartung → In Shell installieren*.

**„Das Zertifikat von Proxmox hat sich geändert“.** Nach einer Neuinstallation oder einem neuen Zertifikat
normal. Fingerabdruck in Proxmox vergleichen (*Knoten → System → Zertifikate*) und unter *Home Assistant*
bestätigen. Bei unerwarteter Meldung nicht bestätigen.

**„Unknown secret“ beim Speichern.** Home Assistant liest die `secrets.yaml` nur alle paar Sekunden neu ein.
Der Assistent wartet automatisch bis zu zwei Minuten.

**Fehler melden.** *Home Assistant → Diagnose für Fehlermeldung → Kopieren* und in das
[Issue-Formular](https://github.com/IngoPodolak/proxmox-manager/issues/new/choose) einfügen – Passwörter,
Benutzernamen und IP-Adressen sind darin entfernt.

## Sicherheit

Die App verwaltet Proxmox mit vollen Rechten. Bitte diese Punkte kennen:

- **Root-Zugang:** Mit `root@pam` kann die App alles, was die Proxmox-Oberfläche kann – inklusive Host-Shell.
  Die Oberfläche ist nur für **HA-Administratoren** sichtbar und nur über Home Assistant (Ingress) erreichbar;
  direkte Zugriffe auf den Port werden abgelehnt.
- **Zugangsdaten:** Proxmox-Passwort per `!secret` in der Konfiguration, RDP/VNC/SSH-Passwörter landen
  automatisch in der `secrets.yaml`. Achtung: Beides steckt in HA-Backups.
- **Zertifikat:** Proxmox nutzt ein selbst signiertes Zertifikat. Die App merkt sich beim ersten Kontakt dessen
  Fingerabdruck (SHA-256) und **sperrt die Verbindung**, wenn er sich ändert – bis du die Änderung unter
  „Home Assistant“ in der App bestätigst. Noch sicherer: den Fingerabdruck in der Konfiguration unter
  `ssl_fingerprint` fest eintragen (steht im Protokoll und in der App).
- **Fremde Webseiten** können keine Befehle an die App schicken (Schutz gegen CSRF).
- **Host-Netzwerk:** nötig für Wake-on-LAN und den direkten Zugriff auf Geräte im Heimnetz.
- **Community Scripts** stammen von Dritten und laufen als root auf dem Proxmox-Host – vorher ansehen.

---

## English

### Setup

1. Install and start the app, enable **Show in sidebar**.
2. Open Proxmox Manager – on first start the **setup wizard** appears: enter the Proxmox address, user
   (`root@pam`) and password, **test the connection**, compare the certificate fingerprint and **save**.
   The wizard stores the password in `secrets.yaml`, sets `!secret pvm_proxmox_password` in the
   configuration and restarts the app. Change it later under **Home Assistant → Change connection**.

Password login (`root@pam`) is required for the host shell and Community Scripts; API tokens work for
everything else. Two-factor authentication is not supported.

### Protection of the Home Assistant VM

The app detects the VM Home Assistant runs in (MAC or IP address; the QEMU guest agent should be enabled).
Reboot, shutdown, stop, reset, snapshot rollback, restore and removing hardware require a **double
confirmation**; delete is blocked; in Home Assistant this VM only gets sensors, no switches or buttons.

### Home Assistant entities

Requires the Mosquitto broker app and the MQTT integration. Devices are created for the app, every node
(CPU, RAM, uptime, load, updates, storage), every VM/container (running, status, CPU, RAM, network, disk
I/O, uptime, IP, plus switch and buttons) and every external server (online, Wake-on-LAN button).
Entity IDs start with `pvm_<id>_…`, e.g. `button.pvm_101_neustart` (reboot).

### Remote access (RDP, VNC, SSH)

Direct access to the guest OS in the browser via Apache Guacamole. Open ports are detected every minute
and shown as buttons on the overview tiles. Per-VM settings (address, ports, user, password, keyboard
layout) under **VM → Fernzugang**. Passwords are stored in `secrets.yaml` (`pvm_…` entries).

### External servers

Overview → **Externe Server → Server hinzufügen**: PCs, NAS or other servers outside Proxmox with online
status, Wake-on-LAN (MAC address needed) and RDP/VNC/SSH.

### FAQ

- **VM does not start:** usually a disk, USB or PCI device that no longer exists or is passed through to
  another VM – remove it under *VM → Hardware*.
- **Shutdown does nothing (Windows):** install the QEMU guest agent (VirtIO ISO → `virtio-win-guest-tools`)
  and enable it under *Options*; meanwhile the app offers **force stop** after the timeout.
- **No temperatures:** need `root@pam` password login and `lm-sensors` on the host (*Maintenance*).
- **Certificate changed:** normal after reinstalling or a new certificate – compare and confirm under
  *Home Assistant*; do not confirm if unexpected.
- **Report a bug:** *Home Assistant → Diagnostics for bug report → Copy* and paste it into the
  [issue form](https://github.com/IngoPodolak/proxmox-manager/issues/new/choose).

The interface follows the light/dark mode of the browser; the sun/moon button switches manually.

### Security

See [SECURITY.md](https://github.com/IngoPodolak/proxmox-manager/blob/main/SECURITY.md) and the German section „Sicherheit“ above: admin-only, ingress-only, credentials in `secrets.yaml`,
certificate fingerprint pinning (`ssl_fingerprint`) and change detection, CSRF protection, host network
for Wake-on-LAN. Community Scripts are third-party code running as root on the Proxmox host.
