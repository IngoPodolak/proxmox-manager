"use strict";
// Wartung: Host-Hardware (Temperaturen, Festplatten/SMART, ZFS), Updates für Proxmox und Container

function tempBadge(t, max) {
  if (t == null) return '<span class="muted">–</span>';
  const cls = t >= max ? "bad" : t >= max - 10 ? "warn" : "ok";
  return `<span class="badge ${cls}">${Math.round(t)} °C</span>`;
}
function healthBadge(h) {
  const v = String(h || "").toUpperCase();
  if (!v || v === "UNKNOWN") return '<span class="muted">–</span>';
  return `<span class="badge ${["PASSED", "OK", "ONLINE"].includes(v) ? "ok" : "bad"}">${esc(h)}</span>`;
}

async function renderMaintenance(full) {
  const el = $("#tab-maint");
  if (!S.ov) { el.innerHTML = `<div class="card"><div class="empty"><span class="spinner"></span></div></div>`; return; }
  if (!full && el.dataset.t && Date.now() - el.dataset.t < 15000) return;
  el.dataset.t = Date.now();
  if (full) el.innerHTML = `<div class="card"><div class="empty"><span class="spinner"></span></div></div>`;
  let hw;
  try { hw = await apiGet("hardware"); } catch (e) { el.innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; return; }
  const ov = S.ov || { nodes: [], guests: [] };
  const cpuMax = 85, diskMax = 55;
  const cts = ov.guests.filter((g) => g.type === "lxc" && !g.template);
  el.innerHTML = `
    ${ov.nodes.map((n) => {
      const d = hw.nodes[n.name] || {};
      return `<div class="card"><div class="row spread"><h2 style="margin:0">${icon("node")} ${esc(n.name)} – Hardware</h2>
        <div class="row"><button class="btn" data-hwref>${icon("restart")} Neu einlesen</button></div></div>
        ${!hw.ssh_possible ? `<div class="banner" style="margin:10px 0">Temperaturen und Container-Updates brauchen die Anmeldung mit Benutzer und Passwort (SSH zum Host).</div>` : ""}
        ${d.ssh_error ? `<div class="banner warn" style="margin:10px 0">${esc(d.ssh_error)} <button class="btn" data-forget="${esc(n.name)}">Gemerkten SSH-Schlüssel zurücksetzen</button></div>` : ""}
        ${d.sensors_missing ? `<div class="banner" style="margin:10px 0">Für Temperaturen fehlt auf dem Host das Paket <span class="mono">lm-sensors</span>. <button class="btn primary" data-sensors="${esc(n.name)}">In Shell installieren</button></div>` : ""}
        <div class="stats">
          <div class="stat"><span>CPU-Temperatur</span><b>${tempBadge(d.cpu_temp, cpuMax)}</b></div>
          <div class="stat"><span>CPU-Last</span><b>${fmtPct(n.cpu * 100)}</b></div>
          <div class="stat"><span>Proxmox-Updates</span><b>${n.updates ? `<span class="badge warn">${n.updates}</span>` : '<span class="badge ok">aktuell</span>'}</b></div>
          <div class="stat"><span>Version</span><b style="font-size:13px">${esc((n.pveversion || "").replace("pve-manager/", ""))}</b></div></div>
        ${Object.keys(d.sensors || {}).length ? `<details><summary class="small muted" style="cursor:pointer">Alle Temperaturfühler (${Object.keys(d.sensors).length})</summary>
          <div class="fgrid small" style="margin-top:6px">${Object.entries(d.sensors).map(([k, v]) => `<div>${esc(k)}: <b>${v} °C</b></div>`).join("")}</div></details>` : ""}
        <h3>Festplatten</h3>
        <div class="table-wrap"><table><tr><th>Gerät</th><th>Modell</th><th>Typ</th><th>Größe</th><th>SMART</th><th>Temperatur</th><th>Lebensdauer</th><th>Verwendet</th></tr>
        ${(d.disks || []).map((x) => `<tr><td class="mono">${esc(x.devpath)}</td><td class="small">${esc(x.model || "")}<div class="muted mono">${esc(x.serial || "")}</div></td><td>${esc(x.type || "")}</td>
          <td>${fmtBytes(x.size)}</td><td>${healthBadge(x.health)}</td><td>${tempBadge(x.temp, diskMax)}</td>
          <td>${x.wearout != null && x.wearout !== "N/A" ? esc(x.wearout) + " %" : "–"}</td><td class="small">${esc(x.used || "")}</td></tr>`).join("") || '<tr><td colspan="8" class="muted">Keine Daten</td></tr>'}</table></div>
        <p class="small muted">Platten, die per PCI-Controller an eine VM durchgereicht sind (z. B. für RAIDPool), sieht Proxmox nicht – deren Werte zeigt die VM selbst.</p>
        ${(d.zfs || []).length ? `<h3>ZFS</h3><div class="table-wrap"><table><tr><th>Pool</th><th>Zustand</th><th>Belegt</th><th>Frei</th><th>Fragmentierung</th></tr>
          ${d.zfs.map((z) => `<tr><td>${esc(z.name)}</td><td>${healthBadge(z.health)}</td><td>${fmtBytes(z.alloc)}</td><td>${fmtBytes(z.free)}</td><td>${esc(z.frag ?? "")} %</td></tr>`).join("")}</table></div>` : ""}
        <div class="row" style="margin-top:10px"><button class="btn" data-n="updates" data-node="${esc(n.name)}">Proxmox-Updates anzeigen</button><button class="btn" data-n="shell" data-node="${esc(n.name)}">${icon("term")} Shell</button></div>
      </div>`;
    }).join("")}
    <div class="card"><div class="row spread"><h2 style="margin:0">${icon("lxc")} Updates in Containern</h2>
      <div class="row small muted">${hw.busy ? '<span class="spinner"></span> prüfe …' : hw.ct_checked ? "Stand " + fmtTime(hw.ct_checked) : "noch nicht geprüft"}
        <button class="btn" id="ct-check" ${hw.ssh_possible && !hw.busy ? "" : "disabled"}>${icon("restart")} Jetzt prüfen</button></div></div>
      <p class="small muted">Paket-Updates des Betriebssystems im Container (apt/apk/dnf). Bei Containern aus den Community Scripts gibt es zusätzlich das App-Update (Befehl <span class="mono">update</span>). Läuft im Terminal – du siehst jeden Schritt.</p>
      <div class="table-wrap"><table><tr><th>ID</th><th>Name</th><th>Status</th><th>Paket-Updates</th><th></th></tr>
      ${cts.map((g) => {
        const n = hw.ct_updates[g.vmid];
        const cs = (g.tags || []).some((t) => /community-script/i.test(t));
        return `<tr><td>${g.vmid}</td><td>${esc(g.name)} ${cs ? '<span class="badge tag">Community Script</span>' : ""}</td><td><span class="dot ${esc(g.status)}"></span> ${esc(stLabel(g.status))}</td>
          <td>${g.status !== "running" ? '<span class="muted">aus</span>' : n == null ? '<span class="muted">–</span>' : n < 0 ? '<span class="muted">unbekannt</span>' : n ? `<span class="badge warn">${n}</span>` : '<span class="badge ok">aktuell</span>'}</td>
          <td class="num">${g.status === "running" ? `<button class="btn" data-ctup="${g.vmid}" data-node="${esc(g.node)}">Pakete aktualisieren</button>${cs ? ` <button class="btn" data-ctapp="${g.vmid}" data-node="${esc(g.node)}">App aktualisieren</button>` : ""}` : ""}</td></tr>`;
      }).join("") || '<tr><td colspan="5" class="muted">Keine Container</td></tr>'}</table></div></div>`;
  $$("[data-hwref]", el).forEach((b) => (b.onclick = async () => { b.disabled = true; await act(() => apiPost("hardware/refresh"), "Hardware neu eingelesen"); renderMaintenance(true); }));
  $$("[data-forget]", el).forEach((b) => (b.onclick = async () => {
    if (await confirmDlg("SSH-Schlüssel zurücksetzen", "Nur nach einer Neuinstallation des Hosts nötig. Beim nächsten Kontakt wird der neue Schlüssel gemerkt.", "Zurücksetzen", true))
      act(() => apiPost("hardware/forget_hostkey", { node: b.dataset.forget }), "Zurückgesetzt");
  }));
  $$("[data-sensors]", el).forEach((b) => (b.onclick = () => openConsole({ node: b.dataset.sensors, kind: "term", command: "install_sensors" })));
  $$("[data-n]", el).forEach((b) => (b.onclick = () => nodeAction(b.dataset.node, b.dataset.n)));
  $("#ct-check").onclick = async () => { await act(() => apiPost("hardware/ct_check"), "Prüfung läuft – das dauert etwas"); setTimeout(() => renderMaintenance(true), 1500); };
  $$("[data-ctup]", el).forEach((b) => (b.onclick = () => openConsole({ node: b.dataset.node, kind: "term", command: "ct_upgrade", ct: b.dataset.ctup })));
  $$("[data-ctapp]", el).forEach((b) => (b.onclick = () => openConsole({ node: b.dataset.node, kind: "term", command: "ct_app_update", ct: b.dataset.ctapp })));
  if (hw.busy) setTimeout(() => S.tab === "maint" && renderMaintenance(true), 8000);
}
