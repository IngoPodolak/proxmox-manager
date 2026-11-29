"use strict";
// Assistent: neue VM oder neuen Container anlegen

const PRESETS = {
  win11: { label: "Windows 11", icon: "win", ostype: "win11", cores: 4, memory: 8192, disk: 64, bus: "scsi", net: "virtio", hint: "UEFI, TPM 2.0 und Secure Boot werden automatisch eingerichtet. Für die VirtIO-Festplatte braucht der Windows-Installer das Treiber-ISO (virtio-win) – bei „Festplatten-Anschluss: SATA“ geht es ohne, ist aber langsamer." },
  win10: { label: "Windows 10 / Server", icon: "win", ostype: "win10", cores: 4, memory: 4096, disk: 64, bus: "scsi", net: "virtio", hint: "Für VirtIO-Festplatte und -Netzwerk das Treiber-ISO (virtio-win) mit einlegen." },
  linux: { label: "Linux", icon: "linux", ostype: "l26", cores: 2, memory: 2048, disk: 32, bus: "scsi", net: "virtio", hint: "Ubuntu, Debian, Fedora, ZimaOS, UmbrelOS usw. – alle modernen Linux-Systeme bringen die VirtIO-Treiber mit." },
  appliance: { label: "NAS / Appliance", icon: "disk", ostype: "l26", cores: 2, memory: 4096, disk: 32, bus: "sata", net: "virtio", uefi: true, hint: "Für Systeme wie ZimaOS, UmbrelOS, TrueNAS oder OpenMediaVault: UEFI und SATA-Festplatte sind am verträglichsten." },
  other: { label: "Andere", icon: "other", ostype: "other", cores: 2, memory: 2048, disk: 32, bus: "sata", net: "e1000e", hint: "Möglichst kompatible Einstellungen für unbekannte Systeme." },
};

async function renderCreate(full) {
  const el = $("#tab-create");
  if (!full && el.dataset.ready) return;
  const ov = S.ov;
  if (!ov) { el.innerHTML = `<div class="empty"><span class="spinner"></span> Lade …</div>`; return; }
  const nodes = ov.nodes.filter((n) => n.status === "online");
  if (!nodes.length) { el.innerHTML = `<div class="card empty">Kein Proxmox-Knoten erreichbar.</div>`; return; }
  el.dataset.ready = "1";
  S.cr = S.cr || { kind: "vm", preset: "linux", node: nodes[0].name };
  if (!nodes.find((n) => n.name === S.cr.node)) S.cr.node = nodes[0].name;
  el.innerHTML = `<div class="card">
    <div class="row spread"><h2 style="margin:0">Neu anlegen</h2>
      <div class="seg" id="cr-kind"><button data-k="vm" class="${S.cr.kind === "vm" ? "active" : ""}">${icon("vm")} Virtuelle Maschine</button><button data-k="ct" class="${S.cr.kind === "ct" ? "active" : ""}">${icon("lxc")} Container (LXC)</button><button data-k="script">Aus Community Script</button></div></div>
    <div id="cr-body" style="margin-top:14px"><div class="empty"><span class="spinner"></span></div></div></div>`;
  $$("#cr-kind button").forEach((b) => (b.onclick = () => {
    if (b.dataset.k === "script") return showTab("scripts");
    S.cr.kind = b.dataset.k; $$("#cr-kind button").forEach((x) => x.classList.toggle("active", x === b)); buildCreateForm();
  }));
  buildCreateForm();
}

