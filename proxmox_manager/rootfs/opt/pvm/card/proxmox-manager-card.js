/*
 * Proxmox Manager Card – Dashboard-Karte für die HA-App „Proxmox Manager“
 *
 *   type: custom:proxmox-manager-card
 *   title: Server            # optional
 *   show_nodes: true         # Knoten mit CPU/RAM/Temperatur
 *   show_external: true      # externe Server
 *   hide_stopped: false      # ausgeschaltete Gäste ausblenden
 *   guests: [101, 103]       # optional: nur diese IDs (Reihenfolge wie angegeben)
 *
 * Die Daten kommen aus sensor.pvm_uebersicht (legt die App automatisch an).
 */
const PVM_CARD_VERSION = "1.0.0";

const PVM_I18N = {
  de: { running: "läuft", stopped: "aus", paused: "pausiert", start: "Starten", shutdown: "Herunterfahren",
    confirm_shutdown: "herunterfahren?", wake: "Wecken", online: "online", offline: "offline", external: "extern",
    open: "App öffnen", missing: "Die App „Proxmox Manager“ liefert noch keine Daten (sensor.pvm_uebersicht fehlt).",
    ha: "dieses HA", backup_never: "kein Backup", backup: "Backup", days: "T" },
  en: { running: "running", stopped: "off", paused: "paused", start: "Start", shutdown: "Shut down",
    confirm_shutdown: "shut down?", wake: "Wake", online: "online", offline: "offline", external: "external",
    open: "Open app", missing: "The Proxmox Manager app has not published data yet (sensor.pvm_uebersicht missing).",
    ha: "this HA", backup_never: "no backup", backup: "Backup", days: "d" },
};

class ProxmoxManagerCard extends HTMLElement {
  setConfig(config) {
    this._config = { show_nodes: true, show_external: true, hide_stopped: false, ...config };
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
  }

  static getStubConfig() { return { title: "Proxmox" }; }
  getCardSize() { return 6; }

  set hass(hass) {
    this._hass = hass;
    const ent = hass.states["sensor.pvm_uebersicht"];
    const key = ent ? ent.last_updated + JSON.stringify(this._config) : "none";
    if (key === this._key) return;
    this._key = key;
    this._render(ent);
  }

  _t(k) {
    const lang = (this._hass?.locale?.language || this._hass?.language || "de").startsWith("de") ? "de" : "en";
    return PVM_I18N[lang][k] || k;
  }

