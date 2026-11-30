"use strict";
// Detailansicht einer VM bzw. eines Containers: Übersicht, Hardware, Optionen, Snapshots, Backups, Konsole

const GTABS = [["summary", "Übersicht"], ["hardware", "Hardware"], ["options", "Optionen"], ["snapshots", "Snapshots"], ["backups", "Backups"], ["console", "Konsole"], ["remote", "Fernzugang"], ["ha", "Home Assistant"]];
const DISK_RE = /^(scsi|sata|ide|virtio)\d+$/;
const OSTYPES = { win11: "Windows 11/2022/2025", win10: "Windows 10/2016/2019", win8: "Windows 8/2012", win7: "Windows 7/2008r2", l26: "Linux (Kernel 2.6–6.x)", l24: "Linux 2.4", solaris: "Solaris", other: "Andere" };
const CPU_TYPES = ["host", "x86-64-v2-AES", "x86-64-v3", "x86-64-v4", "kvm64", "qemu64", "max"];

function parseProps(str) {
  const out = { _raw: str };
  const parts = String(str || "").split(",");
  parts.forEach((p, i) => {
    const eq = p.indexOf("=");
    if (eq < 0) { if (i === 0) out._vol = p; else out[p] = "1"; }
    else out[p.slice(0, eq)] = p.slice(eq + 1);
  });
  return out;
}
function propsWithout(raw, keys) {
  return String(raw).split(",").filter((p) => !keys.includes(p.split("=")[0])).join(",");
}
function setProp(raw, key, val) {
  const parts = String(raw).split(",").filter((p) => p.split("=")[0] !== key);
  if (val !== null && val !== undefined && val !== "") parts.push(`${key}=${val}`);
  return parts.join(",");
}
const isCd = (v) => /(^|,)media=cdrom(,|$)/.test(v);

async function loadDetail(key) {
  const g = guestByKey(key);
  if (!g) return;
  try {
    S.detail = await apiGet("guest", { type: g.type, vmid: g.vmid });
    S.detailKey = key;
    S.detailError = null;
  } catch (e) { S.detailError = e.message; }
  if (S.tab === "guest" && S.guestKey === key) renderGuestBody();
}
async function reloadDetail() { await loadDetail(S.guestKey); }

function renderGuest(full) {
  const el = $("#tab-guest");
  const g = guestByKey(S.guestKey);
  if (!S.ov) { el.innerHTML = `<div class="empty"><span class="spinner"></span> Lade …</div>`; return; }
  if (!g) { el.innerHTML = `<div class="crumbs"><a data-back>Übersicht</a></div><div class="card empty">Diese VM bzw. dieser Container existiert nicht (mehr).</div>`; $("[data-back]", el).onclick = () => showTab("overview"); return; }
  if (full || !$("#g-head", el) || el.dataset.key !== g.key) {
    el.dataset.key = g.key;
    S.gtab = S.gtab || "summary";
    el.innerHTML = `<div class="crumbs"><a data-back>Übersicht</a> › <span>${esc(g.name)}</span></div>
      <div class="card"><div id="g-head"></div>
      <div class="subtabs">${GTABS.map(([k, l]) => `<button data-gt="${k}" class="${S.gtab === k ? "active" : ""}">${l}</button>`).join("")}</div>
      <div id="g-body"><div class="empty"><span class="spinner"></span> Lade …</div></div></div>`;
    $("[data-back]", el).onclick = () => showTab("overview");
    $$("[data-gt]", el).forEach((b) => (b.onclick = () => { S.gtab = b.dataset.gt; $$("[data-gt]", el).forEach((x) => x.classList.toggle("active", x === b)); renderGuestBody(); }));
    if (S.detailKey !== g.key) { S.detail = null; S.rrd = null; }
    loadDetail(g.key);
  }
  renderGuestHead(g);
  if (S.gtab === "summary" && S.detail) renderSummaryLive(g);
}

function renderGuestHead(g) {
  const run = g.status === "running";
  const busy = S.busy[g.key];
  const isQ = g.type === "qemu";
  const paused = g.status === "paused" || g.qmpstatus === "paused";
  const ic = g.is_ha ? "ha" : isQ ? "vm" : "lxc";
  let actions = "";
  if (g.template) actions = `<button class="btn" data-a="clone">${icon("copy")} Klonen</button><button class="btn danger" data-a="delete">${icon("trash")} Löschen</button>`;
  else if (run) actions = `${remoteProtos(g).map((p) => `<button class="btn" data-rp="${p}">${icon("open")} ${p.toUpperCase()}</button>`).join("")}
      <button class="btn primary" data-a="console">${icon("term")} Konsole</button>
      ${paused ? `<button class="btn" data-a="resume">${icon("play")} Fortsetzen</button>` : ""}
      <button class="btn" data-a="reboot">${icon("restart")} Neustart</button>
      <button class="btn" data-a="shutdown">${icon("power")} Herunterfahren</button>
      <button class="btn icon" data-a="more" title="Weitere Aktionen">${icon("more")}</button>`;
  else actions = `<button class="btn primary" data-a="start">${icon("play")} Starten</button><button class="btn icon" data-a="more" title="Weitere Aktionen">${icon("more")}</button>`;
  $("#g-head").innerHTML = `<div class="dhead"><div class="bc-ico lg${run ? "" : " off"}" style="--c:${gColor(g, S.detail?.config?.ostype)}">${gSvg(g, S.detail?.config?.ostype)}<i class="st ${esc(paused ? "paused" : g.status)}"></i></div>
    <div><div class="title">${esc(g.name)}</div>
      <div class="row small muted">${busy ? `<span class="spinner"></span> ${esc(POWER_LABEL[busy])} …` : esc(paused ? "pausiert" : stLabel(g.status))}
        · ${isQ ? "VM" : "Container"} ${g.vmid} · Knoten ${esc(g.node)}
        ${g.is_ha ? `<span class="badge ha" title="Erkannt über ${esc(S.ov.ha_detect || "")}">dieses Home Assistant – geschützt</span>` : ""}
        ${g.lock ? `<span class="badge warn">gesperrt: ${esc(g.lock)}</span>` : ""}
        ${(g.tags || []).map((t) => `<span class="badge tag">${esc(t)}</span>`).join("")}</div></div>
    <div class="dactions">${actions}</div></div>`;
  $$("#g-head [data-a]").forEach((b) => (b.onclick = () => guestAction(g, b.dataset.a)));
  $$("#g-head [data-rp]").forEach((b) => (b.onclick = () => openRemote(String(g.vmid), b.dataset.rp, g.name)));
}

async function guestAction(g, a) {
  if (POWER_LABEL[a]) return power(g, a);
  if (a === "console") return openConsole({ type: g.type, vmid: g.vmid, kind: g.type === "lxc" ? "term" : "vnc", title: g.name });
  if (a === "more") {
    const run = g.status === "running";
    const isQ = g.type === "qemu";
    const multi = (S.ov.nodes || []).length > 1;
    const r = await ask(`<h2>${esc(g.name)}</h2><div class="actions" style="justify-content:flex-start">
      ${run ? `<button class="btn" value="console_vnc">${icon("open")} Grafische Konsole (noVNC)</button>
        ${!isQ ? "" : `<button class="btn" value="console_term">${icon("term")} Serielle Konsole</button>`}
        ${isQ ? `<button class="btn" value="suspend">${icon("pause")} Pausieren</button>` : ""}
        <button class="btn danger" value="stop">${icon("stop")} Ausschalten erzwingen</button>
        ${isQ ? `<button class="btn danger" value="reset">${icon("restart")} Zurücksetzen (Reset)</button>` : ""}` : ""}
      <button class="btn" value="clone">${icon("copy")} Klonen</button>
      ${multi ? `<button class="btn" value="migrate">${icon("node")} Auf anderen Knoten verschieben</button>` : ""}
      ${run || g.is_ha ? "" : `<button class="btn" value="template">In Vorlage umwandeln</button>`}
      ${g.is_ha ? "" : `<button class="btn danger" value="delete" ${run ? "disabled title='Zuerst ausschalten'" : ""}>${icon("trash")} Löschen</button>`}
      </div>${btns("Schließen", "", null).replace('value="ok"', 'value="cancel"')}`);
    if (!r) return;
    if (r._btn === "console_vnc") return openConsole({ type: g.type, vmid: g.vmid, kind: "vnc", title: g.name });
    if (r._btn === "console_term") return openConsole({ type: g.type, vmid: g.vmid, kind: "term", title: g.name });
    return guestAction(g, r._btn);
  }
  if (a === "clone") return cloneDlg(g);
  if (a === "migrate") return migrateDlg(g);
  if (a === "template") {
    if (await confirmDlg("In Vorlage umwandeln", `„${esc(g.name)}“ wird zu einer Vorlage. Vorlagen kann man nicht mehr starten, nur noch klonen. Das lässt sich nicht rückgängig machen.`, "Umwandeln", true))
      act(() => apiPost("template", { type: g.type, vmid: g.vmid }), "Wird in Vorlage umgewandelt …");
    return;
  }
  if (a === "delete") {
    const r = await ask(`<h2>${esc(g.name)} löschen</h2>
      <div class="danger-box">Die ${g.type === "qemu" ? "VM" : "der Container"} wird <b>mit allen Festplatten</b> endgültig gelöscht. Backups bleiben erhalten.</div>
      <div class="field"><span>Zur Bestätigung die ID eingeben: <b class="mono">${g.vmid}</b></span><input type="text" name="id" required autocomplete="off"></div>
      ${btns("Endgültig löschen", "danger solid")}`);
    if (!r) return;
    if (r.id.trim() !== String(g.vmid)) return toast("ID stimmt nicht – abgebrochen");
    if (await act(() => apiPost("delete", { type: g.type, vmid: g.vmid, confirm_name: String(g.vmid) }), `${g.name} wird gelöscht …`)) showTab("overview");
  }
}

