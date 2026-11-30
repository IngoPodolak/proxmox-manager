"use strict";
// Einrichtungsassistent: Proxmox-Adresse und Anmeldung eingeben, testen, sicher speichern

const SU = { info: null, test: null, method: "password", busy: false, form: {} };

async function renderSetup(full) {
  const el = $("#tab-setup");
  if (full || !SU.info) {
    el.innerHTML = `<div class="card"><div class="empty"><span class="spinner"></span></div></div>`;
    try { SU.info = await apiGet("setup/info"); } catch (e) { el.innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; return; }
    SU.method = SU.info.auth_method === "token" ? "token" : "password";
    SU.form = { host: SU.info.host + (SU.info.port && SU.info.port !== 8006 ? ":" + SU.info.port : ""), username: SU.info.username, token_id: SU.info.token_id };
    SU.test = null;
  }
  const i = SU.info, f = SU.form, t = SU.test;
  if (i.job?.state === "running" || i.job?.state === "done") return renderSetupProgress();
  const keep = SU.method === "password" ? i.has_password : i.has_token;
  el.innerHTML = `<div class="card setup">
    <div class="bc-head"><div class="bc-ico lg" style="--c:var(--c-node, var(--accent))">${icon("node")}</div>
      <div class="grow"><h2>${i.configured ? "Verbindung zu Proxmox ändern" : "Willkommen beim Proxmox Manager"}</h2>
        <div class="bc-sub">${i.configured ? "Neue Zugangsdaten werden getestet, bevor sie gespeichert werden." : "In drei Schritten verbunden: Adresse, Anmeldung, testen."}</div></div>
      ${i.configured ? `<button class="btn" id="su-cancel">Abbrechen</button>` : ""}</div>
    <form id="su-form" autocomplete="off">
    <div class="wiz-sec"><h3><span class="su-num">1</span> Adresse des Proxmox-Servers</h3>
      <div class="fgrid">
        <label class="field"><span>IP-Adresse oder Hostname</span><input type="text" name="host" required value="${esc(f.host || "")}" placeholder="z. B. 192.168.0.2"></label>
        <label class="field"><span>Weitere Knoten (Cluster, optional)</span><input type="text" name="extra" value="${esc(f.extra ?? (i.extra_hosts || []).join(", "))}" placeholder="durch Komma getrennt"></label></div>
      <small class="muted">Dieselbe Adresse wie im Browser für die Proxmox-Weboberfläche, ohne <span class="mono">https://</span>. Port 8006 wird automatisch ergänzt.</small></div>
    <div class="wiz-sec"><h3><span class="su-num">2</span> Anmeldung</h3>
      <div class="seg" id="su-method"><button type="button" data-m="password" class="${SU.method === "password" ? "active" : ""}">Benutzer + Passwort (empfohlen)</button><button type="button" data-m="token" class="${SU.method === "token" ? "active" : ""}">API-Token</button></div>
      ${SU.method === "password" ? `<div class="fgrid">
        <label class="field"><span>Benutzer</span><input type="text" name="username" value="${esc(f.username || "root@pam")}" required></label>
        <label class="field"><span>Passwort</span><input type="password" name="password" autocomplete="new-password" ${keep ? `placeholder="•••••••• gespeichert"` : "required"}></label></div>
        ${keep ? `<small class="muted">Passwortfeld leer lassen, um das gespeicherte Passwort zu behalten.</small><br>` : ""}
        <small class="muted">Mit <span class="mono">root@pam</span> funktioniert alles – auch Host-Shell, Community Scripts, Temperaturen und Container-Updates. Zwei-Faktor-Anmeldung wird nicht unterstützt.</small>`
      : `<div class="fgrid">
        <label class="field"><span>Token-ID</span><input type="text" name="token_id" value="${esc(f.token_id || "")}" required placeholder="root@pam!homeassistant"></label>
        <label class="field"><span>Token-Geheimnis</span><input type="password" name="token_secret" autocomplete="new-password" placeholder="${keep ? "•••••••• gespeichert" : "xxxxxxxx-xxxx-…"}" ${keep ? "" : "required"}></label></div>
        <small class="muted">Anlegen in Proxmox unter <i>Rechenzentrum → Berechtigungen → API-Token</i>, „Privilegtrennung“ ausschalten. Ohne Host-Shell, Community Scripts und Temperaturen.</small>`}
      <p class="small muted" style="margin-bottom:0">${i.secrets_available ? `Passwort bzw. Token landen in der <span class="mono">secrets.yaml</span> von Home Assistant – in der App-Konfiguration steht nur <span class="mono">!secret ${SU.method === "password" ? "pvm_proxmox_password" : "pvm_proxmox_token"}</span>.` : "Die secrets.yaml ist nicht erreichbar – die Zugangsdaten werden in der App-Konfiguration gespeichert."}</p></div>
    <div class="wiz-sec"><h3><span class="su-num">3</span> Testen und speichern</h3>
      ${t ? setupResult(t) : `<p class="small muted">Erst testen – gespeichert wird nur, was funktioniert.</p>`}
      <div class="row" style="margin-top:10px"><button class="btn" type="submit" value="test" ${SU.busy ? "disabled" : ""}>${SU.busy === "test" ? '<span class="spinner"></span>' : icon("restart")} Verbindung testen</button>
        ${t?.ok ? `<button class="btn primary" type="submit" value="save" ${SU.busy ? "disabled" : ""}>${SU.busy === "save" ? '<span class="spinner"></span>' : icon("play")} Speichern und App neu starten</button>` : ""}</div></div>
    </form></div>`;
  // eingegebenes Passwort/Token beim Neuzeichnen behalten (nur im Speicher der Seite)
  const fm = $("#su-form");
  if (fm.password && SU.form.password) fm.password.value = SU.form.password;
  if (fm.token_secret && SU.form.token_secret) fm.token_secret.value = SU.form.token_secret;
  $$("#su-method button").forEach((b) => (b.onclick = () => { setupKeep(); SU.method = b.dataset.m; SU.test = null; renderSetup(); }));
  const c = $("#su-cancel"); if (c) c.onclick = () => showTab("ha");
  const form = $("#su-form");
  form.oninput = (ev) => {
    if (!SU.test) return;
    // nach einer Änderung muss neu getestet werden; Eingabefeld behält den Fokus
    const name = ev.target.name, pos = ev.target.selectionStart;
    setupKeep(); SU.test = null; renderSetup();
    const el = name && $("#su-form")[name];
    if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) { /* egal */ } }
  };
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const what = ev.submitter?.value || "test";
    const body = setupKeep();
    SU.busy = what; renderSetup();
    try {
      if (what === "test") SU.test = await apiPost("setup/test", body);
      else { await apiPost("setup/save", { ...body, pin: !!$("#su-pin")?.checked }); SU.info.job = { state: "running", step: "secrets" }; SU.form.password = SU.form.token_secret = ""; }
    } catch (e) { SU.test = { ok: false, error: e.message }; }
    SU.busy = false;
    renderSetup();
  };
}

