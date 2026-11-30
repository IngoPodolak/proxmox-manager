"use strict";
// Backups: Überblick (letztes Backup je Gast), Zeitpläne (Proxmox-Backup-Jobs), Proxmox Backup Server

const DOW = [["mon", "Mo"], ["tue", "Di"], ["wed", "Mi"], ["thu", "Do"], ["fri", "Fr"], ["sat", "Sa"], ["sun", "So"]];

function ageBadge(days) {
  if (days == null) return '<span class="badge bad">nie</span>';
  const txt = days < 1 ? "heute" : days < 2 ? "gestern" : `vor ${Math.floor(days)} Tagen`;
  return `<span class="badge ${days > 7 ? "bad" : days > 2 ? "warn" : "ok"}">${txt}</span>`;
}

async function renderBackupsTab(full) {
  const el = $("#tab-backups");
  if (!S.ov) { el.innerHTML = `<div class="card"><div class="empty"><span class="spinner"></span></div></div>`; return; }
  if (!full && el.dataset.ready) return;
  el.dataset.ready = "1";
  el.innerHTML = `<div class="card"><div class="empty"><span class="spinner"></span></div></div>`;
  let ov, jobs;
  try { [ov, jobs] = await Promise.all([apiGet("backups/overview"), apiGet("backups/jobs")]); }
  catch (e) { el.innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; return; }
  const names = Object.fromEntries((S.ov?.guests || []).map((g) => [String(g.vmid), g.name]));
  const pbs = (S.ov?.storages || []).filter((s) => s.type === "pbs");
  const gk = (vmid) => (S.ov.guests || []).find((x) => x.vmid === vmid);
  const okN = ov.guests.filter((g) => g.age_days != null && g.age_days <= 2).length;
  const oldN = ov.guests.filter((g) => g.age_days != null && g.age_days > 2).length;
  const neverN = ov.guests.filter((g) => g.age_days == null).length;
  const total = ov.guests.reduce((a, g) => a + (g.size || 0), 0);
  const humanSched = (j) => { const p = parseSchedule(j.schedule || j.starttime); const d = DOW.filter(([k]) => p.days.includes(k)).map(([, l]) => l);
    return `${d.length && d.length < 7 ? d.join(", ") : "täglich"} um ${p.time}`; };
  el.innerHTML = `
    <div class="card"><div class="bc-head"><div class="bc-ico" style="--c:var(--ok)">${icon("backup")}</div>
      <div class="grow"><h2>Backups</h2><div class="bc-sub">${ov.checked ? "Stand " + fmtTime(ov.checked) : ""}</div></div>
      <button class="btn" id="bk-rescan">${icon("restart")} Neu prüfen</button></div>
      <div class="bc-tiles">${tile("backup", "Aktuell gesichert", `${okN} <small class="muted">von ${ov.guests.length}</small>`, ov.guests.length ? okN / ov.guests.length : 0, "var(--ok)")}
        ${tile("backup", "Älter als 2 Tage", String(oldN), null, oldN ? "var(--warn)" : "var(--muted)")}
        ${tile("backup", "Noch nie gesichert", String(neverN), null, neverN ? "var(--bad)" : "var(--muted)")}
        ${tile("disk", "Platz aller Backups", fmtBytes(total), null, "var(--accent)")}</div>
      <div class="bc-cols">${ov.guests.map((g) => { const gg = gk(g.vmid) || g; return `<div class="bc-row">
        <div class="bc-ico" style="--c:${gColor(gg)};width:34px;height:34px">${icon(gg.is_ha ? "ha" : g.type === "qemu" ? "vm" : "lxc")}</div>
        <div class="grow"><div class="ln"><b>${esc(g.name)} <span class="muted small">${g.vmid}</span></b>${ageBadge(g.age_days)}</div>
          <div class="small muted">${g.last ? fmtTime(g.last) + " · " + fmtBytes(g.size) + " · " + esc(g.storage || "") + ` · ${g.count}×` : "noch kein Backup vorhanden"}</div></div>
        <button class="btn icon" data-now="${g.vmid}" title="Jetzt sichern" style="background:var(--card)">${icon("backup")}</button></div>`; }).join("")}</div></div>

    <div class="card"><div class="bc-head"><div class="bc-ico">${icon("backup")}</div><div class="grow"><h2>Zeitpläne</h2>
      <div class="bc-sub">laufen in Proxmox selbst – auch wenn Home Assistant gerade nicht läuft</div></div>
      <button class="btn primary" id="job-new">${icon("plus")} Zeitplan anlegen</button></div>
      ${jobs.length ? jobs.map((j) => `<div class="bc-row"><div class="grow"><div class="ln"><b>${esc(humanSched(j))}${j.comment ? ` <span class="muted small">· ${esc(j.comment)}</span>` : ""}</b>${j.enabled === 0 ? '<span class="badge">aus</span>' : '<span class="badge ok">aktiv</span>'}</div>
        <div class="small muted">${j.all ? "alle VMs und Container" + (j.exclude ? ` außer ${esc(j.exclude)}` : "") : esc(String(j.vmid || "").split(",").map((x) => names[x] ? `${names[x]} (${x})` : x).join(", "))} → ${esc(j.storage || "")} · ${esc(j["prune-backups"] || "Speicher-Standard")}</div></div>
        <button class="btn icon" style="background:var(--card)" data-run="${esc(j.id)}" title="Jetzt ausführen">${icon("play")}</button><button class="btn icon" style="background:var(--card)" data-edit="${esc(j.id)}" title="Bearbeiten">${icon("edit")}</button><button class="btn danger icon" data-del="${esc(j.id)}" title="Löschen">${icon("trash")}</button></div>`).join("")
      : `<div class="empty">Noch keine Zeitpläne</div>`}</div>

    <div class="card"><div class="bc-head"><div class="bc-ico" style="--c:var(--c-lxc)">${icon("disk")}</div><div class="grow"><h2>Proxmox Backup Server</h2></div><button class="btn" id="pbs-add">${icon("plus")} PBS hinzufügen</button></div>
      <p class="small muted">Ein Proxmox Backup Server speichert Backups platzsparend (Deduplizierung) und kann sie prüfen. Er wird in Proxmox als Speicher eingebunden und erscheint danach bei „Jetzt sichern“ und in den Zeitplänen.</p>
      ${pbs.length ? pbs.map((s) => `<div class="row">${icon("disk")} <b>${esc(s.storage)}</b> <span class="small muted">${fmtBytes(s.disk)} / ${fmtBytes(s.maxdisk)}</span></div>`).join("") : '<p class="small muted">Noch kein PBS eingebunden.</p>'}</div>`;
  $("#bk-rescan").onclick = async () => { await act(() => apiPost("backups/rescan"), "Backups neu geprüft"); renderBackupsTab(true); };
  $$("[data-now]", el).forEach((b) => (b.onclick = () => { const g = (S.ov.guests || []).find((x) => x.vmid === Number(b.dataset.now)); if (g) backupDlg(g); }));
  $("#job-new").onclick = () => jobDlg();
  $$("[data-edit]", el).forEach((b) => (b.onclick = () => jobDlg(jobs.find((j) => j.id === b.dataset.edit))));
  $$("[data-run]", el).forEach((b) => (b.onclick = async () => {
    if (await confirmDlg("Zeitplan jetzt ausführen", "Das Backup startet sofort – Fortschritt unter „Aufgaben“.", "Ausführen")) act(() => apiPost("backups/job/run", { id: b.dataset.run }), "Backup gestartet");
  }));
  $$("[data-del]", el).forEach((b) => (b.onclick = async () => {
    if (await confirmDlg("Zeitplan löschen", "Vorhandene Backups bleiben erhalten.", "Löschen", true)) { await act(() => apiPost("backups/job/delete", { id: b.dataset.del }), "Gelöscht"); renderBackupsTab(true); }
  }));
  $("#pbs-add").onclick = pbsDlg;
}

