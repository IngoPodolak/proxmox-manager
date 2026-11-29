"use strict";
// Home Assistant: MQTT-Status, Schutz der HA-VM, Entitäten je Gast

function renderHA(full) {
  const el = $("#tab-ha");
  const ov = S.ov;
  if (!ov) { el.innerHTML = `<div class="empty"><span class="spinner"></span></div>`; return; }
  if (!full && el.dataset.v === String(ov.updated) + (ov.hidden_entities || []).join()) return;
  el.dataset.v = String(ov.updated) + (ov.hidden_entities || []).join();
  const m = ov.mqtt || {};
  const ha = ov.guests.find((g) => g.is_ha);
  const hidden = new Set(ov.hidden_entities || []);
  el.innerHTML = `<div class="grid">
    <div class="card"><h2>Entitäten (MQTT)</h2>
      <p>${m.connected ? '<span class="badge ok">verbunden</span>' : '<span class="badge bad">nicht verbunden</span>'} · ${m.entities || 0} Entitäten</p>
      ${m.error ? `<div class="banner warn" style="margin:8px 0">${esc(m.error)}</div>` : ""}
      <p class="small muted">Für jeden Proxmox-Knoten, jeden Speicher und jede VM bzw. jeden Container legt die App über MQTT-Discovery ein Gerät in Home Assistant an – mit Status, Auslastung, IP-Adresse${ov.entity_actions ? " sowie Schalter und Tasten zum Starten, Herunterfahren und Neustarten" : ""}. Eine zusätzliche Proxmox-Integration ist nicht nötig.</p>
      <p class="small muted">Voraussetzung: das Mosquitto-Broker-Add-on und die MQTT-Integration.</p></div>
    <div class="card"><h2>Schutz der Home-Assistant-VM</h2>
      ${ha ? `<p><span class="badge ha">${esc(ha.name)} (ID ${ha.vmid})</span> <span class="small muted">erkannt über ${esc(ov.ha_detect || "")}</span></p>
        <ul class="small"><li>Neustart, Herunterfahren, Ausschalten, Snapshot-Rücksprung und Entfernen von Hardware nur mit <b>doppelter Bestätigung</b> (Hinweis + Name eintippen).</li>
        <li>Löschen und Umwandeln in eine Vorlage sind gesperrt.</li><li>Keine Schalter/Tasten als HA-Entität – nur Sensoren.</li></ul>`
      : `<p class="small muted">Die VM dieses Home Assistant wurde noch nicht erkannt. Die Erkennung läuft über MAC- bzw. IP-Adresse (Gast-Agent). Alternativ in der App-Konfiguration <span class="mono">ha_vmid</span> setzen.</p>`}</div></div>
    <div class="card"><h2>Gäste in Home Assistant</h2><div class="table-wrap"><table><tr><th>Gerät in HA</th><th>ID</th><th>Name</th><th>Typ</th><th>Entitäten-Präfix</th></tr>
      ${ov.guests.filter((g) => !g.template).map((g) => `<tr><td><input type="checkbox" data-v="${g.vmid}" ${hidden.has(g.vmid) ? "" : "checked"}></td><td>${g.vmid}</td><td>${esc(g.name)}${g.is_ha ? ' <span class="badge ha">HA</span>' : ""}</td><td>${g.type === "qemu" ? "VM" : "Container"}</td><td class="mono small">*.pvm_${g.vmid}_…</td></tr>`).join("")}</table></div></div>`;
  $$("[data-v]", el).forEach((c) => (c.onchange = () => act(() => apiPost("settings/entities", { vmid: Number(c.dataset.v), enabled: c.checked }), c.checked ? "Wird angelegt" : "Wird entfernt")));
}
