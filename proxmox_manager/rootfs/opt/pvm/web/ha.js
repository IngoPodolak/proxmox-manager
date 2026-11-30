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
  el.innerHTML = `<div class="card"><div class="row spread"><div><h2 style="margin:0">Verbindung zu Proxmox</h2>
      <div class="small muted">${esc(ov.host || "–")} · ${esc(ov.user || "")} · ${ov.auth === "token" ? "API-Token" : "Benutzer + Passwort"}</div></div>
      <div class="row"><button class="btn" id="diag">${icon("copy")} Diagnose für Fehlermeldung</button><button class="btn" id="su-open">${icon("edit")} Verbindung ändern</button></div></div></div>
    <div class="grid fit">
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
    <div class="card"><div class="row spread"><h2 style="margin:0">Benachrichtigungen</h2><button class="btn" id="nt-test">Testmeldung senden</button></div>
      <p class="small muted">Die App meldet: unerwartet beendete VMs/Container, fehlgeschlagene Backups, fast vollen Speicher, neue Proxmox-Updates,
      zu hohe Temperaturen, SMART-/ZFS-Probleme und Abschaltungen wegen Leerlauf. Einstellbar in der App-Konfiguration
      (z. B. <span class="mono">notify_service: notify.mobile_app_…</span> für das Handy). Jede Meldung löst außerdem das HA-Ereignis
      <span class="mono">proxmox_manager</span> aus – nutzbar als Auslöser in eigenen Automationen.</p>
      <div id="nt-list" class="small"><span class="spinner"></span></div></div>
    ${ov.password_plain ? `<div class="card"><h2>Proxmox-Passwort</h2>
      <p class="small">Das Proxmox-Passwort steht im Klartext in der App-Konfiguration. Mit einem Klick wird es in die <span class="mono">secrets.yaml</span> geschrieben
      (Eintrag <span class="mono">pvm_proxmox_password</span>). Danach in der Konfiguration bei „Passwort“ <span class="mono">!secret pvm_proxmox_password</span> eintragen.</p>
      <button class="btn primary" id="pw-secret">In secrets.yaml verschieben</button></div>` : ""}
    <div class="card"><h2>Proxmox-Zertifikat</h2>
      ${ov.cert_warning ? `<div class="banner bad" style="margin:0 0 10px">Das Zertifikat hat sich geändert. Vergleiche den Fingerabdruck unten mit dem in Proxmox (Knoten → System → Zertifikate → pve-ssl.pem → Details). Nur bestätigen, wenn er übereinstimmt.</div>` : ""}
      ${Object.entries(ov.cert_fingerprints || {}).map(([h, f]) => `<div class="small"><b>${esc(h)}</b> · SHA-256</div><div class="mono small" style="margin-bottom:6px">${esc(f)}</div>`).join("") || '<p class="small muted">–</p>'}
      <p class="small muted">${ov.cert_pinned ? "Fester Fingerabdruck aus der Konfiguration – nur dieses Zertifikat wird akzeptiert." : "Die App merkt sich das Zertifikat beim ersten Kontakt und warnt, wenn es sich ändert. Für maximale Sicherheit den Fingerabdruck in der Konfiguration unter „ssl_fingerprint“ fest eintragen."}</p>
      ${ov.cert_warning ? `<button class="btn danger solid" id="cert-ok">Neues Zertifikat bestätigen</button>` : ""}</div>
    <div class="card"><h2>Gäste in Home Assistant</h2><div class="table-wrap"><table><tr><th>Gerät in HA</th><th>ID</th><th>Name</th><th>Typ</th><th>Entitäten-Präfix</th></tr>
      ${ov.guests.filter((g) => !g.template).map((g) => `<tr><td><input type="checkbox" data-v="${g.vmid}" ${hidden.has(g.vmid) ? "" : "checked"}></td><td>${g.vmid}</td><td>${esc(g.name)}${g.is_ha ? ' <span class="badge ha">HA</span>' : ""}</td><td>${g.type === "qemu" ? "VM" : "Container"}</td><td class="mono small">*.pvm_${g.vmid}_…</td></tr>`).join("")}</table></div></div>`;
  $("#su-open").onclick = () => showTab("setup");
  $("#diag").onclick = async () => {
    const d = await apiGet("diagnostics").catch((e) => ({ text: "Fehler: " + e.message }));
    const r = await ask(`<h2>Diagnose</h2><p class="small muted">Diese Angaben helfen bei einer Fehlermeldung auf GitHub. Passwörter, Benutzernamen und die letzten Stellen der IP-Adressen sind entfernt.</p>
      <pre class="log no-tr" id="diag-text">${esc(d.text)}</pre>
      <div class="actions"><a class="btn" href="https://github.com/IngoPodolak/proxmox-manager/issues/new?template=bug.yml" target="_blank" rel="noopener">Fehler melden</a>
      <button class="btn" value="cancel" formnovalidate>Schließen</button><button class="btn primary" value="copy">${icon("copy")} Kopieren</button></div>`, { wide: true });
    if (r?._btn === "copy") { try { await navigator.clipboard.writeText(d.text); toast("Kopiert"); } catch (e) { toast("Kopieren nicht möglich – bitte markieren und kopieren"); } }
  };
  $("#nt-test").onclick = () => act(() => apiPost("notifications/test"), "Testmeldung gesendet");
  apiGet("notifications").then((d) => {
    const l = $("#nt-list");
    if (l) l.innerHTML = d.history.length ? `<div class="table-wrap"><table>${d.history.slice(0, 20).map((x) => `<tr><td class="small">${fmtTime(x.time)}</td><td><b>${esc(x.title)}</b><div class="muted">${esc(x.message)}</div></td></tr>`).join("")}</table></div>` : '<span class="muted">Noch keine Meldungen seit dem Start.</span>';
  }).catch(() => {});
  const ps = $("#pw-secret", el);
  if (ps) ps.onclick = () => act(() => apiPost("settings/store_proxmox_secret"), "In secrets.yaml geschrieben – jetzt in der Konfiguration „!secret pvm_proxmox_password“ eintragen");
  const co = $("#cert-ok", el);
  if (co) co.onclick = async () => { if (await confirmDlg("Zertifikat bestätigen", "Nur bestätigen, wenn der Fingerabdruck mit dem in Proxmox übereinstimmt.", "Bestätigen", true)) act(() => apiPost("settings/accept_cert"), "Zertifikat bestätigt"); };
  $$("[data-v]", el).forEach((c) => (c.onchange = () => act(() => apiPost("settings/entities", { vmid: Number(c.dataset.v), enabled: c.checked }), c.checked ? "Wird angelegt" : "Wird entfernt")));
}
