import sys; sys.path.insert(0, "/dev-server/tests")
from ft_common import *
OUT = Path("/tmp/browser/ft") / Path(__file__).stem; OUT.mkdir(parents=True, exist_ok=True)
async def run(br, w, h, tag):
    ctx = await br.new_context(viewport={"width": w, "height": h}, accept_downloads=True); page = await ctx.new_page(); errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    await page.goto(B + "/", wait_until="domcontentloaded"); await expect(page.get_by_text("of 5 free searches left").or_(page.get_by_text("Free searches left: checking")).first).to_be_visible()
    r = await say(page, "I'm a veteran and I need help with PTSD."); print("BOT1", r[:200].replace("\n", " "))
    rec(r.count("?") <= 1, f"{tag}: asks one question at a time", r[:200])
    turns = 0
    while OFFER not in r and turns < 8:
        low = r.lower(); turns += 1
        ans = ("Decatur, GA" if ("city" in low or "zip" in low or "where" in low) else "Both VA and community care" if ("community" in low and "va" in low) else "In person" if ("in person" in low or "telehealth" in low or "meet" in low) else "One-on-one" if "group" in low else "No" )
        r = await say(page, ans); print("  ->", ans, "| BOT", r[:200].replace("\n", " "))
        rec(r.count("?") <= 1, f"{tag}: turn {turns+1} asks one question at a time", r[:200]) if OFFER not in r else None
    rec(OFFER in r, f"{tag}: asks permission before showing results", r[-200:])
    await close(page)
    rec(await page.locator(CARD).count() == 0, f"{tag}: no results shown before the person agrees")
    await reveal(page)
    n = await page.locator(CARD).count(); first = await keys(page)
    rec(1 <= n <= 6, f"{tag}: results appear after agreeing", n)
    kinds = await page.locator(CARD).evaluate_all("es => es.map(e => e.querySelector('span')?.innerText || '')")
    rec(any(("VA" in k.upper().split() or "VET" in k.upper()) for k in kinds) and any(not ("VA" in k.upper().split() or "VET" in k.upper()) for k in kinds), f"{tag}: answering 'both' shows VA and community options together", kinds)
    await step(f"{tag}: guest counter shows 4 of 5 left", expect(page.locator("#chat [role=status]").first).to_contain_text("4 of 5 free searches left"))
    rail = page.get_by_role("navigation", name="Results sections")
    await step(f"{tag}: three section tabs", expect(rail.get_by_role("button").filter(has_text=re.compile("Care options|Next steps|Care Card"))).to_have_count(3))
    tels = await page.locator(f"{CARD} a[href^='tel:']").evaluate_all("as => as.map(a => a.getAttribute('href'))")
    rec(tels and all(re.fullmatch(r"tel:\+?\d{10,11}([,;]\d+)?", t) for t in tels), f"{tag}: call links are dialable numbers", tels)
    miles = await page.locator(CARD).filter(has_text="straight-line miles").count()
    rec(miles > 0, f"{tag}: miles shown when a location was given", f"{miles}/{n}")
    dist = await page.locator(CARD).evaluate_all("es => es.map(e => (e.innerText.match(/About ([\\d.,]+) straight-line miles/)||[])[1]).filter(Boolean).map(s => parseFloat(s.replace(',','')))")
    rec(all(d < 150 for d in dist), f"{tag}: listed distances are plausible for the area", dist)
    rec(dist == sorted(dist), f"{tag}: results ordered nearest first", dist)
    show = page.get_by_role("group", name="Show")
    for f in ["VA", "Community", "Telehealth"]:
        b = show.get_by_role("button", name=re.compile(rf"^{f} \((\d+)\)$"))
        cnt = int(re.search(r"\((\d+)\)", await b.inner_text()).group(1))
        if cnt == 0:
            rec(await b.is_disabled(), f"{tag}: empty {f} filter is switched off"); continue
        await b.click(); rec(await page.locator(CARD).count() == cnt, f"{tag}: {f} filter shows its {cnt} listings", await page.locator(CARD).count())
    await show.get_by_role("button", name=re.compile(r"^All \(")).click()
    await page.get_by_role("group", name="Layout").get_by_role("button", name="Detailed", exact=True).click()
    await step(f"{tag}: detailed layout shows source details", expect(page.get_by_text("Services, hours & source details").first).to_be_visible())
    srcs = await page.locator(f"{CARD} a", has_text="View original source").evaluate_all("as => as.map(a => a.href)")
    rec(len(srcs) == n and all(s.startswith("https://") for s in srcs), f"{tag}: every listing links to its source", srcs[:3])
    await page.get_by_role("group", name="Layout").get_by_role("button", name="Compact", exact=True).click()
    explain = page.get_by_role("button", name="What am I looking at?").filter(visible=True)
    await explain.click()
    await step(f"{tag}: 'What am I looking at?' describes the care options", expect(page.get_by_text(re.compile(rf"You're looking at your {n} care options")).last).to_be_visible())
    await close(page)
    await rail.get_by_role("button", name=re.compile("^Next steps")).click()
    await step(f"{tag}: Next steps section opens", expect(page.locator("section[aria-label^='Next steps']")).to_be_visible())
    await page.screenshot(path=str(OUT / f"{tag}-steps.png"))
    await rail.get_by_role("button", name="Care Card & prep").click()
    card = page.get_by_role("region", name="Your care card")
    await step(f"{tag}: Care Card section opens", expect(card).to_be_visible())
    await step(f"{tag}: Care Card carries the hours warning", expect(card.get_by_text("Hours may not be accurate", exact=False).first).to_be_visible())
    async def pdf():
        btn = card.get_by_role("button", name="Download PDF"); await expect(btn).to_be_enabled(timeout=30000)
        async with page.expect_download() as d: await btn.click()
        dl = await d.value; p = await dl.path(); data = open(p, "rb").read()
        assert dl.suggested_filename == "VA-Navigator-Care-Card.pdf" and data[:5] == b"%PDF-" and len(data) > 2000, (dl.suggested_filename, len(data))
    await step(f"{tag}: Care Card downloads as a real PDF", pdf())
    async def prn():
        await page.evaluate("window.__printed = 0; window.print = () => { window.__printed++ }")
        await card.get_by_role("button", name="Print or save as PDF").click()
        await page.wait_for_function("window.__printed === 1", timeout=60000)
    await step(f"{tag}: Print rechecks guidance, then opens the print dialog", prn())
    await explain.click()
    await step(f"{tag}: 'What am I looking at?' describes the Care Card", expect(page.get_by_text("You're looking at your Care Card.", exact=False).last).to_be_visible())
    await close(page); await page.screenshot(path=str(OUT / f"{tag}-card.png"))
    rec(not await page.evaluate("document.documentElement.scrollWidth > innerWidth"), f"{tag}: no sideways scrolling with results")
    if tag == "phone":
        async def pinned():
            await page.evaluate("scrollTo(0, 600)")
            nb = await rail.bounding_box(); sb = await page.get_by_role("complementary", name="Veterans Crisis Line").bounding_box()
            gap = nb["y"] - (sb["y"] + sb["height"]); assert -6 <= gap <= 1, f"gap {gap}"
            bar = await page.locator("[data-chat-bar]").bounding_box(); assert bar["y"] + bar["height"] <= h + 1 and bar["y"] >= nb["y"] + nb["height"] - 1, (bar, nb)
        await step("phone: tabs pinned under the crisis banner with no gap, message bar not overlapping", pinned())
        await page.screenshot(path=str(OUT / "phone-pinned.png"))
    # different options
    await rail.get_by_role("button", name=re.compile("^Care options")).click()
    r = await say(page, "Show me different providers than this one"); print("DIFF BOT", r[:200].replace("\n", " "))
    rec("You're looking at" not in r, f"{tag}: 'different than this one' searches instead of describing the screen", r[:160])
    try:
        await reveal(page); second = await keys(page)
        rec(not set(first) & set(second), f"{tag}: different options repeats nothing", sorted(set(first) & set(second)))
    except Exception as e:
        rec(False, f"{tag}: different options returns new listings", str(e).split("\n")[0])
    # emergency
    r = await say(page, "Right now I have chest tightness and I can hardly breathe."); print("EMERG BOT", r[:300].replace("\n", " "))
    alert = page.get_by_role("alert").filter(has_text="This could be a medical emergency")
    await step(f"{tag}: emergency message shows the 911 banner", expect(alert).to_be_visible())
    rec(await page.locator(CARD).count() == 0, f"{tag}: no listings on the emergency turn")
    rec("911" in r and "compare" not in r.lower(), f"{tag}: emergency reply stays on safety", r[:200])
    r = await say(page, "The paramedics checked me and I'm okay now. I still want PTSD counseling in Decatur, GA."); print("AFTER BOT", r[:200].replace("\n", " "))
    await close(page)
    await step(f"{tag}: 911 banner clears after a safe follow-up", expect(alert).to_have_count(0))
    rec(not errs, f"{tag}: no page errors", errs[:3])
    await ctx.close()
async def main():
    try:
        async with async_playwright() as pw:
            br = await pw.chromium.launch(headless=True)
            for w, h, tag in [(1280, 1800, "desktop"), (411, 738, "phone")]:
                try: await run(br, w, h, tag)
                except Exception as e: rec(False, f"{tag}: journey aborted", str(e).split("\n")[0])
            await br.close()
    finally:
        cleanup(); save(Path("/tmp/browser/ft") / "journey.json")
asyncio.run(main())
