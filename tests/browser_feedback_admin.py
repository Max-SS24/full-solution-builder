"""Live admin Feedback tab check. Run lovable auth-session --json --self first."""
import asyncio
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(); c = await signed_in_context(b, viewport={"width":1280,"height":1800}); p = await c.new_page()
        errs=[]; p.on("pageerror", lambda e: errs.append(str(e))); p.on("console", lambda m: errs.append(m.text) if m.type=="error" else None)
        await p.goto("http://localhost:8080/admin")
        await p.wait_for_load_state("load"); tab = p.get_by_role("tab", name="Feedback")
        try:
            await expect(tab).to_be_visible(timeout=30000)
        except Exception:
            print(errs, await p.locator("body").aria_snapshot()); raise
        await tab.click()
        item = p.get_by_role("listitem").filter(has_text="Live test: feedback form works.")
        await expect(item).to_be_visible(timeout=15000)
        await p.get_by_label("Type", exact=True).filter(visible=True).select_option("listing")
        await expect(item).to_have_count(0)
        await p.get_by_label("Type", exact=True).filter(visible=True).select_option("problem")
        await expect(item).to_be_visible()
        await item.get_by_label("Status", exact=True).select_option("reviewing")
        await item.get_by_label("Admin note (private)").fill("Checked by test")
        await item.get_by_role("button", name="Save").click()
        await expect(p.get_by_text("Feedback updated")).to_be_visible()
        await p.locator("#fb-filter-status").select_option("reviewing")
        await expect(item).to_be_visible()
        await expect(item.get_by_text("Reviewing", exact=True).first).to_be_visible()
        assert not errs, errs
        print("ok")
asyncio.run(main())
