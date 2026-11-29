"use strict";
// Proxmox VE Community Scripts (community-scripts.org) – durchsuchen und in der Host-Shell ausführen

const SKINDS = [["all", "Alle"], ["ct", "Container (LXC)"], ["vm", "VMs"], ["pve", "Proxmox-Werkzeuge"]];
const iconUrl = (slug) => `https://cdn.jsdelivr.net/gh/selfhst/icons/webp/${encodeURIComponent(slug.replace(/-vm$/, ""))}.webp`;

async function renderScripts(full) {
  const el = $("#tab-scripts");
  if (!full && el.dataset.ready && !(S.scr?.status?.running)) return;
  S.scrKind = S.scrKind || "all";
  S.scrQ = S.scrQ ?? "";
  if (!el.dataset.ready) el.innerHTML = `<div class="card"><div class="empty"><span class="spinner"></span> Lade Skriptliste …</div></div>`;
  try { S.scr = await apiGet("scripts"); } catch (e) { el.innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; return; }
  el.dataset.ready = "1";
  drawScripts();
  if (S.scr.status.running) setTimeout(() => S.tab === "scripts" && renderScripts(false), 4000);
}

function drawScripts() {
  const el = $("#tab-scripts");
  const st = S.scr.status;
  const tags = {};
  for (const s of S.scr.items) for (const t of s.tags || []) tags[t] = (tags[t] || 0) + 1;
  const topTags = Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 24);
  const q = S.scrQ.trim().toLowerCase();
  const list = S.scr.items.filter((s) => (S.scrKind === "all" || s.kind === S.scrKind)
    && (!S.scrTag || (s.tags || []).includes(S.scrTag))
    && (!q || `${s.name} ${s.slug} ${(s.tags || []).join(" ")}`.toLowerCase().includes(q)));
  const focused = document.activeElement?.id === "scr-q";
  el.innerHTML = `<div class="card">
    <div class="row spread"><h2 style="margin:0">Community Scripts</h2>
      <div class="row small muted">${st.running ? '<span class="spinner"></span> wird aktualisiert …' : `${st.count} Skripte · Stand ${fmtTime(st.updated)}`}<button class="btn" id="scr-ref" ${st.running ? "disabled" : ""}>${icon("restart")} Aktualisieren</button></div></div>
    <p class="small muted">Die Skripte von <a href="https://community-scripts.org" target="_blank" rel="noopener">community-scripts.org</a> laufen in der Shell des Proxmox-Servers – genau wie beim Einfügen in die Proxmox-Shell. Die Fragen des Skripts (Standard- oder erweiterte Einstellungen) beantwortest du im Terminalfenster. Skripte stammen von Dritten – vorher kurz ansehen, was sie tun.</p>
    ${st.error ? `<div class="banner warn" style="margin:8px 0">${esc(st.error)}</div>` : ""}
    <div class="toolbar"><div class="pills">${SKINDS.map(([k, l]) => `<button data-k="${k}" class="${S.scrKind === k ? "active" : ""}">${l}</button>`).join("")}</div>
      <input type="text" id="scr-q" placeholder="Suchen: z. B. docker, pihole, jellyfin …" value="${esc(S.scrQ)}"></div>
    <div class="pills small">${S.scrTag ? `<button class="active" data-t="">✕ ${esc(S.scrTag)}</button>` : topTags.map(([t, c]) => `<button data-t="${esc(t)}">${esc(t)} <span class="muted">${c}</span></button>`).join("")}</div></div>
    ${list.length ? `<div class="grid small">${list.slice(0, 300).map((s) => `<div class="card script" data-p="${esc(s.path)}" style="margin:0">
        <img src="${esc(iconUrl(s.slug))}" alt="" loading="lazy" data-ph="${esc((s.name || "?")[0].toUpperCase())}">
        <div style="min-width:0"><div class="nm ellip">${esc(s.name)}</div><div class="small muted ellip">${esc(s.kind_label)}${s.cpu ? ` · ${s.cpu} CPU · ${fmtBytes(s.ram * 1048576)} · ${s.disk} GiB` : ""}</div></div></div>`).join("")}</div>
      ${list.length > 300 ? `<p class="small muted center">${list.length - 300} weitere – bitte Suche verfeinern</p>` : ""}`
      : `<div class="card empty">${S.scr.items.length ? "Keine Treffer" : st.running ? "Skriptliste wird geladen …" : "Keine Skripte"}</div>`}`;
  $$("img[data-ph]", el).forEach((img) => img.addEventListener("error", () => {
    const d = document.createElement("div");
    d.className = "ph";
    d.textContent = img.dataset.ph;
    img.replaceWith(d);
  }, { once: true }));
  const qi = $("#scr-q");
  if (focused) { qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length); }
  qi.oninput = () => { S.scrQ = qi.value; drawScripts(); };
  $$("[data-k]", el).forEach((b) => (b.onclick = () => { S.scrKind = b.dataset.k; drawScripts(); }));
  $$("[data-t]", el).forEach((b) => (b.onclick = () => { S.scrTag = b.dataset.t || null; drawScripts(); }));
  $("#scr-ref").onclick = async () => { await apiPost("scripts/refresh"); toast("Skriptliste wird aktualisiert …"); setTimeout(() => renderScripts(false), 1500); };
  $$("[data-p]", el).forEach((c) => (c.onclick = () => scriptDlg(S.scr.items.find((x) => x.path === c.dataset.p))));
}