async function cloneDlg(g) {
  const nid = await apiGet("nextid").catch(() => ({ vmid: "" }));
  const nodes = (S.ov.nodes || []).filter((n) => n.status === "online");
  const stor = (S.ov.storages || []).filter((s) => s.node === g.node && s.content.includes(g.type === "qemu" ? "images" : "rootdir"));
  const r = await ask(`<h2>${esc(g.name)} klonen</h2><div class="fgrid">
    <label class="field"><span>Neue ID</span><input type="number" name="newid" value="${nid.vmid}" min="100" required></label>
    <label class="field"><span>Name</span><input type="text" name="name" value="${esc(g.name)}-kopie" pattern="[A-Za-z0-9][A-Za-z0-9.\\-]*" required></label>
    ${nodes.length > 1 ? `<label class="field"><span>Zielknoten</span><select name="target">${nodes.map((n) => `<option ${n.name === g.node ? "selected" : ""}>${esc(n.name)}</option>`).join("")}</select></label>` : ""}
    <label class="field"><span>Speicher</span><select name="storage"><option value="">wie Original</option>${stor.map((s) => `<option>${esc(s.storage)}</option>`).join("")}</select></label></div>
    <label class="check"><input type="checkbox" name="full" checked> <span><b>Vollständige Kopie</b><br><small class="muted">Unabhängig vom Original. Ohne Haken: verknüpfter Klon (nur bei Vorlagen, spart Platz).</small></span></label>
    ${btns("Klonen")}`);
  if (!r) return;
  act(() => apiPost("clone", { type: g.type, vmid: g.vmid, newid: r.newid, name: r.name, target: r.target && r.target !== g.node ? r.target : undefined, storage: r.storage || undefined, full: r.full }), "Klonen gestartet – Fortschritt unter „Aufgaben“");
}

async function migrateDlg(g) {
  const nodes = (S.ov.nodes || []).filter((n) => n.status === "online" && n.name !== g.node);
  if (!nodes.length) return toast("Kein anderer Knoten online");
  let extra = {};
  if (g.is_ha) { extra = await haConfirm(g, "Das Verschieben"); if (!extra) return; }
  const r = await ask(`<h2>${esc(g.name)} verschieben</h2>
    <label class="field"><span>Zielknoten</span><select name="target">${nodes.map((n) => `<option>${esc(n.name)}</option>`).join("")}</select></label>
    ${g.status === "running" ? `<p class="small muted">${g.type === "qemu" ? "Die VM wird im laufenden Betrieb verschoben (Live-Migration)." : "Der Container wird kurz neu gestartet."}</p>` : ""}
    ${g.type === "qemu" ? `<label class="check"><input type="checkbox" name="with_local_disks"> <span>Lokale Festplatten mitkopieren</span></label>` : ""}
    ${btns("Verschieben")}`);
  if (!r) return;
  act(() => apiPost("migrate", { type: g.type, vmid: g.vmid, target: r.target, with_local_disks: r.with_local_disks, ...extra }), "Verschieben gestartet – Fortschritt unter „Aufgaben“");
}

// ---------------------------------------------------------------- Inhalt der Unterseiten
function renderGuestBody() {
  const body = $("#g-body");
  if (!body) return;
  const g = guestByKey(S.guestKey);
  if (S.detailError) { body.innerHTML = `<div class="banner bad">${esc(S.detailError)}</div>`; return; }
  if (!S.detail || !g) { body.innerHTML = `<div class="empty"><span class="spinner"></span> Lade …</div>`; return; }
  const t = S.gtab;
  if (t === "summary") renderSummary(g);
  else if (t === "hardware") renderHardware(g);
  else if (t === "options") renderOptions(g);
  else if (t === "snapshots") renderSnapshots(g);
  else if (t === "backups") renderBackups(g);
  else if (t === "console") renderConsoleTab(g);
  else if (t === "ha") renderGuestHA(g);
  else if (t === "remote") renderRemoteTab(g);
}

// ---- Übersicht
function renderSummary(g) {
  const cfg = S.detail.config;
  S.rrdTf = S.rrdTf || "hour";
  $("#g-body").innerHTML = `<div class="bc-tiles g-tiles" id="g-stats"></div>
    <div class="row spread"><h3 style="margin:8px 0">Verlauf</h3><div class="seg" id="rrd-tf">${[["hour", "Stunde"], ["day", "Tag"], ["week", "Woche"], ["month", "Monat"]].map(([k, l]) => `<button data-tf="${k}" class="${S.rrdTf === k ? "active" : ""}">${l}</button>`).join("")}</div></div>
    <div class="charts" id="g-charts"><div class="empty"><span class="spinner"></span></div></div>
    ${cfg.description ? `<h3>Notizen</h3><div class="stat" style="white-space:pre-wrap">${esc(cfg.description)}</div>` : ""}`;
  $$("#rrd-tf button").forEach((b) => (b.onclick = () => { S.rrdTf = b.dataset.tf; $$("#rrd-tf button").forEach((x) => x.classList.toggle("active", x === b)); loadRrd(g); }));
  renderSummaryLive(g);
  loadRrd(g);
}
function renderSummaryLive(g) {
  const el = $("#g-stats");
  if (!el || !S.detail) return;
  const cfg = S.detail.config;
  const cur = S.detail.current || {};
  const run = g.status === "running";
  const os = g.type === "qemu" ? (OSTYPES[cfg.ostype] || cfg.ostype || "–") : (cfg.ostype || "–");
  const C = "var(--accent)";
  el.innerHTML = [
    ["power", "Status", esc(stLabel(g.status)) + (cur.ha?.managed ? " · HA" : ""), null, run ? "var(--ok)" : "var(--muted)"],
    ["cpu", "CPU", run ? fmtPct(g.cpu * 100) + ` <small class="muted">von ${g.maxcpu}</small>` : `${g.maxcpu} ${g.maxcpu === 1 ? "Kern" : "Kerne"}`, run ? g.cpu : null, C],
    ["ram", "Arbeitsspeicher", run ? `${fmtBytes(g.mem)} <small class="muted">/ ${fmtBytes(g.maxmem)}</small>` : fmtBytes(g.maxmem), run && g.maxmem ? g.mem / g.maxmem : null, C],
    ["disk", g.type === "lxc" ? "Speicher" : "Festplatte", g.type === "lxc" && run ? `${fmtBytes(g.disk)} <small class="muted">/ ${fmtBytes(g.maxdisk)}</small>` : fmtBytes(g.maxdisk), g.type === "lxc" && run && g.maxdisk ? g.disk / g.maxdisk : null, C],
    ["backup", "Laufzeit", run ? fmtUptime(g.uptime) : "–", null, C],
    ["net", "IP-Adresse", (g.ips || []).length ? esc(g.ips[0]) : `<small class="muted">${run && g.type === "qemu" ? "Gast-Agent fehlt" : "–"}</small>`, null, C],
    ["net", "Netzwerk", run ? `↓ ${fmtRate(g.rates?.netin)} <small class="muted">↑ ${fmtRate(g.rates?.netout)}</small>` : "–", null, "var(--ok)"],
    ["disk", "Datenträger", run ? `W ${fmtRate(g.rates?.diskwrite)} <small class="muted">R ${fmtRate(g.rates?.diskread)}</small>` : "–", null, "var(--warn)"],
    [g.type === "qemu" && String(cfg.ostype || "").startsWith("w") ? "win" : "linux", "Betriebssystem", esc(os), null, C],
    ["play", "Autostart", cfg.onboot ? "ja" : "nein", null, cfg.onboot ? "var(--ok)" : "var(--muted)"],
  ].map(([ic, l, v, f, c]) => tile(ic, l, v, f, c)).join("");
}
async function loadRrd(g) {
  const box = $("#g-charts");
  try {
    const pts = (await apiGet("guest/rrd", { type: g.type, vmid: g.vmid, timeframe: S.rrdTf })).filter((p) => p.time);
    if (!box || S.gtab !== "summary") return;
    pts.forEach((p) => { p.cpu_pct = p.cpu != null ? p.cpu * 100 : null; });
    box.innerHTML = `
      <div class="chart"><b class="small">CPU</b>${lineChart(pts, [{ key: "cpu_pct", color: "var(--accent)", label: "CPU %" }], { max: 100, fmt: (v) => v.toFixed(0) + " %" })}</div>
      <div class="chart"><b class="small">Arbeitsspeicher</b>${lineChart(pts, [{ key: "mem", color: "#8e5cff", label: "belegt" }, { key: "maxmem", color: "var(--muted)", label: "zugewiesen", fill: false }], { fmt: fmtBytes })}</div>
      <div class="chart"><b class="small">Netzwerk</b>${lineChart(pts, [{ key: "netin", color: "var(--ok)", label: "empfangen" }, { key: "netout", color: "var(--accent2)", label: "gesendet" }], { fmt: fmtRate })}</div>
      <div class="chart"><b class="small">Datenträger</b>${lineChart(pts, [{ key: "diskread", color: "var(--warn)", label: "lesen" }, { key: "diskwrite", color: "var(--bad)", label: "schreiben" }], { fmt: fmtRate })}</div>`;
  } catch (e) { if (box) box.innerHTML = `<div class="muted small">${esc(e.message)}</div>`; }
}

