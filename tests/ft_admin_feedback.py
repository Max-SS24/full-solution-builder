import sys, os, secrets, json, re, asyncio, requests, datetime
sys.path.insert(0, "/dev-server/tests")
from ft_common import B, R, rec, step, save, expect, async_playwright, Path
from lovable_playwright_defaults import signed_in_context
URL = os.environ["SUPABASE_URL"].rstrip("/"); SVC = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
H = {"apikey": SVC, "Authorization": f"Bearer {SVC}"}
TOKEN = "FT-" + secrets.token_hex(4)
OUT = Path("/tmp/browser/ft") / Path(__file__).stem; OUT.mkdir(parents=True, exist_ok=True)
def msg(s): return f"TEST {TOKEN} {s}: automated functionality test, please ignore."
async def send(page, kind, text, expect_ok=True):
    await page.get_by_role("radio", name=kind, exact=True).check()
    await page.locator("#fb-message").fill(text)
    await page.get_by_role("button", name=re.compile("^Send (question|feedback)$")).click()
    if expect_ok:
        await expect(page.get_by_text(re.compile(r"Thank you — your (question|feedback) was sent\."))).to_be_visible(timeout=30000)
        await page.get_by_role("button", name="Send another message").click()
async def feedback(br):
    ctx = await br.new_context(viewport={"width": 411, "height": 738}); page = await ctx.new_page()
    await page.goto(B + "/feedback", wait_until="domcontentloaded"); await expect(page.get_by_text("Limit: 3 questions per hour and 6 per day.")).to_be_visible()
    rec(await page.get_by_text(re.compile("You can send \\d more")).count() == 0, "contact form: signed-out visitors see no remaining count before sending")
    rec(not await page.evaluate("document.documentElement.scrollWidth > innerWidth"), "contact form: fits a phone screen")
    await page.get_by_role("button", name="Send question").click()
    await step("contact form: an empty message is not sent", expect(page.get_by_role("alert").filter(visible=True).first).to_be_visible())
    for kind, label in [("Report a problem", "problem report"), ("General question", "general question"), ("Care question", "care question"), ("General question", "third question")]:
        await step(f"contact form: {label} is sent and confirmed", send(page, kind, msg(label)))
    await send(page, "General question", msg("fourth question"), expect_ok=False)
    al = page.get_by_role("alert").filter(has_text="limit")
    ok = await step("contact limit: a fourth question within the hour is refused", expect(al).to_be_visible(timeout=30000))
    if ok:
        t = await al.inner_text(); print("LIMIT MSG", t)
        m = re.search(r":(\d\d)", t); rec("You can send another after" in t and m and m.group(1) in ("00", "15", "30", "45"), "contact limit: retry time shown, rounded to a quarter hour for signed-out visitors", t)
    rows = requests.get(f"{URL}/rest/v1/feedback?message=like.*{TOKEN}*&select=id,kind,user_id,status", headers=H, timeout=30).json()
    rec(len(rows) == 4 and sorted(r["kind"] for r in rows) == ["care", "problem", "question", "question"], "contact form: exactly the four accepted messages were stored", [r["kind"] for r in rows])
    await ctx.close()
