"use strict";
// Speicher: Belegung, Inhalte (ISO, Vorlagen, Backups, Festplatten), ISO hochladen / per URL laden

const CONTENT = { iso: "ISO-Dateien", vztmpl: "Container-Vorlagen", backup: "Backups", images: "VM-Festplatten", rootdir: "Container-Laufwerke", snippets: "Snippets", import: "Import" };

function renderStorage(full) {
  const el = $("#tab-storage");
  if (!S.ov) { el.innerHTML = `<div class="empty"><span class="spinner"></span></div>`; return; }
  if (!full && el.dataset.ready && !S.storSel) {
    // nur Belegung auffrischen
    for (const s of S.ov.storages) {
      const m = $(`[data-meter="${CSS.escape(s.key)}"]`, el);
      if (m) m.innerHTML = meter("Belegt", s.disk, s.maxdisk, `${fmtBytes(s.disk)} / ${fmtBytes(s.maxdisk)}`);
    }
    return;
  }
  if (!full && el.dataset.ready) return;
  el.dataset.ready = "1";
  const byNode = {};
  for (const s of S.ov.storages) (byNode[s.node] = byNode[s.node] || []).push(s);
  el.innerHTML = `<div class="toolbar"><button class="btn primary" id="st-iso">${icon("cd")} ISO hinzufügen</button><button class="btn" id="st-tpl">${icon("lxc")} Container-Vorlage herunterladen</button></div>
    ${Object.entries(byNode).map(([node, list]) => `<h3>${esc(node)}</h3><div class="grid">${list.map((s) => `<div class="card" style="margin:0;cursor:pointer" data-st="${esc(s.key)}">
      <div class="bc-head"><div class="bc-ico" style="--c:var(--c-lxc)">${icon("disk")}</div><div class="grow"><b>${esc(s.storage)}</b></div><span class="badge">${esc(s.type || "")}</span></div>
      <div data-meter="${esc(s.key)}">${s.maxdisk ? meter("Belegt", s.disk, s.maxdisk, `${fmtBytes(s.disk)} / ${fmtBytes(s.maxdisk)}`) : `<div class="small muted">${s.status === "available" ? "" : esc(s.status || "nicht verfügbar")}</div>`}</div>
      <div class="small muted">${s.content.filter(Boolean).map((c) => esc(CONTENT[c] || c)).join(" · ")}${s.shared ? " · gemeinsam" : ""}</div></div>`).join("")}</div>`).join("")}
    <div id="st-content"></div>`;
  $("#st-iso").onclick = () => isoAddDlg(S.ov.nodes[0]?.name).then(() => S.storSel && loadStorageContent());
  $("#st-tpl").onclick = () => templateDownloadDlg(S.ov.nodes[0]?.name);
  $$("[data-st]", el).forEach((c) => (c.onclick = () => { S.storSel = c.dataset.st; loadStorageContent(); }));
  if (S.storSel) loadStorageContent();
}

async function loadStorageContent() {
  const box = $("#st-content");
  const s = S.ov.storages.find((x) => x.key === S.storSel);
  if (!box || !s) return;
  box.innerHTML = `<div class="card"><div class="empty"><span class="spinner"></span></div></div>`;
  try {
    const items = await apiGet("storage/content", { node: s.node, storage: s.storage });
    const groups = {};
    for (const it of items) (groups[it.content] = groups[it.content] || []).push(it);
    box.innerHTML = `<div class="card"><div class="row spread"><h2 style="margin:0">${esc(s.storage)} auf ${esc(s.node)}</h2>
      <div class="row">${s.content.includes("iso") ? `<button class="btn" id="sc-iso">${icon("plus")} ISO hinzufügen</button>` : ""}<button class="btn icon ghost" id="sc-close" title="Schließen">✕</button></div></div>
      ${Object.keys(groups).length ? Object.entries(groups).map(([c, list]) => `<h3>${esc(CONTENT[c] || c)} (${list.length})</h3><div class="table-wrap"><table>
        <tr><th>Datei</th><th>Größe</th><th>Erstellt</th><th>${c === "images" || c === "rootdir" ? "Gehört zu" : ""}</th><th></th></tr>
        ${list.map((it) => `<tr><td class="mono">${esc(it.volid.split(/[:/]/).pop())}${it.notes ? `<div class="small muted">${esc(it.notes)}</div>` : ""}</td><td>${fmtBytes(it.size)}</td><td class="small">${it.ctime ? fmtTime(it.ctime) : ""}</td>
          <td class="small">${it.vmid ? `ID ${esc(it.vmid)}` : ""}</td>
          <td class="num">${["iso", "vztmpl", "backup"].includes(c) ? `<button class="btn danger icon" data-del="${esc(it.volid)}" ${it.protected ? "disabled" : ""} title="Löschen">${icon("trash")}</button>` : ""}</td></tr>`).join("")}</table></div>`).join("")
        : `<div class="empty">Leer</div>`}</div>`;
    $("#sc-close").onclick = () => { S.storSel = null; box.innerHTML = ""; };
    const ib = $("#sc-iso");
    if (ib) ib.onclick = () => isoAddDlg(s.node, s.storage).then(loadStorageContent);
    $$("[data-del]", box).forEach((b) => (b.onclick = async () => {
      if (!(await confirmDlg("Datei löschen", `<span class="mono">${esc(b.dataset.del)}</span> endgültig löschen?`, "Löschen", true))) return;
      await act(() => apiPost("volume/delete", { node: s.node, storage: s.storage, volid: b.dataset.del }), "Gelöscht");
      loadStorageContent();
    }));
  } catch (e) { box.innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; }
}