async function buildCreateForm() {
  const body = $("#cr-body");
  const nodes = S.ov.nodes.filter((n) => n.status === "online");
  body.innerHTML = `<div class="empty"><span class="spinner"></span> Lade Speicher und Netzwerke …</div>`;
  let info, nid, isos = [], tmpls = [];
  try {
    [info, nid] = await Promise.all([apiGet("node/info", { node: S.cr.node }), apiGet("nextid")]);
    if (S.cr.kind === "vm") isos = await apiGet("node/isos", { node: S.cr.node });
    else tmpls = await apiGet("node/isos", { node: S.cr.node, content: "vztmpl" });
  } catch (e) { body.innerHTML = `<div class="banner bad">${esc(e.message)}</div>`; return; }
  const nodeSel = nodes.length > 1 ? `<label class="field"><span>Knoten</span><select name="node" id="cr-node">${nodes.map((n) => `<option ${n.name === S.cr.node ? "selected" : ""}>${esc(n.name)}</option>`).join("")}</select></label>` : `<input type="hidden" name="node" value="${esc(S.cr.node)}">`;
  const stor = (c) => info.storages.filter((s) => (s.content || "").split(",").includes(c) && s.active !== 0)
    .map((s) => `<option value="${esc(s.storage)}">${esc(s.storage)} · ${fmtBytes(s.avail)} frei</option>`).join("");
  const bridges = info.bridges.map((b) => `<option>${esc(b.iface)}</option>`).join("") || "<option>vmbr0</option>";
  if (S.cr.kind === "vm") {
    const p = PRESETS[S.cr.preset];
    const virtio = isos.find((i) => /virtio-win/i.test(i.volid));
    body.innerHTML = `<form id="cr-form" onsubmit="return false">
      <div class="wiz-sec"><h3>Betriebssystem</h3><div class="ostiles" id="cr-os">${Object.entries(PRESETS).map(([k, v]) => `<button type="button" data-p="${k}" class="${k === S.cr.preset ? "active" : ""}">${icon(v.icon)}<span>${esc(v.label)}</span></button>`).join("")}</div>
        <p class="small muted">${esc(p.hint)}</p></div>
      <div class="wiz-sec"><h3>Allgemein</h3><div class="fgrid">${nodeSel}
        <label class="field"><span>ID</span><input type="number" name="vmid" value="${nid.vmid}" min="100" required></label>
        <label class="field"><span>Name</span><input type="text" name="name" required pattern="[A-Za-z0-9][A-Za-z0-9.\\-]*" placeholder="z. B. win11-test" title="Buchstaben, Ziffern, Punkt, Bindestrich – keine Leerzeichen"></label>
        <label class="field"><span>Tags</span><input type="text" name="tags" placeholder="z. B. test, windows"></label></div></div>
      <div class="wiz-sec"><h3>Installationsmedium</h3>
        <label class="field"><span>ISO-Datei</span><select name="iso" style="width:100%"><option value="">kein Medium (später einlegen)</option>${isos.map((i) => `<option value="${esc(i.volid)}">${esc(i.volid)} · ${fmtBytes(i.size)}</option>`).join("")}</select>
          <small>ISO fehlt? <a href="#" id="cr-iso-add">ISO hochladen oder per Internetadresse laden</a></small></label>
        ${p.ostype.startsWith("win") ? `<label class="field"><span>Treiber-ISO (VirtIO)</span><select name="virtio_iso" style="width:100%"><option value="">keins</option>${isos.map((i) => `<option value="${esc(i.volid)}" ${virtio && virtio.volid === i.volid ? "selected" : ""}>${esc(i.volid)}</option>`).join("")}</select>
          <small>${virtio ? "virtio-win gefunden und vorausgewählt." : 'Noch kein virtio-win-ISO vorhanden – unter „Speicher“ → „Von Internetadresse laden“ z. B. <span class="mono">https://fedorapeople.org/groups/virt/virtio-win/direct-downloads/stable-virtio/virtio-win.iso</span> laden.'}</small></label>` : ""}</div>
      <div class="wiz-sec"><h3>Hardware</h3><div class="fgrid">
        <label class="field"><span>CPU-Kerne</span><input type="number" name="cores" min="1" max="128" value="${p.cores}"></label>
        <label class="field"><span>CPU-Typ</span><select name="cpu"><option value="host">host (volle Leistung)</option><option value="x86-64-v2-AES">x86-64-v2-AES (kompatibel)</option></select></label>
        <label class="field"><span>Arbeitsspeicher (MiB)</span><input type="number" name="memory" min="256" step="256" value="${p.memory}"><small>${fmtBytes(p.memory * 1048576)} · Host frei: ${fmtBytes((S.ov.nodes.find((n) => n.name === S.cr.node)?.maxmem || 0) - (S.ov.nodes.find((n) => n.name === S.cr.node)?.mem || 0))}</small></label>
        <label class="field"><span>Festplatten-Speicher</span><select name="disk_storage" required>${stor("images")}</select></label>
        <label class="field"><span>Festplatte (GiB)</span><input type="number" name="disk_size" min="1" value="${p.disk}"></label>
        <label class="field"><span>Festplatten-Anschluss</span><select name="disk_bus"><option value="scsi" ${p.bus === "scsi" ? "selected" : ""}>VirtIO SCSI (schnell)</option><option value="sata" ${p.bus === "sata" ? "selected" : ""}>SATA (ohne Treiber)</option><option value="virtio">VirtIO-Block</option><option value="ide">IDE (alt)</option></select></label>
        <label class="field"><span>Netzwerk-Bridge</span><select name="bridge">${bridges}</select></label>
        <label class="field"><span>Netzwerkkarte</span><select name="net_model"><option value="virtio" ${p.net === "virtio" ? "selected" : ""}>VirtIO (schnell)</option><option value="e1000e" ${p.net === "e1000e" ? "selected" : ""}>Intel E1000E (ohne Treiber)</option><option value="rtl8139">Realtek RTL8139</option><option value="vmxnet3">VMware vmxnet3</option></select></label>
        <label class="field"><span>VLAN-Tag</span><input type="number" name="vlan" min="1" max="4094" placeholder="keins"></label>
        ${p.ostype.startsWith("win") ? "" : `<label class="field"><span>BIOS</span><select name="bios"><option value="seabios" ${p.uefi ? "" : "selected"}>SeaBIOS</option><option value="ovmf" ${p.uefi ? "selected" : ""}>UEFI</option></select></label>`}</div></div>
      <div class="wiz-sec"><h3>Optionen</h3>
        <label class="check"><input type="checkbox" name="agent" checked> <span>QEMU-Gast-Agent aktivieren <small class="muted">(IP-Anzeige, sauberes Herunterfahren – im Gast installieren)</small></span></label>
        <label class="check"><input type="checkbox" name="onboot"> <span>Beim Start des Servers automatisch starten</span></label>
        <label class="check"><input type="checkbox" name="start" checked> <span>Nach dem Anlegen starten und Konsole öffnen</span></label></div>
      <div class="actions"><button class="btn primary" id="cr-go">${icon("plus")} VM anlegen</button></div></form>`;
    $$("#cr-os button").forEach((b) => (b.onclick = () => { S.cr.preset = b.dataset.p; buildCreateForm(); }));
  } else {
    body.innerHTML = `<form id="cr-form" onsubmit="return false">
      <div class="wiz-sec"><h3>Allgemein</h3><div class="fgrid">${nodeSel}
        <label class="field"><span>ID</span><input type="number" name="vmid" value="${nid.vmid}" min="100" required></label>
        <label class="field"><span>Hostname</span><input type="text" name="hostname" required pattern="[A-Za-z0-9][A-Za-z0-9.\\-]*" placeholder="z. B. docker-test"></label>
        <label class="field"><span>Tags</span><input type="text" name="tags"></label></div></div>
      <div class="wiz-sec"><h3>Vorlage</h3>
        <label class="field"><span>Betriebssystem-Vorlage</span><select name="template" required style="width:100%">${tmpls.map((t) => `<option value="${esc(t.volid)}">${esc(t.volid.split("/").pop())} · ${esc(t.storage)}</option>`).join("") || '<option value="">– keine Vorlage vorhanden –</option>'}</select>
          <small><a href="#" id="cr-tpl-dl">Weitere Vorlagen herunterladen (Debian, Ubuntu, Alpine …)</a></small></label></div>
      <div class="wiz-sec"><h3>Zugang</h3><div class="fgrid">
        <label class="field"><span>root-Passwort</span><input type="password" name="password" minlength="5" autocomplete="new-password"></label>
        <label class="field"><span>SSH-Schlüssel (optional)</span><input type="text" name="ssh_keys" placeholder="ssh-ed25519 AAAA…"></label></div></div>
      <div class="wiz-sec"><h3>Ressourcen</h3><div class="fgrid">
        <label class="field"><span>CPU-Kerne</span><input type="number" name="cores" min="1" value="1"></label>
        <label class="field"><span>Arbeitsspeicher (MiB)</span><input type="number" name="memory" min="64" step="64" value="1024"></label>
        <label class="field"><span>Swap (MiB)</span><input type="number" name="swap" min="0" step="64" value="512"></label>
        <label class="field"><span>Speicher</span><select name="disk_storage" required>${stor("rootdir")}</select></label>
        <label class="field"><span>Laufwerk (GiB)</span><input type="number" name="disk_size" min="1" value="8"></label></div></div>
      <div class="wiz-sec"><h3>Netzwerk</h3><div class="fgrid">
        <label class="field"><span>Bridge</span><select name="bridge">${bridges}</select></label>
        <label class="field"><span>IPv4</span><input type="text" name="ip" value="dhcp" placeholder="dhcp oder 192.168.0.60/24"></label>
        <label class="field"><span>Gateway (bei fester IP)</span><input type="text" name="gw"></label>
        <label class="field"><span>VLAN-Tag</span><input type="number" name="vlan" min="1" max="4094"></label></div></div>
      <div class="wiz-sec"><h3>Optionen</h3>
        <label class="check"><input type="checkbox" name="unprivileged" checked> <span>Unprivilegiert <small class="muted">(sicherer, empfohlen)</small></span></label>
        <label class="check"><input type="checkbox" name="nesting" checked> <span>Verschachtelung <small class="muted">(nötig für Docker und moderne systemd-Dienste)</small></span></label>
        <label class="check"><input type="checkbox" name="onboot"> <span>Beim Start des Servers automatisch starten</span></label>
        <label class="check"><input type="checkbox" name="start" checked> <span>Nach dem Anlegen starten</span></label></div>
      <div class="actions"><button class="btn primary" id="cr-go">${icon("plus")} Container anlegen</button></div></form>`;
    $("#cr-tpl-dl").onclick = (e) => { e.preventDefault(); templateDownloadDlg(S.cr.node).then((ok) => ok && setTimeout(buildCreateForm, 2500)); };
  }
  const ns = $("#cr-node");
  if (ns) ns.onchange = () => { S.cr.node = ns.value; buildCreateForm(); };
  const ia = $("#cr-iso-add");
  if (ia) ia.onclick = (e) => { e.preventDefault(); isoAddDlg(S.cr.node).then(() => setTimeout(buildCreateForm, 1500)); };
  $("#cr-go").onclick = async () => {
    const f = $("#cr-form");
    if (!f.reportValidity()) return;
    const d = formData(f);
    const btn = $("#cr-go");
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span> Wird angelegt …`;
    try {
      if (S.cr.kind === "vm") {
        const p = PRESETS[S.cr.preset];
        const res = await apiPost("create/vm", { ...d, ostype: p.ostype, uefi: d.bios === "ovmf" || p.uefi, bios: p.ostype.startsWith("win") ? undefined : d.bios });
        toast(`VM ${d.name} angelegt`);
        await refresh();
        if (d.start) setTimeout(() => openConsole({ type: "qemu", vmid: res.vmid, kind: "vnc", title: d.name }), 2500);
        openGuest(`qemu/${res.vmid}`);
      } else {
        if (!d.template) throw new Error("Bitte zuerst eine Vorlage herunterladen");
        await apiPost("create/ct", d);
        toast(`Container ${d.hostname} wird angelegt – Fortschritt unter „Aufgaben“`);
        setTimeout(async () => { await refresh(); if (guestByKey(`lxc/${d.vmid}`)) openGuest(`lxc/${d.vmid}`); }, 4000);
      }
      $("#tab-create").dataset.ready = "";
    } catch (e) {
      toast("Fehler: " + e.message, 8000);
    } finally {
      btn.disabled = false;
      btn.innerHTML = `${icon("plus")} ${S.cr.kind === "vm" ? "VM" : "Container"} anlegen`;
    }
  };
}

async function templateDownloadDlg(node) {
  const [list, info] = await Promise.all([apiGet("node/templates", { node }).catch(() => []), apiGet("node/info", { node })]);
  const stor = info.storages.filter((s) => (s.content || "").split(",").includes("vztmpl"));
  const sys = list.filter((t) => t.section === "system").sort((a, b) => a.template.localeCompare(b.template));
  const r = await ask(`<h2>Container-Vorlage herunterladen</h2>
    <label class="field"><span>Speicher</span><select name="storage">${stor.map((s) => `<option>${esc(s.storage)}</option>`).join("")}</select></label>
    <label class="field"><span>Vorlage</span><select name="template" size="12" required style="width:100%">${sys.map((t) => `<option value="${esc(t.template)}">${esc(t.headline || t.template)} – ${esc(t.template)}</option>`).join("")}
      ${list.filter((t) => t.section !== "system").map((t) => `<option value="${esc(t.template)}">${esc(t.section)}: ${esc(t.headline || t.template)}</option>`).join("")}</select></label>${btns("Herunterladen")}`, { wide: true });
  if (!r) return false;
  return !!(await act(() => apiPost("template/download", { node, storage: r.storage, template: r.template }), "Download gestartet – Fortschritt unter „Aufgaben“"));
}
