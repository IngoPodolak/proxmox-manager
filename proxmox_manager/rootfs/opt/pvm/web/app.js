"use strict";
// Proxmox Manager – Weboberfläche (läuft über HA-Ingress, daher nur relative URLs)

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const S = { tab: "overview", ov: null, guestKey: null, filter: "all", search: "", timer: null, busy: {} };

// ---------------------------------------------------------------- Symbole
const ICONS = {
  vm: "M21 16H3V4h18m0-2H3c-1.11 0-2 .89-2 2v12a2 2 0 0 0 2 2h7v2H8v2h8v-2h-2v-2h7a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2",
  lxc: "M21 16.5c0 .38-.21.71-.53.88l-7.9 4.44c-.16.12-.36.18-.57.18s-.41-.06-.57-.18l-7.9-4.44A.99.99 0 0 1 3 16.5v-9c0-.38.21-.71.53-.88l7.9-4.44c.16-.12.36-.18.57-.18s.41.06.57.18l7.9 4.44c.32.17.53.5.53.88zM12 4.15 5 8.09v7.82l7 3.94 7-3.94V8.09z",
  ha: "M12 3 2 12h3v8h14v-8h3zm0 4.2a2 2 0 0 1 1 3.73V13l2.3-2.3a2 2 0 1 1 1.05 1.05L13 15.1V18h-2v-4.9l-3.35-3.35A2 2 0 1 1 8.7 8.7L11 11V10.93A2 2 0 0 1 12 7.2",
  node: "M4 3h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2m0 10h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2m1-6.5v1h2v-1zm0 10v1h2v-1zM9 6.5v1h2v-1zm0 10v1h2v-1z",
  play: "M8 5.14v14l11-7z",
  stop: "M6 6h12v12H6z",
  pause: "M14 19h4V5h-4M6 19h4V5H6z",
  power: "M16.56 5.44l-1.45 1.45A5.97 5.97 0 0 1 18 12a6 6 0 0 1-6 6 6 6 0 0 1-6-6c0-2.17 1.16-4.06 2.88-5.12L7.44 5.44A7.96 7.96 0 0 0 4 12a8 8 0 0 0 8 8 8 8 0 0 0 8-8c0-2.72-1.36-5.12-3.44-6.56M13 3h-2v10h2",
  restart: "M12 4a8 8 0 0 1 8 8h-2a6 6 0 0 0-6-6v3L8 5l4-4zm0 16a8 8 0 0 1-8-8h2a6 6 0 0 0 6 6v-3l4 4-4 4z",
  term: "M20 19V7H4v12zm0-16a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zm-7 14v-2h5v2zm-3.42-4L5.57 9H8.4l3.3 3.3c.39.39.39 1.03 0 1.42L8.42 17H5.59z",
  disk: "M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2m6 2a6 6 0 0 0-6 6c0 3.31 2.69 6 6 6a6 6 0 0 0 6-6 6 6 0 0 0-6-6m0 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4m-5 10a1 1 0 1 0 0 2 1 1 0 0 0 0-2",
  cpu: "M9 9h6v6H9zm-2 10h2v2h2v-2h2v2h2v-2h2a2 2 0 0 0 2-2v-2h2v-2h-2v-2h2V9h-2V7a2 2 0 0 0-2-2h-2V3h-2v2h-2V3H9v2H7a2 2 0 0 0-2 2v2H3v2h2v2H3v2h2v2a2 2 0 0 0 2 2m0-12h10v10H7z",
  ram: "M3 7h18a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-1v2h-2v-2h-3v2h-2v-2h-3v2H8v-2H5v2H3v-2a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1m2 3v4h2v-4zm4 0v4h2v-4zm4 0v4h2v-4zm4 0v4h2v-4z",
  net: "M7 15h2v3h2v-3h2v3h2v-3h2v3h2V9h-4V6H9v3H5v9h2z",
  cd: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m0 13a3 3 0 1 1 0-6 3 3 0 0 1 0 6",
  usb: "M15 7v4h1v2h-3V5h2l-3-4-3 4h2v8H8v-2.07A2.2 2.2 0 0 0 7 6.8 2.2 2.2 0 0 0 6 10.93V13a2 2 0 0 0 2 2h3v3.05a2.2 2.2 0 1 0 2 0V15h3a2 2 0 0 0 2-2v-2h1V7z",
  more: "M12 16a2 2 0 1 1 0 4 2 2 0 0 1 0-4m0-6a2 2 0 1 1 0 4 2 2 0 0 1 0-4m0-6a2 2 0 1 1 0 4 2 2 0 0 1 0-4",
  open: "M14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3m-2 16H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2z",
  plus: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z",
  trash: "M19 4h-3.5l-1-1h-5l-1 1H5v2h14M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6z",
  snap: "M4 4h3l2-2h6l2 2h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2m8 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10m0 2a3 3 0 1 1 0 6 3 3 0 0 1 0-6",
  edit: "M20.71 7.04c.39-.39.39-1.04 0-1.41l-2.34-2.34c-.37-.39-1.02-.39-1.41 0l-1.84 1.83 3.75 3.75M3 17.25V21h3.75L17.81 9.93l-3.75-3.75z",
  win: "M3 12V6.75l6-1.32v6.48zm17-9v8.75l-10 .15V5.21zM3 13l6 .09v6.81l-6-1.15zm17 .25V22l-10-1.91V13.1z",
  linux: "M12 2c-1.7 0-3 1.6-3 4 0 1.2.2 2.2-.6 3.4C7 11.4 5 14 5 17c0 1 .4 2 1 2.6-.6.4-1 1-1 1.4 0 .6.6 1 2 1h2c.8 0 1.4-.4 1.7-1h2.6c.3.6.9 1 1.7 1h2c1.4 0 2-.4 2-1 0-.4-.4-1-1-1.4.6-.6 1-1.6 1-2.6 0-3-2-5.6-3.4-7.6-.8-1.2-.6-2.2-.6-3.4 0-2.4-1.3-4-3-4m-1 3a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6m2 0a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6m-1 3c.7 0 1.5.4 1.5.8s-.8.8-1.5.8-1.5-.4-1.5-.8.8-.8 1.5-.8",
  other: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m1 17h-2v-2h2zm2.07-7.75-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26A2 2 0 0 0 14 9a2 2 0 0 0-4 0H8a4 4 0 0 1 8 0c0 .88-.36 1.68-.93 2.25",
  backup: "M12 3a9 9 0 0 0-9 9H0l4 4 4-4H5a7 7 0 1 1 2.05 4.95l-1.42 1.42A9 9 0 1 0 12 3m-1 5v5l4.25 2.52.77-1.28-3.52-2.09V8z",
  temp: "M15 13V5a3 3 0 0 0-6 0v8a5 5 0 1 0 6 0m-3-9a1 1 0 0 1 1 1v3h-2V5a1 1 0 0 1 1-1",
  copy: "M19 21H8V7h11m0-2H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2m-3-4H4a2 2 0 0 0-2 2v14h2V3h12z",
};
const icon = (n, cls = "") => `<svg viewBox="0 0 24 24" class="${cls}"><path fill="currentColor" d="${ICONS[n] || ICONS.other}"/></svg>`;

