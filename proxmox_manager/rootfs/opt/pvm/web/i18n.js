"use strict";
// Englische Oberfläche: übersetzt die (deutsch geschriebene) Oberfläche beim Anzeigen.
// Sprache: App-Option „language“ (auto/de/en); bei „auto“ die Sprache des Browsers.
(function () {
  let lang = "de";
  try { lang = localStorage.getItem("pvm_lang") || ""; } catch (e) { /* egal */ }
  if (!lang || lang === "auto") lang = (navigator.language || "de").toLowerCase().startsWith("de") ? "de" : "en";
  window.PVM_LANG = lang;
  window.PVM_LOCALE = lang === "en" ? "en-GB" : "de-DE";
  document.documentElement.lang = lang;
  if (lang !== "en") return;

  const D = {
    // Navigation & allgemein
    "Übersicht": "Overview", "Neu anlegen": "Create", "Community Scripts": "Community Scripts", "Speicher": "Storage",
    "Aufgaben": "Tasks", "Home Assistant": "Home Assistant", "Backups": "Backups", "Wartung": "Maintenance",
    "Abbrechen": "Cancel", "Schließen": "Close", "Speichern": "Save", "Löschen": "Delete", "Entfernen": "Remove",
    "Bearbeiten": "Edit", "Hinzufügen": "Add", "Übernehmen": "Apply", "Bestätigen": "Confirm", "Weiter": "Continue",
    "Aktualisieren": "Refresh", "Ausführen": "Run", "Verbinden": "Connect", "Anpassen": "Fit", "Vollbild": "Fullscreen",
    "Neu verbinden": "Reconnect", "Einfügen": "Paste", "Lade …": "Loading …", "Fehler: ": "Error: ", "Fehler": "Error",
    "Gespeichert": "Saved", "Gelöscht": "Deleted", "Entfernt": "Removed", "Zurückgesetzt": "Reset done",
    "Keine Treffer": "No matches", "Keine Daten": "No data", "Keine Änderungen": "No changes", "Leer": "Empty",
    "Alle": "All", "Laufend": "Running", "Gestoppt": "Stopped", "VMs": "VMs", "z. B.": "e.g.", "Auto-Aus": "Auto-off",
    "Speicher ": "Storage ", "bzw.": "or", "und": "and",
    "Suchen: Name, ID, Tag, IP …": "Search: name, ID, tag, IP …", "Vorlagen": "Templates", "Vorlage": "Template",
    "läuft": "running", "gestoppt": "stopped", "pausiert": "paused", "angehalten": "suspended", "unbekannt": "unknown",
    "aus": "off", "aktiv": "active", "Aktiv": "Active", "nie": "never", "heute": "today", "gestern": "yesterday",
    "seit": "for", "Kerne": "cores", "Kern": "core", "Festplatte": "Disk", "Festplatten": "Disks", "Arbeitsspeicher": "Memory",
    "Knoten": "Node", "Status": "Status", "Name": "Name", "Typ": "Type", "Größe": "Size", "Datum": "Date", "Notiz": "Note",
    "Notizen": "Notes", "Beschreibung": "Description", "Benutzer": "User", "Passwort": "Password", "Port": "Port",
    "Modus": "Mode", "Version": "Version", "Optionen": "Options", "Hardware": "Hardware", "Konsole": "Console",
    "Fernzugang": "Remote access", "Netzwerk": "Network", "Prozessor": "Processor", "Grafik": "Display", "Maschine": "Machine",
    "Starten": "Start", "Herunterfahren": "Shut down", "Neustart": "Reboot", "Neustarten": "Reboot", "Ausschalten erzwingen": "Force stop",
    "Zurücksetzen (Reset)": "Reset", "Zurücksetzen": "Reset", "Pausieren": "Pause", "Fortsetzen": "Resume", "Klonen": "Clone",
    "Wecken": "Wake", "Shell": "Shell", "Updates": "Updates", "Updates anzeigen": "Show updates", "Jetzt prüfen": "Check now",
    "Erweitert": "Advanced", "Allgemein": "General", "Ressourcen": "Resources", "Zugang": "Access", "Tags": "Tags",
    "erledigt": "done", "fehlgeschlagen": "failed", "verbunden": "connected", "nicht verbunden": "not connected",
    "getrennt": "disconnected", "Verbinde …": "Connecting …", "Verbinde mit": "Connecting to", "extern": "external",
    "online": "online", "offline": "offline", "prüfe …": "checking …", "aktuell": "up to date", "keine": "none", "keins": "none",
    "frei": "free", "Frei": "Free", "Belegt": "Used", "Systemplatte": "System disk", "Last": "Load", "dieses HA": "this HA",
    "Gast-Agent nicht aktiv": "Guest agent not running", "Betriebssystem": "Operating system", "Autostart": "Autostart",
    "ja": "yes", "nein": "no", "Laufzeit": "Uptime", "IP-Adresse": "IP address", "Datenträger": "Disk I/O", "Verlauf": "History",
    "Stunde": "Hour", "Tag": "Day", "Woche": "Week", "Monat": "Month", "zugewiesen": "assigned", "belegt": "used",
    "empfangen": "received", "gesendet": "sent", "lesen": "read", "schreiben": "write", "Weitere Aktionen": "More actions",
    "Mehr": "More", "Die App antwortet nicht": "The app is not responding", "Proxmox meldet einen Fehler": "Proxmox reports an error",
    "Verbinde mit Proxmox …": "Connecting to Proxmox …", "Noch keine VMs oder Container": "No VMs or containers yet",
    "Externe Server": "External servers", "Server hinzufügen": "Add server", "Externen Server hinzufügen": "Add external server",
    "Rechner außerhalb von Proxmox (PCs, NAS, andere Server) hier eintragen – mit Status, Wake-on-LAN und RDP/VNC/SSH im Browser.": "Add machines outside Proxmox (PCs, NAS, other servers) – with status, Wake-on-LAN and RDP/VNC/SSH in the browser.",
    "Proxmox-Konsole": "Proxmox console", "Herunterfahren (SSH)": "Shut down (SSH)", "Per Wake-on-LAN einschalten": "Power on via Wake-on-LAN",
    "Wird bei Leerlauf automatisch ausgeschaltet": "Shut down automatically when idle", "Paket-Updates im Container": "Package updates in container",
    "Diese VM bzw. dieser Container existiert nicht (mehr).": "This VM or container does not exist (anymore).",
    "Noch nicht eingerichtet.": "Not set up yet.", "Bitte in Home Assistant unter": "Please enter the Proxmox server address and credentials in Home Assistant under",
    "Einstellungen → Apps → Proxmox Manager → Konfiguration": "Settings → Apps → Proxmox Manager → Configuration",
    "die Adresse des Proxmox-Servers und die Zugangsdaten eintragen und die App neu starten.": "and restart the app.",
    "Sicherheitswarnung": "Security warning", "Das Zertifikat von Proxmox": "The Proxmox certificate",
    "hat sich geändert. Das passiert nach einer Neuinstallation oder einem neuen Zertifikat – oder wenn sich jemand im Netz dazwischenschaltet. Die App sendet das Passwort so lange nicht. Prüfen und bestätigen unter": "has changed. This happens after a reinstall or a new certificate – or if someone intercepts your network. The app will not send the password until you check and confirm under",
    // Aktionen / Bestätigungen
    "Herunterfahren: ": "Shut down: ", "Neustarten?": "Reboot?", "herunterfahren?": "shut down?", "neu starten?": "reboot?",
    "wird sofort": "will immediately be", "ausgeschaltet": "powered off", "zurückgesetzt": "reset",
    "– wie Stecker ziehen. Nicht gespeicherte Daten im Gast gehen verloren.": "– like pulling the plug. Unsaved data in the guest is lost.",
    "⚠ Home-Assistant-VM": "⚠ Home Assistant VM", "“ ist die VM, in der dieses Home Assistant läuft.": "” is the VM this Home Assistant runs in.",
    "unterbricht Home Assistant – Automationen, Dashboards und auch diese Oberfläche sind weg, bis HA wieder läuft.": "interrupts Home Assistant – automations, dashboards and this UI are gone until HA is back.",
    "Ich habe verstanden, dass Home Assistant dabei unterbrochen wird.": "I understand that Home Assistant will be interrupted.",
    "Zweite Bestätigung": "Second confirmation", "Zum Bestätigen bitte den Namen der VM genau eingeben": "To confirm, type the exact name of the VM",
    "– wirklich": "– really", "Name stimmt nicht überein (erwartet": "Name does not match (expected", "abgebrochen": "cancelled",
    "Nach dem Ausschalten kann Home Assistant die VM": "After powering off, Home Assistant", "nicht selbst wieder starten": "cannot start the VM itself again",
    "– das geht dann nur über die Proxmox-Oberfläche (Port 8006) oder am Server.": "– only via the Proxmox UI (port 8006) or at the server.",
    "Nach dem Neustart ist Home Assistant in der Regel nach 1–3 Minuten wieder erreichbar.": "After the reboot Home Assistant is usually back within 1–3 minutes.",
    "Das Gastsystem hat nicht reagiert. Abhilfe: im Gast den QEMU-Gast-Agent installieren (Windows: VirtIO-Gasttools) und unter Optionen aktivieren.": "The guest did not respond. Fix: install the QEMU guest agent in the guest (Windows: VirtIO guest tools) and enable it under Options.",
    "Herunterfahren fehlgeschlagen": "Shutdown failed", "Neustarten fehlgeschlagen": "Reboot failed",
    "Ich habe verstanden, dass alle Gäste auf": "I understand that all guests on", "beendet werden.": "will be stopped.",
    "Dabei werden": "This stops", "alle VMs und Container": "all VMs and containers", "auf diesem Server beendet": "on this server",
    "auch dieses Home Assistant": "including this Home Assistant", "Zur Bestätigung den Knotennamen eingeben": "Type the node name to confirm",
    "Danach muss der Server von Hand (Einschaltknopf/WOL) wieder eingeschaltet werden.": "Afterwards the server must be powered on manually (power button/WOL).",
    "Server neu starten": "Reboot server", "Server herunterfahren": "Shut down server", "Shell öffnen": "Open shell",
    "Name stimmt nicht – abgebrochen": "Name does not match – cancelled", "ID stimmt nicht – abgebrochen": "ID does not match – cancelled",
    // Detail
    "Grafische Konsole (noVNC)": "Graphical console (noVNC)", "Serielle Konsole": "Serial console", "Auf anderen Knoten verschieben": "Migrate to another node",
    "In Vorlage umwandeln": "Convert to template", "Zuerst ausschalten": "Power off first", "Endgültig löschen": "Delete permanently",
    "mit allen Festplatten": "including all disks", "endgültig gelöscht. Backups bleiben erhalten.": "deleted permanently. Backups are kept.",
    "Zur Bestätigung die ID eingeben": "Type the ID to confirm", "wird gelöscht …": "is being deleted …",
    "“ wird zu einer Vorlage. Vorlagen kann man nicht mehr starten, nur noch klonen. Das lässt sich nicht rückgängig machen.": "” becomes a template. Templates cannot be started, only cloned. This cannot be undone.",
    "Neue ID": "New ID", "Zielknoten": "Target node", "wie Original": "same as original", "Vollständige Kopie": "Full clone",
    "Unabhängig vom Original. Ohne Haken: verknüpfter Klon (nur bei Vorlagen, spart Platz).": "Independent of the original. Unchecked: linked clone (templates only, saves space).",
    "Klonen gestartet – Fortschritt unter „Aufgaben“": "Clone started – see “Tasks”", "verschieben": "migrate",
    "Die VM wird im laufenden Betrieb verschoben (Live-Migration).": "The VM is migrated while running (live migration).",
    "Der Container wird kurz neu gestartet.": "The container is restarted briefly.", "Lokale Festplatten mitkopieren": "Copy local disks",
    "Verschieben": "Migrate", "Verschieben gestartet – Fortschritt unter „Aufgaben“": "Migration started – see “Tasks”",
    "Betriebssystem-Vorlage": "OS template", "Notizen": "Notes", "Einige Änderungen werden erst nach einem Neustart (Herunterfahren + Starten) wirksam.": "Some changes take effect only after a restart (shut down + start).",
    "wird beim nächsten Neustart entfernt": "will be removed at next restart", "wird beim nächsten Neustart hinzugefügt": "will be added at next restart",
    "nach Neustart": "after restart", "BIOS / Maschine": "BIOS / machine", "SCSI-Controller": "SCSI controller",
    "Ballooning aus": "ballooning off", "mindestens": "at least", "Limit": "limit", "kein Medium": "no media",
    "Medium wechseln": "Change media", "Vergrößern": "Grow", "Trennen": "Detach", "Unbenutzt": "Unused", "Anhängen": "Attach",
    "EFI-Speicher": "EFI disk", "TPM-Speicher": "TPM state", "Systemlaufwerk": "Root disk", "Mount-Punkt": "Mount point",
    "Hinzufügen:": "Add:", "CD/DVD-Laufwerk": "CD/DVD drive", "Netzwerkkarte": "Network card", "USB-Gerät": "USB device",
    "PCI-Gerät": "PCI device", "Serielle Schnittstelle": "Serial port", "Sockel": "Sockets", "Kerne pro Sockel": "Cores per socket",
    "CPU-Typ": "CPU type", "CPU-Limit (0 = keins)": "CPU limit (0 = none)", "NUMA aktivieren": "Enable NUMA",
    "„host“ = volle Leistung, aber keine Live-Migration zu anderer CPU": "“host” = full performance, but no live migration to a different CPU",
    "Arbeitsspeicher (MiB)": "Memory (MiB)", "z. B. 4096 = 4 GiB, 8192 = 8 GiB": "e.g. 4096 = 4 GiB, 8192 = 8 GiB",
    "Mindestens (Ballooning, MiB)": "Minimum (ballooning, MiB)", "0 = Ballooning aus. Leer = Standard.": "0 = ballooning off. Empty = default.",
    "Swap (MiB)": "Swap (MiB)", "BIOS und Maschinentyp": "BIOS and machine type", "SeaBIOS (klassisch)": "SeaBIOS (legacy)",
    "Für UEFI zusätzlich einen EFI-Speicher hinzufügen. Ein Wechsel kann verhindern, dass das installierte System startet.": "For UEFI also add an EFI disk. Switching may prevent the installed OS from booting.",
    "Grafikkarte": "Graphics card", "Standard": "Default", "Standard-VGA": "Standard VGA", "Keine": "None", "Grafikspeicher (MiB, optional)": "Video memory (MiB, optional)",
    "Empfohlen: virtio-scsi-single": "Recommended: virtio-scsi-single", "Anschluss": "Bus", "IDE (empfohlen)": "IDE (recommended)",
    "ISO-Datei": "ISO file", "ISO fehlt?": "ISO missing?", "ISO hinzufügen (Upload oder Internetadresse)": "Add ISO (upload or URL)",
    "CD/DVD-Laufwerk hinzufügen": "Add CD/DVD drive", "Aktuelle Größe": "Current size", "Um wie viele GiB vergrößern?": "Grow by how many GiB?",
    "Verkleinern ist nicht möglich. Im Gastsystem muss danach ggf. noch die Partition erweitert werden.": "Shrinking is not possible. You may need to extend the partition inside the guest afterwards.",
    "Ziel-Speicher": "Target storage", "Original danach löschen": "Delete original afterwards",
    "Einstellungen im Proxmox-Format (durch Komma getrennt), z. B.": "Settings in Proxmox format (comma separated), e.g.",
    "Die Festplatte wird getrennt und erscheint danach als „unbenutzt“ – die Daten bleiben erhalten, bis du sie dort löschst.": "The disk is detached and then shows as “unused” – data is kept until you delete it there.",
    "Festplatte löschen": "Delete disk", "Festplatte anhängen": "Attach disk", "Als Mount-Punkt anhängen": "Attach as mount point",
    "Pfad im Container": "Path in container", "Festplatte hinzufügen": "Add disk", "SCSI (empfohlen)": "SCSI (recommended)",
    "SATA (ohne Treiber)": "SATA (no driver needed)", "Größe (GiB)": "Size (GiB)", "SSD-Emulation und Discard (TRIM)": "SSD emulation and discard (TRIM)",
    "In Backups einschließen": "Include in backups", "Festplatte hinzugefügt": "Disk added", "Mount-Punkt hinzufügen": "Add mount point",
    "Neues Laufwerk": "New volume", "Ordner vom Host": "Host folder", "Ordner auf dem Proxmox-Host": "Folder on the Proxmox host",
    "Bei unprivilegierten Containern stimmen die Dateirechte ggf. nicht – siehe Proxmox-Doku „bind mount“.": "With unprivileged containers file permissions may not match – see the Proxmox docs on “bind mounts”.",
    "Mount-Punkt hinzugefügt": "Mount point added", "Bridge": "Bridge", "Modell": "Model", "Windows ohne Treiber: e1000e": "Windows without drivers: e1000e",
    "Name im Container": "Name in container", "Gateway": "Gateway", "VLAN-Tag": "VLAN tag", "MAC-Adresse": "MAC address", "automatisch": "automatic",
    "Proxmox-Firewall": "Proxmox firewall", "Kabel getrennt (Link down)": "Cable unplugged (link down)", "USB-Gerät durchreichen": "Pass through USB device",
    "Gerät am Server": "Device on server", "Das Gerät wird über Hersteller-/Produkt-ID zugeordnet – es funktioniert also an jedem USB-Anschluss.": "The device is matched by vendor/product ID – it works on any USB port.",
    "USB-Gerät hinzugefügt": "USB device added", "PCI-Gerät durchreichen": "Pass through PCI device", "Gerät": "Device",
    "PCI-Express (nur bei Maschine q35)": "PCI Express (q35 machine only)", "Alle Funktionen (z. B. Grafikkarte + Audio)": "All functions (e.g. GPU + audio)",
    "Primäre Grafikkarte": "Primary GPU", "Eine VM mit PCI-Gerät lässt sich nicht live verschieben und keinen RAM-Snapshot anlegen.": "A VM with a PCI device cannot be live-migrated or snapshot with RAM.",
    "PCI-Gerät hinzugefügt": "PCI device added", "PCI-Geräte": "PCI devices", "PCI-Durchreichung braucht IOMMU (VT-d) im BIOS und die Anmeldung als root@pam.": "PCI passthrough needs IOMMU (VT-d) in the BIOS and login as root@pam.",
    "Serielle Schnittstelle hinzugefügt": "Serial port added", "Startreihenfolge": "Start order", "beliebig": "any",
    "Wartezeit nach Start (s)": "Delay after start (s)", "Wartezeit beim Herunterfahren (s)": "Shutdown timeout (s)", "Tastaturlayout (Konsole)": "Keyboard layout (console)",
    "DNS-Server": "DNS server", "vom Host": "from host", "Suchdomäne": "Search domain", "Beim Start des Servers automatisch starten": "Start automatically when the server boots",
    "Schutz": "Protection", "– verhindert versehentliches Löschen": "– prevents accidental deletion", "QEMU-Gast-Agent": "QEMU guest agent",
    "– für IP-Anzeige und sauberes Herunterfahren; im Gast muss der Agent installiert sein": "– for IP display and clean shutdown; the agent must be installed in the guest",
    "Tablet-Zeiger": "Tablet pointer", "– Maus folgt in der Konsole genau": "– precise mouse in the console", "Boot-Reihenfolge": "Boot order",
    "Keine startfähigen Geräte": "No bootable devices", "Funktionen": "Features", "Verschachtelung (für Docker/systemd)": "Nesting (for Docker/systemd)",
    "keyctl (für Docker)": "keyctl (for Docker)", "Unprivilegierter Container": "Unprivileged container", "Privilegierter Container": "Privileged container",
    "Architektur": "Architecture", "Automatisch ausschalten bei Leerlauf": "Shut down automatically when idle",
    "Praktisch für Testsysteme: Wird": "Handy for test systems: if", "die VM": "the VM", "der Container": "the container",
    "eine Weile nicht genutzt, schaltet die App sie aus.": "is unused for a while, the app shuts it down.", "ungenutzt seit": "idle for",
    "Nach (Stunden)": "After (hours)", "CPU unter (%)": "CPU below (%)", "Netzwerk unter (kB/s)": "Network below (kB/s)", "Dann": "Then",
    "Snapshot erstellen": "Create snapshot", "Ein Snapshot hält den aktuellen Zustand fest – ideal vor Updates oder Tests.": "A snapshot keeps the current state – ideal before updates or tests.",
    "Erstellt": "Created", "RAM": "RAM", "Zurückspringen": "Roll back", "Noch keine Snapshots": "No snapshots yet",
    "Beginnt mit Buchstaben, nur Buchstaben, Ziffern, _ und -": "Starts with a letter; letters, digits, _ and - only",
    "z. B. vor Windows-Update": "e.g. before Windows update", "Arbeitsspeicher mit sichern": "Include memory",
    "Beim Zurückspringen läuft die VM genau dort weiter. Braucht so viel Platz wie RAM.": "On rollback the VM continues exactly there. Needs as much space as RAM.",
    "Erstellen": "Create", "Snapshot wird erstellt …": "Creating snapshot …", "Snapshot löschen": "Delete snapshot",
    "Snapshot wird gelöscht …": "Deleting snapshot …", "Alle Änderungen seit diesem Snapshot gehen verloren.": "All changes since this snapshot will be lost.",
    "Danach starten": "Start afterwards", "Rücksprung läuft …": "Rolling back …", "Der Rücksprung": "The rollback",
    "Home Assistant wird auf den Stand des Snapshots zurückgesetzt – alles, was danach geändert wurde, geht verloren.": "Home Assistant is reset to the snapshot – everything changed since then is lost.",
    "Jetzt sichern": "Back up now", "Backups liegen auf einem Speicher mit Inhalt „Backup“ (z. B. local, NAS, Proxmox Backup Server).": "Backups are stored on storage with content “Backup” (e.g. local, NAS, Proxmox Backup Server).",
    "Keine Backups gefunden": "No backups found", "geschützt": "protected", "Wiederherstellen": "Restore", "Backup löschen": "Delete backup",
    "Backup gelöscht": "Backup deleted", "Zum Wiederherstellen bitte zuerst ausschalten": "Please power off before restoring",
    "Backup wiederherstellen": "Restore backup", "vollständig durch das Backup ersetzt": "completely replaced by the backup",
    "Wiederherstellung gestartet – Fortschritt unter „Aufgaben“": "Restore started – see “Tasks”", "Kein Backup-Speicher": "No backup storage",
    "Snapshot (läuft weiter)": "Snapshot (keeps running)", "Komprimierung": "Compression", "ZSTD (schnell, empfohlen)": "ZSTD (fast, recommended)",
    "Geschützt (wird von automatischer Bereinigung nicht gelöscht)": "Protected (not removed by automatic pruning)",
    "Sicherung starten": "Start backup", "Sicherung gestartet – Fortschritt unter „Aufgaben“": "Backup started – see “Tasks”",
    "Die Konsole ist verfügbar, sobald": "The console is available once", "läuft.": "is running.", "Jetzt starten": "Start now",
    "Bildschirm (noVNC)": "Screen (noVNC)", "Seriell": "Serial", "Terminal": "Terminal", "In neuem Fenster": "New window",
    "Für Windows: Strg+Alt+Entf über die Leiste in der Konsole.": "For Windows: Ctrl+Alt+Del via the console toolbar.",
    "Als Gerät in Home Assistant anlegen": "Create as device in Home Assistant", "Über MQTT (Mosquitto). Gerät „": "Via MQTT (Mosquitto). Device “",
    "“ mit den Entitäten unten.": "” with the entities below.", "Entität": "Entity", "Entitäts-ID (Vorschlag)": "Entity ID (suggested)",
    "Beispiel Automation": "Example automation", "Eingeschaltet (an/herunterfahren)": "Power (on/shut down)",
    "Für die VM dieses Home Assistant gibt es nur Sensoren – Schalter und Tasten fehlen absichtlich, damit sich HA nicht versehentlich per Automation selbst abschaltet.": "The VM of this Home Assistant only gets sensors – switches and buttons are omitted on purpose so HA cannot switch itself off by automation.",
    "Entitäten werden angelegt": "Creating entities", "Entitäten werden entfernt": "Removing entities",
    // Fernzugang
    "Direkter Zugriff auf das Betriebssystem in": "Direct access to the operating system in",
    "– wie ein Remotedesktop-Programm, aber im Browser.": "– like a remote desktop program, but in the browser.",
    "Anders als die Proxmox-Konsole mit voller Auflösung, Zwischenablage und Ton. Im Gast muss der jeweilige Dienst laufen (Windows: Remotedesktop aktivieren; Linux: SSH- bzw. VNC-Server).": "Unlike the Proxmox console with full resolution, clipboard and sound. The service must run in the guest (Windows: enable Remote Desktop; Linux: SSH or VNC server).",
    "öffnen": "open", "Gast ist ausgeschaltet.": "Guest is powered off.", "Erreichbar": "Reachable",
    "Noch kein offener RDP-/VNC-/SSH-Port gefunden": "No open RDP/VNC/SSH port found yet", "Adresse (leer = IP vom Gast-Agent)": "Address (empty = IP from guest agent)",
    "Windows-Remotedesktop": "Windows Remote Desktop", "Domäne": "Domain", "Tastatur": "Keyboard", "Deutsch": "German", "Schweiz": "Swiss",
    "Englisch (US)": "English (US)", "Englisch (UK)": "English (UK)", "Französisch": "French", "Sicherheit": "Security", "RDP (alt)": "RDP (legacy)",
    "Linux-Desktops, Macs, NAS": "Linux desktops, Macs, NAS", "Benutzer (selten nötig)": "User (rarely needed)", "Privater Schlüssel (optional)": "Private key (optional)",
    "Standard in der Übersicht": "Default in overview", "gespeichert – leer lassen zum Behalten": "stored – leave empty to keep",
    "beim Verbinden fragen": "ask when connecting", "gespeichertes löschen": "delete stored", "in der App gespeichert": "stored in the app",
    "Passwörter und Schlüssel landen in der": "Passwords and keys are stored in Home Assistant’s", "von Home Assistant (Einträge": "(entries",
    "), die App merkt sich nur den Verweis.": "), the app only keeps the reference.",
    "Statt eines Passworts kann auch ein vorhandener Eintrag angegeben werden": "Instead of a password you can reference an existing entry",
    "Ohne gespeichertes Passwort fragt das Fenster beim Verbinden.": "Without a stored password the window asks when connecting.",
    "Zugangsdaten speichern (in der secrets.yaml)": "Save credentials (in secrets.yaml)", "Benutzername": "Username", "Domäne (optional)": "Domain (optional)",
    "Die Gegenstelle verlangt Zugangsdaten.": "The remote side requires credentials.", "Anmeldung fehlgeschlagen – bitte prüfen.": "Login failed – please check.",
    "Gegenstelle nicht erreichbar (Adresse/Port prüfen, Fernzugriff im Gast aktiviert?)": "Remote not reachable (check address/port, remote access enabled in guest?)",
    "Gegenstelle ist ausgelastet oder lehnt ab": "Remote is busy or refuses", "Zeitüberschreitung": "Timeout", "Verbindung von der Gegenstelle beendet": "Connection closed by remote",
    "Sitzung wurde an anderer Stelle übernommen": "Session taken over elsewhere", "Verbindungsfehler": "Connection error", "Zwischenablage senden": "Send clipboard",
    "Zwischenablage gesendet": "Clipboard sent", "Text, der an die Gegenstelle gesendet werden soll:": "Text to send to the remote side:",
    "Zwischenablage dieses Rechners an die Gegenstelle senden": "Send this computer’s clipboard to the remote side", "Windows-Taste": "Windows key",
    "Strg+Alt+Entf senden": "Send Ctrl+Alt+Del", "Strg+Alt+Entf": "Ctrl+Alt+Del", "Strg+C senden": "Send Ctrl+C", "Strg+C": "Ctrl+C",
    "Tasten ▾": "Keys ▾", "Weitere Tasten": "More keys", "Entf": "Del", "An Fenster anpassen": "Fit to window", "Text aus der Zwischenablage einfügen": "Paste text from clipboard",
    "Text einfügen:": "Paste text:", "Verbindung beendet": "Connection closed", "Verbindung unterbrochen": "Connection lost",
    // Externe Server
    "Art": "Kind", "PC": "PC", "Gerät ": "Device ", "IP-Adresse oder Hostname": "IP address or hostname", "MAC-Adresse (für Wake-on-LAN)": "MAC address (for Wake-on-LAN)",
    "Port für Online-Prüfung (optional)": "Port for online check (optional)", "Broadcast-Adresse für WOL": "Broadcast address for WOL",
    "Betriebssystem (für Herunterfahren)": "Operating system (for shutdown)", "Windows (OpenSSH-Server nötig)": "Windows (OpenSSH server required)",
    "Eigener Befehl zum Herunterfahren": "Custom shutdown command",
    "Herunterfahren läuft per SSH (Zugang oben bei „SSH“). Linux: Benutzer braucht sudo ohne Passwort für shutdown – oder root. Windows: „OpenSSH-Server“ unter Optionale Features installieren.": "Shutdown runs via SSH (access above under “SSH”). Linux: the user needs passwordless sudo for shutdown – or root. Windows: install “OpenSSH Server” under Optional features.",
    "Server entfernen": "Remove server", "aus der Liste entfernen?": "remove from the list?",
    // Neu anlegen
    "Virtuelle Maschine": "Virtual machine", "Container (LXC)": "Container (LXC)", "Aus Community Script": "From Community Script",
    "Lade Speicher und Netzwerke …": "Loading storage and networks …", "Kein Proxmox-Knoten erreichbar.": "No Proxmox node reachable.",
    "Windows 10 / Server": "Windows 10 / Server", "NAS / Appliance": "NAS / appliance", "Andere": "Other", "Installationsmedium": "Installation media",
    "kein Medium (später einlegen)": "no media (insert later)", "ISO hochladen oder per Internetadresse laden": "upload an ISO or download it from a URL",
    "Treiber-ISO (VirtIO)": "Driver ISO (VirtIO)", "virtio-win gefunden und vorausgewählt.": "virtio-win found and preselected.",
    "CPU-Kerne": "CPU cores", "host (volle Leistung)": "host (full performance)", "x86-64-v2-AES (kompatibel)": "x86-64-v2-AES (compatible)",
    "Host frei": "host free", "Festplatten-Speicher": "Disk storage", "Festplatte (GiB)": "Disk (GiB)", "Festplatten-Anschluss": "Disk bus",
    "VirtIO SCSI (schnell)": "VirtIO SCSI (fast)", "IDE (alt)": "IDE (legacy)", "Netzwerk-Bridge": "Network bridge", "VirtIO (schnell)": "VirtIO (fast)",
    "Intel E1000E (ohne Treiber)": "Intel E1000E (no driver needed)", "QEMU-Gast-Agent aktivieren": "Enable QEMU guest agent",
    "IP-Anzeige, sauberes Herunterfahren – im Gast installieren": "IP display, clean shutdown – install in guest",
    "Nach dem Anlegen starten und Konsole öffnen": "Start after creation and open console", "VM anlegen": "Create VM", "Wird angelegt …": "Creating …",
    "UEFI, TPM 2.0 und Secure Boot werden automatisch eingerichtet. Für die VirtIO-Festplatte braucht der Windows-Installer das Treiber-ISO (virtio-win) – bei „Festplatten-Anschluss: SATA“ geht es ohne, ist aber langsamer.": "UEFI, TPM 2.0 and Secure Boot are set up automatically. For the VirtIO disk the Windows installer needs the driver ISO (virtio-win) – with “Disk bus: SATA” it works without, but slower.",
    "Für VirtIO-Festplatte und -Netzwerk das Treiber-ISO (virtio-win) mit einlegen.": "Insert the driver ISO (virtio-win) for VirtIO disk and network.",
    "Ubuntu, Debian, Fedora, ZimaOS, UmbrelOS usw. – alle modernen Linux-Systeme bringen die VirtIO-Treiber mit.": "Ubuntu, Debian, Fedora, ZimaOS, UmbrelOS etc. – all modern Linux systems include VirtIO drivers.",
    "Für Systeme wie ZimaOS, UmbrelOS, TrueNAS oder OpenMediaVault: UEFI und SATA-Festplatte sind am verträglichsten.": "For systems like ZimaOS, UmbrelOS, TrueNAS or OpenMediaVault: UEFI and a SATA disk are most compatible.",
    "Möglichst kompatible Einstellungen für unbekannte Systeme.": "Most compatible settings for unknown systems.", "Hostname": "Hostname",
    "Weitere Vorlagen herunterladen (Debian, Ubuntu, Alpine …)": "Download more templates (Debian, Ubuntu, Alpine …)", "keine Vorlage vorhanden": "no template available",
    "root-Passwort": "root password", "SSH-Schlüssel (optional)": "SSH key (optional)", "Laufwerk (GiB)": "Disk (GiB)",
    "dhcp oder 192.168.0.60/24": "dhcp or 192.168.0.60/24", "Gateway (bei fester IP)": "Gateway (static IP)", "Unprivilegiert": "Unprivileged",
    "(sicherer, empfohlen)": "(safer, recommended)", "Verschachtelung": "Nesting", "(nötig für Docker und moderne systemd-Dienste)": "(needed for Docker and modern systemd services)",
    "Nach dem Anlegen starten": "Start after creation", "Container anlegen": "Create container", "Container-Vorlage herunterladen": "Download container template",
    "Herunterladen": "Download", "Download gestartet – Fortschritt unter „Aufgaben“": "Download started – see “Tasks”",
    "Bitte zuerst eine Vorlage herunterladen": "Please download a template first", "wird angelegt – Fortschritt unter „Aufgaben“": "is being created – see “Tasks”",
    // Speicher
    "ISO hinzufügen": "Add ISO", "ISO-Dateien": "ISO images", "Container-Vorlagen": "Container templates", "VM-Festplatten": "VM disks",
    "Container-Laufwerke": "Container volumes", "gemeinsam": "shared", "nicht verfügbar": "not available", "Datei": "File",
    "Gehört zu": "Belongs to", "Datei löschen": "Delete file", "Von Internetadresse laden": "Download from URL", "Vom Rechner hochladen": "Upload from computer",
    "Internetadresse der ISO-Datei": "URL of the ISO file", "Dateiname (optional)": "File name (optional)", "wird aus der Adresse übernommen": "taken from the URL",
    "Proxmox lädt die Datei direkt herunter – schnell und ohne Umweg über deinen Rechner.": "Proxmox downloads the file directly – fast and without going through your computer.",
    "Beispiele": "Examples", "VirtIO-Treiber für Windows": "VirtIO drivers for Windows", "Bitte eine Datei wählen": "Please choose a file",
    "Große Dateien brauchen über HA etwas länger – das Fenster offen lassen, bis 100 % erreicht sind.": "Large files take a while through HA – keep the window open until 100 %.",
    "Hochgeladen – Proxmox prüft die Datei": "Uploaded – Proxmox is checking the file", "Verbindung abgebrochen": "Connection aborted",
    "Bitte eine Adresse angeben": "Please enter a URL", "Kein ISO-Speicher": "No ISO storage",
    // Aufgaben
    "Letzte Aufgaben": "Recent tasks", "Start": "Start", "Ende": "End", "Aufgabe": "Task", "Keine Aufgaben": "No tasks", "Beendet": "Finished",
    "VM starten": "Start VM", "VM ausschalten": "Stop VM", "VM herunterfahren": "Shut down VM", "VM neu starten": "Reboot VM", "VM zurücksetzen": "Reset VM",
    "VM pausieren": "Pause VM", "VM fortsetzen": "Resume VM", "VM löschen": "Delete VM", "VM klonen": "Clone VM", "VM verschieben": "Migrate VM",
    "Snapshot-Rücksprung": "Snapshot rollback", "VM-Einstellungen": "VM config", "Festplatte verschieben": "Move disk", "Vorlage erstellen": "Create template",
    "VM wiederherstellen": "Restore VM", "Container starten": "Start container", "Container ausschalten": "Stop container",
    "Container herunterfahren": "Shut down container", "Container neu starten": "Reboot container", "Container löschen": "Delete container",
    "Container wiederherstellen": "Restore container", "Container verschieben": "Migrate container", "Backup": "Backup", "Download": "Download",
    "Paketliste aktualisieren": "Update package list", "Kopieren": "Copy", "Dienst neu laden": "Reload service", "Alle starten": "Start all",
    "Alle stoppen": "Stop all", "Laufwerk verschieben": "Move volume", "Snapshot": "Snapshot",
    // Scripts
    "Lade Skriptliste …": "Loading script list …", "Skripte": "scripts", "Stand": "As of", "Proxmox-Werkzeuge": "Proxmox tools",
    "Proxmox-Werkzeug": "Proxmox tool", "Suchen: z. B. docker, pihole, jellyfin …": "Search: e.g. docker, pihole, jellyfin …",
    "Die Skripte von": "The scripts from", "laufen in der Shell des Proxmox-Servers – genau wie beim Einfügen in die Proxmox-Shell. Die Fragen des Skripts (Standard- oder erweiterte Einstellungen) beantwortest du im Terminalfenster. Skripte stammen von Dritten – vorher kurz ansehen, was sie tun.": "run in the Proxmox host shell – just like pasting into the Proxmox shell. Answer the script’s questions (default or advanced settings) in the terminal window. Scripts are third-party – take a quick look at what they do first.",
    "weitere – bitte Suche verfeinern": "more – please refine the search", "Skriptliste wird geladen …": "Loading script list …",
    "Skriptliste wird aktualisiert …": "Updating script list …", "wird aktualisiert …": "updating …", "Keine Skripte": "No scripts",
    "Basis": "Base", "unprivilegiert": "unprivileged", "privilegiert": "privileged", "Beschreibung auf community-scripts.org": "Description on community-scripts.org",
    "Projektseite": "Project page", "Skript ansehen": "View script", "Befehl": "Command", "Ausführen auf Knoten": "Run on node",
    "Zum Ausführen braucht die App die Anmeldung mit Benutzer und Passwort (root@pam) – mit API-Token erlaubt Proxmox keine Shell.": "Running scripts requires user + password login (root@pam) – Proxmox does not allow a shell with API tokens.",
    "Es öffnet sich ein Terminal zum Server, der Befehl wird automatisch eingegeben. Meist fragt das Skript zuerst „Default Settings“ oder „Advanced Settings“ – mit den Pfeiltasten wählen, Enter bestätigen.": "A terminal to the server opens and the command is typed for you. The script usually asks “Default Settings” or “Advanced Settings” first – choose with the arrow keys, confirm with Enter.",
    "Befehl kopieren": "Copy command", "In Shell ausführen": "Run in shell", "Befehl kopiert": "Command copied", "Virtuelle Maschine ": "Virtual machine ",
    // HA-Reiter
    "Entitäten (MQTT)": "Entities (MQTT)", "Entitäten": "entities",
    "Für jeden Proxmox-Knoten, jeden Speicher und jede VM bzw. jeden Container legt die App über MQTT-Discovery ein Gerät in Home Assistant an – mit Status, Auslastung, IP-Adresse": "For every Proxmox node, storage, VM and container the app creates a Home Assistant device via MQTT discovery – with status, usage, IP address",
    " sowie Schalter und Tasten zum Starten, Herunterfahren und Neustarten": " plus switches and buttons to start, shut down and reboot",
    ". Eine zusätzliche Proxmox-Integration ist nicht nötig.": ". No separate Proxmox integration needed.",
    "Voraussetzung: das Mosquitto-Broker-Add-on und die MQTT-Integration.": "Requires the Mosquitto broker app and the MQTT integration.",
    "Schutz der Home-Assistant-VM": "Protection of the Home Assistant VM", "erkannt über": "detected via",
    "Neustart, Herunterfahren, Ausschalten, Snapshot-Rücksprung und Entfernen von Hardware nur mit": "Reboot, shutdown, power off, snapshot rollback and removing hardware only with",
    "doppelter Bestätigung": "double confirmation", "Hinweis + Name eintippen).": "notice + type the name).",
    "Löschen und Umwandeln in eine Vorlage sind gesperrt.": "Delete and convert to template are blocked.", "Keine Schalter/Tasten als HA-Entität – nur Sensoren.": "No switches/buttons as HA entities – sensors only.",
    "Die VM dieses Home Assistant wurde noch nicht erkannt. Die Erkennung läuft über MAC- bzw. IP-Adresse (Gast-Agent). Alternativ in der App-Konfiguration": "The VM of this Home Assistant has not been detected yet. Detection uses the MAC or IP address (guest agent). Alternatively set",
    "setzen.": "in the app configuration.", "Benachrichtigungen": "Notifications", "Testmeldung senden": "Send test notification", "Testmeldung gesendet": "Test notification sent",
    "Die App meldet: unerwartet beendete VMs/Container, fehlgeschlagene Backups, fast vollen Speicher, neue Proxmox-Updates,": "The app reports: VMs/containers that stopped unexpectedly, failed backups, almost full storage, new Proxmox updates,",
    "zu hohe Temperaturen, SMART-/ZFS-Probleme und Abschaltungen wegen Leerlauf. Einstellbar in der App-Konfiguration": "high temperatures, SMART/ZFS problems and idle shutdowns. Configurable in the app configuration",
    "für das Handy). Jede Meldung löst außerdem das HA-Ereignis": "for your phone). Every notification also fires the HA event",
    "aus – nutzbar als Auslöser in eigenen Automationen.": "– usable as a trigger in your own automations.", "Noch keine Meldungen seit dem Start.": "No notifications since start.",
    "Proxmox-Zertifikat": "Proxmox certificate", "Das Zertifikat hat sich geändert. Vergleiche den Fingerabdruck unten mit dem in Proxmox (Knoten → System → Zertifikate → pve-ssl.pem → Details). Nur bestätigen, wenn er übereinstimmt.": "The certificate has changed. Compare the fingerprint below with the one in Proxmox (node → System → Certificates → pve-ssl.pem → Details). Only confirm if they match.",
    "Fester Fingerabdruck aus der Konfiguration – nur dieses Zertifikat wird akzeptiert.": "Pinned fingerprint from the configuration – only this certificate is accepted.",
    "Die App merkt sich das Zertifikat beim ersten Kontakt und warnt, wenn es sich ändert. Für maximale Sicherheit den Fingerabdruck in der Konfiguration unter „ssl_fingerprint“ fest eintragen.": "The app remembers the certificate on first contact and warns if it changes. For maximum security pin the fingerprint in the configuration under “ssl_fingerprint”.",
    "Neues Zertifikat bestätigen": "Confirm new certificate", "Zertifikat bestätigen": "Confirm certificate", "Zertifikat bestätigt": "Certificate confirmed",
    "Nur bestätigen, wenn der Fingerabdruck mit dem in Proxmox übereinstimmt.": "Only confirm if the fingerprint matches the one in Proxmox.",
    "Gäste in Home Assistant": "Guests in Home Assistant", "Gerät in HA": "Device in HA", "Entitäten-Präfix": "Entity prefix",
    "Wird angelegt": "Creating", "Wird entfernt": "Removing",
    // Backups-Reiter
    "Letztes Backup je VM/Container": "Last backup per VM/container", "Neu prüfen": "Re-check", "Letztes Backup": "Last backup", "Anzahl": "Count",
    "Backups neu geprüft": "Backups re-checked", "kein Backup": "no backup", "vor": "", "Tagen": "days ago", "Zeitpläne": "Schedules",
    "Zeitplan anlegen": "Create schedule", "Die Zeitpläne laufen in Proxmox selbst – also auch, wenn Home Assistant gerade nicht läuft.": "Schedules run in Proxmox itself – even when Home Assistant is down.",
    "Wann": "When", "Was": "What", "Aufbewahren": "Retention", "Speicher-Standard": "storage default", "alle": "all", "außer": "except",
    "Noch keine Zeitpläne": "No schedules yet", "Jetzt ausführen": "Run now", "Zeitplan jetzt ausführen": "Run schedule now",
    "Das Backup startet sofort – Fortschritt unter „Aufgaben“.": "The backup starts immediately – see “Tasks”.", "Backup gestartet": "Backup started",
    "Zeitplan löschen": "Delete schedule", "Vorhandene Backups bleiben erhalten.": "Existing backups are kept.",
    "Ein Proxmox Backup Server speichert Backups platzsparend (Deduplizierung) und kann sie prüfen. Er wird in Proxmox als Speicher eingebunden und erscheint danach bei „Jetzt sichern“ und in den Zeitplänen.": "A Proxmox Backup Server stores backups space-efficiently (deduplication) and can verify them. It is added to Proxmox as storage and then shows up under “Back up now” and in schedules.",
    "PBS hinzufügen": "Add PBS", "Noch kein PBS eingebunden.": "No PBS added yet.", "Zeitplan bearbeiten": "Edit schedule",
    "Keine Tage = täglich": "No days = daily", "oder eigener Zeitplan (Proxmox-Format, überschreibt die Auswahl)": "or custom schedule (Proxmox format, overrides the selection)",
    "z. B. sat 03:00 oder */6:00": "e.g. sat 03:00 or */6:00", "Alle VMs und Container": "All VMs and containers", "Wie": "How",
    "Letzte": "Last", "Tägliche": "Daily", "Wöchentliche": "Weekly", "Monatliche": "Monthly",
    "Leer = Einstellung des Speichers. Ältere Backups werden nach jedem Lauf automatisch gelöscht.": "Empty = storage setting. Older backups are pruned automatically after each run.",
    "Zeitplan gespeichert": "Schedule saved", "Bitte „Alle“ oder mindestens eine VM auswählen": "Please choose “All” or at least one VM",
    "Proxmox Backup Server hinzufügen": "Add Proxmox Backup Server", "Name in Proxmox": "Name in Proxmox", "Server (IP/Name)": "Server (IP/name)",
    "Passwort / API-Token": "Password / API token", "Namespace (optional)": "Namespace (optional)", "Fingerabdruck des PBS-Zertifikats": "PBS certificate fingerprint",
    "steht im PBS-Dashboard unter „Fingerabdruck anzeigen“": "shown in the PBS dashboard under “Show fingerprint”", "PBS eingebunden": "PBS added",
    "Mo": "Mon", "Di": "Tue", "Mi": "Wed", "Do": "Thu", "Fr": "Fri", "Sa": "Sat", "So": "Sun",
    // Wartung
    "– Hardware": "– hardware", "Neu einlesen": "Re-read", "Hardware neu eingelesen": "Hardware re-read",
    "Temperaturen und Container-Updates brauchen die Anmeldung mit Benutzer und Passwort (SSH zum Host).": "Temperatures and container updates require user + password login (SSH to the host).",
    "Gemerkten SSH-Schlüssel zurücksetzen": "Reset remembered SSH key", "Für Temperaturen fehlt auf dem Host das Paket": "For temperatures the host is missing the package",
    "In Shell installieren": "Install in shell", "CPU-Temperatur": "CPU temperature", "CPU-Last": "CPU load", "Proxmox-Updates": "Proxmox updates",
    "Alle Temperaturfühler": "All temperature sensors", "SMART": "SMART", "Temperatur": "Temperature", "Lebensdauer": "Life left", "Verwendet": "Used for",
    "Platten, die per PCI-Controller an eine VM durchgereicht sind (z. B. für RAIDPool), sieht Proxmox nicht – deren Werte zeigt die VM selbst.": "Disks passed through to a VM via a PCI controller (e.g. for RAIDPool) are not visible to Proxmox – the VM shows their values itself.",
    "Zustand": "Health", "Fragmentierung": "Fragmentation", "Proxmox-Updates anzeigen": "Show Proxmox updates", "Updates in Containern": "Updates in containers",
    "noch nicht geprüft": "not checked yet", "Paket-Updates des Betriebssystems im Container (apt/apk/dnf). Bei Containern aus den Community Scripts gibt es zusätzlich das App-Update (Befehl": "OS package updates inside the container (apt/apk/dnf). Containers from the Community Scripts also get the app update (command",
    ". Läuft im Terminal – du siehst jeden Schritt.": ". Runs in a terminal – you see every step.", "Paket-Updates": "Package updates", "Keine Container": "No containers",
    "Pakete aktualisieren": "Update packages", "App aktualisieren": "Update app", "Prüfung läuft – das dauert etwas": "Checking – this takes a while",
    "SSH-Schlüssel zurücksetzen": "Reset SSH key", "Nur nach einer Neuinstallation des Hosts nötig. Beim nächsten Kontakt wird der neue Schlüssel gemerkt.": "Only needed after reinstalling the host. The new key is remembered on next contact.",
    "Updates für": "Updates for", "Paket": "Package", "Installiert": "Installed", "Neu": "New", "Keine Updates": "No updates",
    "Proxmox prüft stündlich auf Updates. Installiert werden sie in der Shell mit": "Proxmox checks for updates hourly. They are installed in the shell with",
    "dort siehst du jeden Schritt und bestätigst selbst.": "where you see every step and confirm yourself.", "In Shell installieren ": "Install in shell ",
    "Paketliste wird aktualisiert …": "Updating package list …",
  };

  const keys = Object.keys(D).filter((k) => D[k] !== undefined).sort((a, b) => b.length - a.length);
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const L = "A-Za-zÄÖÜäöüß";
  const re = new RegExp(keys.map((k) => {
    const a = /^[A-Za-zÄÖÜäöüß]/.test(k) ? `(?<![${L}])` : "";
    const b = /[A-Za-zÄÖÜäöüß]$/.test(k) ? `(?![${L}])` : "";
    return a + escRe(k) + b;
  }).join("|"), "g");
  const tr = (s) => (s && /[A-Za-zÄÖÜäöüß]/.test(s) ? s.replace(re, (m) => D[m]) : s);
  window.PVM_T = tr;

  const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);
  // bereits übersetzte Texte merken, damit englischer Text nicht noch einmal „übersetzt“ wird
  const done = new WeakMap();
  function walk(node) {
    if (node.nodeType === 3) {
      const p = node.parentNode;
      if (p && !SKIP.has(p.nodeName) && !(p.classList && p.classList.contains("mono")) && done.get(node) !== node.nodeValue) {
        const v = tr(node.nodeValue);
        done.set(node, v);
        if (v !== node.nodeValue) node.nodeValue = v;
      }
      return;
    }
    if (node.nodeType !== 1 || SKIP.has(node.nodeName)) return;
    let d = done.get(node);
    if (!d || typeof d !== "object") { d = {}; done.set(node, d); }
    for (const at of ["placeholder", "title"]) {
      if (node.hasAttribute && node.hasAttribute(at) && d[at] !== node.getAttribute(at)) {
        const v = tr(node.getAttribute(at));
        d[at] = v;
        if (v !== node.getAttribute(at)) node.setAttribute(at, v);
      }
    }
    for (const c of node.childNodes) walk(c);
  }
  const obs = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "characterData") walk(m.target);
      else m.addedNodes.forEach(walk);
    }
  });
  const start = () => { walk(document.body); document.title = tr(document.title); obs.observe(document.body, { childList: true, subtree: true, characterData: true }); };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  const _confirm = window.confirm, _prompt = window.prompt;
  window.confirm = (m) => _confirm(tr(m));
  window.prompt = (m, d) => _prompt(tr(m), d);
})();
