#!/bin/bash
# Startet guacd (RDP/VNC/SSH) im Hintergrund und danach die App.
echo "Starte Proxmox Manager ..."
GUACD="$(command -v guacd || echo /opt/guacamole/sbin/guacd)"
if [ -x "$GUACD" ]; then
  "$GUACD" -b 127.0.0.1 -l 48222 -L warning -f &
  echo "guacd gestartet (RDP/VNC/SSH)"
else
  echo "WARNUNG: guacd nicht gefunden – RDP/VNC/SSH ist nicht verfügbar"
fi
rm -f /tmp/pvm_ready
cd /opt/pvm || exit 1
exec python3 -m pvm
