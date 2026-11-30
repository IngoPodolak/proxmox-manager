"use strict";
// Übersetzung der Oberfläche über Sprachdateien (lang/<sprache>.json).
// Die Oberfläche ist auf Deutsch geschrieben; jede Sprachdatei ordnet deutschen Texten die Übersetzung zu.
// Zuerst wird der ganze Text eines Elements nachgeschlagen (exakt), erst danach einzelne Wendungen –
// so entstehen keine halb übersetzten Sätze. Neue Sprache: lang/xx.json anlegen und in LANGS eintragen.
// Sprache: App-Option „language“ (auto/de/en); bei „auto“ die Sprache des Browsers.
(function () {
  const LANGS = { de: "de-DE", en: "en-GB" };
  const VER = ((document.currentScript && document.currentScript.src) || "").split("?v=")[1] || "";
  let lang = "de";
  try { lang = localStorage.getItem("pvm_lang") || ""; } catch (e) { /* egal */ }
  if (!lang || lang === "auto") {
    const nav = (navigator.language || "de").toLowerCase().slice(0, 2);
    lang = nav === "de" ? "de" : "en";
  }
  if (!LANGS[lang]) lang = "en";
  window.PVM_LANG = lang;
  window.PVM_LOCALE = LANGS[lang];
  window.PVM_T = (s) => s;
  document.documentElement.lang = lang;
  if (lang === "de") { window.PVM_I18N_READY = Promise.resolve(); return; }

  // bis die Übersetzung geladen ist, nichts Deutsches aufblitzen lassen
  document.documentElement.classList.add("i18n-wait");
  const st = document.createElement("style");
  st.textContent = "html.i18n-wait body{visibility:hidden}";
  document.head.appendChild(st);

  const L = "A-Za-zÄÖÜäöüß";
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let D = {}, re = null;

  function tr(s) {
    if (!s || !/[A-Za-zÄÖÜäöüß]/.test(s)) return s;
    const t = s.trim();
    if (D[t] !== undefined) return s.replace(t, D[t]);          // ganzer Text bekannt
    return re ? s.replace(re, (m) => D[m]) : s;                 // sonst Wendungen
  }

  const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);
  const done = new WeakMap();   // schon übersetzte Knoten (kein doppeltes Übersetzen)
  function walk(node) {
    if (node.nodeType === 3) {
      const p = node.parentNode;
      if (p && !SKIP.has(p.nodeName) && !(p.classList && (p.classList.contains("mono") || p.classList.contains("no-tr"))) && done.get(node) !== node.nodeValue) {
        const v = tr(node.nodeValue);
        done.set(node, v);
        if (v !== node.nodeValue) node.nodeValue = v;
      }
      return;
    }
    if (node.nodeType !== 1 || SKIP.has(node.nodeName) || (node.classList && node.classList.contains("no-tr"))) return;
    let d = done.get(node);
    if (!d || typeof d !== "object") { d = {}; done.set(node, d); }
    for (const at of ["placeholder", "title", "aria-label"]) {
      if (node.hasAttribute && node.hasAttribute(at) && d[at] !== node.getAttribute(at)) {
        const v = tr(node.getAttribute(at));
        d[at] = v;
        if (v !== node.getAttribute(at)) node.setAttribute(at, v);
      }
    }
    for (const c of node.childNodes) walk(c);
  }
  const obs = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "characterData") walk(m.target);
      else m.addedNodes.forEach(walk);
    }
  });

  function start() {
    walk(document.body);
    document.title = tr(document.title);
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    document.documentElement.classList.remove("i18n-wait");
  }
  const _confirm = window.confirm, _prompt = window.prompt;
  window.confirm = (m) => _confirm(tr(m));
  window.prompt = (m, d) => _prompt(tr(m), d);

  window.PVM_I18N_READY = fetch(`lang/${lang}.json?v=${VER}`)
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
    .then((dict) => {
      D = dict || {};
      const keys = Object.keys(D).sort((a, b) => b.length - a.length);
      re = keys.length ? new RegExp(keys.map((k) => {
        const a = /^[A-Za-zÄÖÜäöüß]/.test(k) ? `(?<![${L}])` : "";
        const b = /[A-Za-zÄÖÜäöüß]$/.test(k) ? `(?![${L}])` : "";
        return a + escRe(k) + b;
      }).join("|"), "g") : null;
      window.PVM_T = tr;
      if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
    });
})();
