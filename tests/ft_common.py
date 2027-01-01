import asyncio, hashlib, json, os, re, requests
from pathlib import Path
from playwright.async_api import async_playwright, expect
B = "http://localhost:8080"
CARD = "article[data-care-option-key]"
BOT = "#chat div.whitespace-pre-line"
OFFER = "Would you like to see your results now?"
expect.set_options(timeout=15000)
R = []; guest_ids = []
def rec(ok, label, info=""):
    R.append((bool(ok), label, str(info)[:400])); print(("PASS " if ok else "FAIL ") + label + (f" :: {str(info)[:400]}" if info else ""), flush=True)
async def step(label, coro):
    try:
        await coro; rec(True, label); return True
    except Exception as e:
        rec(False, label, str(e).split("\n")[0]); return False
async def say(page, text, timeout=150000):
    box = page.locator("#msg-big")
    if not await box.is_visible(): await page.locator("#msg").click()
    await expect(box).to_be_visible()
    n = await page.locator(BOT).count()
    await box.fill(text); await box.press("Enter")
    await page.wait_for_function("([s,n]) => document.querySelectorAll(s).length > n", arg=[BOT, n], timeout=timeout)
    await expect(page.get_by_text("Thinking…", exact=True)).to_have_count(0, timeout=timeout)
    gid = await page.evaluate("localStorage.getItem('van_guest')")
    if gid and gid not in guest_ids: guest_ids.append(gid)
    return (await page.locator(BOT).last.inner_text()).strip()
async def close(page):
    if await page.locator("#msg-big").is_visible(): await page.keyboard.press("Escape")
async def reveal(page):
    await close(page)
    for _ in range(4):
        if await page.locator(CARD).count(): break
        btn = page.get_by_role("button", name="Show my results")
        if await btn.count(): await btn.first.click(); break
        r = await say(page, "Yes, show my results"); print("  BOT:", r[:140].replace("\n", " ")); await close(page)
    await expect(page.locator(CARD).first).to_be_visible(timeout=30000)
async def keys(page): return await page.locator(CARD).evaluate_all("es => es.map(e => e.dataset.careOptionKey)")
def cleanup():
    url = os.environ["SUPABASE_URL"].rstrip("/"); key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    for gid in guest_ids:
        for ip in ("", "127.0.0.1", "::1"):
            d = "g:" + hashlib.sha256(f"guest|{gid}|{ip}".encode()).hexdigest()
            requests.delete(f"{url}/rest/v1/guest_usage", params={"key": f"eq.{d}"}, headers={"apikey": key, "Authorization": f"Bearer {key}"}, timeout=30)
    print("guest usage cleaned", len(guest_ids))
def save(path):
    json.dump(R, open(path, "w")); print("TOTAL", len(R), "FAILED", sum(1 for r in R if not r[0]))
