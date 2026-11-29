"use strict";
// Aufgaben (Proxmox-Tasks) mit Protokoll

const TASK_TYPES = { qmstart: "VM starten", qmstop: "VM ausschalten", qmshutdown: "VM herunterfahren", qmreboot: "VM neu starten", qmreset: "VM zurücksetzen",
  qmsuspend: "VM pausieren", qmresume: "VM fortsetzen", qmcreate: "VM anlegen", qmdestroy: "VM löschen", qmclone: "VM klonen", qmmigrate: "VM verschieben",
  qmsnapshot: "Snapshot", qmdelsnapshot: "Snapshot löschen", qmrollback: "Snapshot-Rücksprung", qmconfig: "VM-Einstellungen", qmmove: "Festplatte verschieben",
  qmtemplate: "Vorlage erstellen", qmrestore: "VM wiederherstellen", vzstart: "Container starten", vzstop: "Container ausschalten", vzshutdown: "Container herunterfahren",
  vzreboot: "Container neu starten", vzcreate: "Container anlegen", vzdestroy: "Container löschen", vzdump: "Backup", vzrestore: "Container wiederherstellen",
  vzsnapshot: "Snapshot", vzdelsnapshot: "Snapshot löschen", vzrollback: "Snapshot-Rücksprung", vzmigrate: "Container verschieben", vncproxy: "Konsole",
  vncshell: "Shell", termproxy: "Terminal", download: "Download", aptupdate: "Paketliste aktualisieren", imgcopy: "Kopieren", resize: "Vergrößern",
  srvreload: "Dienst neu laden", startall: "Alle starten", stopall: "Alle stoppen", "move_volume": "Laufwerk verschieben" };

async function renderTasks(full) {
  const el = $("#tab-tasks");
  if (!full && el.dataset.t && Date.now() - el.dataset.t < 8000) return;
  el.dataset.t = Date.now();
  if (full) el.innerHTML = `<div class="card"><div class="empty"><span class="spinner"></span></div></div>`;
  try {
    const list = await apiGet("tasks", { limit: 150 });
    const names = Object.fromEntries((S.ov?.guests || []).map((g) => [String(g.vmid), g.name]));
    el.innerHTML = `<div class="card"><h2>Letzte Aufgaben</h2><div class="table-wrap"><table>
      <tr><th>Start</th><th>Ende</th><th>Knoten</th><th>Aufgabe</th><th>Benutzer</th><th>Status</th></tr>
      ${list.map((t) => {
        const running = !t.endtime;
        const ok = t.status === "OK";
        const st = running ? '<span class="badge info">läuft</span>' : ok ? '<span class="badge ok">OK</span>' : `<span class="badge ${String(t.status).startsWith("WARN") ? "warn" : "bad"}" title="${esc(t.status)}">${esc(String(t.status || "Fehler").slice(0, 40))}</span>`;
        return `<tr class="click" data-u="${esc(t.upid)}" data-n="${esc(t.node)}"><td class="small">${fmtTime(t.starttime)}</td><td class="small">${running ? "" : fmtTime(t.endtime)}</td><td>${esc(t.node)}</td>
          <td>${esc(TASK_TYPES[t.type] || t.type)}${t.id ? ` <span class="muted">· ${esc(names[t.id] ? names[t.id] + " (" + t.id + ")" : t.id)}</span>` : ""}</td><td class="small muted">${esc(t.user)}</td><td>${st}</td></tr>`;
      }).join("") || `<tr><td colspan="6" class="empty">Keine Aufgaben</td></tr>`}</table></div></div>`;
    $$("[data-u]", el).forEach((r) => (r.onclick = () => taskLog(r.dataset.u, r.dataset.n)));
  } catch (e) { el.innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; }
}

async function taskLog(upid, node) {
  let timer = null;
  const load = async () => {
    try {
      const d = await apiGet("task", { upid, node });
      const pre = $("#task-log");
      if (!pre) return clearInterval(timer);
      const atEnd = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 20;
      pre.textContent = d.log.join("\n");
      if (atEnd) pre.scrollTop = pre.scrollHeight;
      $("#task-st").innerHTML = d.status.status === "running" ? '<span class="spinner"></span> läuft …' : `Beendet: <b>${esc(d.status.exitstatus || "")}</b>`;
      if (d.status.status !== "running") clearInterval(timer);
    } catch (e) { clearInterval(timer); }
  };
  const p = info("Aufgabe", `<div class="small mono muted">${esc(upid)}</div><div id="task-st" style="margin:8px 0"></div><pre class="log" id="task-log">Lade …</pre>`);
  await load();
  timer = setInterval(load, 2000);
  await p;
  clearInterval(timer);
}
