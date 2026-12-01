"""Prüft die englische Oberfläche auf übrig gebliebene deutsche Texte.

Startet den Testserver (tools/mock_server.py) auf Englisch, öffnet alle Reiter und wichtige Dialoge
und listet jeden sichtbaren Text, der noch deutsch aussieht. Braucht Playwright + Chrome/Chromium.

    python3 tools/i18n_check.py [--chrome /usr/bin/google-chrome]
"""
import asyncio
import os
import re
import subprocess
import sys
import time

from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(HERE, "..", "proxmox_manager", "rootfs", "opt", "pvm", "web")
PORT = 8098
U = f"http://127.0.0.1:{PORT}/"
GERMAN = re.compile(r"[äöüÄÖÜß]|\b(und|oder|nicht|mit|für|wird|werden|ist|auf|bei|noch|eine?n?|nach|zum|zur|über|"
                    r"Gast|Gäste|Speicher|Festplatte|Knoten|Neustart|Herunterfahren|Starten|Löschen|Bearbeiten|"
                    r"Hinzufügen|Abbrechen|Schließen|Zeitplan|Sicherung|Aufgabe|jetzt|alle|keine?|wurde|kann|"
                    r"des|dem|den|vom|von|im|ins|sich|dass|wenn|auch|nur|sind|hier|bitte|seit|Kerne?)\b")
# Beispieldaten aus dem Testserver – keine Oberflächentexte
IGNORE = re.compile(r"^(Büro-PC|Test-Windows|Nacht|Vor dem Update|vor_update|ubuntu-test wurde unerwartet beendet|"
                    r"VM 103 auf pve ist nicht mehr gestartet\.)$")

COLLECT = """() => {
  const out = new Set();
  const skip = (el) => el.closest('script,style,textarea,code,pre,.mono,.no-tr,[hidden]');
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n; while ((n = w.nextNode())) { const t = n.nodeValue.trim(); if (t && !skip(n.parentElement)) out.add(t); }
  document.querySelectorAll('[placeholder],[title]').forEach((el) => { if (!skip(el)) {
    if (el.placeholder) out.add(el.placeholder); if (el.title) out.add(el.title); } });
  return [...out];
}"""


async def run(chrome):
    found = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=chrome) if chrome else await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 1400, "height": 950}, locale="en-GB")
        pg = await ctx.new_page()
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))

        async def grab(where):
            await pg.wait_for_timeout(700)
            for t in await pg.evaluate(COLLECT):
                if GERMAN.search(t) and not IGNORE.match(t):
                    found.setdefault(t, where)

        async def dialog(where, selector):
            try:
                await pg.click(selector, timeout=2000)
                await grab(where)
                await pg.keyboard.press("Escape")
            except Exception as err:  # noqa: BLE001
                print(f"  (übersprungen: {where}: {err.__class__.__name__})")

        await pg.goto(U)
        await pg.evaluate("localStorage.setItem('pvm_lang','en')")
        await pg.goto(U)
        await grab("overview")
        await dialog("external server dialog", "#ext-add")
        await dialog("design picker", ".look-btn")
        await dialog("node menu", "[data-n='more']")
        for gt in ["summary", "hardware", "options", "snapshots", "backups", "console", "remote", "ha"]:
            await pg.goto(U + "#guest/qemu/101")
            await pg.wait_for_timeout(900)
            try:
                await pg.click(f"[data-gt='{gt}']", timeout=2000)
            except Exception:  # noqa: BLE001
                continue
            await grab("guest/" + gt)
        await pg.goto(U + "#guest/qemu/101")
        await pg.wait_for_timeout(900)
        await dialog("guest more", "#g-head [data-a='more']")
        await pg.goto(U + "#guest/qemu/100")
        await pg.wait_for_timeout(900)
        await dialog("HA protection", "#g-head [data-a='reboot']")
        for tab in ["create", "backups", "maint", "scripts", "storage", "tasks", "ha", "setup"]:
            await pg.goto(U + "#" + tab)
            await pg.wait_for_timeout(900)
            await grab(tab)
        await pg.goto(U + "#create")
        await pg.wait_for_timeout(900)
        for os_ in ["win11", "linux"]:
            try:
                await pg.click(f"#cr-os [data-p='{os_}']", timeout=2000)
                await grab("create/" + os_)
            except Exception:  # noqa: BLE001
                pass
        await pg.goto(U + "#backups")
        await pg.wait_for_timeout(900)
        await dialog("backup schedule", "#job-new")
        await pg.goto(U + "#setup")
        await pg.wait_for_timeout(900)
        try:
            await pg.click("#su-form button[value=test]")
            await grab("setup/tested")
        except Exception:  # noqa: BLE001
            pass
        await b.close()
    return found, errors


def main():
    chrome = None
    if "--chrome" in sys.argv:
        chrome = sys.argv[sys.argv.index("--chrome") + 1]
    srv = subprocess.Popen([sys.executable, os.path.join(HERE, "mock_server.py"), WEB, "en", str(PORT)])
    try:
        time.sleep(1)
        found, errors = asyncio.run(run(chrome))
    finally:
        srv.terminate()
    for t, where in sorted(found.items(), key=lambda x: x[1]):
        print(f"[{where}] {t}")
    for e in errors:
        print("JS-Fehler:", e)
    print(f"\n{len(found)} Texte sehen noch deutsch aus.")
    sys.exit(1 if found or errors else 0)


if __name__ == "__main__":
    main()
