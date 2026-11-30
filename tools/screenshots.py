"""Screenshots für README/Store aus dem Testserver erzeugen (docs/screenshots/).

    python3 tools/screenshots.py [de|en] [--chrome /usr/bin/google-chrome]
"""
import asyncio
import os
import subprocess
import sys
import time

from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(HERE, "..", "proxmox_manager", "rootfs", "opt", "pvm", "web")
OUT = os.path.join(HERE, "..", "docs", "screenshots")
PORT = 8097
U = f"http://127.0.0.1:{PORT}/"


async def run(lang, chrome):
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=chrome) if chrome else await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 1400, "height": 900}, color_scheme="dark", device_scale_factor=1.5)
        pg = await ctx.new_page()

        async def shot(name, full=True):
            await pg.wait_for_timeout(1200)
            await pg.screenshot(path=os.path.join(OUT, name + ".png"), full_page=full)

        await pg.goto(U)
        await pg.evaluate(f"localStorage.setItem('pvm_lang','{lang}')")
        await pg.goto(U)
        await shot("overview")
        await pg.goto(U + "#guest/qemu/101")
        await shot("vm")
        await pg.click("[data-gt='hardware']")
        await shot("hardware")
        await pg.goto(U + "#create")
        await pg.wait_for_timeout(900)
        await pg.click("#cr-os [data-p='win11']")
        await shot("create")
        await pg.goto(U + "#backups")
        await shot("backups")
        await pg.goto(U + "#maint")
        await shot("maintenance")
        await pg.goto(U + "#setup")
        await pg.wait_for_timeout(900)
        await pg.click("#su-form button[value=test]")
        await shot("setup")
        await pg.goto(U + "#guest/qemu/100")
        await pg.wait_for_timeout(1200)
        await pg.click("#g-head [data-a='reboot']")
        await shot("ha-protection", full=False)
        await pg.evaluate("window.pvmSetTheme('light')")
        await pg.goto(U + "#overview")
        await shot("overview-light")
        await pg.evaluate("window.pvmSetTheme('dark')")
        m = await b.new_context(viewport={"width": 400, "height": 860}, color_scheme="dark", device_scale_factor=2, is_mobile=True)
        mp = await m.new_page()
        await mp.goto(U)
        await mp.evaluate(f"localStorage.setItem('pvm_lang','{lang}')")
        await mp.goto(U)
        await mp.wait_for_timeout(1500)
        await mp.screenshot(path=os.path.join(OUT, "mobile.png"), full_page=False)
        await b.close()


def main():
    lang = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] in ("de", "en") else "en"
    chrome = sys.argv[sys.argv.index("--chrome") + 1] if "--chrome" in sys.argv else None
    srv = subprocess.Popen([sys.executable, os.path.join(HERE, "mock_server.py"), WEB, lang, str(PORT)])
    try:
        time.sleep(1)
        asyncio.run(run(lang, chrome))
    finally:
        srv.terminate()


if __name__ == "__main__":
    main()
