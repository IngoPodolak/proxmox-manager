// Grafische Konsole (noVNC) einer VM bzw. eines Containers – über die Websocket-Weiterleitung der App
import RFB from "./vendor/novnc/core/rfb.js";
import KeyTable from "./vendor/novnc/core/input/keysym.js";

const q = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const title = q.get("title") || `${q.get("type")} ${q.get("vmid")}`;
document.title = "Konsole – " + title;
$("#title").textContent = title;
let rfb = null;
let scale = true;

function status(txt, cls = "") { const s = $("#st"); s.textContent = txt; s.className = "st " + cls; }
function wsUrl(id) {
  const u = new URL("ws/console?id=" + encodeURIComponent(id), location.href);
  u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
  return u.href;
}

async function connect() {
  if (rfb) { try { rfb.disconnect(); } catch (e) { /* egal */ } rfb = null; }
  $("#screen").innerHTML = "";
  status("Verbinde …");
  let sess;
  try {
    const r = await fetch("api/console", { method: "POST", headers: { "Content-Type": "application/json", "X-PVM": "1" },
      body: JSON.stringify({ kind: "vnc", type: q.get("type"), vmid: Number(q.get("vmid")) }) });
    sess = await r.json();
    if (!r.ok) throw new Error(sess.error || r.statusText);
  } catch (e) { return fail(e.message); }
  rfb = new RFB($("#screen"), wsUrl(sess.id), { credentials: { password: sess.password }, wsProtocols: ["binary"] });
  rfb.scaleViewport = scale;
  rfb.resizeSession = false;
  rfb.focusOnClick = true;
  rfb.addEventListener("connect", () => { status("verbunden", "ok"); rfb.focus(); });
  rfb.addEventListener("disconnect", (e) => fail(e.detail.clean ? "Verbindung beendet" : "Verbindung unterbrochen"));
  rfb.addEventListener("credentialsrequired", () => rfb.sendCredentials({ password: sess.password }));
  rfb.addEventListener("desktopname", (e) => { if (e.detail.name) status("verbunden · " + e.detail.name, "ok"); });
}
function fail(msg) {
  status(msg, "bad");
  $("#screen").innerHTML = `<div class="msg">${msg.replace(/[<>&]/g, "")}<br><button id="re2">Neu verbinden</button></div>`;
  $("#re2").onclick = connect;
}

const combos = {
  tab: [[KeyTable.XK_Alt_L, "AltLeft"], [KeyTable.XK_Tab, "Tab"]],
  win: [[KeyTable.XK_Super_L, "MetaLeft"]],
  esc: [[KeyTable.XK_Escape, "Escape"]],
  f2: [[KeyTable.XK_F2, "F2"]], f8: [[KeyTable.XK_F8, "F8"]], f12: [[KeyTable.XK_F12, "F12"]],
  del: [[KeyTable.XK_Delete, "Delete"]],
  ctrlaltf1: [[KeyTable.XK_Control_L, "ControlLeft"], [KeyTable.XK_Alt_L, "AltLeft"], [KeyTable.XK_F1, "F1"]],
  ctrlaltf2: [[KeyTable.XK_Control_L, "ControlLeft"], [KeyTable.XK_Alt_L, "AltLeft"], [KeyTable.XK_F2, "F2"]],
};
function sendCombo(keys) {
  if (!rfb) return;
  for (const [sym, code] of keys) rfb.sendKey(sym, code, true);
  for (const [sym, code] of [...keys].reverse()) rfb.sendKey(sym, code, false);
  rfb.focus();
}

$("#cad").onclick = () => { if (rfb) { rfb.sendCtrlAltDel(); rfb.focus(); } };
$("#keys").onclick = () => { $("#menu").hidden = !$("#menu").hidden; };
document.querySelectorAll("#menu [data-k]").forEach((b) => (b.onclick = () => { sendCombo(combos[b.dataset.k]); $("#menu").hidden = true; }));
$("#scale").classList.toggle("on", scale);
$("#scale").onclick = () => { scale = !scale; $("#scale").classList.toggle("on", scale); if (rfb) rfb.scaleViewport = scale; };
$("#full").onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); };
$("#re").onclick = connect;
connect();