// ---- Hardware
function pendingOf(key) {
  const p = (S.detail.pending || []).find((x) => x.key === key);
  if (!p) return "";
  if (p.delete) return `<div class="pend">wird beim nächsten Neustart entfernt</div>`;
  if (p.pending !== undefined && String(p.pending) !== String(p.value ?? "")) {
    const val = ["memory", "balloon", "swap"].includes(key) ? fmtBytes(Number(p.pending) * 1048576) : p.pending;
    return `<div class="pend">→ ${esc(val)} <i>(nach Neustart)</i></div>`;
  }
  return "";
}
function hwRow(ic, label, value, key, buttons) {
  return `<div class="hrow"><div class="hic">${icon(ic)}</div><div class="hk">${label}</div><div class="hv">${value}${key ? pendingOf(key) : ""}</div><div class="hb">${buttons || ""}</div></div>`;
}
const hb = (act, key, label, cls = "") => `<button class="btn ${cls}" data-hw="${act}" data-key="${esc(key)}">${label}</button>`;

function renderHardware(g) {
  const cfg = S.detail.config;
  const pend = {};
  for (const p of S.detail.pending || []) if (p.pending !== undefined) pend[p.key] = p.pending;
  const c = { ...cfg };
  const isQ = g.type === "qemu";
  let rows = "";
  const keys = Object.keys(c).sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
  if (isQ) {
    rows += hwRow("cpu", "Prozessor", `${c.sockets || 1} × ${c.cores || 1} ${(c.sockets || 1) * (c.cores || 1) === 1 ? "Kern" : "Kerne"} · Typ <span class="mono">${esc(c.cpu || "kvm64")}</span>${c.cpulimit ? ` · Limit ${esc(c.cpulimit)}` : ""}`, "cores", hb("cpu", "cpu", "Bearbeiten"));
    rows += hwRow("ram", "Arbeitsspeicher", `${fmtBytes((c.memory || 512) * 1048576)}${c.balloon === 0 ? " · Ballooning aus" : c.balloon ? ` · mindestens ${fmtBytes(c.balloon * 1048576)}` : ""}`, "memory", hb("mem", "memory", "Bearbeiten"));
    rows += hwRow("cpu", "BIOS / Maschine", `${c.bios === "ovmf" ? "UEFI (OVMF)" : "SeaBIOS"} · ${esc(c.machine || "i440fx")}`, "bios", hb("bios", "bios", "Bearbeiten"));
    rows += hwRow("vm", "Grafik", esc(c.vga || "Standard"), "vga", hb("vga", "vga", "Bearbeiten"));
    rows += hwRow("disk", "SCSI-Controller", esc(c.scsihw || "lsi"), "scsihw", hb("scsihw", "scsihw", "Bearbeiten"));
  } else {
    rows += hwRow("cpu", "Prozessor", `${c.cores || "alle"} ${c.cores === 1 ? "Kern" : "Kerne"}${c.cpulimit ? ` · Limit ${esc(c.cpulimit)}` : ""}`, "cores", hb("ctcpu", "cores", "Bearbeiten"));
    rows += hwRow("ram", "Arbeitsspeicher", `${fmtBytes((c.memory || 512) * 1048576)} · Swap ${fmtBytes((c.swap ?? 512) * 1048576)}`, "memory", hb("ctmem", "memory", "Bearbeiten"));
  }
  for (const k of keys) {
    const v = String(c[k]);
    const p = parseProps(v);
    if (isQ && DISK_RE.test(k)) {
      if (isCd(v)) {
        rows += hwRow("cd", `CD/DVD (${k})`, p._vol === "none" || !p._vol ? '<span class="muted">kein Medium</span>' : `<span class="mono">${esc(p._vol)}</span>`, k,
          hb("iso", k, "Medium wechseln") + hb("remove", k, "Entfernen", "danger"));
      } else {
        rows += hwRow("disk", `Festplatte (${k})`, `<span class="mono">${esc(p._vol)}</span> · <b>${esc(p.size || "?")}</b><div class="small muted">${esc(propsWithout(v, ["size"]).split(",").slice(1).join(", "))}</div>`, k,
          hb("resize", k, "Vergrößern") + hb("move", k, "Verschieben") + hb("raw", k, "Optionen") + hb("detach", k, "Trennen", "danger"));
      }
    } else if (!isQ && (k === "rootfs" || /^mp\d+$/.test(k))) {
      rows += hwRow("disk", k === "rootfs" ? "Systemlaufwerk" : `Mount-Punkt (${k})`, `<span class="mono">${esc(p._vol)}</span> · <b>${esc(p.size || "")}</b>${p.mp ? ` → <span class="mono">${esc(p.mp)}</span>` : ""}`, k,
        (p.size ? hb("resize", k, "Vergrößern") : "") + (p._vol && p._vol.includes(":") ? hb("move", k, "Verschieben") : "") + hb("raw", k, "Optionen") + (k !== "rootfs" ? hb("detach", k, "Entfernen", "danger") : ""));
    } else if (/^net\d+$/.test(k)) {
      let desc;
      if (isQ) {
        const model = Object.keys(p).find((x) => ["virtio", "e1000", "e1000e", "rtl8139", "vmxnet3"].includes(x));
        desc = `${esc(model || "?")} · <span class="mono">${esc(p[model] || "")}</span> · Bridge <b>${esc(p.bridge || "–")}</b>${p.tag ? ` · VLAN ${esc(p.tag)}` : ""}${p.firewall === "1" ? " · Firewall" : ""}${p.link_down === "1" ? ' · <span class="badge warn">getrennt</span>' : ""}`;
      } else {
        desc = `${esc(p.name || "eth0")} · Bridge <b>${esc(p.bridge || "–")}</b> · IP ${esc(p.ip || "–")}${p.gw ? ` (GW ${esc(p.gw)})` : ""}${p.tag ? ` · VLAN ${esc(p.tag)}` : ""}${p.hwaddr ? ` · <span class="mono">${esc(p.hwaddr)}</span>` : ""}`;
      }
      rows += hwRow("net", `Netzwerk (${k})`, desc, k, hb("net", k, "Bearbeiten") + hb("remove", k, "Entfernen", "danger"));
    } else if (/^usb\d+$/.test(k)) {
      rows += hwRow("usb", `USB (${k})`, `<span class="mono">${esc(v)}</span>`, k, hb("remove", k, "Entfernen", "danger"));
    } else if (/^hostpci\d+$/.test(k)) {
      rows += hwRow("cpu", `PCI (${k})`, `<span class="mono">${esc(v)}</span>`, k, hb("raw", k, "Optionen") + hb("remove", k, "Entfernen", "danger"));
    } else if (/^dev\d+$/.test(k)) {
      rows += hwRow("usb", `Gerät (${k})`, `<span class="mono">${esc(v)}</span>`, k, hb("remove", k, "Entfernen", "danger"));
    } else if (/^unused\d+$/.test(k)) {
      rows += hwRow("disk", `Unbenutzt (${k})`, `<span class="mono">${esc(v)}</span>`, k, hb("attach", k, "Anhängen") + hb("unlink", k, "Löschen", "danger"));
    } else if (["efidisk0", "tpmstate0"].includes(k)) {
      rows += hwRow("disk", k === "efidisk0" ? "EFI-Speicher" : "TPM-Speicher", `<span class="mono">${esc(v)}</span>`, k, hb("remove", k, "Entfernen", "danger"));
    } else if (/^(serial\d+|audio0|rng0|virtiofs\d+)$/.test(k)) {
      rows += hwRow("usb", k, `<span class="mono">${esc(v)}</span>`, k, hb("raw", k, "Optionen") + hb("remove", k, "Entfernen", "danger"));
    }
  }
  for (const k of Object.keys(pend)) {
    if (!(k in cfg) && (DISK_RE.test(k) || /^(net|usb|hostpci|mp|unused)\d+$/.test(k))) rows += hwRow("plus", `${k} (neu)`, `<span class="mono">${esc(pend[k])}</span><div class="pend">wird beim nächsten Neustart hinzugefügt</div>`, null, "");
  }
  const addBtns = isQ
    ? [["adddisk", "Festplatte"], ["addcd", "CD/DVD-Laufwerk"], ["addnet", "Netzwerkkarte"], ["addusb", "USB-Gerät"], ["addpci", "PCI-Gerät"], ...(c.bios === "ovmf" && !c.efidisk0 ? [["addefi", "EFI-Speicher"]] : []), ...(!c.tpmstate0 ? [["addtpm", "TPM"]] : []), ["addserial", "Serielle Schnittstelle"]]
    : [["addmp", "Mount-Punkt"], ["addnet", "Netzwerk"]];
  $("#g-body").innerHTML = `${(S.detail.pending || []).some((p) => p.pending !== undefined || p.delete) && g.status === "running" ? `<div class="banner warn" style="margin:0 0 12px">Einige Änderungen werden erst nach einem Neustart (Herunterfahren + Starten) wirksam.</div>` : ""}
    <div class="hw">${rows}</div>
    <div class="row" style="margin-top:14px"><b class="small muted">Hinzufügen:</b>${addBtns.map(([a, l]) => `<button class="btn" data-hw="${a}">${icon("plus")} ${l}</button>`).join("")}</div>`;
  $$("#g-body [data-hw]").forEach((b) => (b.onclick = () => hwAction(g, b.dataset.hw, b.dataset.key)));
}

