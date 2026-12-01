# Änderungen

## 0.8.0
- **10 Designs wie in RAIDPool**: Bubble dunkel/hell, Bernstein-Glas, OLED schwarz, OLED rot (Amoled),
  HA Standard dunkel/hell, Mushroom dunkel/hell und „Folgt HA-Theme“ (übernimmt das aktive HA-Theme live)
- **Milchglas** in vier Stufen (automatisch, aus, leicht, mittel, stark); auf schwachen Geräten ohne Unschärfe
- Auswahl über den Paletten-Knopf oben rechts, je ein Design für hell und dunkel, gespeichert pro Browser

## 0.7.0
- **Logos** statt Standard-Symbolen: Windows, Home Assistant, Ubuntu, Debian, Pi-hole, Docker, Plex, Synology u. v. m.
  (erkannt aus Name, Tags oder Betriebssystem); Proxmox-Logo für den Server
- **Sanfte Bewegung**: Karten blenden beim Reiterwechsel ein, Kacheln heben sich beim Überfahren, Dialoge ploppen auf,
  laufende Gäste pulsieren leicht – aus bei „Bewegung reduzieren“
- **Konsole, Shell und Fernzugang** im Bubble-Card-Stil
- Handy: Werte in den Kacheln werden nicht mehr abgeschnitten
- Assistent: nach dem Speichern kurze Erfolgsmeldung

## 0.6.2
- Assistent: eingegebenes Passwort ging nach „Verbindung testen“ verloren (dann wäre beim Speichern das alte geblieben); Hinweis im Passwortfeld nicht mehr abgeschnitten
- SSH: keine Fehlermeldung mehr im Protokoll beim Beenden der App

## 0.6.1
- Hinweis „Passwort in secrets.yaml verschieben“ erschien fälschlich, obwohl schon !secret eingetragen war

## 0.6.0
- **Neue Optik im Bubble-Card-Stil** (wie RAIDPool): runde Karten und Knöpfe, Kacheln mit Füllstand,
  VMs/Container als Bubble-Buttons, hell/dunkel umschaltbar, besser auf dem Handy
- **Einrichtungsassistent**: Verbindung testen, Zertifikat vergleichen, Zugangsdaten automatisch in die
  `secrets.yaml` – beim ersten Start und unter *Home Assistant → Verbindung ändern*
- **Übersetzung über Sprachdateien** (`web/lang/en.json`), ganze Sätze statt Wortersetzung; automatische Prüfung
- **Diagnose für Fehlermeldungen** (ohne Passwörter/IP-Adressen), Issue-Formulare, SECURITY.md, FAQ in der Doku
- Automatische Tests in GitHub Actions

## 0.5.4
- Versionsanzeige im Protokoll korrigiert

## 0.5.3
- Fertige Images von ghcr.io: Installation und Updates dauern nur noch Sekunden statt Minuten

## 0.5.2
- Proxmox-Passwort per Knopf in die `secrets.yaml` verschieben (Eintrag `pvm_proxmox_password`)

## 0.5.1
- Protokoll: SSH-Verbindungsmeldungen ausgeblendet

## 0.5.0 (Beta)
- **Englische Oberfläche** (Option `language`: auto/de/en)
- **Benachrichtigungen**: VM/Container unerwartet beendet, Backup fehlgeschlagen, Speicher fast voll, neue Updates,
  Temperatur/SMART/ZFS, Leerlauf-Abschaltung – als HA-Meldung, optional ans Handy, plus HA-Ereignis `proxmox_manager`
- **Wartung**: CPU-Temperatur (per SSH, lm-sensors), Festplatten mit SMART/Temperatur/Lebensdauer, ZFS-Zustand,
  Paket-Updates in Containern und App-Update für Community-Script-Container
- **Backups**: Überblick „letztes Backup“ je Gast, Zeitpläne anlegen/bearbeiten/ausführen, Proxmox Backup Server einbinden
- **Auto-Aus**: Testsysteme nach einstellbarer Leerlaufzeit automatisch ausschalten
- **Externe Server herunterfahren** per SSH (Linux, Windows mit OpenSSH)
- **Dashboard-Karte** `custom:proxmox-manager-card` (wird automatisch nach /local/proxmox-manager/ kopiert)
- Neue Entitäten: CPU-/Plattentemperatur, SMART, ZFS, letztes Backup, Paket-Updates, Übersicht

## 0.4.0 (Beta)
- Sicherheit: Schutz gegen Befehle fremder Webseiten (CSRF), Prüfung von Knoten-/Speichernamen,
  Zertifikat-Fingerabdruck wird gemerkt und bei Änderung gesperrt, optional fest vorgebbar (`ssl_fingerprint`)
- Community Scripts: Symbole ohne eingebettetes Skript (Schutz vor eingeschleustem Code)
- Doku zweisprachig (Deutsch/English), App als Beta gekennzeichnet
- Images werden auf GitHub automatisch gebaut (Vorbereitung für schnellere Updates)

## 0.3.6
- „Medium wechseln“/CD-Laufwerk: Knopf „ISO hinzufügen“ direkt im Dialog (Upload oder Internetadresse)

## 0.3.5
- Ein-/Ausschalten: Die App wartet auf das Ergebnis; schlägt Herunterfahren/Neustart fehl (z. B. Gast reagiert
  nicht), erscheint eine Meldung mit „Ausschalten erzwingen“ bzw. „Zurücksetzen“

## 0.3.4
- Bestätigung der HA-VM: Groß-/Kleinschreibung beim Namen egal, Hinweis zeigt den erwarteten Namen
- Aktionen und abgelehnte Aktionen stehen jetzt im Protokoll der App

## 0.3.3
- Behoben: App blieb in HA auf „startet“ – eigene Statusprüfung meldet „bereit“, sobald die Oberfläche läuft

## 0.3.2
- Behoben: App hing bis zu 5 Minuten auf „startet“ (Statusprüfung des guacd-Basis-Images abgeschaltet)
- guacd nutzt jetzt Port 48222, damit ein vorhandenes Guacamole-Add-on (Port 4822) nicht stört

## 0.3.1
- Behoben: Start schlug fehl, wenn Port 8097 auf dem Host schon belegt war – der Port wird jetzt
  von Home Assistant frei vergeben

## 0.3.0
- Zugangsdaten für RDP/VNC/SSH liegen jetzt in der `secrets.yaml` von Home Assistant (Einträge `pvm_…`),
  vorhandene werden automatisch dorthin verschoben; eigene Verweise `!secret name` möglich
- `!secret` in der App-Konfiguration (Proxmox-Passwort, Token) wird zusätzlich von der App aufgelöst

## 0.2.0
- Fernzugang per **RDP, VNC und SSH** im Browser (Apache Guacamole) – Schnellzugriff direkt auf den Kacheln
  der Übersicht, automatische Erkennung offener Ports, Zugangsdaten je VM speicherbar
- **Externe Server** (außerhalb von Proxmox): Status, Wake-on-LAN, RDP/VNC/SSH, eigene HA-Geräte
- Basis-Image jetzt `guacamole/guacd:1.6.0`; App läuft im Host-Netzwerk (für Wake-on-LAN)

## 0.1.0
- Erste Version: Übersicht, Steuern, Anlegen (VM/LXC), Hardware, Optionen, Snapshots, Backups,
  noVNC-Konsole, Terminal/Host-Shell, Community Scripts, ISO-Upload/-Download, Aufgaben,
  MQTT-Entitäten, Schutz der eigenen HA-VM, Cluster-Unterstützung.
