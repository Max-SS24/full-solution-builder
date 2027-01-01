import sys; sys.path.insert(0, "/dev-server/tests")
from ft_common import *
OUT = Path("/tmp/browser/ft") / Path(__file__).stem; OUT.mkdir(parents=True, exist_ok=True)
async def fresh(br, w=1280, h=1800):
    ctx = await br.new_context(viewport={"width": w, "height": h}); page = await ctx.new_page()
    await page.goto(B + "/", wait_until="domcontentloaded"); await expect(page.locator("#chat [role=status]").first).to_contain_text("ree searches")
    return ctx, page
START = "I need PTSD help near Decatur, GA, VA care, one-on-one, in person. I have applied and I am registered."
async def facility(br):
    ctx, page = await fresh(br)
    r = await say(page, START); print("FAC1", r[:500].replace("\n", " | "))
    nums = re.findall(r"^\s*(\d)[.)]", r, re.M)
    rec(len(nums) == 6, "registered facility: six nearby VA locations offered from the person's location", nums)
    r = await say(page, "2"); print("FAC2", r[:300].replace("\n", " | "))
    rec(OFFER in r, "registered facility: picking a number is accepted and results are offered", r[:200])
    await reveal(page)
    await page.get_by_role("navigation", name="Results sections").get_by_role("button", name=re.compile("^Next steps")).click()
    fac = page.get_by_role("region", name="Your VA facility", exact=True)
    ok = await step("registered facility: chosen facility shown under Next steps", expect(fac).to_be_visible())
    if ok:
        print("FACCARD", (await fac.inner_text())[:300].replace("\n", " | "))
        href = await fac.get_by_role("link", name=re.compile("Official VA.gov page")).get_attribute("href")
        rec(href.startswith("https://www.va.gov/"), "registered facility: links to its official VA.gov page", href)
        tel = await fac.locator("a[href^='tel:']").first.get_attribute("href"); rec(bool(re.fullmatch(r"tel:\+?\d{10,11}([,;]\d+)?", tel)), "registered facility: phone is dialable", tel)
        await step("VA step-by-step guide shown for VA care", expect(page.get_by_role("region", name="VA care step-by-step guide")).to_be_visible())
    await ctx.close()
    ctx, page = await fresh(br)
    await say(page, START); r = await say(page, "none of these"); print("NONE", r[:300].replace("\n", " | "))
    rec("name of your VA facility" in r or "ZIP" in r, "registered facility: 'none of these' asks for the name or a ZIP", r[:200])
    r = await say(page, "30303"); print("ZIP", r[:400].replace("\n", " | "))
    rec(len(re.findall(r"^\s*(\d)[.)]", r, re.M)) >= 1 and OFFER not in r, "registered facility: a ZIP brings a new numbered list", r[:200])
    r = await say(page, "1"); rec(OFFER in r, "registered facility: choosing from the ZIP list is accepted", r[:200])
    await ctx.close()
    ctx, page = await fresh(br)
    r = await say(page, "I want VA care for depression, one-on-one, by video. I have applied and I'm registered at the VA."); print("NOLOC", r[:300].replace("\n", " | "))
    r2 = r
    if "ZIP" not in r and "city" not in r.lower(): r2 = await say(page, "I don't have a preference"); print("NOLOC2", r2[:300])
    rec("VA facility answer" not in r, "'registered at the VA' is not saved as a facility name", r[-120:])
    rec("ZIP" in r or "ZIP" in r2, "registered facility with no location: asks for a ZIP code", (r + " || " + r2)[:300])
    await ctx.close()
async def limit(br):
    ctx, page = await fresh(br); replies = []
    cities = ["Atlanta, GA", "Denver, CO", "Austin, TX", "Seattle, WA", "Boston, MA", "Miami, FL"]
    for i, c in enumerate(cities):
        r = await say(page, f"New search: I need anxiety counseling in {c}, community care, one-on-one, in person."); 
        if OFFER in r: r = r + " ## " + await say(page, "yes")
        await close(page)
        counter = (await page.locator("#chat [role=status]").first.inner_text()).replace("\n", " | ")
        main = await page.locator("#chat").inner_text()
        print(f"LIMIT {i+1}:", counter, "||", r[-330:].replace("\n", " "))
        replies.append((r, counter, main))
    rec("4 of 5" in replies[0][1], "guest limit: first result set leaves 4 of 5", replies[0][1])
    rec("1 of 5" in replies[3][1] and "1 free search left" in replies[3][2], "guest limit: warning on the fourth result set", replies[3][1])
    rec("0 of 5" in replies[4][1] and "reset" in replies[4][1], "guest limit: fifth set leaves 0 with a reset time", replies[4][1])
    rec("used your 5 free searches" in replies[5][0] and "988" in replies[5][0], "guest limit: sixth search is refused with sign-in and crisis info", replies[5][0][-300:])
    await page.screenshot(path=str(OUT / "limit.png"))
    await ctx.close()
async def territory(br):
    for place, label in [("Pago Pago, American Samoa", "American Samoa"), ("Saipan, Northern Mariana Islands", "the Northern Mariana Islands"), ("Hagatna, Guam", "Guam")]:
        ctx, page = await fresh(br)
        r = await say(page, f"I live in {place}. I need substance use counseling from a community provider, one-on-one, in person.")
        if OFFER in r: r = await say(page, "yes")
        await close(page)
        n = await page.locator(CARD).count(); heads = await page.get_by_role("heading", name=re.compile("^Next steps for")).all_inner_texts()
        rec(n > 0 or heads, f"territory {label}: shows listings or the official fallback contacts", f"listings={n} heads={heads}")
        dist = await page.locator(CARD).evaluate_all("es => es.map(e => (e.innerText.match(/About ([\\d.,]+) straight-line miles/)||[])[1]).filter(Boolean).map(s => parseFloat(s.replace(',','')))")
        rec(all(d < 300 for d in dist), f"territory {label}: listed distances are plausible", dist)
        await ctx.close()
async def compact(br):
    ctx, page = await fresh(br, 411, 260)
    await page.locator("#msg").click(); await expect(page.locator("#msg-big")).to_be_visible()
    rec(await page.evaluate("document.documentElement.hasAttribute('data-compact')"), "short phone screen: compact layout switches on")
    for name in ["Send →", "Close"]:
        await step(f"short phone screen: {name} button fits on screen", expect(page.get_by_role("dialog").get_by_role("button", name=name, exact=True)).to_be_in_viewport(ratio=1))
    await step("short phone screen: 988 link fits on screen", expect(page.get_by_role("link", name="In crisis? Dial 988, press 1")).to_be_in_viewport(ratio=1))
    await step("short phone screen: message box fits on screen", expect(page.locator("#msg-big")).to_be_in_viewport(ratio=1))
    await page.screenshot(path=str(OUT / "compact.png")); await ctx.close()
async def main():
    try:
        async with async_playwright() as pw:
            br = await pw.chromium.launch(headless=True)
            for f in (facility, limit, territory, compact):
                try: await f(br)
                except Exception as e: rec(False, f"{f.__name__}: aborted", str(e).split("\n")[0])
            await br.close()
    finally:
        cleanup(); save(Path("/tmp/browser/ft") / "more.json")
asyncio.run(main())