async function setCfg(g, set, del, okMsg = "Gespeichert", extra = {}) {
  const r = await act(() => apiPost("config", { type: g.type, vmid: g.vmid, set, delete: del || [], digest: S.detail?.config?.digest, ...extra }), okMsg);
  await reloadDetail();
  return r;
}
async function nodeInfo(node) {
  S.nodeInfo = S.nodeInfo || {};
  if (!S.nodeInfo[node] || Date.now() - S.nodeInfo[node]._t > 60000) {
    S.nodeInfo[node] = await apiGet("node/info", { node });
    S.nodeInfo[node]._t = Date.now();
  }
  return S.nodeInfo[node];
}
function storageOptions(info, content, sel) {
  return info.storages.filter((s) => (s.content || "").split(",").includes(content) && s.active !== 0)
    .map((s) => `<option value="${esc(s.storage)}" ${s.storage === sel ? "selected" : ""}>${esc(s.storage)} (${fmtBytes(s.avail)} frei)</option>`).join("");
}
function freeKey(cfg, prefix, max) {
  for (let i = 0; i < max; i++) if (!(prefix + i in cfg)) return prefix + i;
  return null;
}
async function isoSelect(node, sel, name = "iso", none = "kein Medium") {
  const list = await apiGet("node/isos", { node }).catch(() => []);
  return `<select name="${name}" style="width:100%"><option value="none">${esc(none)}</option>${list.map((i) => `<option value="${esc(i.volid)}" ${i.volid === sel ? "selected" : ""}>${esc(i.volid)} · ${fmtBytes(i.size)}</option>`).join("")}</select>
    <small>ISO fehlt? <button type="button" class="btn" data-isoadd style="margin-top:4px">${icon("plus")} ISO hinzufügen (Upload oder Internetadresse)</button></small>`;
}

