"use strict";
// Hell/Dunkel für die ganze Oberfläche (gemeinsam mit dem Dateimanager gespeichert)
(() => {
  const KEY = "pvm-theme";
  const get = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const resolved = () => { const t = get(); return t === "light" || t === "dark" ? t : (mq.matches ? "dark" : "light"); };
  const SUN = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/></svg>';
  const MOON = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>';
  function apply() {
    const t = resolved();
    document.documentElement.dataset.theme = t;
    const b = document.querySelector(".theme-btn");
    if (b) { b.innerHTML = t === "dark" ? SUN : MOON; b.title = t === "dark" ? "Hell" : "Dunkel"; }
    
  }
  window.pvmSetTheme = (t) => { try { localStorage.setItem(KEY, JSON.stringify(t)); } catch (e) { /* egal */ } apply(); };
  mq.addEventListener("change", apply);
  apply();
  const add = () => {
    const h = document.querySelector("header"); if (!h || h.querySelector(".theme-btn")) return;
    const b = document.createElement("button");
    b.className = "theme-btn"; b.type = "button"; b.setAttribute("aria-label", "Hell / dunkel");
    b.onclick = () => window.pvmSetTheme(resolved() === "dark" ? "light" : "dark");
    const lang = h.querySelector(".lang-switch");
    if (lang) h.insertBefore(b, lang); else h.appendChild(b);
    apply();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => setTimeout(add, 0)); else setTimeout(add, 0);
})();