function parseSchedule(s) {
  // „mon,wed 02:30“ / „02:30“ / „daily“ → Formularwerte
  s = String(s || "").trim();
  const out = { days: [], time: "02:00" };
  const m = s.match(/(\d{1,2}):(\d{2})/);
  if (m) out.time = `${m[1].padStart(2, "0")}:${m[2]}`;
  const d = s.replace(/\d{1,2}:\d{2}/, "").trim();
  if (d) for (const part of d.split(",")) {
    const r = part.split("..");
    if (r.length === 2) { const a = DOW.findIndex(([k]) => k === r[0]), b = DOW.findIndex(([k]) => k === r[1]); for (let i = a; i <= b && a >= 0; i++) out.days.push(DOW[i][0]); }
    else if (DOW.some(([k]) => k === part)) out.days.push(part);
  }
  return out;
}

async function jobDlg(j) {
  const stor = [...new Set((S.ov.storages || []).filter((s) => s.content.includes("backup")).map((s) => s.storage))];
  if (!stor.length) return info("Kein Backup-Speicher", "<p>Es gibt keinen Speicher mit dem Inhalt „Backup“.</p>");
  j = j || { schedule: "02:00", storage: stor[0], mode: "snapshot", compress: "zstd", all: 1, enabled: 1, "prune-backups": "keep-last=7" };
  const sch = parseSchedule(j.schedule);
  const sel = new Set(String(j.vmid || "").split(",").filter(Boolean));
  const prune = Object.fromEntries(String(j["prune-backups"] || "").split(",").filter(Boolean).map((x) => x.split("=")));
  const guests = (S.ov.guests || []).filter((g) => !g.template);
  const r = await ask(`<h2>${j.id ? "Zeitplan bearbeiten" : "Zeitplan anlegen"}</h2>
    <h3>Wann</h3><div class="row">${DOW.map(([k, l]) => `<label class="inline"><input type="checkbox" name="d_${k}" ${sch.days.includes(k) ? "checked" : ""}> ${l}</label>`).join("")}
      <input type="text" name="time" value="${esc(sch.time)}" pattern="\\d{1,2}:\\d{2}" style="width:80px" required> <span class="small muted">Keine Tage = täglich</span></div>
    <label class="field"><span>oder eigener Zeitplan (Proxmox-Format, überschreibt die Auswahl)</span><input type="text" name="custom" placeholder="z. B. sat 03:00 oder */6:00" value=""></label>
    <h3>Was</h3>
    <label class="check"><input type="checkbox" name="all" ${j.all ? "checked" : ""}> <span>Alle VMs und Container</span></label>
    <div class="fgrid" style="max-height:180px;overflow:auto">${guests.map((g) => `<label class="inline"><input type="checkbox" name="g_${g.vmid}" ${sel.has(String(g.vmid)) ? "checked" : ""}> ${esc(g.name)} (${g.vmid})</label>`).join("")}</div>
    <h3>Wie</h3><div class="fgrid">
      <label class="field"><span>Speicher</span><select name="storage">${stor.map((s) => `<option ${s === j.storage ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></label>
      <label class="field"><span>Modus</span><select name="mode">${[["snapshot", "Snapshot (läuft weiter)"], ["suspend", "Pausieren"], ["stop", "Herunterfahren"]].map(([k, l]) => `<option value="${k}" ${k === j.mode ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="field"><span>Komprimierung</span><select name="compress">${[["zstd", "ZSTD"], ["gzip", "GZIP"], ["lzo", "LZO"], ["0", "keine"]].map(([k, l]) => `<option value="${k}" ${k === String(j.compress) ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
    <h3>Aufbewahren</h3><div class="fgrid">
      <label class="field"><span>Letzte</span><input type="number" name="keep_last" min="0" value="${esc(prune["keep-last"] || "")}"></label>
      <label class="field"><span>Tägliche</span><input type="number" name="keep_daily" min="0" value="${esc(prune["keep-daily"] || "")}"></label>
      <label class="field"><span>Wöchentliche</span><input type="number" name="keep_weekly" min="0" value="${esc(prune["keep-weekly"] || "")}"></label>
      <label class="field"><span>Monatliche</span><input type="number" name="keep_monthly" min="0" value="${esc(prune["keep-monthly"] || "")}"></label></div>
    <p class="small muted">Leer = Einstellung des Speichers. Ältere Backups werden nach jedem Lauf automatisch gelöscht.</p>
    <label class="field"><span>Notiz</span><input type="text" name="comment" value="${esc(j.comment || "")}"></label>
    <label class="check"><input type="checkbox" name="enabled" ${j.enabled === 0 ? "" : "checked"}> <span>Aktiv</span></label>
    ${btns("Speichern")}`, { wide: true });
  if (!r) return;
  const days = DOW.map(([k]) => k).filter((k) => r["d_" + k]);
  const schedule = r.custom.trim() || `${days.length && days.length < 7 ? days.join(",") + " " : ""}${r.time}`;
  const vmids = guests.filter((g) => r["g_" + g.vmid]).map((g) => g.vmid);
  if (!r.all && !vmids.length) return toast("Bitte „Alle“ oder mindestens eine VM auswählen");
  const pr = [["keep-last", r.keep_last], ["keep-daily", r.keep_daily], ["keep-weekly", r.keep_weekly], ["keep-monthly", r.keep_monthly]].filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(",");
  const job = { schedule, storage: r.storage, mode: r.mode, compress: r.compress, enabled: r.enabled ? 1 : 0, comment: r.comment, all: r.all ? 1 : 0 };
  if (!r.all) job.vmid = vmids.join(",");
  if (pr) job["prune-backups"] = pr;
  if (await act(() => apiPost("backups/job/save", { id: j.id || "", job }), "Zeitplan gespeichert")) renderBackupsTab(true);
}

async function pbsDlg() {
  const r = await ask(`<h2>Proxmox Backup Server hinzufügen</h2><div class="fgrid">
    <label class="field"><span>Name in Proxmox</span><input type="text" name="storage" value="pbs" required></label>
    <label class="field"><span>Server (IP/Name)</span><input type="text" name="server" required></label>
    <label class="field"><span>Port</span><input type="number" name="port" placeholder="8007"></label>
    <label class="field"><span>Datastore</span><input type="text" name="datastore" required></label>
    <label class="field"><span>Benutzer</span><input type="text" name="username" value="root@pam" required></label>
    <label class="field"><span>Passwort / API-Token</span><input type="password" name="password" required autocomplete="new-password"></label>
    <label class="field"><span>Namespace (optional)</span><input type="text" name="namespace"></label></div>
    <label class="field"><span>Fingerabdruck des PBS-Zertifikats</span><input type="text" name="fingerprint" placeholder="steht im PBS-Dashboard unter „Fingerabdruck anzeigen“"></label>
    ${btns("Hinzufügen")}`, { wide: true });
  if (!r) return;
  if (await act(() => apiPost("backups/pbs", r), "PBS eingebunden")) setTimeout(() => renderBackupsTab(true), 1500);
}
