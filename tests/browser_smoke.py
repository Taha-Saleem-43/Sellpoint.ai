"""Exercise the built sample shop under its repository subdirectory."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from shutil import copytree

from playwright.sync_api import expect, sync_playwright


with TemporaryDirectory() as root:
    copytree("frontend/dist", Path(root) / "Sellpoint.ai")
    handler = partial(SimpleHTTPRequestHandler, directory=root)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch()
                page = browser.new_page(viewport={"width": 390, "height": 844})
                page.goto(f"http://127.0.0.1:{server.server_port}/Sellpoint.ai/")
                page.get_by_role("button", name="Explore sample shop").click()
                page.get_by_role("button", name="Orders", exact=True).click()
                page.get_by_label("Quantity").fill("2")
                page.get_by_role("button", name="Save order").click()
                expect(page.locator(".row").filter(has_text="6,900")).to_have_count(1)
                page.get_by_role("button", name="Overview").click()
                expect(page.locator(".stats")).to_contain_text("10,350")
                browser.close()
        finally:
            server.shutdown()
