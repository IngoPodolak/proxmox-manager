"use strict";
// Terminal (xterm.js): Host-Shell, Container-Konsole, serielle VM-Konsole und Community Scripts
(function () {
  const q = new URLSearchParams(location.search);
  const $ = (s) => document.querySelector(s);
  const title = q.get("title") || (q.get("vmid") ? `${q.get("type")} ${q.get("vmid")}` : `Shell ${q.get("node")}`);
  document.title = title;
  $("#title").textContent = q.get("script") ? `Skript: ${title}` : title;
  const enc = new TextEncoder();
  let ws = null, term = null, fit = null, ping = null;

  function status(txt, cls = "") { const s = $("#st"); s.textContent = txt; s.className = "st " + cls; }
  function send(str) { if (ws && ws.readyState === 1) ws.send("0:" + enc.encode(str).length + ":" + str); }
  function resize() { if (fit) { try { fit.fit(); } catch (e) { /* egal */ } } if (ws && ws.readyState === 1 && term) ws.send(`1:${term.cols}:${term.rows}:`); }

  function setup() {
    $("#screen").innerHTML = "";
    term = new Terminal({ cursorBlink: true, fontSize: 14, scrollback: 5000, fontFamily: "ui-monospace, Menlo, Consolas, 'DejaVu Sans Mono', monospace",
      theme: { background: "#000000" } });
    fit = new FitAddon.FitAddon();
    term.loadAddon(fit);
    term.open($("#screen"));
    fit.fit();
    term.onData(send);
    term.onBinary((d) => send(d));
    term.focus();
  }

  async function connect(withScript) {
    if (ws) { try { ws.close(); } catch (e) { /* egal */ } }
    clearInterval(ping);
    setup();
    status("Verbinde …");
    const body = { kind: "term" };
    if (q.get("vmid")) { body.type = q.get("type"); body.vmid = Number(q.get("vmid")); }
    else body.node = q.get("node");
    if (withScript && q.get("script")) body.script = q.get("script");
    if (withScript && q.get("command")) { body.command = q.get("command"); if (q.get("ct")) body.ct = Number(q.get("ct")); }
    let sess;
    try {
      const r = await fetch("api/console", { method: "POST", headers: { "Content-Type": "application/json", "X-PVM": "1" }, body: JSON.stringify(body) });
      sess = await r.json();
      if (!r.ok) throw new Error(sess.error || r.statusText);
    } catch (e) { status(e.message, "bad"); term.write("\r\n\x1b[31m" + e.message + "\x1b[0m\r\n"); return; }
    const u = new URL("ws/console?id=" + encodeURIComponent(sess.id), location.href);
    u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
    ws = new WebSocket(u.href, "binary");
    ws.binaryType = "arraybuffer";
    ws.onopen = () => { status("verbunden", "ok"); resize(); ping = setInterval(() => ws.readyState === 1 && ws.send("2"), 30000); };
    ws.onmessage = (ev) => { term.write(typeof ev.data === "string" ? ev.data : new Uint8Array(ev.data)); };
    ws.onclose = () => { clearInterval(ping); status("getrennt", "bad"); term.write("\r\n\x1b[33m[Verbindung beendet – „Neu verbinden“ öffnet eine neue Sitzung]\x1b[0m\r\n"); };
    if (q.get("vmid") && q.get("type") === "qemu") term.write("\x1b[90mSerielle Konsole: funktioniert nur, wenn die VM eine serielle Schnittstelle hat und das Gastsystem darauf ausgibt. Ggf. Enter drücken.\x1b[0m\r\n");
  }

  window.addEventListener("resize", () => setTimeout(resize, 50));
  $("#ctrlc").onclick = () => { send("\x03"); term.focus(); };
  $("#paste").onclick = async () => {
    try { const t = await navigator.clipboard.readText(); if (t) send(t); } catch (e) { const t = prompt("Text einfügen:"); if (t) send(t); }
    term.focus();
  };
  $("#full").onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); };
  $("#re").onclick = () => connect(false);
  connect(true);
})();
