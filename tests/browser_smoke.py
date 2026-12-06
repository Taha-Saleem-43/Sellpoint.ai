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
                order = page.locator(".row").filter(has_text="6,900")
                order.get_by_label("Payment").select_option("Paid")
                order.get_by_text("Items and history").click()
                expect(order).to_contain_text("New · Paid")
                page.get_by_role("button", name="Products", exact=True).click()
                page.locator("summary").filter(has_text="Embroidered").click()
                page.get_by_label("Product name", exact=True).fill("Updated kurta")
                page.get_by_label("Archive product").check()
                page.get_by_role("button", name="Save changes").click()
                expect(page.locator("summary")).to_contain_text("Updated kurta · PKR 3,450 · Archived")
                page.get_by_role("button", name="Orders", exact=True).click()
                expect(page.get_by_role("button", name="Save order")).to_be_disabled()
                page.get_by_role("button", name="Overview").click()
                expect(page.locator(".stats")).to_contain_text("10,350")
                browser.close()
        finally:
            server.shutdown()