async def admin(br):
    ctx = await signed_in_context(br, viewport={"width": 1280, "height": 1800}, accept_downloads=True); page = await ctx.new_page(); errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    await page.goto(B + "/admin", wait_until="domcontentloaded")
    tabs = page.get_by_role("tab")
    await step("Admin opens for the admin account with all eight tabs", expect(tabs).to_have_count(8, timeout=30000))
    async def tab(name): await page.get_by_role("tab", name=re.compile(f"^{name}")).click()
    # analytics
    await tab("Analytics"); await step("Analytics tab loads", expect(page.get_by_role("heading", name="Current snapshot")).to_be_visible(timeout=30000))
    card = page.locator("div").filter(has_text=re.compile(r"^\d[\d,]*Care options on file$")).last
    a_total = int(re.sub(r"\D", "", (await card.inner_text()).split("Care")[0]))
    async def csv(btn, need):
        async with page.expect_download() as dl: await btn.click()
        data = open(await (await dl.value).path(), encoding="utf-8").read(); assert len(data) > 50 and need in data, data[:200]; return data
    await step("Analytics: summary CSV downloads with the displayed totals", csv(page.get_by_role("button", name="Export summary & rankings CSV"), str(a_total)))
    # care options
    await tab("Care options")
    line = page.get_by_text(re.compile(r"Showing \d+ of \d+ options on file"))
    await step("Care options tab loads", expect(line).to_be_visible(timeout=60000))
    t = await line.inner_text(); print("OPTIONS", t); o_total = int(re.search(r"of (\d+) options", t).group(1))
    hdr = requests.get(f"{URL}/rest/v1/care_options?select=id", headers={**H, "Prefer": "count=exact", "Range": "0-0"}, timeout=30).headers.get("content-range", "/0")
    db_total = int(hdr.split("/")[1])
    rec(a_total == o_total == db_total, "listing counts agree between Analytics, Care options and the database", f"analytics={a_total} options={o_total} database={db_total}")
    # weekly
    await tab("Weekly checks"); await step("Weekly checks tab loads", expect(page.get_by_role("heading", name="Weekly community care checks")).to_be_visible(timeout=30000))
    sel = page.get_by_role("combobox", name="Show weekly check results"); await expect(sel).to_be_visible(timeout=60000)
    shown = page.get_by_role("heading", name=re.compile(r"^Check results · \d+ shown"))
    async def n(): return int(re.search(r"(\d+) shown", await shown.inner_text()).group(1))
    counts = {}
    for v in ["all", "issues", "unavailable", "unexpected_redirect", "unconfirmed", "care"]:
        await sel.select_option(v); counts[v] = await n()
        body = page.locator("table").last.locator("tbody tr"); rc = await body.count()
        if counts[v] and rc != counts[v]: rec(False, f"Weekly checks: '{v}' filter row count matches its heading", f"{rc} vs {counts[v]}")
    print("WEEKLY COUNTS", counts)
    rec(counts["all"] >= max(counts.values()) and counts["unavailable"] + counts["unexpected_redirect"] + counts["unconfirmed"] >= 0, "Weekly checks: filters narrow the list consistently", counts)
    await sel.select_option("unavailable")
    if counts["unavailable"]:
        labels = await page.locator("table").last.locator("tbody tr td:nth-child(2) p.font-semibold").all_inner_texts()
        rec(set(labels) == {"Page unavailable"}, "Weekly checks: 'Unavailable pages' shows only unavailable pages", set(labels))
    await step("Weekly checks: CSV export downloads", csv(page.get_by_role("button", name="Download this CSV"), "eek"))
    await sel.select_option("all")
    mv = page.get_by_role("button", name=re.compile("^Mark as manually validated:"))
    if await mv.count():
        row = page.get_by_role("row").filter(has=mv).first
        provider = await row.locator("td").first.locator("p").first.inner_text()
        row = page.get_by_role("row").filter(has=page.get_by_text(provider, exact=True)).last
        async def manual():
            page.once("dialog", lambda d: asyncio.ensure_future(d.accept(f"{TOKEN} functionality test validation")))
            await row.get_by_role("button", name=re.compile("^Mark as manually validated:")).click()
            await expect(row.get_by_role("button", name=re.compile("^Undo manual validation for"))).to_be_visible(timeout=30000)
            await row.locator("summary").click(); await expect(row.get_by_text(f"{TOKEN} functionality test validation", exact=True)).to_be_visible()
            page.once("dialog", lambda d: asyncio.ensure_future(d.accept(f"{TOKEN} functionality test reversal")))
            await row.get_by_role("button", name=re.compile("^Undo manual validation for")).click()
            await expect(row.get_by_text(f"{TOKEN} functionality test reversal", exact=True)).to_be_visible(timeout=30000)
            await expect(row.get_by_role("button", name=re.compile("^Mark as manually validated:"))).to_be_visible()
        await step("Weekly checks: manual validation with a note, reversal, and both kept in history", manual())
    else: rec(True, "Weekly checks: no failed result available to validate this week (skipped)")
    # other tabs
    for name, probe in [("Sources", page.get_by_role("heading", name="Add a source")), ("Admins", page.get_by_role("heading", name="Admins", exact=True)), ("AI service", page.get_by_role("heading", name="AI service")), ("Audit log", page.get_by_role("heading", name="Audit log"))]:
        await tab(name); await step(f"{name} tab loads", expect(probe).to_be_visible(timeout=30000))
    await expect(page.locator("main")).to_be_visible()
    audit = await page.locator("main").inner_text()
    rec(not re.search(r"[\w.+-]+@[\w-]+\.[a-z]{2,}", audit), "Audit log shows account numbers only, no email addresses")
    # feedback
    await tab("Feedback")
    item = page.get_by_role("listitem").filter(has_text=f"TEST {TOKEN} problem report")
    await step("Feedback tab shows the new submission", expect(item).to_be_visible(timeout=30000))
    await step("Feedback tab shows the submitted questions", expect(page.get_by_role("listitem").filter(has_text=f"TEST {TOKEN}")).to_have_count(4))
    async def fb():
        t = page.get_by_label("Type", exact=True).filter(visible=True)
        await t.select_option("listing"); await expect(item).to_have_count(0)
        await t.select_option("problem"); await expect(item).to_be_visible()
        await item.get_by_label("Status", exact=True).select_option("resolved")
        await item.get_by_label("Admin note (private)").fill(f"{TOKEN} test note")
        await item.get_by_role("button", name="Save").click(); await expect(page.get_by_text("Feedback updated")).to_be_visible()
        await page.reload(wait_until="domcontentloaded"); await tab("Feedback")
        await expect(item.get_by_label("Admin note (private)")).to_have_value(f"{TOKEN} test note", timeout=30000)
    await step("Feedback tab: type filter works; status and private note save and survive a reload", fb())
    rec(not errs, "Admin: no page errors", errs[:3])
    await page.set_viewport_size({"width": 411, "height": 738}); await page.goto(B + "/admin", wait_until="domcontentloaded"); await expect(tabs).to_have_count(8, timeout=30000)
    rec(not await page.evaluate("document.documentElement.scrollWidth > innerWidth"), "Admin fits a phone screen without sideways page scrolling")
    await ctx.close()
async def main():
    try:
        async with async_playwright() as pw:
            br = await pw.chromium.launch(headless=True)
            for f in (feedback, admin):
                try: await f(br)
                except Exception as e: rec(False, f"{f.__name__}: aborted", str(e).split("\n")[0])
            await br.close()
    finally:
        r = requests.delete(f"{URL}/rest/v1/feedback?message=like.*{TOKEN}*", headers={**H, "Prefer": "return=representation"}, timeout=30)
        print("test feedback removed:", len(r.json()) if r.ok else r.text[:200]); save(Path("/tmp/browser/ft") / "admin.json")
asyncio.run(main())