// ISO hochladen (Datei vom eigenen Rechner) oder von Internetadresse laden
async function isoAddDlg(node, storage) {
  node = node || S.ov.nodes[0]?.name;
  const info = await apiGet("node/info", { node });
  const stor = info.storages.filter((s) => (s.content || "").split(",").includes("iso"));
  if (!stor.length) return info2("Kein ISO-Speicher", "Auf diesem Knoten gibt es keinen Speicher mit dem Inhalt „ISO“.");
  const nodes = S.ov.nodes.filter((n) => n.status === "online");
  const r = await ask(`<h2>ISO hinzufügen</h2>
    <div class="seg" id="iso-kind"><button type="button" class="active" data-k="url">Von Internetadresse laden</button><button type="button" data-k="file">Vom Rechner hochladen</button></div>
    <input type="hidden" name="kind" value="url">
    <div class="fgrid">${nodes.length > 1 ? `<label class="field"><span>Knoten</span><select name="node">${nodes.map((n) => `<option ${n.name === node ? "selected" : ""}>${esc(n.name)}</option>`).join("")}</select></label>` : `<input type="hidden" name="node" value="${esc(node)}">`}
      <label class="field"><span>Speicher</span><select name="storage">${stor.map((s) => `<option ${s.storage === storage ? "selected" : ""}>${esc(s.storage)}</option>`).join("")}</select></label></div>
    <div id="iso-url"><label class="field"><span>Internetadresse der ISO-Datei</span><input type="url" name="url" placeholder="https://…/datei.iso"></label>
      <label class="field"><span>Dateiname (optional)</span><input type="text" name="filename" placeholder="wird aus der Adresse übernommen"></label>
      <p class="small muted">Proxmox lädt die Datei direkt herunter – schnell und ohne Umweg über deinen Rechner.<br>
      Beispiele: <a href="#" data-ex="https://fedorapeople.org/groups/virt/virtio-win/direct-downloads/stable-virtio/virtio-win.iso">VirtIO-Treiber für Windows</a> · <a href="#" data-ex="https://releases.ubuntu.com/24.04/ubuntu-24.04.3-live-server-amd64.iso">Ubuntu Server 24.04</a></p></div>
    <div id="iso-file" hidden><label class="field"><span>Datei</span><input type="file" name="file" accept=".iso,.img"></label>
      <div id="iso-prog"></div><p class="small muted">Große Dateien brauchen über HA etwas länger – das Fenster offen lassen, bis 100 % erreicht sind.</p></div>
    ${btns("Hinzufügen")}`, {
    onOpen: (f) => {
      $$("#iso-kind button", f).forEach((b) => (b.onclick = () => {
        $$("#iso-kind button", f).forEach((x) => x.classList.toggle("active", x === b));
        f.kind.value = b.dataset.k; $("#iso-url", f).hidden = b.dataset.k !== "url"; $("#iso-file", f).hidden = b.dataset.k !== "file";
      }));
      $$("[data-ex]", f).forEach((a) => (a.onclick = (e) => { e.preventDefault(); f.url.value = a.dataset.ex; }));
      // Datei-Upload mit Fortschritt direkt im Dialog
      f.addEventListener("submit", (ev) => {
        if (f.kind.value !== "file" || ev.submitter?.value === "cancel") return;
        ev.preventDefault();
        const file = f.file.files[0];
        if (!file) return toast("Bitte eine Datei wählen");
        const name = file.name.replace(/[^\w.+-]/g, "_");
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", "upload?" + new URLSearchParams({ node: f.node.value, storage: f.storage.value, content: "iso", filename: name, size: file.size }));
        xhr.setRequestHeader("X-PVM", "1");
        const prog = $("#iso-prog", f);
        xhr.upload.onprogress = (e) => { prog.innerHTML = `<div class="progress"><div style="width:${(100 * e.loaded / e.total).toFixed(1)}%"></div></div><div class="small muted">${fmtBytes(e.loaded)} / ${fmtBytes(e.total)}</div>`; };
        xhr.onload = () => {
          let msg = "";
          try { msg = JSON.parse(xhr.responseText).error || ""; } catch (e) { /* leer */ }
          if (xhr.status < 300) { toast("Hochgeladen – Proxmox prüft die Datei"); $("#dlg").close(); }
          else prog.innerHTML = `<div class="banner bad">${esc(msg || xhr.statusText)}</div>`;
        };
        xhr.onerror = () => { prog.innerHTML = `<div class="banner bad">Verbindung abgebrochen</div>`; };
        $$("button", f).forEach((b) => { if (b.value !== "cancel") b.disabled = true; });
        xhr.send(file);
      });
    },
  });
  if (!r || r.kind !== "url") return;
  if (!r.url) return toast("Bitte eine Adresse angeben");
  return act(() => apiPost("download_url", { node: r.node, storage: r.storage, url: r.url, filename: r.filename || undefined, content: "iso" }), "Download gestartet – Fortschritt unter „Aufgaben“");
}
function info2(t, txt) { return info(t, `<p>${esc(txt)}</p>`); }
