import sys, re, asyncio, datetime
sys.path.insert(0, "/dev-server/tests")
from ft_common import B, CARD, OFFER, R, rec, step, say, close, reveal, keys, save, expect, async_playwright, Path
from lovable_playwright_defaults import signed_in_context
async def chat(br, w, h, tag):
    ctx = await signed_in_context(br, viewport={"width": w, "height": h}); page = await ctx.new_page(); errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    await page.goto(B + "/", wait_until="domcontentloaded")
    box = page.get_by_label("Private search", exact=False); await expect(box).to_be_visible(); await box.check()
    r = await say(page, "I need one-on-one, in-person PTSD counseling with a community provider in Atlanta, GA. My wife says I've been distant. I'm self-pay."); print("BOT", r[:240].replace("\n", " "))
    t = 0
    while OFFER not in r and t < 3 and not await page.locator(CARD).count(): t += 1; r = await say(page, "No other preferences, please show what you have.")
    await reveal(page); first = await keys(page)
    labels = await page.locator(CARD).evaluate_all("es => es.map(e => (e.innerText.match(/(Matches your need|Not listed for)[^\\n]*/)||[''])[0])")
    rec(first and all("PTSD" in l for l in labels if l), f"{tag} signed-in: need stays PTSD despite mentioning a spouse", labels)
    await page.locator(CARD).first.click(position={"x": 20, "y": 12})
    name = await page.locator(CARD).first.locator("h3").inner_text()
    r = await say(page, "Do I need a referral to go to this one?"); print("REFERRAL", r[:500].replace("\n", " "))
    rec(name.split(",")[0][:12] in r or "referral" in r.lower(), f"{tag} signed-in: question about the selected clinic is answered in context", r[:200])
    await close(page)
    rec(await page.locator(CARD).count() == len(first), f"{tag} signed-in: asking a question keeps the results on screen", await page.locator(CARD).count())
    r = await say(page, "Show me different options."); print("DIFF", r[:160].replace("\n", " "))
    try:
        await reveal(page); second = await keys(page); rec(second and not set(first) & set(second), f"{tag} signed-in: different options repeats nothing", sorted(set(first) & set(second)))
        r = await say(page, "Other options, not this one"); await reveal(page); third = await keys(page)
        rec(third and not (set(first) | set(second)) & set(third), f"{tag} signed-in: a second request still repeats nothing", sorted((set(first) | set(second)) & set(third)))
    except Exception as e: rec(False, f"{tag} signed-in: different options returns new listings", str(e).split("\n")[0])
    r = await say(page, "Right now I have chest tightness and I can hardly breathe."); print("EMERG", r[:200].replace("\n", " "))
    alert = page.get_by_role("alert").filter(has_text="This could be a medical emergency")
    await step(f"{tag} signed-in: emergency message shows the 911 banner", expect(alert).to_be_visible())
    rec(await page.locator(CARD).count() == 0 and "911" in r, f"{tag} signed-in: emergency reply is 911 guidance with no listings", r[:160])
    r = await say(page, "The ER checked me and my heart is fine. Can we continue finding PTSD counseling in Atlanta?"); await close(page)
    await step(f"{tag} signed-in: 911 banner clears after a safe follow-up", expect(alert).to_have_count(0))
    rec("911" not in r[:200], f"{tag} signed-in: search resumes after the emergency turn", r[:200])
    rec(not await page.evaluate("document.documentElement.scrollWidth > innerWidth"), f"{tag} signed-in: no sideways scrolling")
    rec(not errs, f"{tag} signed-in: no page errors", errs[:3])
    await box.uncheck(); await ctx.close()
async def admin_bits(br):
    ctx = await signed_in_context(br, viewport={"width": 1280, "height": 1800}); page = await ctx.new_page()
    await page.goto(B + "/admin", wait_until="domcontentloaded"); await expect(page.get_by_role("tab")).to_have_count(8, timeout=30000)
    await page.get_by_role("tab", name="Analytics").click(); await expect(page.get_by_role("heading", name="Current snapshot")).to_be_visible(timeout=30000)
    await page.get_by_role("button", name="Last 7 days", exact=True).click()
    today = datetime.datetime.now(datetime.timezone.utc).date(); frm = today - datetime.timedelta(days=6)
    await step("Analytics: 'Last 7 days' shows an inclusive 7-day range", expect(page.get_by_role("heading", name=f"Selected period · {frm} to {today}")).to_be_visible(timeout=30000))
    rec(f"from={frm}" in page.url and f"to={today}" in page.url, "Analytics: chosen dates are held in the page address", page.url[-50:])
    await page.reload(wait_until="domcontentloaded")
    await step("Analytics: chosen dates survive a reload", expect(page.get_by_role("heading", name=f"Selected period · {frm} to {today}")).to_be_visible(timeout=30000))
    await page.get_by_role("tab", name="Weekly checks").click()
    sel = page.get_by_role("combobox", name="Show weekly check results"); await expect(sel).to_be_visible(timeout=60000); await sel.select_option("issues")
    rb = page.get_by_role("button", name=re.compile("^Deep recheck "))
    if await rb.count():
        who = (await rb.first.get_attribute("aria-label")).replace("Deep recheck ", "")
        note = page.locator("section p[role=status]").filter(visible=True).first
        await rb.first.click()
        await expect(note).not_to_have_text(re.compile(r"^(Running a deep recheck…)?$"), timeout=180000)
        t = await note.inner_text(); print("RECHECK", who, "=>", t)
        rec(bool(t.strip()), "Weekly checks: a single-listing recheck finishes and reports its outcome", t[:200])
    else: rec(True, "Weekly checks: nothing left to recheck this week (skipped)")
    await ctx.close()
async def main():
    try:
        async with async_playwright() as pw:
            br = await pw.chromium.launch(headless=True)
            for f in (lambda: chat(br, 1280, 1800, "desktop"), lambda: chat(br, 411, 738, "phone"), lambda: admin_bits(br)):
                try: await f()
                except Exception as e: rec(False, "signed-in run aborted", str(e).split("\n")[0])
            await br.close()
    finally: save(Path("/tmp/browser/ft") / "signed.json")
asyncio.run(main())