  _esc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }

  _bar(pct, label) {
    const p = Math.max(0, Math.min(100, pct || 0));
    const col = p > 90 ? "var(--error-color)" : p > 75 ? "var(--warning-color)" : "var(--success-color, #2e9d57)";
    return `<div class="bar" title="${label} ${p.toFixed(0)} %"><span>${label}</span><div><i style="width:${p}%;background:${col}"></i></div><b>${p.toFixed(0)}%</b></div>`;
  }

  _render(ent) {
    const c = this._config;
    const e = (s) => this._esc(s);
    if (!ent) {
      this.shadowRoot.innerHTML = `<ha-card header="${e(c.title || "Proxmox")}"><div class="card-content">${e(this._t("missing"))}</div></ha-card>`;
      return;
    }
    const a = ent.attributes || {};
    this._data = a;
    let guests = a.guests || [];
    if (Array.isArray(c.guests) && c.guests.length) {
      const order = c.guests.map(Number);
      guests = order.map((id) => guests.find((g) => g.id === id)).filter(Boolean);
    }
    if (c.hide_stopped) guests = guests.filter((g) => g.status === "running");
    const now = Date.now() / 1000;
    const nodes = c.show_nodes ? (a.nodes || []) : [];
    const ext = c.show_external ? (a.external || []) : [];
    this.shadowRoot.innerHTML = `
      <style>
        ha-card { padding: 12px; }
        .head { display: flex; align-items: center; gap: 8px; margin: 2px 4px 10px; }
        .head h2 { margin: 0; font-size: 18px; font-weight: 500; flex: 1; }
        .head button { background: none; border: 0; color: var(--primary-color); cursor: pointer; font: inherit; }
        .node { display: grid; grid-template-columns: auto 1fr 1fr auto; gap: 10px; align-items: center; padding: 8px 12px;
                border-radius: 16px; background: var(--secondary-background-color); margin-bottom: 8px; }
        .node b.n { font-weight: 600; }
        .row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 18px;
               background: var(--secondary-background-color); margin-bottom: 6px; }
        .ic { width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; flex: none;
              background: var(--card-background-color); color: var(--secondary-text-color); }
        .row.on .ic { background: rgba(3,169,244,.18); color: #03a9f4; }
        .row.lxc.on .ic { background: rgba(142,92,255,.18); color: #8e5cff; }
        .row.ext.on .ic { background: rgba(46,157,87,.18); color: #2e9d57; }
        .main { flex: 1; min-width: 0; }
        .name { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .sub { font-size: 12px; color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .bars { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 4px; }
        .bar { display: grid; grid-template-columns: auto 1fr auto; gap: 4px; align-items: center; font-size: 11px; color: var(--secondary-text-color); }
        .bar div { height: 5px; border-radius: 3px; background: var(--divider-color); overflow: hidden; }
        .bar i { display: block; height: 100%; border-radius: 3px; }
        .btns { display: flex; gap: 4px; flex: none; }
        .btns button { border: 0; border-radius: 12px; padding: 6px 9px; cursor: pointer; font: inherit; font-size: 12px; font-weight: 600;
                       background: var(--card-background-color); color: var(--primary-text-color); }
        .btns button.r { color: #03a9f4; }
        .btns button ha-icon { --mdc-icon-size: 18px; }
        .badge { font-size: 10px; padding: 1px 6px; border-radius: 8px; background: rgba(46,157,87,.18); color: #2e9d57; margin-left: 4px; }
        .badge.ha { background: rgba(24,188,242,.18); color: #18bcf2; }
        .badge.warn { background: rgba(227,160,8,.2); color: #a46f00; }
        .sec { font-size: 12px; color: var(--secondary-text-color); margin: 10px 6px 6px; text-transform: uppercase; letter-spacing: .3px; }
      </style>
      <ha-card>
        <div class="head"><ha-icon icon="mdi:server"></ha-icon><h2>${e(c.title || "Proxmox")}</h2>
          ${a.slug ? `<button data-open>${e(this._t("open"))}</button>` : ""}</div>
        ${nodes.map((n) => `<div class="node"><b class="n">${e(n.name)}</b>${this._bar(n.cpu, "CPU")}${this._bar(n.mem, "RAM")}
          <span class="sub">${n.temp != null ? `<ha-icon icon="mdi:thermometer" style="--mdc-icon-size:16px"></ha-icon>${Math.round(n.temp)} °C` : ""}${n.updates ? ` <span class="badge warn">${n.updates} Updates</span>` : ""}</span></div>`).join("")}
        ${guests.map((g) => {
          const on = g.status === "running";
          const bAge = g.backup ? Math.floor((now - g.backup) / 86400) : null;
          const icon = g.ha ? "mdi:home-assistant" : g.type === "lxc" ? "mdi:cube-outline" : "mdi:monitor";
          return `<div class="row ${g.type} ${on ? "on" : ""}" data-id="${g.id}">
            <div class="ic"><ha-icon icon="${icon}"></ha-icon></div>
            <div class="main"><div class="name">${e(g.name)}${g.ha ? `<span class="badge ha">${e(this._t("ha"))}</span>` : ""}${bAge != null && bAge > 7 ? `<span class="badge warn">${e(this._t("backup"))} ${bAge} ${e(this._t("days"))}</span>` : g.backup ? "" : `<span class="badge warn">${e(this._t("backup_never"))}</span>`}</div>
              ${on ? `<div class="bars">${this._bar(g.cpu, "CPU")}${this._bar(g.mem, "RAM")}</div>` : `<div class="sub">${e(this._t("stopped"))} · ${g.type === "qemu" ? "VM" : "CT"} ${g.id}</div>`}
              ${on && g.ip ? `<div class="sub">${e(g.ip)}</div>` : ""}</div>
            <div class="btns">${on ? (g.remote || []).map((p) => `<button class="r" data-remote="${p}" data-ref="${g.id}" data-title="${e(g.name)}">${p.toUpperCase()}</button>`).join("") : ""}
              ${a.actions && !g.ha ? (on ? `<button data-press="button.pvm_${g.id}_herunterfahren" data-confirm="${e(g.name)}" title="${e(this._t("shutdown"))}"><ha-icon icon="mdi:power"></ha-icon></button>`
                : `<button data-press="button.pvm_${g.id}_starten" title="${e(this._t("start"))}"><ha-icon icon="mdi:play"></ha-icon></button>`) : ""}</div></div>`;
        }).join("")}
        ${ext.length ? `<div class="sec">${e(this._t("external"))}</div>` + ext.map((x) => `<div class="row ext ${x.online ? "on" : ""}">
            <div class="ic"><ha-icon icon="${x.kind === "nas" ? "mdi:nas" : x.kind === "pc" ? "mdi:desktop-tower-monitor" : "mdi:server-network"}"></ha-icon></div>
            <div class="main"><div class="name">${e(x.name)}</div><div class="sub">${e(x.online ? this._t("online") : this._t("offline"))} · ${e(x.host)}</div></div>
            <div class="btns">${x.online ? (x.remote || []).map((p) => `<button class="r" data-remote="${p}" data-ref="ext:${e(x.id)}" data-title="${e(x.name)}">${p.toUpperCase()}</button>`).join("") : ""}
              ${!x.online && x.wol && a.actions ? `<button data-press="button.${e(x.entity)}_wol">${e(this._t("wake"))}</button>` : ""}</div></div>`).join("") : ""}
      </ha-card>`;
    this.shadowRoot.querySelectorAll("[data-press]").forEach((b) => b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (b.dataset.confirm && !confirm(`${b.dataset.confirm} ${this._t("confirm_shutdown")}`)) return;
      this._hass.callService("button", "press", { entity_id: b.dataset.press });
    }));
    this.shadowRoot.querySelectorAll("[data-remote]").forEach((b) => b.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this._openIngress(`remote.html?${new URLSearchParams({ ref: b.dataset.ref, proto: b.dataset.remote, title: b.dataset.title })}`,
        `pvm_r_${b.dataset.ref}_${b.dataset.remote}`);
    }));
    const op = this.shadowRoot.querySelector("[data-open]");
    if (op) op.addEventListener("click", () => {
      history.pushState(null, "", `/${a.slug}`);
      window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
    });
  }

  async _openIngress(path, name) {
    const a = this._data || {};
    if (!a.ingress) return;
    // Fenster sofort öffnen (sonst blockiert der Browser das Pop-up), dann Ingress-Sitzung anlegen
    const w = window.open("", name, "width=1280,height=840");
    try {
      const r = await this._hass.callWS({ type: "supervisor/api", endpoint: "/ingress/session", method: "post" });
      const sess = r.session || (r.data && r.data.session);
      document.cookie = `ingress_session=${sess};path=/api/hassio_ingress/;SameSite=Strict${location.protocol === "https:" ? ";Secure" : ""}`;
      if (w) w.location.href = a.ingress + path;
    } catch (err) {
      if (w) w.close();
      alert("Fernzugang konnte nicht geöffnet werden (nur für Administratoren): " + (err.message || err));
    }
  }
}

customElements.define("proxmox-manager-card", ProxmoxManagerCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "proxmox-manager-card", name: "Proxmox Manager", description: "VMs, Container und externe Server aus der Proxmox-Manager-App", preview: false });
console.info(`%c PROXMOX-MANAGER-CARD %c ${PVM_CARD_VERSION} `, "background:#e57000;color:#fff", "background:#333;color:#fff");