async function scriptDlg(s) {
  if (!s) return;
  const nodes = (S.ov?.nodes || []).filter((n) => n.status === "online");
  const raw = `https://raw.githubusercontent.com/community-scripts/ProxmoxVE/main/${s.path}`;
  const cmd = `bash -c "$(curl -fsSL ${raw})"`;
  const tokenAuth = S.ov?.auth === "token";
  const r = await ask(`<div class="row"><img src="${esc(iconUrl(s.slug))}" alt="" style="width:48px;height:48px;border-radius:10px" class="dlg-ic">
      <div><h2 style="margin:0">${esc(s.name)}</h2><div class="small muted">${esc(s.kind_label)}${(s.tags || []).map((t) => ` <span class="badge tag">${esc(t)}</span>`).join("")}</div></div></div>
    <div class="stats" style="margin-top:12px">${s.cpu ? `<div class="stat"><span>CPU</span><b>${esc(s.cpu)}</b></div><div class="stat"><span>RAM</span><b>${fmtBytes(s.ram * 1048576)}</b></div><div class="stat"><span>Festplatte</span><b>${esc(s.disk)} GiB</b></div>` : ""}
      ${s.os ? `<div class="stat"><span>Basis</span><b>${esc(s.os)} ${esc(s.version || "")}</b></div>` : ""}${s.unprivileged ? `<div class="stat"><span>Container</span><b>${s.unprivileged === "1" ? "unprivilegiert" : "privilegiert"}</b></div>` : ""}</div>
    <p class="small"><a href="https://community-scripts.org/scripts?id=${encodeURIComponent(s.slug)}" target="_blank" rel="noopener">Beschreibung auf community-scripts.org</a>${s.source ? ` · <a href="${esc(s.source)}" target="_blank" rel="noopener">Projektseite</a>` : ""} · <a href="${esc(raw)}" target="_blank" rel="noopener">Skript ansehen</a></p>
    <div class="field"><span>Befehl</span><div class="mono" style="background:var(--bg);padding:8px;border-radius:8px">${esc(cmd)}</div></div>
    ${nodes.length > 1 ? `<label class="field"><span>Ausführen auf Knoten</span><select name="node">${nodes.map((n) => `<option>${esc(n.name)}</option>`).join("")}</select></label>` : `<input type="hidden" name="node" value="${esc(nodes[0]?.name || "")}">`}
    ${tokenAuth ? `<div class="banner warn">Zum Ausführen braucht die App die Anmeldung mit Benutzer und Passwort (root@pam) – mit API-Token erlaubt Proxmox keine Shell.</div>` : `<p class="small muted">Es öffnet sich ein Terminal zum Server, der Befehl wird automatisch eingegeben. Meist fragt das Skript zuerst „Default Settings“ oder „Advanced Settings“ – mit den Pfeiltasten wählen, Enter bestätigen.</p>`}
    <div class="actions"><button class="btn" value="cancel" formnovalidate>Schließen</button><button class="btn" value="copy">${icon("copy")} Befehl kopieren</button><button class="btn primary" value="run" ${tokenAuth || !nodes.length ? "disabled" : ""}>${icon("term")} In Shell ausführen</button></div>`, {
    wide: true, onOpen: (f) => { const i = $(".dlg-ic", f); if (i) i.addEventListener("error", () => i.remove(), { once: true }); },
  });
  if (!r) return;
  if (r._btn === "copy") { navigator.clipboard?.writeText(cmd).then(() => toast("Befehl kopiert"), () => toast(cmd, 9000)); return; }
  if (r._btn === "run") openConsole({ node: r.node, kind: "term", script: s.path, title: s.name });
}
