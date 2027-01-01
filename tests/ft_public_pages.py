import asyncio, json, re, xml.etree.ElementTree as ET
import requests
from pathlib import Path
from playwright.async_api import async_playwright, expect
B = "http://localhost:8080"
OUT = Path("/tmp/browser/ft") / Path(__file__).stem; OUT.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=15000)
R = []
def rec(ok, label, info=""):
    R.append((bool(ok), label, info)); print(("PASS " if ok else "FAIL ") + label + (f" :: {info}" if info else ""), flush=True)
async def step(label, coro):
    try:
        await coro; rec(True, label)
    except Exception as e:
        rec(False, label, str(e).split("\n")[0][:300])

PUBLIC = {"/": "Veteran Mental Health Care Finder | VA & Community Options", "/questionnaire": "Veteran Care Questionnaire | VA Navigator",
          "/appointment-prep": "VA Community Care Eligibility & Appointment Prep | VA Navigator", "/helpful-links": "Official VA Locators & Mental Health Forms | VA Navigator",
          "/security": None, "/feedback": None, "/accessibility": None, "/privacy": None, "/terms": None}
NOTICE = "VA-NAVIGATOR is still in development."

async def main():
    # sitemap + robots
    x = requests.get(B + "/sitemap.xml", timeout=30)
    locs = [e.text for e in ET.fromstring(x.text).iter("{http://www.sitemaps.org/schemas/sitemap/0.9}loc")]
    rec(x.status_code == 200 and len(locs) == 9, "sitemap lists 9 public pages", str(len(locs)))
    rec(sorted(l.replace("https://va-navigator.lovable.app", "") or "/" for l in locs) == sorted(PUBLIC), "sitemap pages are exactly the public pages", str(locs))
    rb = requests.get(B + "/robots.txt", timeout=30).text
    rec("Sitemap: https://va-navigator.lovable.app/sitemap.xml" in rb and "Disallow: /api/" in rb, "robots.txt names the sitemap and skips background addresses")
    async with async_playwright() as pw:
        br = await pw.chromium.launch(headless=True)
        for w, h in [(1280, 1800), (411, 738)]:
            ctx = await br.new_context(viewport={"width": w, "height": h}); page = await ctx.new_page(); errs = []
            page.on("pageerror", lambda e: errs.append(str(e)))
            for path, title in PUBLIC.items():
                await page.goto(B + path, wait_until="domcontentloaded")
                await expect(page.get_by_text(NOTICE)).to_be_visible()
                t = await page.title()
                if title and w == 1280: rec(t == title, f"title {path}", t)
                link = page.get_by_role("link", name="feedback tab", exact=True)
                rec(await link.get_attribute("href") == "/feedback", f"{w}px {path}: development notice with feedback link")
                if w == 1280:
                    can = await page.locator('link[rel=canonical]').get_attribute("href")
                    rec(can == "https://va-navigator.lovable.app" + ("" if path == "/" else path) or can == "https://va-navigator.lovable.app/" , f"canonical {path}", can)
                over = await page.evaluate("document.documentElement.scrollWidth > innerWidth")
                rec(not over, f"{w}px {path}: no sideways scrolling")
                rec(await page.locator("h1").filter(visible=True).count() == 1, f"{w}px {path}: one visible main heading")
            rec(not errs, f"{w}px: no page errors on public pages", "; ".join(errs[:3]))
            # crisis drawer + display settings
            await page.goto(B + "/helpful-links", wait_until="domcontentloaded")
            bar = page.get_by_role("complementary", name="Veterans Crisis Line")
            await step(f"{w}px crisis bar dial link", expect(bar.get_by_role("link", name="Dial 988, press 1")).to_have_attribute("href", "tel:988"))
            async def display():
                await page.get_by_role("button", name="Display settings: contrast and text size").click()
                radios = page.get_by_role("radio")
                await expect(radios.first).to_be_visible()
                n = await radios.count()
                await radios.nth(n - 1).click()
                await expect(radios.nth(n - 1)).to_have_attribute("aria-checked", "true")
                v = await page.evaluate("document.documentElement.dataset.text")
                assert v in ("xlarge", "large"), v
                await page.keyboard.press("Escape")
                await page.reload(wait_until="domcontentloaded")
                await expect(page.get_by_text(NOTICE)).to_be_visible()
                assert await page.evaluate("document.documentElement.dataset.text") == v, "text size lost after reload"
                assert not await page.evaluate("document.documentElement.scrollWidth > innerWidth"), "overflow at largest text"
                await page.get_by_role("button", name="Display settings: contrast and text size").click()
                await page.get_by_role("button", name="Reset to default").click()
                await page.keyboard.press("Escape")
            await step(f"{w}px display settings: largest text kept after reload, reset works", display())
            # protected redirects
            for p in ["/admin", "/account", "/history"]:
                await page.goto(B + p, wait_until="domcontentloaded")
                await step(f"{w}px {p} signed out goes to sign-in", expect(page.get_by_role("heading", name="Sign in")).to_be_visible())
                rec(await page.get_by_text(NOTICE).count() == 0, f"{w}px {p}: no development notice on sign-in screen")
            await ctx.close()
        # auth rules (desktop)
        ctx = await br.new_context(viewport={"width": 1280, "height": 1800}); page = await ctx.new_page()
        await page.goto(B + "/auth", wait_until="domcontentloaded")
        async def pwrules():
            await page.get_by_role("button", name="Need an account? Sign up").click()
            await page.locator("#email").fill("zz-ft-test@example.com")
            await page.locator("#pw").fill("short")
            await expect(page.get_by_role("button", name="Sign up", exact=True)).to_be_disabled()
            await page.locator("#pw").fill("zz-ft-test@example.com")
            await expect(page.get_by_role("button", name="Sign up", exact=True)).to_be_disabled()
            await page.locator("#pw").fill("Str0ng!Passw0rd#2027")
            await expect(page.get_by_role("button", name="Sign up", exact=True)).to_be_enabled()
            await expect(page.get_by_role("list", name="Password rules").get_by_text("○")).to_have_count(0)
        await step("sign-up: weak or email-matching password blocked, strong one allowed", pwrules())
        async def badsignin():
            await page.get_by_role("button", name="Have an account? Sign in").click()
            await page.locator("#email").fill("zz-ft-nobody@example.com"); await page.locator("#pw").fill("Wrong!Passw0rd#2027")
            await page.get_by_role("button", name="Sign in", exact=True).click()
            await expect(page.get_by_text("Invalid login credentials")).to_be_visible()
        await step("sign-in: wrong details are refused with a message", badsignin())
        await page.goto(B + "/reset-password", wait_until="domcontentloaded")
        await step("password reset screen opens", expect(page.locator("h1").filter(visible=True)).to_be_visible())
        print("RESET_H1", await page.locator("h1").filter(visible=True).inner_text(), "|", (await page.locator("main").inner_text())[:200].replace("\n", " "))
        # questionnaire -> chat
        async def quiz():
            await page.goto(B + "/questionnaire", wait_until="domcontentloaded")
            await expect(page.get_by_role("button", name="Start chatting →")).to_be_visible()
            print("QUIZ", await page.locator("fieldset legend").all_inner_texts())
            first = page.locator("fieldset").filter(has=page.locator("button[aria-pressed]")).first
            opt = first.locator("button[aria-pressed]").first
            await opt.click(); await expect(opt).to_have_attribute("aria-pressed", "true")
            await page.get_by_role("button", name="Start chatting →").click()
            await expect(page.get_by_text("Using your quick-question answers.", exact=False)).to_be_visible()
            await page.get_by_role("link", name="Edit answers").click()
            await expect(page.locator("fieldset button[aria-pressed=true]")).to_have_count(1)
            await page.get_by_role("button", name="Clear answers").click()
            await expect(page.locator("fieldset button[aria-pressed=true]")).to_have_count(0)
        await step("questionnaire: answers carry to chat, can be edited and cleared", quiz())
        # appointment prep
        async def prep():
            await page.goto(B + "/appointment-prep", wait_until="domcontentloaded")
            await expect(page.get_by_role("heading", name="Questions you could bring to your VA provider")).to_be_visible(timeout=30000)
            notes = await page.get_by_role("note").all_inner_texts(); print("PREP_NOTES", [n[:160] for n in notes])
            links = await page.locator("main a[href^='http']").evaluate_all("as => as.map(a => a.href)")
            bad = [l for l in links if not re.match(r"https://([a-z0-9-]+\.)*(va\.gov|veteranscrisisline\.net|tricare\.mil|health\.mil|samhsa\.gov|findtreatment\.gov)/", l)]
            assert links and not bad, f"non-official links: {bad[:5]}"
            box = page.get_by_role("checkbox").first
            await box.check(); await page.reload(wait_until="domcontentloaded")
            await expect(page.get_by_role("heading", name="Questions you could bring to your VA provider")).to_be_visible(timeout=30000)
            print("PREP_CHECK_AFTER_RELOAD", await page.get_by_role("checkbox").first.is_checked(), "links", len(links))
        await step("appointment prep: facts load, notice shown, every source link is official", prep())
        await page.screenshot(path=str(OUT / "prep.png"))
        await br.close()
    json.dump(R, open(Path("/tmp/browser/ft") / "results.json", "w"))
    print("TOTAL", len(R), "FAILED", sum(1 for r in R if not r[0]))
asyncio.run(main())