function setupKeep() {
  const form = $("#su-form");
  if (!form) return {};
  const d = formData(form);
  Object.assign(SU.form, { host: d.host, username: d.username, token_id: d.token_id, extra: d.extra, password: d.password, token_secret: d.token_secret });
  return { host: d.host, auth_method: SU.method, username: d.username, password: d.password, token_id: d.token_id, token_secret: d.token_secret,
    extra_hosts: String(d.extra || "").split(/[,\s]+/).filter(Boolean) };
}

function setupResult(t) {
  if (!t.ok) return `<div class="banner bad" style="margin:0">${esc(t.error || "Fehlgeschlagen")}</div>`;
  return `<div class="bc-row" style="margin-top:0"><div class="bc-ico" style="--c:var(--ok)">${icon("play")}</div>
      <div class="grow"><div class="ln"><b>Verbunden mit Proxmox ${esc(t.version || "")}</b><span class="badge ok">OK</span></div>
      <div class="small muted">angemeldet als ${esc(t.user || "")} · ${t.nodes.length} ${t.nodes.length === 1 ? "Knoten" : "Knoten"}: ${t.nodes.map((n) => esc(n.name)).join(", ")}</div></div></div>
    ${(t.warnings || []).map((w) => `<div class="banner warn" style="margin:8px 0 0">${esc(w)}</div>`).join("")}
    <div class="bc-row"><div class="bc-ico" style="--c:${t.fingerprint_known === false ? "var(--bad)" : "var(--accent)"}">${icon("snap")}</div>
      <div class="grow"><div class="ln"><b>Zertifikat</b>${t.fingerprint_known === false ? '<span class="badge bad">anders als gemerkt</span>' : t.fingerprint_known ? '<span class="badge ok">bekannt</span>' : '<span class="badge info">neu</span>'}</div>
      <div class="mono small muted">${esc(t.fingerprint || "")}</div>
      <div class="small muted">Vergleichen mit Proxmox: <i>Knoten → System → Zertifikate → pve-ssl.pem → Fingerabdruck</i>. Die App merkt sich diesen Abdruck und warnt, wenn er sich ändert.</div>
      <label class="inline small" style="margin-top:6px"><input type="checkbox" id="su-pin"> zusätzlich fest anpinnen (Option <span class="mono">ssl_fingerprint</span> – nach einem neuen Zertifikat muss er dann neu eingetragen werden)</label></div></div>`;
}

async function renderSetupProgress() {
  const el = $("#tab-setup");
  const steps = [["secrets", "Zugangsdaten in die secrets.yaml schreiben"], ["options", "App-Konfiguration setzen"], ["wait_secret", "Warten, bis Home Assistant die secrets.yaml neu gelesen hat (bis 2 Minuten)"], ["restart", "App neu starten"]];
  const job = SU.info.job || {};
  const cur = steps.findIndex(([k]) => k === job.step);
  el.innerHTML = `<div class="card"><div class="bc-head"><div class="bc-ico lg"><span class="spinner"></span></div><div class="grow"><h2>Einrichtung wird gespeichert</h2>
    <div class="bc-sub">Die Seite lädt sich danach von selbst neu.</div></div></div>
    ${steps.map(([k, l], n) => `<div class="bc-row"><div class="bc-ico" style="--c:${n < cur || job.state === "done" ? "var(--ok)" : n === cur ? "var(--accent)" : "var(--muted)"};width:32px;height:32px">${n < cur || job.state === "done" ? icon("play") : n === cur ? '<span class="spinner"></span>' : n + 1}</div><div class="grow">${l}</div></div>`).join("")}</div>`;
  clearTimeout(SU.poll);
  SU.poll = setTimeout(async () => {
    try {
      const i = await apiGet("setup/info");
      if (i.job?.state === "error") { SU.info = i; SU.test = { ok: false, error: i.job.error }; return renderSetup(); }
      if (SU.info.job?.state === "done" && i.job?.state === "idle") { try { sessionStorage.setItem("pvm_setup_done", "1"); } catch (e) { /* egal */ } location.hash = "overview"; return location.reload(); }
      SU.info = i;
    } catch (e) { SU.info.job = { state: "done", step: "restart" }; }   // App startet gerade neu
    if (S.tab === "setup") renderSetupProgress();
  }, 2500);
}
