"use strict";
// Fernzugang per RDP / VNC / SSH über Apache Guacamole (guacd läuft in der App)
(function () {
  const q = new URLSearchParams(location.search);
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ref = q.get("ref");
  const proto = q.get("proto") || "rdp";
  const P = proto.toUpperCase();
  const title = (q.get("title") || ref) + " · " + P;
  document.title = title;
  $("#title").textContent = title;
  if (proto === "ssh") { $("#cad").hidden = true; $("#win").hidden = true; }
  let client = null, keyboard = null, cfg = null, creds = null, lastClip = "";

  function status(txt, cls = "") { const s = $("#st"); s.textContent = txt; s.className = "st " + cls; }
  async function api(path, body) {
    const r = body ? await fetch("api/" + path, { method: "POST", headers: { "Content-Type": "application/json", "X-PVM": "1" }, body: JSON.stringify(body) }) : await fetch("api/" + path);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || r.statusText);
    return d;
  }

  // ---------------------------------------------------------------- Anmeldung
  function needsLogin() {
    if (proto === "rdp") return !cfg.username || !cfg.has_password;
    if (proto === "ssh") return !cfg.ssh_username || (!cfg.has_ssh_password && !cfg.has_ssh_key);
    return false;
  }
  function loginForm(err, fields) {
    return new Promise((res) => {
      fields = fields || (proto === "vnc" ? ["password"] : proto === "ssh" ? ["username", "password"] : ["username", "password", "domain"]);
      const user = proto === "ssh" ? cfg.ssh_username : cfg.username;
      $("#lf").innerHTML = `<h2>${esc(P)}-Anmeldung</h2><div class="hint">${esc(q.get("title") || "")} · ${esc(cfg.host || (cfg.ips || [])[0] || "")}</div>
        ${err ? `<div class="err">${esc(err)}</div>` : ""}
        ${fields.includes("username") ? `<label>Benutzername<input type="text" name="username" value="${esc(user || "")}" autocomplete="username" required></label>` : ""}
        ${fields.includes("password") ? `<label>Passwort<input type="password" name="password" autocomplete="current-password"></label>` : ""}
        ${fields.includes("domain") ? `<label>Domäne (optional)<input type="text" name="domain" value="${esc(cfg.domain || "")}"></label>` : ""}
        <label class="chk"><input type="checkbox" name="save" checked> Zugangsdaten speichern (in der secrets.yaml)</label>
        <button type="submit">Verbinden</button>`;
      $("#login").hidden = false;
      const f = $("#lf");
      setTimeout(() => (f.username && !f.username.value ? f.username : f.password || f.username)?.focus(), 50);
      f.onsubmit = (e) => {
        e.preventDefault();
        $("#login").hidden = true;
        res({ username: f.username?.value, password: f.password?.value, domain: f.domain?.value, save: f.save.checked });
      };
    });
  }

  // ---------------------------------------------------------------- Verbinden
  function fit() {
    if (!client) return;
    const d = client.getDisplay();
    const W = $("#screen").clientWidth, H = $("#screen").clientHeight;
    const dw = d.getWidth(), dh = d.getHeight();
    if (dw && dh) d.scale(Math.min(W / dw, H / dh, proto === "rdp" ? 1 : 4));
  }
  let rt = null;
  window.addEventListener("resize", () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      if (client && proto !== "vnc") client.sendSize($("#screen").clientWidth, $("#screen").clientHeight);
      fit();
    }, 250);
  });

  async function connect() {
    if (client) { try { client.disconnect(); } catch (e) { /* egal */ } client = null; }
    if (keyboard) { keyboard.onkeydown = keyboard.onkeyup = null; keyboard = null; }
    $("#screen").innerHTML = "";
    status("Verbinde …");
    try { cfg = await api("remote?" + new URLSearchParams({ ref })); } catch (e) { return fail(e.message); }
    if (!creds && needsLogin()) creds = await loginForm();
    const scr = $("#screen");
    let sess;
    try {
      sess = await api("remote/open", { ref, proto, width: scr.clientWidth, height: scr.clientHeight,
        dpi: Math.round(96 * (window.devicePixelRatio > 1.5 ? 1.25 : 1)), ...(creds || {}) });
    } catch (e) { return fail(e.message); }
    if (creds?.save) creds.save = false;
    status(`Verbinde mit ${sess.host}:${sess.port} …`);
    const u = new URL("ws/remote", location.href);
    u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
    const tunnel = new Guacamole.WebSocketTunnel(u.href);
    client = new Guacamole.Client(tunnel);
    const display = client.getDisplay();
    const el = display.getElement();
    el.id = "disp";
    el.tabIndex = 0;
    scr.appendChild(el);
    display.onresize = fit;
    display.showCursor(false);
    display.oncursor = (canvas, x, y) => { el.style.cursor = `url(${canvas.toDataURL()}) ${x} ${y}, auto`; };

    client.onstatechange = (s) => {
      if (s === 3) { status("verbunden · " + sess.host, "ok"); el.focus(); fit(); syncClipboard(); }
      if (s === 5) status("getrennt", "bad");
    };
    client.onerror = async (st) => {
      const code = st.code;
      const auth = code === 0x0301 || code === 0x0303 || code === 0x0201 && /auth|logon|password|credential/i.test(st.message || "");
      if (auth && proto !== "vnc" || code === 0x0301 && proto === "vnc") {
        creds = await loginForm("Anmeldung fehlgeschlagen – bitte prüfen.", proto === "vnc" ? ["password"] : undefined);
        return connect();
      }
      const msg = { 0x0207: "Gegenstelle nicht erreichbar (Adresse/Port prüfen, Fernzugriff im Gast aktiviert?)",
        0x0208: "Gegenstelle ist ausgelastet oder lehnt ab", 0x0202: "Zeitüberschreitung", 0x0209: "Verbindung von der Gegenstelle beendet",
        0x020D: "Sitzung wurde an anderer Stelle übernommen" }[code];
      fail(msg || st.message || "Verbindungsfehler");
    };
    client.onrequired = async (params) => {
      const r = await loginForm("Die Gegenstelle verlangt Zugangsdaten.", params);
      for (const p of params) {
        const w = new Guacamole.StringWriter(client.createArgumentValueStream("text/plain", p));
        w.sendText(r[p] || "");
        w.sendEnd();
      }
      creds = r;
    };
    client.onclipboard = (stream, mimetype) => {
      if (!/^text\//.test(mimetype)) return;
      const reader = new Guacamole.StringReader(stream);
      let data = "";
      reader.ontext = (t) => { data += t; };
      reader.onend = () => { lastClip = data; navigator.clipboard?.writeText(data).catch(() => {}); };
    };

    const mouse = new Guacamole.Mouse(el);
    mouse.onEach(["mousedown", "mouseup", "mousemove", "mousewheel"], (e) => client && client.sendMouseState(e.state, true));
    const touch = new Guacamole.Mouse.Touchscreen(el);
    touch.onEach(["mousedown", "mouseup", "mousemove"], (e) => client && client.sendMouseState(e.state, true));
    keyboard = new Guacamole.Keyboard(el);
    keyboard.onkeydown = (ks) => { if (client) client.sendKeyEvent(1, ks); return false; };
    keyboard.onkeyup = (ks) => { if (client) client.sendKeyEvent(0, ks); };
    el.addEventListener("mousedown", () => el.focus());

    client.connect("id=" + encodeURIComponent(sess.id));
  }
  function fail(msg) {
    status(msg, "bad");
    $("#screen").innerHTML = `<div class="msg">${esc(msg)}<br><button id="re2">Neu verbinden</button></div>`;
    $("#re2").onclick = connect;
  }

  // ---------------------------------------------------------------- Werkzeuge
  function keys(list) {
    if (!client) return;
    list.forEach((k) => client.sendKeyEvent(1, k));
    list.slice().reverse().forEach((k) => client.sendKeyEvent(0, k));
    $("#disp")?.focus();
  }
  async function sendClip(text) {
    if (!client || text == null || text === lastClip) return;
    const w = new Guacamole.StringWriter(client.createClipboardStream("text/plain"));
    w.sendText(text);
    w.sendEnd();
    lastClip = text;
  }
  async function syncClipboard() { try { await sendClip(await navigator.clipboard.readText()); } catch (e) { /* keine Berechtigung */ } }
  window.addEventListener("focus", syncClipboard);
  $("#cad").onclick = () => keys([0xFFE3, 0xFFE9, 0xFFFF]);
  $("#win").onclick = () => keys([0xFFEB]);
  $("#clip").onclick = async () => {
    try { await sendClip(await navigator.clipboard.readText()); status("Zwischenablage gesendet", "ok"); }
    catch (e) { const t = prompt("Text, der an die Gegenstelle gesendet werden soll:"); if (t) { lastClip = ""; sendClip(t); } }
  };
  $("#full").onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); };
  $("#re").onclick = () => connect();
  window.addEventListener("beforeunload", () => { try { client && client.disconnect(); } catch (e) { /* egal */ } });
  connect();
})();