// ---------------------------------------------------------------- Formatierung
function fmtBytes(b, dec) {
  if (b == null || isNaN(b)) return "–";
  const u = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"]; let i = 0; let v = Number(b);
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  const d = dec ?? (v >= 100 || i === 0 ? 0 : 1);
  return v.toLocaleString(window.PVM_LOCALE || "de-DE", { maximumFractionDigits: d, minimumFractionDigits: 0 }) + " " + u[i];
}
const fmtRate = (b) => fmtBytes(b) + "/s";
const fmtPct = (v) => (v == null ? "–" : (Math.round(v * 10) / 10).toLocaleString(window.PVM_LOCALE || "de-DE") + " %");
const fmtTime = (t) => (t ? new Date(t * 1000).toLocaleString(window.PVM_LOCALE || "de-DE") : "–");
function fmtUptime(s) {
  if (!s) return "–";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d} ${window.PVM_LANG === "en" ? "d" : "T"} ${h} h`;
  if (h) return `${h} h ${m} min`;
  return `${m} min`;
}
const STATUS = { running: "läuft", stopped: "gestoppt", paused: "pausiert", suspended: "angehalten", online: "online", offline: "offline", unknown: "unbekannt" };
const stLabel = (s) => STATUS[s] || s;
const js = (v) => esc(JSON.stringify(v));
function meter(label, used, total, txt) {
  const pct = total ? Math.min(100, (100 * used) / total) : 0;
  const cls = pct > 90 ? "bad" : pct > 75 ? "warn" : "";
  return `<div class="meter"><div class="lbl"><span>${esc(label)}</span><b>${txt ?? fmtPct(pct)}</b></div><div class="mbar ${cls}"><div style="width:${pct.toFixed(1)}%"></div></div></div>`;
}

// ---------------------------------------------------------------- API
async function apiGet(path, params) {
  const qs = params ? "?" + new URLSearchParams(params).toString() : "";
  const r = await fetch("api/" + path + qs);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || r.statusText);
  return data;
}
async function apiPost(path, body) {
  const r = await fetch("api/" + path, { method: "POST", headers: { "Content-Type": "application/json", "X-PVM": "1" }, body: JSON.stringify(body || {}) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || r.statusText);
  return data;
}
function toast(msg, ms = 3800) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), ms); }
async function act(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg); setTimeout(refresh, 1200); return r ?? true; }
  catch (e) { toast("Fehler: " + e.message, 7000); return null; }
}

// ---------------------------------------------------------------- Dialoge
function formData(f) {
  const out = {};
  for (const el of f.querySelectorAll("[name]")) {
    if (el.type === "checkbox") out[el.name] = el.checked;
    else if (el.type === "radio") { if (el.checked) out[el.name] = el.value; }
    else if (el.type === "number") out[el.name] = el.value === "" ? null : Number(el.value);
    else out[el.name] = el.value;
  }
  return out;
}
function btns(okLabel = "OK", cls = "primary", cancel = "Abbrechen") {
  return `<div class="actions">${cancel ? `<button class="btn" value="cancel" formnovalidate>${esc(cancel)}</button>` : ""}<button class="btn ${cls}" value="ok">${esc(okLabel)}</button></div>`;
}
function ask(html, opts = {}) {
  return new Promise((res) => {
    const d = $("#dlg"), f = $("#dlg-body");
    if (d.open) d.close();
    d.className = opts.wide ? "wide" : "";
    f.innerHTML = html;
    let data = null;
    f.onsubmit = (ev) => {
      const b = ev.submitter;
      if (b && b.value && b.value !== "cancel") { data = formData(f); data._btn = b.value; }
    };
    d.onclose = () => { d.onclose = null; res(data); };
    d.showModal();
    if (opts.onOpen) opts.onOpen(f);
  });
}
async function confirmDlg(title, text, okLabel = "OK", danger = false) {
  return !!(await ask(`<h2>${esc(title)}</h2><p>${text}</p>${btns(okLabel, danger ? "danger solid" : "primary")}`));
}
function info(title, html) { return ask(`<h2>${esc(title)}</h2>${html}${btns("Schließen", "", null)}`, { wide: true }); }

// Doppelte Bestätigung für die eigene HA-VM
async function haConfirm(g, what, extra = "") {
  if (!g.is_ha) return {};
  const a = await ask(`<h2>⚠ Home-Assistant-VM</h2>
    <div class="danger-box"><b>„${esc(g.name)}“ ist die VM, in der dieses Home Assistant läuft.</b><br>
    ${esc(what)} unterbricht Home Assistant – Automationen, Dashboards und auch diese Oberfläche sind weg, bis HA wieder läuft.${extra ? "<br><br>" + extra : ""}</div>
    <label class="check"><input type="checkbox" name="ok" required> <span>Ich habe verstanden, dass Home Assistant dabei unterbrochen wird.</span></label>
    ${btns("Weiter", "danger solid")}`);
  if (!a) return null;
  const b = await ask(`<h2>Zweite Bestätigung</h2>
    <p>Zum Bestätigen bitte den Namen der VM genau eingeben: <b class="mono">${esc(g.name)}</b></p>
    <input type="text" name="name" required autocomplete="off" style="width:100%" placeholder="${esc(g.name)}">
    ${btns(what + " – wirklich", "danger solid")}`);
  if (!b) return null;
  if (b.name.trim().toLowerCase() !== g.name.toLowerCase()) { toast(`Name stimmt nicht überein (erwartet: ${g.name}) – abgebrochen`, 7000); return null; }
  return { confirm_ha: true, confirm_name: g.name };
}

const POWER_LABEL = { start: "Starten", shutdown: "Herunterfahren", reboot: "Neustarten", stop: "Ausschalten erzwingen", reset: "Zurücksetzen", suspend: "Pausieren", resume: "Fortsetzen" };
async function power(g, action) {
  let extra = {};
  if (g.is_ha && action !== "start" && action !== "resume") {
    const hint = (action === "shutdown" || action === "stop")
      ? "Nach dem Ausschalten kann Home Assistant die VM <b>nicht selbst wieder starten</b> – das geht dann nur über die Proxmox-Oberfläche (Port 8006) oder am Server."
      : "Nach dem Neustart ist Home Assistant in der Regel nach 1–3 Minuten wieder erreichbar.";
    extra = await haConfirm(g, POWER_LABEL[action], hint);
    if (!extra) return;
  } else if (action === "stop" || action === "reset") {
    if (!(await confirmDlg(POWER_LABEL[action], `„${esc(g.name)}“ wird sofort ${action === "stop" ? "ausgeschaltet" : "zurückgesetzt"} – wie Stecker ziehen. Nicht gespeicherte Daten im Gast gehen verloren.`, POWER_LABEL[action], true))) return;
  } else if (action === "shutdown" || action === "reboot") {
    if (!(await confirmDlg(POWER_LABEL[action], `„${esc(g.name)}“ ${action === "shutdown" ? "herunterfahren" : "neu starten"}?`, POWER_LABEL[action]))) return;
  }
  S.busy[g.key] = action;
  render();
  const res = await act(() => apiPost("power", { type: g.type, vmid: g.vmid, action, ...extra }), `${POWER_LABEL[action]}: ${g.name} …`);
  if (!res || !res.upid) { setTimeout(() => { delete S.busy[g.key]; render(); }, 3000); return; }
  // Ergebnis abwarten (Herunterfahren kann einige Minuten dauern)
  const end = Date.now() + 6 * 60 * 1000;
  while (Date.now() < end) {
    await new Promise((r) => setTimeout(r, 3000));
    let t;
    try { t = await apiGet("task", { upid: res.upid, node: res.node }); } catch (e) { break; }
    if (t.status.status === "running") continue;
    delete S.busy[g.key];
    render();
    const ex = t.status.exitstatus || "";
    if (ex === "OK" || ex.startsWith("WARNINGS")) { toast(`${POWER_LABEL[action]}: ${g.name} – erledigt`); return; }
    const canForce = (action === "shutdown" || action === "reboot") && !g.is_ha;
    const r = await ask(`<h2>${esc(POWER_LABEL[action])} fehlgeschlagen</h2>
      <p><b>${esc(g.name)}</b>: <span class="mono">${esc(ex)}</span></p>
      ${/timeout/i.test(ex) ? `<p class="small muted">Das Gastsystem hat nicht reagiert. Abhilfe: im Gast den QEMU-Gast-Agent installieren (Windows: VirtIO-Gasttools) und unter Optionen aktivieren.</p>` : ""}
      <div class="actions"><button class="btn" value="cancel" formnovalidate>Schließen</button>${canForce ? `<button class="btn danger solid" value="ok">${action === "reboot" ? "Zurücksetzen (Reset)" : "Ausschalten erzwingen"}</button>` : ""}</div>`);
    if (r) power({ ...g, status: "running" }, action === "reboot" && g.type === "qemu" ? "reset" : "stop");
    return;
  }
  delete S.busy[g.key];
  render();
}

// Konsole/Terminal in neuem Fenster
function openConsole(params, embed) {
  const url = (params.kind === "term" || !params.vmid ? "term.html?" : "console.html?") + new URLSearchParams(params).toString();
  if (embed) return url;
  window.open(url, "pvm_" + (params.vmid || params.node || "x") + (params.script ? "_s" : ""), "width=1100,height=760");
  return url;
}

// Fernzugang (RDP/VNC/SSH direkt zum Gastsystem)
const PROTOS = [["rdp", "RDP"], ["vnc", "VNC"], ["ssh", "SSH"]];
function remoteProtos(item) {
  // verfügbar, wenn eingerichtet oder der Port im Gast offen ist
  const out = [];
  for (const [p] of PROTOS) if (item.remote?.[p] || item.ports?.[p]) out.push(p);
  const def = item.remote?.default;
  if (def && out.includes(def)) out.sort((a, b) => (a === def ? -1 : b === def ? 1 : 0));
  return out;
}
function remoteBtns(item, cls = "btn") {
  return remoteProtos(item).map((p) => `<button class="${cls} rbtn" data-r="${p}" title="${p.toUpperCase()} öffnen">${p.toUpperCase()}</button>`).join("");
}
function openRemote(ref, proto, title) {
  window.open("remote.html?" + new URLSearchParams({ ref, proto, title }), "pvm_r_" + ref + "_" + proto, "width=1280,height=840");
}

// ---------------------------------------------------------------- Navigation
function showTab(tab, push = true) {
  S.tab = tab;
  $$("nav button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab || (tab === "guest" && b.dataset.tab === "overview")));
  $$("main > section").forEach((s) => (s.hidden = s.id !== "tab-" + tab));
  const sec = $("#tab-" + tab);
  if (sec) { sec.classList.remove("enter"); void sec.offsetWidth; sec.classList.add("enter"); clearTimeout(sec._enter); sec._enter = setTimeout(() => sec.classList.remove("enter"), 900); }
  if (push) location.hash = tab === "guest" ? `guest/${S.guestKey}` : tab;
  render(true);
}
function openGuest(key) { S.guestKey = key; S.gtab = S.gtab && S.lastGuest === key ? S.gtab : "summary"; S.lastGuest = key; showTab("guest"); }
function fromHash() {
  const h = location.hash.replace(/^#/, "");
  if (h.startsWith("guest/")) { S.guestKey = h.slice(6); showTab("guest", false); }
  else if (h === "setup" || (h && $(`nav button[data-tab="${h}"]`))) showTab(h, false);
  else showTab("overview", false);
}
$$("nav button").forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
window.addEventListener("hashchange", () => { const want = location.hash.replace(/^#/, ""); const cur = S.tab === "guest" ? `guest/${S.guestKey}` : S.tab; if (want !== cur) fromHash(); });

// ---------------------------------------------------------------- Laden & Anzeigen
async function refresh() {
  try {
    S.ov = await apiGet("overview");
    S.loadError = null;
    // Sprache aus der App-Konfiguration übernehmen
    try {
      const want = S.ov.language || "auto";
      if ((localStorage.getItem("pvm_lang") || "auto") !== want) {
        localStorage.setItem("pvm_lang", want);
        const eff = want === "auto" ? ((navigator.language || "de").toLowerCase().startsWith("de") ? "de" : "en") : want;
        if (eff !== window.PVM_LANG) location.reload();
      }
    } catch (e) { /* kein Speicher */ }
  } catch (e) {
    S.loadError = e.message;
  }
  render();
}
function guestByKey(k) { return (S.ov?.guests || []).find((g) => g.key === k); }
function render(full = false) {
  renderBanner();
  const ov = S.ov;
  $("#hdr-info").innerHTML = ov ? `<span class="hdr-chip"><span class="dot ${ov.error ? "offline" : "online"}"></span>${ov.cluster ? "Cluster " + esc(ov.cluster.name) + " · " : ""}${ov.version ? "PVE " + esc(ov.version) : ""}${ov.host ? " · " + esc(ov.host) : ""}</span>` : "";
  if (S.tab === "overview") renderOverview();
  else if (S.tab === "guest") renderGuest(full);
  else if (S.tab === "create") renderCreate(full);
  else if (S.tab === "scripts") renderScripts(full);
  else if (S.tab === "storage") renderStorage(full);
  else if (S.tab === "tasks") renderTasks(full);
  else if (S.tab === "ha") renderHA(full);
  else if (S.tab === "backups") renderBackupsTab(full);
  else if (S.tab === "maint") renderMaintenance(full);
  else if (S.tab === "setup") { if (full) renderSetup(true); }
  // Beim ersten Start direkt zum Einrichtungsassistenten
  if (ov && !ov.configured && !S.setupShown && S.tab !== "setup") { S.setupShown = true; showTab("setup"); }
}
function renderBanner() {
  const b = $("#banner");
  const ov = S.ov;
  let html = "";
  if (S.loadError) html = `<div class="banner bad">Die App antwortet nicht: ${esc(S.loadError)}</div>`;
  else if (ov && !ov.configured) html = S.tab === "setup" ? "" : `<div class="banner warn"><b>Noch nicht eingerichtet.</b> <a href="#setup">Jetzt einrichten</a> – Adresse und Zugangsdaten werden getestet und sicher gespeichert.</div>`;
  else if (ov && ov.cert_warning) html = `<div class="banner bad"><b>Sicherheitswarnung:</b> Das Zertifikat von Proxmox (${esc(ov.cert_warning.join(", "))}) hat sich geändert. Das passiert nach einer Neuinstallation oder einem neuen Zertifikat – oder wenn sich jemand im Netz dazwischenschaltet. Die App sendet das Passwort so lange nicht. Prüfen und bestätigen unter <a href="#ha">Home Assistant</a>.</div>`;
  else if (ov && ov.error) html = `<div class="banner bad"><b>Proxmox meldet einen Fehler:</b> ${esc(ov.error)}</div>`;
  if (b.innerHTML !== html) b.innerHTML = html;
}

// Logo je Gast: aus Name, Tags und (falls bekannt) Betriebssystem
const LOGO_WORDS = [
  ["homeassistant", /home.?assistant|\bhaos\b|hassio/], ["windows", /(^|[^a-z])win(dows)?(\d|\b|-|_)/], ["umbrel", /umbrel/],
  ["pihole", /pi.?hole/], ["cloudflare", /cloudflare/], ["docker", /docker/], ["plex", /\bplex/], ["jellyfin", /jellyfin/],
  ["immich", /immich/], ["nextcloud", /nextcloud/], ["truenas", /truenas/], ["openmediavault", /openmediavault|\bomv\b/],
  ["synology", /synology|\bdsm\b|xpenology/], ["pfsense", /pfsense/], ["opnsense", /opnsense/], ["adguard", /adguard/],
  ["wireguard", /wireguard/], ["tailscale", /tailscale/], ["portainer", /portainer/], ["grafana", /grafana/], ["influxdb", /influx/],
  ["mosquitto", /mosquitto|\bmqtt\b/], ["nginx", /nginx/], ["frigate", /frigate/], ["paperless", /paperless/],
  ["vaultwarden", /vaultwarden|bitwarden/], ["gitea", /gitea|forgejo/], ["homarr", /homarr/], ["uptimekuma", /uptime|kuma/],
  ["ubuntu", /ubuntu/], ["debian", /debian/], ["alpine", /alpine/], ["arch", /archlinux|\barch\b/], ["fedora", /fedora/],
  ["kali", /kali/], ["mint", /\bmint\b|linuxmint/], ["opensuse", /suse/], ["rocky", /rocky/], ["centos", /centos/], ["freebsd", /freebsd/],
];
const OSTYPE_LOGO = { ubuntu: "ubuntu", debian: "debian", alpine: "alpine", archlinux: "arch", fedora: "fedora", centos: "centos", opensuse: "opensuse" };
function guestLogo(g, ostype) {
  if (typeof LOGOS === "undefined") return null;
  if (g.is_ha) return "homeassistant";
  const txt = `${g.name || ""} ${(g.tags || []).join(" ")}`.toLowerCase();
  for (const [k, re] of LOGO_WORDS) if (re.test(txt)) return k;
  const os = String(ostype || g.ostype || "");
  if (os.startsWith("win")) return "windows";
  return OSTYPE_LOGO[os] || null;
}
function logoSvg(k) {
  const l = LOGOS[k];
  return `<svg viewBox="${l.vb || "0 0 24 24"}" class="logo"><path fill="currentColor" d="${l.d}"/></svg>`;
}
function gSvg(g, ostype) {
  const k = guestLogo(g, ostype);
  return k ? logoSvg(k) : icon(g.is_ha ? "ha" : g.type === "qemu" ? "vm" : "lxc");
}
function gColor(g, ostype) {
  const k = guestLogo(g, ostype);
  if (k) return LOGOS[k].c;
  return g.is_ha ? "var(--c-ha)" : g.type === "qemu" ? "var(--c-vm)" : "var(--c-lxc)";
}
function gbar(label, frac, txt, c) {
  const pct = Math.max(0, Math.min(100, (frac || 0) * 100));
  return `<div class="gbar" style="--c:${pct > 90 ? "var(--bad)" : pct > 75 ? "var(--warn)" : c}"><i style="width:${pct.toFixed(1)}%"></i><span>${label}</span><b>${txt}</b></div>`;
}
function guestTile(g) {
  const run = g.status === "running";
  const busy = S.busy[g.key];
  const ic = g.is_ha ? "ha" : g.type === "qemu" ? "vm" : "lxc";
  const c = gColor(g);
  const upd = S.ov.ct_updates?.[g.vmid] > 0, idle = S.ov.idle?.[g.vmid];
  return `<div class="guest${g.template ? " tpl" : ""}" data-key="${esc(g.key)}">
    <div class="top"><div class="bc-ico${run ? "" : " off"}" style="--c:${c}">${gSvg(g)}<i class="st ${esc(g.status)}"></i></div>
      <div class="grow"><div class="name" title="${esc(g.name)}">${esc(g.name)}</div>
        <div class="sub">${busy ? `<span class="spinner"></span> ${esc(POWER_LABEL[busy])} …` : esc(stLabel(g.status))}
        · ${g.type === "qemu" ? "VM" : "CT"} ${g.vmid}${S.ov.nodes.length > 1 ? " · " + esc(g.node) : ""}${run && g.ips?.length ? " · " + esc(g.ips[0]) : ""}</div></div>
      <div class="quick">${g.template ? "" : run
        ? `${remoteBtns(g, "btn")}<button class="btn" title="Proxmox-Konsole" data-q="console">${icon("term")}</button><button class="btn" title="Herunterfahren" data-q="shutdown">${icon("power")}</button>`
        : `<button class="btn" title="Starten" data-q="start" style="color:var(--ok)">${icon("play")}</button>`}</div></div>
    ${run ? `<div class="gbars">${gbar("CPU", g.cpu, fmtPct(g.cpu * 100), "var(--accent)")}${gbar("RAM", g.maxmem ? g.mem / g.maxmem : 0, fmtBytes(g.mem), "var(--accent)")}</div>`
      : `<div class="ginfo">${g.maxcpu} ${g.maxcpu === 1 ? "Kern" : "Kerne"} · ${fmtBytes(g.maxmem)} RAM · ${fmtBytes(g.maxdisk)}${g.template ? " · Vorlage" : ""}</div>`}
    ${g.is_ha || g.tags?.length || upd || idle || g.lock ? `<div class="tags">${g.is_ha ? '<span class="badge ha">dieses HA · geschützt</span>' : ""}${(g.tags || []).filter((t) => !(g.is_ha && t === "ha")).map((t) => `<span class="badge tag">${esc(t)}</span>`).join("")}
      ${upd ? `<span class="badge warn" title="Paket-Updates im Container">${S.ov.ct_updates[g.vmid]} Updates</span>` : ""}
      ${idle ? `<span class="badge info" title="Wird bei Leerlauf automatisch ausgeschaltet">Auto-Aus ${idle.hours} h</span>` : ""}
      ${g.lock ? `<span class="badge warn">${esc(g.lock)}</span>` : ""}</div>` : ""}
  </div>`;
}

function tile(ic, label, val, frac, c) {
  return `<div class="bc-tile" style="--c:${c}">${frac != null ? `<div class="fill" style="width:${(Math.min(1, frac) * 100).toFixed(1)}%"></div>` : ""}<div class="bc-ico">${icon(ic)}</div><div><span>${label}</span><b>${val}</b></div></div>`;
}
function nodeCard(n) {
  const on = n.status === "online";
  const rootfs = n.rootfs || {};
  const stor = (S.ov.storages || []).filter((s) => s.node === n.name && s.maxdisk);
  const gs = (S.ov.guests || []).filter((g) => g.node === n.name && !g.template);
  const run = gs.filter((g) => g.status === "running").length;
  const t = S.ov.hw?.[n.name]?.cpu_temp;
  const pc = (f) => (f > .9 ? "var(--bad)" : f > .75 ? "var(--warn)" : "var(--accent)");
  return `<div class="card node-card">
    <div class="bc-head"><div class="bc-ico lg" style="--c:var(--c-node)">${typeof LOGOS !== "undefined" ? logoSvg("proxmox") : icon("node")}<i class="st ${esc(n.status)}"></i></div>
      <div class="grow"><h2>${esc(n.name)}</h2>
        <div class="bc-sub">${esc(stLabel(n.status))}${n.uptime ? " seit " + fmtUptime(n.uptime) : ""} · ${esc(n.cpumodel || "")}${n.pveversion ? " · " + esc(n.pveversion.replace("pve-manager/", "PVE ").replace(/\/.*/, "")) : ""}</div></div>
      <div class="row">${n.updates ? `<button class="btn" data-n="updates" data-node="${esc(n.name)}"><span class="badge warn">${n.updates}</span> Updates</button>` : ""}
        <button class="btn" data-n="shell" data-node="${esc(n.name)}" ${on ? "" : "disabled"}>${icon("term")} Shell</button>
        <button class="btn icon" data-n="more" data-node="${esc(n.name)}" title="Mehr">${icon("more")}</button></div></div>
    ${on ? `<div class="bc-tiles">
      ${tile("cpu", "CPU" + (n.loadavg ? ` · Last ${n.loadavg[0].toLocaleString(window.PVM_LOCALE || "de-DE")}` : ""), fmtPct(n.cpu * 100), n.cpu, pc(n.cpu))}
      ${tile("ram", "Arbeitsspeicher", `${fmtBytes(n.mem)} <span class="muted" style="display:inline;font-size:13px">/ ${fmtBytes(n.maxmem)}</span>`, n.mem / n.maxmem, pc(n.mem / n.maxmem))}
      ${tile("disk", "Systemplatte", `${fmtBytes(rootfs.used ?? n.disk)} <span class="muted" style="display:inline;font-size:13px">/ ${fmtBytes(rootfs.total ?? n.maxdisk)}</span>`, (rootfs.used ?? n.disk) / (rootfs.total ?? n.maxdisk), pc((rootfs.used ?? n.disk) / (rootfs.total ?? n.maxdisk)))}
      ${tile("vm", "Gäste laufen", `${run} <span class="muted" style="display:inline;font-size:13px">von ${gs.length}</span>`, null, "var(--ok)")}
      ${t != null ? tile("temp", "CPU-Temperatur", `${Math.round(t)} °C`, null, t > 80 ? "var(--bad)" : t > 70 ? "var(--warn)" : "var(--ok)") : ""}</div>
      ${stor.length ? `<div class="bc-cols">${stor.map((s) => `<div class="bc-row"><div class="bc-ico" style="--c:var(--c-lxc);width:32px;height:32px">${icon("disk")}</div><div class="grow"><div class="ln"><b>${esc(s.storage)}</b><span class="muted">${fmtBytes(s.disk)} / ${fmtBytes(s.maxdisk)}</span></div><div class="bc-bar" style="--c:${pc(s.disk / s.maxdisk)}"><i style="width:${(100 * s.disk / s.maxdisk).toFixed(1)}%"></i></div></div></div>`).join("")}</div>` : ""}` : ""}
  </div>`;
}

function renderOverview() {
  const el = $("#tab-overview");
  const ov = S.ov;
  if (!ov) { el.innerHTML = `<div class="empty"><span class="spinner"></span> Lade …</div>`; return; }
  const q = S.search.trim().toLowerCase();
  let gs = ov.guests.filter((g) => {
    if (S.filter === "qemu" && g.type !== "qemu") return false;
    if (S.filter === "lxc" && g.type !== "lxc") return false;
    if (S.filter === "running" && g.status !== "running") return false;
    if (S.filter === "stopped" && g.status === "running") return false;
    if (q && !(`${g.name} ${g.vmid} ${(g.tags || []).join(" ")} ${(g.ips || []).join(" ")} ${g.node}`.toLowerCase().includes(q))) return false;
    return true;
  });
  const tpl = gs.filter((g) => g.template);
  gs = gs.filter((g) => !g.template);
  const cnt = (f) => ov.guests.filter(f).length;
  const focused = document.activeElement && document.activeElement.id === "ov-search";
  el.innerHTML = `
    ${ov.nodes.map(nodeCard).join("") || (ov.configured && !ov.error ? `<div class="card empty"><span class="spinner"></span> Verbinde mit Proxmox …</div>` : "")}
    ${ov.cluster ? `<div class="small muted" style="margin:-8px 0 12px">Cluster „${esc(ov.cluster.name)}“ · ${ov.cluster.nodes} Knoten · Quorum ${ov.cluster.quorate ? '<span class="badge ok">ok</span>' : '<span class="badge bad">fehlt</span>'}</div>` : ""}
    <div class="toolbar">
      <div class="pills">${[["all", "Alle", cnt(() => true)], ["qemu", "VMs", cnt((g) => g.type === "qemu")], ["lxc", "Container", cnt((g) => g.type === "lxc")], ["running", "Laufend", cnt((g) => g.status === "running")], ["stopped", "Gestoppt", cnt((g) => g.status !== "running")]]
        .map(([k, l, c]) => `<button data-f="${k}" class="${S.filter === k ? "active" : ""}">${l} <span class="muted">${c}</span></button>`).join("")}</div>
      <input type="text" id="ov-search" placeholder="Suchen: Name, ID, Tag, IP …" value="${esc(S.search)}">
      <button class="btn primary" id="ov-new">${icon("plus")} Neu anlegen</button>
    </div>
    ${gs.length ? `<div class="grid">${gs.map(guestTile).join("")}</div>` : `<div class="card empty">${ov.guests.length ? "Keine Treffer" : "Noch keine VMs oder Container"}</div>`}
    ${tpl.length ? `<div class="sec-head"><h3>Vorlagen</h3></div><div class="grid">${tpl.map(guestTile).join("")}</div>` : ""}
    <div class="sec-head"><h3>Externe Server</h3><button class="btn" id="ext-add">${icon("plus")} Server hinzufügen</button></div>
    ${(ov.external || []).filter((e) => !q || `${e.name} ${e.host}`.toLowerCase().includes(q)).length
      ? `<div class="grid">${ov.external.filter((e) => !q || `${e.name} ${e.host}`.toLowerCase().includes(q)).map(extTile).join("")}</div>`
      : `<div class="small muted">Rechner außerhalb von Proxmox (PCs, NAS, andere Server) hier eintragen – mit Status, Wake-on-LAN und RDP/VNC/SSH im Browser.</div>`}`;
  const s = $("#ov-search");
  if (focused) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
  s.oninput = () => { S.search = s.value; renderOverview(); };
  $$("[data-f]", el).forEach((b) => (b.onclick = () => { S.filter = b.dataset.f; renderOverview(); }));
  $("#ov-new").onclick = () => showTab("create");
  $$(".guest", el).forEach((t) => (t.onclick = (ev) => {
    const q2 = ev.target.closest("[data-q]");
    const g = guestByKey(t.dataset.key);
    if (!g) return;
    const rb = ev.target.closest("[data-r]");
    if (rb) { ev.stopPropagation(); return openRemote(String(g.vmid), rb.dataset.r, g.name); }
    if (q2) {
      ev.stopPropagation();
      if (q2.dataset.q === "console") openConsole({ type: g.type, vmid: g.vmid, kind: g.type === "lxc" ? "term" : "vnc", title: g.name });
      else power(g, q2.dataset.q);
      return;
    }
    openGuest(g.key);
  }));
  $$("[data-n]", el).forEach((b) => (b.onclick = () => nodeAction(b.dataset.node, b.dataset.n)));
  $("#ext-add").onclick = () => extDialog();
  $$(".guest[data-ext]", el).forEach((t) => (t.onclick = (ev) => {
    const e = (S.ov.external || []).find((x) => x.id === t.dataset.ext);
    if (!e) return;
    const b = ev.target.closest("[data-r],[data-x]");
    if (b?.dataset.r) return openRemote(e.key, b.dataset.r, e.name);
    if (b?.dataset.x === "wake") return act(() => apiPost("external/wake", { id: e.id }), `Wake-on-LAN an ${e.name} gesendet`);
    if (b?.dataset.x === "shutdown") {
      return confirmDlg("Herunterfahren", `„${esc(e.name)}“ per SSH herunterfahren?`, "Herunterfahren", true)
        .then((ok) => ok && act(() => apiPost("external/shutdown", { id: e.id }), `${e.name} wird heruntergefahren`));
    }
    extDialog(e);
  }));
}

const EXT_KINDS = { server: ["Server", "node"], pc: ["PC", "vm"], nas: ["NAS", "disk"], other: ["Gerät", "other"] };
function extTile(e) {
  const on = e.online;
  const [kl, ic] = EXT_KINDS[e.kind] || EXT_KINDS.server;
  const lk = guestLogo({ name: e.name, tags: [e.notes || "", e.os || ""] });
  return `<div class="guest ext" data-ext="${esc(e.id)}">
    <div class="top"><div class="bc-ico${on ? "" : " off"}" style="--c:${lk ? LOGOS[lk].c : "var(--c-ext)"}">${lk ? logoSvg(lk) : icon(ic)}<i class="st ${on == null ? "unknown" : on ? "running" : "stopped"}"></i></div>
      <div class="grow"><div class="name">${esc(e.name)}</div>
        <div class="sub">${on == null ? "prüfe …" : on ? "Online" : "Offline"} · ${esc(kl)} · ${esc(e.host)}</div></div>
      <div class="quick">${on ? remoteBtns(e, "btn") : ""}${on && e.ssh_username && (e.has_ssh_password || e.has_ssh_key) ? `<button class="btn" data-x="shutdown" title="Herunterfahren (SSH)">${icon("power")}</button>` : ""}${e.mac && !on ? `<button class="btn wake" data-x="wake" title="Per Wake-on-LAN einschalten">${icon("power")} Wecken</button>` : ""}</div></div>
    <div class="tags"><span class="badge ext">extern</span>${e.notes ? `<span class="badge tag">${esc(e.notes)}</span>` : ""}${e.since && on ? `<span class="badge tag">seit ${fmtUptime(Date.now() / 1000 - e.since)}</span>` : ""}</div>
  </div>`;
}

async function extDialog(e) {
  const isNew = !e;
  e = e || { kind: "pc", rdp: true };
  const r = await ask(`<h2>${isNew ? "Externen Server hinzufügen" : esc(e.name)}</h2>
    <div class="fgrid">
      <label class="field"><span>Name</span><input type="text" name="name" value="${esc(e.name || "")}" required placeholder="z. B. Büro-PC"></label>
      <label class="field"><span>Art</span><select name="kind">${Object.entries(EXT_KINDS).map(([k, [l]]) => `<option value="${k}" ${k === e.kind ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="field"><span>IP-Adresse oder Hostname</span><input type="text" name="host" value="${esc(e.host || "")}" required placeholder="192.168.0.50"></label>
      <label class="field"><span>MAC-Adresse (für Wake-on-LAN)</span><input type="text" name="mac" value="${esc(e.mac || "")}" placeholder="AA:BB:CC:DD:EE:FF"></label></div>
    <h3>Zugang</h3>
    ${remoteFields(e)}
    <details style="margin-top:8px"><summary class="small muted" style="cursor:pointer">Erweitert</summary><div class="fgrid">
      <label class="field"><span>Port für Online-Prüfung (optional)</span><input type="number" name="check_port" value="${esc(e.check_port || "")}" placeholder="automatisch"></label>
      <label class="field"><span>Broadcast-Adresse für WOL</span><input type="text" name="broadcast" value="${esc(e.broadcast || "")}" placeholder="255.255.255.255"></label>
      <label class="field"><span>Betriebssystem (für Herunterfahren)</span><select name="os">${[["", "Linux / macOS / NAS"], ["windows", "Windows (OpenSSH-Server nötig)"]].map(([k, l]) => `<option value="${k}" ${k === (e.os || "") ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="field"><span>Eigener Befehl zum Herunterfahren</span><input type="text" name="shutdown_cmd" value="${esc(e.shutdown_cmd || "")}" placeholder="automatisch"></label></div>
      <p class="small muted">Herunterfahren läuft per SSH (Zugang oben bei „SSH“). Linux: Benutzer braucht sudo ohne Passwort für shutdown – oder root. Windows: „OpenSSH-Server“ unter Optionale Features installieren.</p>
      <label class="field"><span>Notiz</span><input type="text" name="notes" value="${esc(e.notes || "")}"></label></details>
    <div class="actions">${isNew ? "" : `<button class="btn danger" value="delete" formnovalidate style="margin-right:auto">${icon("trash")} Entfernen</button>`}
      <button class="btn" value="cancel" formnovalidate>Abbrechen</button><button class="btn primary" value="ok">Speichern</button></div>`, { wide: true });
  if (!r) return;
  if (r._btn === "delete") {
    if (await confirmDlg("Server entfernen", `„${esc(e.name)}“ aus der Liste entfernen?`, "Entfernen", true))
      act(() => apiPost("external/delete", { id: e.id }), "Entfernt");
    return;
  }
  const cfg = remoteCfgFrom(r);
  Object.assign(cfg, { name: r.name, kind: r.kind, host: r.host, mac: r.mac, check_port: r.check_port || null, broadcast: r.broadcast, notes: r.notes, os: r.os, shutdown_cmd: r.shutdown_cmd });
  act(() => apiPost(isNew ? "external/add" : "external/update", isNew ? { cfg } : { id: e.id, cfg }), "Gespeichert");
}

// Formularfelder für RDP/VNC/SSH (für Gäste und externe Server)
function remoteFields(c, withHost = false) {
  const pw = (k, has) => {
    const sec = c["secret_" + k];
    return `<input type="password" name="${k}" autocomplete="new-password" placeholder="${has ? "gespeichert – leer lassen zum Behalten" : "beim Verbinden fragen"}">
      ${sec ? `<small class="mono">secrets.yaml: ${esc(sec)}</small>` : has ? `<small>in der App gespeichert</small>` : ""}
      ${has ? `<label class="inline small"><input type="checkbox" name="clear_${k}"> gespeichertes löschen</label>` : ""}`;
  };
  return `${withHost ? `<label class="field"><span>Adresse (leer = IP vom Gast-Agent)</span><input type="text" name="host" value="${esc(c.host || "")}" placeholder="${esc((c.ips || [])[0] || "z. B. 192.168.0.50")}"></label>` : ""}
    <div class="fgrid">
      <div class="card" style="margin:0;padding:12px"><label class="inline"><input type="checkbox" name="rdp" ${c.rdp ? "checked" : ""}> <b>RDP</b> <span class="small muted">Windows-Remotedesktop</span></label>
        <label class="field"><span>Port</span><input type="number" name="rdp_port" value="${esc(c.rdp_port || "")}" placeholder="3389"></label>
        <label class="field"><span>Benutzer</span><input type="text" name="username" value="${esc(c.username || "")}" autocomplete="off"></label>
        <label class="field"><span>Passwort</span>${pw("password", c.has_password)}</label>
        <label class="field"><span>Domäne</span><input type="text" name="domain" value="${esc(c.domain || "")}"></label>
        <label class="field"><span>Tastatur</span><select name="layout">${[["de", "Deutsch"], ["de-ch", "Schweiz"], ["en", "Englisch (US)"], ["en-gb", "Englisch (UK)"], ["fr", "Französisch"]].map(([k, l]) => `<option value="${k}" ${k === (c.layout || "de") ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="field"><span>Sicherheit</span><select name="security">${[["any", "automatisch"], ["nla", "NLA"], ["tls", "TLS"], ["rdp", "RDP (alt)"]].map(([k, l]) => `<option value="${k}" ${k === (c.security || "any") ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <div class="card" style="margin:0;padding:12px"><label class="inline"><input type="checkbox" name="vnc" ${c.vnc ? "checked" : ""}> <b>VNC</b> <span class="small muted">Linux-Desktops, Macs, NAS</span></label>
        <label class="field"><span>Port</span><input type="number" name="vnc_port" value="${esc(c.vnc_port || "")}" placeholder="5900"></label>
        <label class="field"><span>Benutzer (selten nötig)</span><input type="text" name="vnc_username" value="${esc(c.vnc_username || "")}" autocomplete="off"></label>
        <label class="field"><span>Passwort</span>${pw("vnc_password", c.has_vnc_password)}</label></div>
      <div class="card" style="margin:0;padding:12px"><label class="inline"><input type="checkbox" name="ssh" ${c.ssh ? "checked" : ""}> <b>SSH</b> <span class="small muted">Terminal</span></label>
        <label class="field"><span>Port</span><input type="number" name="ssh_port" value="${esc(c.ssh_port || "")}" placeholder="22"></label>
        <label class="field"><span>Benutzer</span><input type="text" name="ssh_username" value="${esc(c.ssh_username || "")}" autocomplete="off"></label>
        <label class="field"><span>Passwort</span>${pw("ssh_password", c.has_ssh_password)}</label>
        <label class="field"><span>Privater Schlüssel (optional)</span><textarea name="ssh_key" rows="2" placeholder="${c.has_ssh_key ? "gespeichert – leer lassen zum Behalten" : "-----BEGIN OPENSSH PRIVATE KEY-----"}"></textarea></label></div>
    </div>
    <label class="field" style="max-width:260px"><span>Standard in der Übersicht</span><select name="default">${PROTOS.map(([k, l]) => `<option value="${k}" ${k === c.default ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <p class="small muted">Passwörter und Schlüssel landen in der <span class="mono">secrets.yaml</span> von Home Assistant (Einträge <span class="mono">pvm_…</span>), die App merkt sich nur den Verweis.
    Statt eines Passworts kann auch ein vorhandener Eintrag angegeben werden: <span class="mono">!secret mein_eintrag</span>. Ohne gespeichertes Passwort fragt das Fenster beim Verbinden.</p>`;
}
function remoteCfgFrom(r) {
  const cfg = {};
  for (const k of ["rdp", "vnc", "ssh", "default", "username", "domain", "layout", "security", "vnc_username", "ssh_username"]) if (k in r) cfg[k] = r[k];
  for (const k of ["rdp_port", "vnc_port", "ssh_port"]) if (k in r) cfg[k] = r[k] || null;
  for (const k of ["password", "vnc_password", "ssh_password", "ssh_key"]) { if (r[k]) cfg[k] = r[k]; if (r["clear_" + k]) cfg["clear_" + k] = true; }
  if ("host" in r) cfg.host = r.host;
  return cfg;
}

async function nodeAction(node, what) {
  if (what === "shell") return openConsole({ node, kind: "term" });
  if (what === "updates") {
    const u = await apiGet("node/updates", { node }).catch((e) => ({ list: [], error: e.message }));
    const r = await ask(`<h2>Updates für ${esc(node)}</h2>
      <p class="muted small">Proxmox prüft stündlich auf Updates. Installiert werden sie in der Shell mit <span class="mono">apt-get dist-upgrade</span> – dort siehst du jeden Schritt und bestätigst selbst.</p>
      <div class="table-wrap" style="max-height:50vh"><table><tr><th>Paket</th><th>Installiert</th><th>Neu</th></tr>
      ${(u.list || []).map((p) => `<tr><td class="mono">${esc(p.package)}</td><td class="mono small">${esc(p.old || "")}</td><td class="mono small">${esc(p.new)}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">Keine Updates</td></tr>`}</table></div>
      <div class="actions"><button class="btn" value="cancel" formnovalidate>Schließen</button><button class="btn" value="check">Jetzt prüfen</button><button class="btn primary" value="install">In Shell installieren</button></div>`, { wide: true });
    if (r?._btn === "install") openConsole({ node, kind: "term", command: "update" });
    if (r?._btn === "check") act(() => apiPost("node/refresh_updates", { node }), "Paketliste wird aktualisiert …");
    return;
  }
  if (what === "more") {
    const r = await ask(`<h2>Knoten ${esc(node)}</h2>
      <div class="actions" style="justify-content:flex-start"><button class="btn" value="shell">${icon("term")} Shell öffnen</button><button class="btn" value="updates">Updates anzeigen</button>
      <button class="btn danger" value="reboot">${icon("restart")} Server neu starten</button><button class="btn danger" value="shutdown">${icon("power")} Server herunterfahren</button></div>
      ${btns("Schließen", "", null).replace('value="ok"', 'value="cancel"')}`);
    if (!r) return;
    if (r._btn === "shell" || r._btn === "updates") return nodeAction(node, r._btn);
    if (r._btn === "reboot" || r._btn === "shutdown") {
      const lbl = r._btn === "reboot" ? "Neustart" : "Herunterfahren";
      const ha = (S.ov.guests || []).find((g) => g.is_ha && g.node === node);
      const a = await ask(`<h2>⚠ Server ${esc(node)}: ${lbl}</h2>
        <div class="danger-box">Dabei werden <b>alle VMs und Container</b> auf diesem Server beendet${ha ? " – <b>auch dieses Home Assistant</b>" : ""}.
        ${r._btn === "shutdown" ? "<br><br>Danach muss der Server von Hand (Einschaltknopf/WOL) wieder eingeschaltet werden." : ""}</div>
        <label class="check"><input type="checkbox" name="ok" required> <span>Ich habe verstanden, dass alle Gäste auf ${esc(node)} beendet werden.</span></label>
        <div class="field"><span>Zur Bestätigung den Knotennamen eingeben: <b class="mono">${esc(node)}</b></span><input type="text" name="name" required autocomplete="off"></div>
        ${btns(lbl + " – wirklich", "danger solid")}`);
      if (!a) return;
      if (a.name.trim() !== node) return toast("Name stimmt nicht – abgebrochen");
      act(() => apiPost("node/power", { node, command: r._btn, confirm_ha: true, confirm_name: node }), `${lbl} von ${node} ausgelöst`);
    }
  }
}

// ---------------------------------------------------------------- Diagramme
function lineChart(points, series, opts = {}) {
  // points: [{time, ...}], series: [{key, color, label, scale?}]
  const W = 600, H = 130, P = 4;
  if (!points.length) return `<svg viewBox="0 0 ${W} ${H}"></svg>`;
  const t0 = points[0].time, t1 = points[points.length - 1].time || t0 + 1;
  let max = opts.max ?? 0;
  if (opts.max == null) for (const p of points) for (const s of series) max = Math.max(max, (p[s.key] || 0) * (s.scale || 1));
  max = max || 1;
  const x = (t) => P + ((t - t0) / (t1 - t0 || 1)) * (W - 2 * P);
  const y = (v) => H - P - (v / max) * (H - 2 * P);
  const paths = series.map((s) => {
    let d = "";
    let pen = false;
    for (const p of points) {
      const v = p[s.key];
      if (v == null || isNaN(v)) { pen = false; continue; }
      d += (pen ? "L" : "M") + x(p.time).toFixed(1) + " " + y(v * (s.scale || 1)).toFixed(1);
      pen = true;
    }
    const first = d.match(/^M([\d.]+)/), last = d.match(/([\d.]+) [\d.]+$/);
    const area = s.fill === false || !first || !last ? "" : `<path d="${d}L${last[1]} ${H}L${first[1]} ${H}Z" fill="${s.color}" opacity=".12"/>`;
    return `${area}<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`;
  }).join("");
  const grid = [0.25, 0.5, 0.75].map((f) => `<line x1="0" x2="${W}" y1="${y(max * f)}" y2="${y(max * f)}" stroke="var(--line)" stroke-dasharray="3 4"/>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${grid}${paths}</svg>
    <div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join("")}<span style="margin-left:auto">max ${esc(opts.fmt ? opts.fmt(max) : max.toFixed(1))}</span></div>`;
}

// ---------------------------------------------------------------- Start
// erst starten, wenn alle Skripte (guest.js, create.js …) geladen sind
window.addEventListener("DOMContentLoaded", () => {
  const bl = $("#brand-logo"); if (bl && typeof LOGOS !== "undefined") bl.innerHTML = logoSvg("proxmox");
  fromHash();
  refresh();
  try { if (sessionStorage.getItem("pvm_setup_done")) { sessionStorage.removeItem("pvm_setup_done"); setTimeout(() => toast("Einrichtung gespeichert – App neu gestartet und verbunden"), 600); } } catch (e) { /* egal */ }
  S.timer = setInterval(() => { if (!document.hidden) refresh(); }, 5000);
});