async function hwAction(g, a, key) {
  const cfg = S.detail.config;
  const isQ = g.type === "qemu";
  const v = key ? String(cfg[key] ?? "") : "";
  const p = parseProps(v);
  if (a === "cpu") {
    const r = await ask(`<h2>Prozessor</h2><div class="fgrid">
      <label class="field"><span>Sockel</span><input type="number" name="sockets" min="1" max="4" value="${cfg.sockets || 1}"></label>
      <label class="field"><span>Kerne pro Sockel</span><input type="number" name="cores" min="1" max="128" value="${cfg.cores || 1}"></label>
      <label class="field"><span>CPU-Typ</span><select name="cpu">${[...new Set([cfg.cpu || "kvm64", ...CPU_TYPES])].map((t) => `<option ${t === (cfg.cpu || "kvm64") ? "selected" : ""}>${esc(t)}</option>`).join("")}</select><small>„host“ = volle Leistung, aber keine Live-Migration zu anderer CPU</small></label>
      <label class="field"><span>CPU-Limit (0 = keins)</span><input type="number" name="cpulimit" min="0" step="0.1" value="${cfg.cpulimit || 0}"></label></div>
      <label class="check"><input type="checkbox" name="numa" ${cfg.numa ? "checked" : ""}> <span>NUMA aktivieren</span></label>${btns("Speichern")}`);
    if (!r) return;
    return setCfg(g, { sockets: r.sockets, cores: r.cores, cpu: r.cpu, cpulimit: r.cpulimit || undefined, numa: r.numa ? 1 : 0 }, r.cpulimit ? [] : (cfg.cpulimit ? ["cpulimit"] : []));
  }
  if (a === "mem") {
    const r = await ask(`<h2>Arbeitsspeicher</h2><div class="fgrid">
      <label class="field"><span>Arbeitsspeicher (MiB)</span><input type="number" name="memory" min="64" step="64" value="${cfg.memory || 512}" required><small>z. B. 4096 = 4 GiB, 8192 = 8 GiB</small></label>
      <label class="field"><span>Mindestens (Ballooning, MiB)</span><input type="number" name="balloon" min="0" step="64" value="${cfg.balloon ?? ""}" placeholder="wie oben"><small>0 = Ballooning aus. Leer = Standard.</small></label></div>${btns("Speichern")}`);
    if (!r) return;
    return setCfg(g, { memory: r.memory, balloon: r.balloon ?? undefined }, r.balloon == null && cfg.balloon != null ? ["balloon"] : []);
  }
  if (a === "ctcpu") {
    const r = await ask(`<h2>Prozessor</h2><div class="fgrid">
      <label class="field"><span>Kerne</span><input type="number" name="cores" min="1" max="128" value="${cfg.cores || 1}"></label>
      <label class="field"><span>CPU-Limit (0 = keins)</span><input type="number" name="cpulimit" min="0" step="0.1" value="${cfg.cpulimit || 0}"></label></div>${btns("Speichern")}`);
    if (!r) return;
    return setCfg(g, { cores: r.cores, cpulimit: r.cpulimit || undefined }, r.cpulimit ? [] : (cfg.cpulimit ? ["cpulimit"] : []));
  }
  if (a === "ctmem") {
    const r = await ask(`<h2>Arbeitsspeicher</h2><div class="fgrid">
      <label class="field"><span>Arbeitsspeicher (MiB)</span><input type="number" name="memory" min="16" step="64" value="${cfg.memory || 512}"></label>
      <label class="field"><span>Swap (MiB)</span><input type="number" name="swap" min="0" step="64" value="${cfg.swap ?? 512}"></label></div>${btns("Speichern")}`);
    if (!r) return;
    return setCfg(g, { memory: r.memory, swap: r.swap });
  }
  if (a === "bios") {
    const r = await ask(`<h2>BIOS und Maschinentyp</h2>
      <label class="field"><span>BIOS</span><select name="bios"><option value="seabios" ${cfg.bios !== "ovmf" ? "selected" : ""}>SeaBIOS (klassisch)</option><option value="ovmf" ${cfg.bios === "ovmf" ? "selected" : ""}>UEFI (OVMF)</option></select><small>Für UEFI zusätzlich einen EFI-Speicher hinzufügen. Ein Wechsel kann verhindern, dass das installierte System startet.</small></label>
      <label class="field"><span>Maschine</span><select name="machine">${["q35", "pc", cfg.machine].filter((x, i, arr) => x && arr.indexOf(x) === i).map((m) => `<option ${m === (cfg.machine || "pc") ? "selected" : ""}>${esc(m)}</option>`).join("")}</select></label>${btns("Speichern")}`);
    if (!r) return;
    return setCfg(g, { bios: r.bios, machine: r.machine === "pc" ? undefined : r.machine }, r.machine === "pc" && cfg.machine ? ["machine"] : []);
  }
  if (a === "vga") {
    const types = [["", "Standard"], ["std", "Standard-VGA"], ["virtio", "VirtIO-GPU"], ["qxl", "SPICE (qxl)"], ["vmware", "VMware-kompatibel"], ["serial0", "Serielle Konsole"], ["none", "Keine"]];
    const cur = parseProps(cfg.vga || "")._vol || "";
    const r = await ask(`<h2>Grafik</h2><label class="field"><span>Grafikkarte</span><select name="vga">${types.map(([k, l]) => `<option value="${k}" ${k === cur ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="field"><span>Grafikspeicher (MiB, optional)</span><input type="number" name="memory" min="4" max="512" value="${parseProps(cfg.vga || "").memory || ""}"></label>${btns("Speichern")}`);
    if (!r) return;
    if (!r.vga) return setCfg(g, {}, ["vga"]);
    return setCfg(g, { vga: r.vga + (r.memory ? `,memory=${r.memory}` : "") });
  }
  if (a === "scsihw") {
    const r = await ask(`<h2>SCSI-Controller</h2><label class="field"><span>Typ</span><select name="scsihw">${["virtio-scsi-single", "virtio-scsi-pci", "lsi", "lsi53c810", "megasas", "pvscsi"].map((t) => `<option ${t === (cfg.scsihw || "lsi") ? "selected" : ""}>${t}</option>`).join("")}</select><small>Empfohlen: virtio-scsi-single</small></label>${btns("Speichern")}`);
    if (!r) return;
    return setCfg(g, { scsihw: r.scsihw });
  }
  if (a === "iso" || a === "addcd") {
    const k = a === "iso" ? key : null;
    const sel = await isoSelect(g.node, k ? p._vol : "");
    const r = await ask(`<h2>${k ? "Medium wechseln" : "CD/DVD-Laufwerk hinzufügen"}</h2>
      ${k ? "" : `<label class="field"><span>Anschluss</span><select name="bus"><option value="ide">IDE (empfohlen)</option><option value="sata">SATA</option><option value="scsi">SCSI</option></select></label>`}
      <label class="field"><span>ISO-Datei</span>${sel}</label>${btns("Übernehmen")}`, {
      wide: true,
      onOpen: (f) => { const b = $("[data-isoadd]", f); if (b) b.onclick = async () => { $("#dlg").close(); await isoAddDlg(g.node); }; },
    });
    if (!r) return;
    const target = k || freeKey(cfg, r.bus, r.bus === "ide" ? 4 : r.bus === "sata" ? 6 : 31);
    if (!target) return toast("Kein freier Anschluss");
    return setCfg(g, { [target]: `${r.iso || "none"},media=cdrom` });
  }
  if (a === "resize") {
    const r = await ask(`<h2>${esc(key)} vergrößern</h2><p>Aktuelle Größe: <b>${esc(p.size || "?")}</b></p>
      <label class="field"><span>Um wie viele GiB vergrößern?</span><input type="number" name="add" min="1" value="10" required></label>
      <p class="small muted">Verkleinern ist nicht möglich. Im Gastsystem muss danach ggf. noch die Partition erweitert werden.</p>${btns("Vergrößern")}`);
    if (!r) return;
    await act(() => apiPost("resize", { type: g.type, vmid: g.vmid, disk: key, size: `+${r.add}G` }), "Festplatte vergrößert");
    return reloadDetail();
  }
  if (a === "move") {
    const info = await nodeInfo(g.node);
    const r = await ask(`<h2>${esc(key)} verschieben</h2><p class="mono small">${esc(p._vol)}</p>
      <label class="field"><span>Ziel-Speicher</span><select name="storage">${storageOptions(info, isQ ? "images" : "rootdir")}</select></label>
      <label class="check"><input type="checkbox" name="delete" checked> <span>Original danach löschen</span></label>${btns("Verschieben")}`);
    if (!r) return;
    await act(() => apiPost("move_disk", { type: g.type, vmid: g.vmid, disk: key, storage: r.storage, delete: r.delete }), "Verschieben gestartet – Fortschritt unter „Aufgaben“");
    return;
  }
  if (a === "raw") {
    const r = await ask(`<h2>${esc(key)} – Optionen</h2><p class="small muted">Einstellungen im Proxmox-Format (durch Komma getrennt), z. B. <span class="mono">iothread=1,ssd=1,discard=on,cache=writeback,backup=0</span>.</p>
      <textarea name="value" required>${esc(v)}</textarea>${btns("Speichern")}`, { wide: true });
    if (!r) return;
    return setCfg(g, { [key]: r.value.trim() });
  }
  if (a === "detach" || a === "remove") {
    const what = a === "detach" ? "trennen" : "entfernen";
    let extra = {};
    if (g.is_ha) { extra = await haConfirm(g, "Das Entfernen von Hardware"); if (!extra) return; }
    else if (!(await confirmDlg(`${key} ${what}`, a === "detach" ? `Die Festplatte wird getrennt und erscheint danach als „unbenutzt“ – die Daten bleiben erhalten, bis du sie dort löschst.` : `${esc(key)} wirklich entfernen?`, what[0].toUpperCase() + what.slice(1), true))) return;
    return setCfg(g, {}, [key], "Entfernt", extra);
  }
  if (a === "unlink") {
    let extra = {};
    if (g.is_ha) { extra = await haConfirm(g, "Das Löschen einer Festplatte"); if (!extra) return; }
    else if (!(await confirmDlg("Festplatte löschen", `<span class="mono">${esc(v)}</span> wird <b>endgültig gelöscht</b>.`, "Löschen", true))) return;
    await act(() => apiPost("unlink_disk", { type: g.type, vmid: g.vmid, disk: key, ...extra }), "Gelöscht");
    return reloadDetail();
  }
  if (a === "attach") {
    if (isQ) {
      const r = await ask(`<h2>Festplatte anhängen</h2><p class="mono small">${esc(v)}</p>
        <label class="field"><span>Anschluss</span><select name="bus"><option value="scsi">SCSI</option><option value="sata">SATA</option><option value="virtio">VirtIO-Block</option><option value="ide">IDE</option></select></label>${btns("Anhängen")}`);
      if (!r) return;
      const t = freeKey(cfg, r.bus, r.bus === "scsi" ? 31 : r.bus === "virtio" ? 16 : r.bus === "sata" ? 6 : 4);
      return setCfg(g, { [t]: v }, [key]);
    }
    const r = await ask(`<h2>Als Mount-Punkt anhängen</h2><p class="mono small">${esc(v)}</p><label class="field"><span>Pfad im Container</span><input type="text" name="mp" value="/mnt/daten" required></label>${btns("Anhängen")}`);
    if (!r) return;
    return setCfg(g, { [freeKey(cfg, "mp", 256)]: `${v},mp=${r.mp}` }, [key]);
  }
  if (a === "adddisk") {
    const info = await nodeInfo(g.node);
    const r = await ask(`<h2>Festplatte hinzufügen</h2><div class="fgrid">
      <label class="field"><span>Anschluss</span><select name="bus"><option value="scsi">SCSI (empfohlen)</option><option value="sata">SATA (ohne Treiber)</option><option value="virtio">VirtIO-Block</option><option value="ide">IDE</option></select></label>
      <label class="field"><span>Speicher</span><select name="storage" required>${storageOptions(info, "images")}</select></label>
      <label class="field"><span>Größe (GiB)</span><input type="number" name="size" min="1" value="32" required></label></div>
      <label class="check"><input type="checkbox" name="ssd" checked> <span>SSD-Emulation und Discard (TRIM)</span></label>
      <label class="check"><input type="checkbox" name="backup" checked> <span>In Backups einschließen</span></label>${btns("Hinzufügen")}`);
    if (!r) return;
    const t = freeKey(cfg, r.bus, r.bus === "scsi" ? 31 : r.bus === "virtio" ? 16 : r.bus === "sata" ? 6 : 4);
    if (!t) return toast("Kein freier Anschluss");
    let val = `${r.storage}:${r.size}`;
    if (r.bus === "scsi" || r.bus === "virtio") val += ",iothread=1";
    if (r.ssd) val += (r.bus !== "virtio" ? ",ssd=1" : "") + ",discard=on";
    if (!r.backup) val += ",backup=0";
    return setCfg(g, { [t]: val }, [], "Festplatte hinzugefügt");
  }
  if (a === "addmp") {
    const info = await nodeInfo(g.node);
    const r = await ask(`<h2>Mount-Punkt hinzufügen</h2>
      <div class="seg" id="mp-kind"><button type="button" class="active" data-k="vol">Neues Laufwerk</button><button type="button" data-k="bind">Ordner vom Host</button></div>
      <input type="hidden" name="kind" value="vol">
      <div id="mp-vol" class="fgrid"><label class="field"><span>Speicher</span><select name="storage">${storageOptions(info, "rootdir")}</select></label>
        <label class="field"><span>Größe (GiB)</span><input type="number" name="size" min="1" value="8"></label></div>
      <div id="mp-bind" hidden><label class="field"><span>Ordner auf dem Proxmox-Host</span><input type="text" name="host" placeholder="/mnt/pve/daten"></label><small class="muted">Bei unprivilegierten Containern stimmen die Dateirechte ggf. nicht – siehe Proxmox-Doku „bind mount“.</small></div>
      <label class="field"><span>Pfad im Container</span><input type="text" name="mp" value="/mnt/daten" required></label>${btns("Hinzufügen")}`, {
      onOpen: (f) => $$("#mp-kind button", f).forEach((b) => (b.onclick = () => {
        $$("#mp-kind button", f).forEach((x) => x.classList.toggle("active", x === b));
        f.kind.value = b.dataset.k; $("#mp-vol", f).hidden = b.dataset.k !== "vol"; $("#mp-bind", f).hidden = b.dataset.k !== "bind";
      })),
    });
    if (!r) return;
    const val = r.kind === "bind" ? `${r.host},mp=${r.mp}` : `${r.storage}:${r.size},mp=${r.mp}`;
    return setCfg(g, { [freeKey(cfg, "mp", 256)]: val }, [], "Mount-Punkt hinzugefügt");
  }
  if (a === "net" || a === "addnet") {
    const info = await nodeInfo(g.node);
    const k = a === "net" ? key : freeKey(cfg, "net", 32);
    const model = isQ ? (Object.keys(p).find((x) => ["virtio", "e1000", "e1000e", "rtl8139", "vmxnet3"].includes(x)) || "virtio") : null;
    const r = await ask(`<h2>Netzwerk ${esc(k)}</h2><div class="fgrid">
      <label class="field"><span>Bridge</span><select name="bridge">${info.bridges.map((b) => `<option ${b.iface === (p.bridge || "vmbr0") ? "selected" : ""}>${esc(b.iface)}</option>`).join("") || `<option>vmbr0</option>`}</select></label>
      ${isQ ? `<label class="field"><span>Modell</span><select name="model">${["virtio", "e1000", "e1000e", "rtl8139", "vmxnet3"].map((m) => `<option ${m === model ? "selected" : ""}>${m}</option>`).join("")}</select><small>Windows ohne Treiber: e1000e</small></label>` :
        `<label class="field"><span>Name im Container</span><input type="text" name="name" value="${esc(p.name || "eth" + k.slice(3))}"></label>
         <label class="field"><span>IPv4</span><input type="text" name="ip" value="${esc(p.ip || "dhcp")}" placeholder="dhcp oder 192.168.0.50/24"></label>
         <label class="field"><span>Gateway</span><input type="text" name="gw" value="${esc(p.gw || "")}"></label>
         <label class="field"><span>IPv6</span><input type="text" name="ip6" value="${esc(p.ip6 || "")}" placeholder="auto, dhcp oder leer"></label>`}
      <label class="field"><span>VLAN-Tag</span><input type="number" name="tag" min="1" max="4094" value="${esc(p.tag || "")}"></label>
      <label class="field"><span>MAC-Adresse</span><input type="text" name="mac" value="${esc(isQ ? p[model] || "" : p.hwaddr || "")}" placeholder="automatisch"></label></div>
      <label class="check"><input type="checkbox" name="firewall" ${p.firewall === "1" ? "checked" : ""}> <span>Proxmox-Firewall</span></label>
      <label class="check"><input type="checkbox" name="link_down" ${p.link_down === "1" ? "checked" : ""}> <span>Kabel getrennt (Link down)</span></label>${btns("Speichern")}`);
    if (!r) return;
    let val;
    if (isQ) {
      val = `${r.model}${r.mac ? "=" + r.mac : ""},bridge=${r.bridge}`;
      for (const [kk, vv] of Object.entries(p)) if (!["_raw", "_vol", "bridge", "tag", "firewall", "link_down", "virtio", "e1000", "e1000e", "rtl8139", "vmxnet3"].includes(kk)) val += `,${kk}=${vv}`;
    } else {
      val = `name=${r.name},bridge=${r.bridge}`;
      if (r.ip) val += `,ip=${r.ip}`;
      if (r.gw) val += `,gw=${r.gw}`;
      if (r.ip6) val += `,ip6=${r.ip6}`;
      if (r.mac) val += `,hwaddr=${r.mac}`;
      for (const [kk, vv] of Object.entries(p)) if (!["_raw", "_vol", "name", "bridge", "ip", "gw", "ip6", "hwaddr", "tag", "firewall", "link_down"].includes(kk)) val += `,${kk}=${vv}`;
    }
    if (r.tag) val += `,tag=${r.tag}`;
    if (r.firewall) val += ",firewall=1";
    if (r.link_down) val += ",link_down=1";
    return setCfg(g, { [k]: val });
  }
  if (a === "addusb") {
    const hw = await apiGet("node/hardware", { node: g.node }).catch(() => ({ usb: [] }));
    const devs = (hw.usb || []).filter((d) => d.class !== 9);
    const r = await ask(`<h2>USB-Gerät durchreichen</h2>
      <label class="field"><span>Gerät am Server</span><select name="dev" required>${devs.map((d) => `<option value="host=${esc(d.vendid.replace("0x", ""))}:${esc(d.prodid.replace("0x", ""))}">${esc(d.manufacturer || "")} ${esc(d.product || "")} (${esc(d.vendid)}:${esc(d.prodid)}) · Port ${esc(d.busnum)}-${esc(d.usbpath || d.port)}</option>`).join("")}</select>
      <small>Das Gerät wird über Hersteller-/Produkt-ID zugeordnet – es funktioniert also an jedem USB-Anschluss.</small></label>
      <label class="check"><input type="checkbox" name="usb3" checked> <span>USB 3</span></label>${btns("Hinzufügen")}`, { wide: true });
    if (!r) return;
    return setCfg(g, { [freeKey(cfg, "usb", 14)]: r.dev + (r.usb3 ? ",usb3=1" : "") }, [], "USB-Gerät hinzugefügt");
  }
  if (a === "addpci") {
    const hw = await apiGet("node/hardware", { node: g.node }).catch(() => ({ pci: [] }));
    if (hw.pci_error && !hw.pci?.length) return info("PCI-Geräte", `<div class="banner warn">${esc(hw.pci_error)}</div><p class="small muted">PCI-Durchreichung braucht IOMMU (VT-d) im BIOS und die Anmeldung als root@pam.</p>`);
    const r = await ask(`<h2>PCI-Gerät durchreichen</h2>
      <label class="field"><span>Gerät</span><select name="dev" required>${(hw.pci || []).map((d) => `<option value="${esc(d.id)}">${esc(d.id)} · ${esc(d.vendor_name || "")} ${esc(d.device_name || "")} (IOMMU ${esc(d.iommugroup)})</option>`).join("")}</select></label>
      <label class="check"><input type="checkbox" name="pcie" ${cfg.machine && cfg.machine.includes("q35") ? "checked" : ""}> <span>PCI-Express (nur bei Maschine q35)</span></label>
      <label class="check"><input type="checkbox" name="all"> <span>Alle Funktionen (z. B. Grafikkarte + Audio)</span></label>
      <label class="check"><input type="checkbox" name="xvga"> <span>Primäre Grafikkarte</span></label>
      <p class="small muted">Eine VM mit PCI-Gerät lässt sich nicht live verschieben und keinen RAM-Snapshot anlegen.</p>${btns("Hinzufügen")}`, { wide: true });
    if (!r) return;
    let val = r.all ? r.dev.replace(/\.\d+$/, "") : r.dev;
    if (r.pcie) val += ",pcie=1";
    if (r.xvga) val += ",x-vga=1";
    return setCfg(g, { [freeKey(cfg, "hostpci", 16)]: val }, [], "PCI-Gerät hinzugefügt");
  }
  if (a === "addefi" || a === "addtpm") {
    const info = await nodeInfo(g.node);
    const r = await ask(`<h2>${a === "addefi" ? "EFI-Speicher" : "TPM 2.0"} hinzufügen</h2>
      <label class="field"><span>Speicher</span><select name="storage">${storageOptions(info, "images")}</select></label>${btns("Hinzufügen")}`);
    if (!r) return;
    return setCfg(g, a === "addefi" ? { efidisk0: `${r.storage}:1,efitype=4m,pre-enrolled-keys=1` } : { tpmstate0: `${r.storage}:1,version=v2.0` });
  }
  if (a === "addserial") return setCfg(g, { [freeKey(cfg, "serial", 4)]: "socket" }, [], "Serielle Schnittstelle hinzugefügt");
}

// ---- Optionen
function renderOptions(g) {
  const c = S.detail.config;
  const isQ = g.type === "qemu";
  const st = parseProps(c.startup || "");
  const feat = parseProps(c.features || "");
  const bootOrder = isQ ? (parseProps(c.boot || "").order || "").split(";").filter(Boolean) : [];
  const bootable = isQ ? Object.keys(c).filter((k) => DISK_RE.test(k) || /^net\d+$/.test(k) || /^hostpci\d+$/.test(k)) : [];
  const allBoot = [...bootOrder.filter((k) => bootable.includes(k)), ...bootable.filter((k) => !bootOrder.includes(k))];
  $("#g-body").innerHTML = `<form id="opt-form" onsubmit="return false"><div class="fgrid">
    <label class="field"><span>${isQ ? "Name" : "Hostname"}</span><input type="text" name="${isQ ? "name" : "hostname"}" value="${esc(isQ ? c.name : c.hostname)}" pattern="[A-Za-z0-9][A-Za-z0-9.\\-]*" required></label>
    <label class="field"><span>Tags</span><input type="text" name="tags" value="${esc((c.tags || "").split(/[;, ]/).filter(Boolean).join(", "))}" placeholder="z. B. windows, test"></label>
    <label class="field"><span>Startreihenfolge</span><input type="number" name="order" min="0" value="${esc(st.order || "")}" placeholder="beliebig"></label>
    <label class="field"><span>Wartezeit nach Start (s)</span><input type="number" name="up" min="0" value="${esc(st.up || "")}"></label>
    <label class="field"><span>Wartezeit beim Herunterfahren (s)</span><input type="number" name="down" min="0" value="${esc(st.down || "")}"></label>
    ${isQ ? `<label class="field"><span>Betriebssystem</span><select name="ostype">${Object.entries(OSTYPES).map(([k, l]) => `<option value="${k}" ${k === (c.ostype || "other") ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <label class="field"><span>Tastaturlayout (Konsole)</span><select name="keyboard"><option value="">Standard</option>${["de", "de-ch", "en-us", "en-gb", "fr", "it", "es", "nl", "pl"].map((k) => `<option ${k === c.keyboard ? "selected" : ""}>${k}</option>`).join("")}</select></label>`
      : `<label class="field"><span>DNS-Server</span><input type="text" name="nameserver" value="${esc(c.nameserver || "")}" placeholder="vom Host"></label>
      <label class="field"><span>Suchdomäne</span><input type="text" name="searchdomain" value="${esc(c.searchdomain || "")}" placeholder="vom Host"></label>`}
    </div>
    <label class="check"><input type="checkbox" name="onboot" ${c.onboot ? "checked" : ""}> <span><b>Beim Start des Servers automatisch starten</b></span></label>
    <label class="check"><input type="checkbox" name="protection" ${c.protection ? "checked" : ""}> <span><b>Schutz</b> – verhindert versehentliches Löschen</span></label>
    ${isQ ? `<label class="check"><input type="checkbox" name="agent" ${parseProps(c.agent || "0")._vol === "1" || parseProps(c.agent || "").enabled === "1" ? "checked" : ""}> <span><b>QEMU-Gast-Agent</b> – für IP-Anzeige und sauberes Herunterfahren; im Gast muss der Agent installiert sein</span></label>
      <label class="check"><input type="checkbox" name="tablet" ${c.tablet !== 0 ? "checked" : ""}> <span><b>Tablet-Zeiger</b> – Maus folgt in der Konsole genau</span></label>
      <h3>Boot-Reihenfolge</h3><div id="boot-list">${allBoot.map((k) => `<div class="row" data-b="${esc(k)}" style="padding:4px 0"><input type="checkbox" ${bootOrder.includes(k) ? "checked" : ""}> <span class="mono grow">${esc(k)}</span>
        <span class="small muted ellip" style="max-width:50%">${esc(String(c[k]).split(",")[0])}</span><button type="button" class="btn icon" data-mv="-1">▲</button><button type="button" class="btn icon" data-mv="1">▼</button></div>`).join("") || '<span class="muted">Keine startfähigen Geräte</span>'}</div>`
      : `<h3>Funktionen</h3><div class="fgrid">${[["nesting", "Verschachtelung (für Docker/systemd)"], ["keyctl", "keyctl (für Docker)"], ["fuse", "FUSE"], ["mknod", "mknod"]].map(([k, l]) => `<label class="inline"><input type="checkbox" name="f_${k}" ${feat[k] === "1" ? "checked" : ""}> ${l}</label>`).join("")}</div>
      <p class="small muted">${c.unprivileged ? "Unprivilegierter Container" : "Privilegierter Container"} · Betriebssystem ${esc(c.ostype || "")} · Architektur ${esc(c.arch || "")}</p>`}
    <label class="field"><span>Notizen</span><textarea name="description" rows="4">${esc(c.description || "")}</textarea></label>
    <div class="actions"><button class="btn primary" id="opt-save">Speichern</button></div></form>`;
  $$("#boot-list [data-mv]").forEach((b) => (b.onclick = () => {
    const row = b.closest("[data-b]");
    const dir = Number(b.dataset.mv);
    const sib = dir < 0 ? row.previousElementSibling : row.nextElementSibling;
    if (sib) dir < 0 ? sib.before(row) : sib.after(row);
  }));
  $("#opt-save").onclick = async () => {
    const f = $("#opt-form");
    if (!f.reportValidity()) return;
    const d = formData(f);
    const set = {};
    const del = [];
    const put = (k, val) => {
      const old = c[k] === undefined ? "" : String(c[k]);
      const nv = val === undefined || val === null ? "" : String(val);
      if (nv === old) return;
      if (nv === "") { if (c[k] !== undefined) del.push(k); } else set[k] = nv;
    };
    if (isQ) put("name", d.name); else put("hostname", d.hostname);
    put("tags", d.tags.split(/[;, ]+/).filter(Boolean).join(";"));
    put("startup", [d.order != null ? `order=${d.order}` : "", d.up != null ? `up=${d.up}` : "", d.down != null ? `down=${d.down}` : ""].filter(Boolean).join(","));
    put("onboot", d.onboot ? 1 : (c.onboot !== undefined ? 0 : ""));
    put("protection", d.protection ? 1 : (c.protection !== undefined ? 0 : ""));
    put("description", d.description);
    if (isQ) {
      put("ostype", d.ostype);
      put("keyboard", d.keyboard);
      const agentOld = c.agent || "";
      const agentOn = parseProps(agentOld)._vol === "1" || parseProps(agentOld).enabled === "1";
      if (d.agent !== agentOn) set.agent = d.agent ? "1" : "0";
      put("tablet", d.tablet ? (c.tablet !== undefined ? 1 : "") : 0);
      const order = $$("#boot-list [data-b]").filter((r) => $("input", r).checked).map((r) => r.dataset.b);
      if (order.join(";") !== bootOrder.join(";")) set.boot = "order=" + order.join(";");
    } else {
      put("nameserver", d.nameserver);
      put("searchdomain", d.searchdomain);
      const fparts = ["nesting", "keyctl", "fuse", "mknod"].filter((k) => d["f_" + k]).map((k) => `${k}=1`);
      for (const [k, v] of Object.entries(feat)) if (!["_raw", "_vol", "nesting", "keyctl", "fuse", "mknod"].includes(k)) fparts.push(`${k}=${v}`);
      put("features", fparts.join(","));
    }
    if (!Object.keys(set).length && !del.length) return toast("Keine Änderungen");
    await setCfg(g, set, del);
    renderGuestBody();
  };
  if (!g.is_ha) renderIdleBox(g);
}

async function renderIdleBox(g) {
  const box = document.createElement("div");
  box.className = "card";
  box.style.marginTop = "16px";
  $("#g-body").appendChild(box);
  let c = {};
  try { c = await apiGet("idle", { vmid: g.vmid }); } catch (e) { /* egal */ }
  box.innerHTML = `<h2>Automatisch ausschalten bei Leerlauf</h2>
    <p class="small muted">Praktisch für Testsysteme: Wird ${g.type === "qemu" ? "die VM" : "der Container"} eine Weile nicht genutzt, schaltet die App sie aus.</p>
    <label class="check"><input type="checkbox" id="idle-en" ${c.enabled ? "checked" : ""}> <span><b>Aktiv</b>${c.enabled && c.idle_since ? ` – ungenutzt seit ${fmtUptime(c.idle_for)}` : ""}</span></label>
    <div class="fgrid">
      <label class="field"><span>Nach (Stunden)</span><input type="number" id="idle-h" min="0.25" step="0.25" value="${c.hours ?? 2}"></label>
      <label class="field"><span>CPU unter (%)</span><input type="number" id="idle-cpu" min="0.5" step="0.5" value="${c.cpu ?? 5}"></label>
      <label class="field"><span>Netzwerk unter (kB/s)</span><input type="number" id="idle-net" min="0" step="5" value="${c.net ?? 50}"></label>
      <label class="field"><span>Dann</span><select id="idle-act"><option value="shutdown" ${c.action !== "stop" ? "selected" : ""}>Herunterfahren</option><option value="stop" ${c.action === "stop" ? "selected" : ""}>Ausschalten erzwingen</option></select></label></div>
    <div class="actions"><button class="btn primary" id="idle-save">Speichern</button></div>`;
  $("#idle-save").onclick = () => act(() => apiPost("idle/save", { vmid: g.vmid, enabled: $("#idle-en").checked, hours: Number($("#idle-h").value),
    cpu: Number($("#idle-cpu").value), net: Number($("#idle-net").value), action: $("#idle-act").value }), "Gespeichert");
}

// ---- Snapshots
function renderSnapshots(g) {
  const snaps = (S.detail.snapshots || []).slice().sort((a, b) => (b.snaptime || 0) - (a.snaptime || 0));
  $("#g-body").innerHTML = `<div class="toolbar"><button class="btn primary" id="snap-new">${icon("snap")} Snapshot erstellen</button>
    <span class="small muted">Ein Snapshot hält den aktuellen Zustand fest – ideal vor Updates oder Tests.</span></div>
    ${snaps.length ? `<div class="table-wrap"><table><tr><th>Name</th><th>Erstellt</th><th>Beschreibung</th><th>RAM</th><th></th></tr>
    ${snaps.map((s) => `<tr><td><b>${esc(s.name)}</b>${s.parent ? `<div class="small muted">nach ${esc(s.parent)}</div>` : ""}</td><td>${fmtTime(s.snaptime)}</td><td class="small">${esc(s.description || "")}</td><td>${s.vmstate ? "ja" : ""}</td>
      <td class="num"><button class="btn" data-s="rollback" data-n="${esc(s.name)}">Zurückspringen</button> <button class="btn danger icon" data-s="delete" data-n="${esc(s.name)}" title="Löschen">${icon("trash")}</button></td></tr>`).join("")}</table></div>`
    : `<div class="empty">Noch keine Snapshots</div>`}`;
  $("#snap-new").onclick = async () => {
    const now = new Date();
    const def = "snap_" + now.toISOString().slice(0, 16).replace(/[-:T]/g, "");
    const r = await ask(`<h2>Snapshot erstellen</h2>
      <label class="field"><span>Name</span><input type="text" name="name" value="${def}" pattern="[A-Za-z][A-Za-z0-9_\\-]{1,39}" required><small>Beginnt mit Buchstaben, nur Buchstaben, Ziffern, _ und -</small></label>
      <label class="field"><span>Beschreibung</span><input type="text" name="description" placeholder="z. B. vor Windows-Update"></label>
      ${g.type === "qemu" && g.status === "running" ? `<label class="check"><input type="checkbox" name="vmstate"> <span><b>Arbeitsspeicher mit sichern</b><br><small class="muted">Beim Zurückspringen läuft die VM genau dort weiter. Braucht so viel Platz wie RAM.</small></span></label>` : ""}
      ${btns("Erstellen")}`);
    if (!r) return;
    await act(() => apiPost("snapshot", { type: g.type, vmid: g.vmid, op: "create", name: r.name, description: r.description, vmstate: r.vmstate }), "Snapshot wird erstellt …");
    setTimeout(reloadDetail, 3000);
  };
  $$("#g-body [data-s]").forEach((b) => (b.onclick = async () => {
    const name = b.dataset.n;
    if (b.dataset.s === "delete") {
      if (!(await confirmDlg("Snapshot löschen", `Snapshot <b>${esc(name)}</b> löschen?`, "Löschen", true))) return;
      await act(() => apiPost("snapshot", { type: g.type, vmid: g.vmid, op: "delete", name }), "Snapshot wird gelöscht …");
    } else {
      let extra = {};
      if (g.is_ha) { extra = await haConfirm(g, "Der Rücksprung", "Home Assistant wird auf den Stand des Snapshots zurückgesetzt – alles, was danach geändert wurde, geht verloren."); if (!extra) return; }
      const r = await ask(`<h2>Auf „${esc(name)}“ zurückspringen</h2><div class="danger-box">Alle Änderungen seit diesem Snapshot gehen verloren.</div>
        <label class="check"><input type="checkbox" name="start" ${g.status === "running" ? "checked" : ""}> <span>Danach starten</span></label>${btns("Zurückspringen", "danger solid")}`);
      if (!r) return;
      await act(() => apiPost("snapshot", { type: g.type, vmid: g.vmid, op: "rollback", name, start: r.start, ...extra }), "Rücksprung läuft …");
    }
    setTimeout(reloadDetail, 3000);
  }));
}

// ---- Backups
async function renderBackups(g) {
  const body = $("#g-body");
  body.innerHTML = `<div class="toolbar"><button class="btn primary" id="bk-new">${icon("backup")} Jetzt sichern</button><span class="small muted">Backups liegen auf einem Speicher mit Inhalt „Backup“ (z. B. local, NAS, Proxmox Backup Server).</span></div><div id="bk-list"><div class="empty"><span class="spinner"></span></div></div>`;
  $("#bk-new").onclick = () => backupDlg(g);
  try {
    const list = await apiGet("guest/backups", { type: g.type, vmid: g.vmid });
    if (S.gtab !== "backups") return;
    $("#bk-list").innerHTML = list.length ? `<div class="table-wrap"><table><tr><th>Datum</th><th>Speicher</th><th>Größe</th><th>Notiz</th><th></th></tr>
      ${list.map((b) => `<tr><td>${fmtTime(b.ctime)}${b.protected ? ' <span class="badge info">geschützt</span>' : ""}</td><td>${esc(b.storage)}</td><td>${fmtBytes(b.size)}</td><td class="small">${esc(b.notes || "")}</td>
        <td class="num"><button class="btn" data-b="restore" data-v="${esc(b.volid)}">Wiederherstellen</button> <button class="btn danger icon" data-b="delete" data-v="${esc(b.volid)}" data-st="${esc(b.storage)}" ${b.protected ? "disabled" : ""}>${icon("trash")}</button></td></tr>`).join("")}</table></div>`
      : `<div class="empty">Keine Backups gefunden</div>`;
    $$("#bk-list [data-b]").forEach((b) => (b.onclick = async () => {
      const volid = b.dataset.v;
      if (b.dataset.b === "delete") {
        if (!(await confirmDlg("Backup löschen", `<span class="mono">${esc(volid)}</span> endgültig löschen?`, "Löschen", true))) return;
        await act(() => apiPost("volume/delete", { node: g.node, storage: b.dataset.st, volid }), "Backup gelöscht");
        return renderBackups(g);
      }
      if (g.status === "running") return toast("Zum Wiederherstellen bitte zuerst ausschalten");
      let extra = {};
      if (g.is_ha) { extra = await haConfirm(g, "Das Wiederherstellen"); if (!extra) return; }
      if (!(await confirmDlg("Backup wiederherstellen", `Der aktuelle Inhalt von „${esc(g.name)}“ wird <b>vollständig durch das Backup ersetzt</b>.`, "Wiederherstellen", true))) return;
      act(() => apiPost("restore", { type: g.type, vmid: g.vmid, volid, ...extra }), "Wiederherstellung gestartet – Fortschritt unter „Aufgaben“");
    }));
  } catch (e) { $("#bk-list").innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; }
}
async function backupDlg(g) {
  const stor = (S.ov.storages || []).filter((s) => s.node === g.node && s.content.includes("backup"));
  if (!stor.length) return info("Kein Backup-Speicher", "<p>Auf diesem Knoten gibt es keinen Speicher mit dem Inhaltstyp „Backup“. In Proxmox unter Rechenzentrum → Speicher einen Speicher anlegen bzw. bei „local“ den Inhalt „Backup“ aktivieren.</p>");
  const r = await ask(`<h2>${esc(g.name)} sichern</h2><div class="fgrid">
    <label class="field"><span>Speicher</span><select name="storage">${stor.map((s) => `<option>${esc(s.storage)}</option>`).join("")}</select></label>
    <label class="field"><span>Modus</span><select name="mode"><option value="snapshot">Snapshot (läuft weiter)</option><option value="suspend">Pausieren</option><option value="stop">Herunterfahren</option></select></label>
    <label class="field"><span>Komprimierung</span><select name="compress"><option value="zstd">ZSTD (schnell, empfohlen)</option><option value="gzip">GZIP</option><option value="lzo">LZO</option><option value="0">keine</option></select></label></div>
    <label class="field"><span>Notiz</span><input type="text" name="notes" value="{{guestname}}"><small>{{guestname}}, {{node}}, {{vmid}} werden ersetzt</small></label>
    <label class="check"><input type="checkbox" name="protected"> <span>Geschützt (wird von automatischer Bereinigung nicht gelöscht)</span></label>${btns("Sicherung starten")}`);
  if (!r) return;
  act(() => apiPost("backup", { type: g.type, vmid: g.vmid, ...r }), "Sicherung gestartet – Fortschritt unter „Aufgaben“");
}

// ---- Konsole eingebettet
function renderConsoleTab(g) {
  const body = $("#g-body");
  if (g.status !== "running") { body.innerHTML = `<div class="empty">Die Konsole ist verfügbar, sobald ${g.type === "qemu" ? "die VM" : "der Container"} läuft.<br><br><button class="btn primary" id="c-start">${icon("play")} Jetzt starten</button></div>`; $("#c-start").onclick = () => power(g, "start"); return; }
  S.consKind = S.consKind || {};
  const kind = S.consKind[g.key] || (g.type === "lxc" ? "term" : "vnc");
  const params = { type: g.type, vmid: g.vmid, kind, title: g.name, embed: 1 };
  body.innerHTML = `<div class="toolbar"><div class="seg" id="ck">${g.type === "qemu" ? `<button data-k="vnc" class="${kind === "vnc" ? "active" : ""}">Bildschirm (noVNC)</button><button data-k="term" class="${kind === "term" ? "active" : ""}">Seriell</button>` : `<button data-k="term" class="${kind === "term" ? "active" : ""}">Terminal</button><button data-k="vnc" class="${kind === "vnc" ? "active" : ""}">noVNC</button>`}</div>
    <button class="btn" id="c-pop">${icon("open")} In neuem Fenster</button><button class="btn" id="c-re">${icon("restart")} Neu verbinden</button>
    ${g.type === "qemu" && g.ostype && g.ostype.startsWith("win") ? "" : ""}<span class="small muted">Für Windows: Strg+Alt+Entf über die Leiste in der Konsole.</span></div>
    <iframe class="console-frame" id="c-frame" src="${esc(openConsole(params, true))}" allow="clipboard-read; clipboard-write; fullscreen"></iframe>`;
  $$("#ck button").forEach((b) => (b.onclick = () => { S.consKind[g.key] = b.dataset.k; renderConsoleTab(g); }));
  $("#c-pop").onclick = () => { $("#c-frame").src = "about:blank"; openConsole({ ...params, embed: 0 }); };
  $("#c-re").onclick = () => renderConsoleTab(g);
}

// ---- HA-Entitäten je Gast
function renderGuestHA(g) {
  const hidden = (S.ov.hidden_entities || []).includes(g.vmid);
  const o = `pvm_${g.vmid}`;
  const list = [["binary_sensor", "laeuft", "Läuft"], ["sensor", "status", "Status"], ["sensor", "cpu", "CPU"], ["sensor", "ram", "RAM"], ["sensor", "ram_belegt", "RAM belegt"], ["sensor", "net_in", "Netzwerk empfangen"], ["sensor", "net_out", "Netzwerk gesendet"], ["sensor", "disk_read", "Datenträger lesen"], ["sensor", "disk_write", "Datenträger schreiben"], ["sensor", "laufzeit", "Laufzeit"], ["sensor", "ip", "IP-Adresse"]];
  if (!g.is_ha && S.ov.entity_actions) list.push(["switch", "power", "Eingeschaltet (an/herunterfahren)"], ["button", "starten", "Starten"], ["button", "neustart", "Neustart"], ["button", "herunterfahren", "Herunterfahren"], ["button", "ausschalten", "Ausschalten erzwingen"], ...(g.type === "qemu" ? [["button", "reset", "Zurücksetzen"]] : []));
  $("#g-body").innerHTML = `<label class="check"><input type="checkbox" id="ha-en" ${hidden ? "" : "checked"} ${g.template ? "disabled" : ""}> <span><b>Als Gerät in Home Assistant anlegen</b><br><small class="muted">Über MQTT (Mosquitto). Gerät „${esc(g.name)}“ mit den Entitäten unten.</small></span></label>
    ${g.is_ha ? `<div class="banner" style="margin:10px 0">Für die VM dieses Home Assistant gibt es nur Sensoren – Schalter und Tasten fehlen absichtlich, damit sich HA nicht versehentlich per Automation selbst abschaltet.</div>` : ""}
    <div class="table-wrap"><table><tr><th>Entität</th><th>Entitäts-ID (Vorschlag)</th></tr>
    ${list.map(([c, k, l]) => `<tr><td>${esc(l)}</td><td class="mono">${c}.${o}_${k}</td></tr>`).join("")}</table></div>
    <p class="small muted">Beispiel Automation: <span class="mono">action: button.press · target: entity_id: button.${o}_neustart</span></p>`;
  $("#ha-en").onchange = (e) => act(() => apiPost("settings/entities", { vmid: g.vmid, enabled: e.target.checked }), e.target.checked ? "Entitäten werden angelegt" : "Entitäten werden entfernt");
}

// ---- Fernzugang (RDP/VNC/SSH direkt zum Gastsystem)
async function renderRemoteTab(g) {
  const body = $("#g-body");
  body.innerHTML = `<div class="empty"><span class="spinner"></span></div>`;
  let c;
  try { c = await apiGet("remote", { ref: String(g.vmid) }); } catch (e) { body.innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; return; }
  if (S.gtab !== "remote") return;
  const open = Object.entries(c.ports || {}).filter(([, v]) => v).map(([k]) => k.toUpperCase());
  body.innerHTML = `<p class="small muted">Direkter Zugriff auf das Betriebssystem in ${g.type === "qemu" ? "der VM" : "dem Container"} – wie ein Remotedesktop-Programm, aber im Browser.
    Anders als die Proxmox-Konsole mit voller Auflösung, Zwischenablage und Ton. Im Gast muss der jeweilige Dienst laufen (Windows: Remotedesktop aktivieren; Linux: SSH- bzw. VNC-Server).</p>
    <div class="row" style="margin:8px 0 14px">${g.status === "running" ? PROTOS.map(([p, l]) => `<button class="btn ${c.ports?.[p] ? "primary" : ""}" data-go="${p}">${icon("open")} ${l} öffnen</button>`).join("") : '<span class="muted">Gast ist ausgeschaltet.</span>'}
      <span class="small muted">${open.length ? "Erreichbar: " + open.join(", ") : g.status === "running" ? "Noch kein offener RDP-/VNC-/SSH-Port gefunden" : ""}${(c.ips || []).length ? " · " + esc(c.ips[0]) : ""}</span></div>
    <form id="rm-form" onsubmit="return false">${remoteFields(c, true)}<div class="actions"><button class="btn primary" id="rm-save">Speichern</button></div></form>`;
  $$("[data-go]", body).forEach((b) => (b.onclick = () => openRemote(String(g.vmid), b.dataset.go, g.name)));
  $("#rm-save").onclick = async () => {
    const cfg = remoteCfgFrom(formData($("#rm-form")));
    if (await act(() => apiPost("remote/save", { ref: String(g.vmid), cfg }), "Gespeichert")) renderRemoteTab(g);
  };
}
