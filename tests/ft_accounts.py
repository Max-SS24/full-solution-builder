import sys, os, secrets, json, re, asyncio, requests
sys.path.insert(0, "/dev-server/tests")
from ft_common import B, CARD, OFFER, R, rec, step, say, close, reveal, save, expect, async_playwright, Path
URL = os.environ["SUPABASE_URL"].rstrip("/"); ANON = os.environ["SUPABASE_PUBLISHABLE_KEY"]; SVC = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
H = {"apikey": SVC, "Authorization": f"Bearer {SVC}", "Content-Type": "application/json"}
OUT = Path("/tmp/browser/ft") / Path(__file__).stem; OUT.mkdir(parents=True, exist_ok=True)
made = []
def mk():
    email = f"zz-ft-test-{secrets.token_hex(4)}@example.com"; pw = secrets.token_urlsafe(16) + "Aa1!"
    r = requests.post(f"{URL}/auth/v1/admin/users", headers=H, json={"email": email, "password": pw, "email_confirm": True}, timeout=30); r.raise_for_status()
    uid = r.json()["id"]; made.append(uid); return email, pw, uid
def rows(table, uid, col="user_id"):
    r = requests.get(f"{URL}/rest/v1/{table}?{col}=eq.{uid}&select=*", headers=H, timeout=30); r.raise_for_status(); return r.json()
def exists(uid): return requests.get(f"{URL}/auth/v1/admin/users/{uid}", headers=H, timeout=30).status_code == 200
async def signin(page, email, pw):
    await page.goto(B + "/auth", wait_until="domcontentloaded"); await expect(page.get_by_role("button", name="Forgot password?")).to_be_visible()
    await page.locator("#email").fill(email); await page.locator("#pw").fill(pw); await page.get_by_role("button", name="Sign in", exact=True).click()
async def user1(br):
    email, pw, uid = mk()
    ctx = await br.new_context(viewport={"width": 1280, "height": 1800}, accept_downloads=True); page = await ctx.new_page(); errs = []
    page.on("pageerror", lambda e: errs.append(str(e)))
    await signin(page, email, pw)
    nav = page.get_by_role("navigation", name="Main")
    await step("sign-in with email and password lands on the search page, signed in", expect(nav.get_by_role("link", name="My account")).to_be_visible())
    await page.goto(B + "/admin", wait_until="domcontentloaded")
    await step("Admin page refuses an account without admin access", expect(page.get_by_text("This account doesn't have admin access.", exact=False)).to_be_visible())
    rec(await page.get_by_role("tab").count() == 0, "Admin page shows no admin tabs to a non-admin")
    await page.goto(B + "/questionnaire", wait_until="domcontentloaded")
    fs = page.locator("fieldset").filter(has_text="How would you like to meet?")
    opt = fs.locator("button[aria-pressed]").first; await opt.click(); chosen = await opt.inner_text()
    await page.get_by_role("button", name="⭐ Save & start chatting").click()
    await step("questionnaire answers save to the account", expect(page.get_by_text("Saved to your preferences")).to_be_visible())
    await page.goto(B + "/account", wait_until="domcontentloaded")
    await step("My account shows the signed-in email", expect(page.get_by_text(email, exact=True)).to_be_visible())
    rm = page.get_by_role("button", name=re.compile("^Remove "))
    await step("My account lists the saved preference", expect(rm).to_have_count(1))
    rec(len(rows("user_preferences", uid)) == 1, "saved preference is stored for this account only")
    # chat saved to history
    await page.goto(B + "/", wait_until="domcontentloaded"); await expect(page.get_by_text("Private search, don't save to my history", exact=False)).to_be_visible()
    await step("chat shows saved answers for review", expect(page.get_by_text("Using your saved answers — review or change", exact=True)).to_be_visible())
    q = "I need PTSD counseling in Atlanta, GA through a community provider, one-on-one. I'm self-pay."
    r = await say(page, q); print("SIGNED BOT", r[:300].replace("\n", " "))
    t = 0
    while OFFER not in r and t < 4 and not await page.locator(CARD).count():
        t += 1; r = await say(page, "No preference, please just show what you have."); print("  BOT", r[:200].replace("\n", " "))
    await reveal(page); n = await page.locator(CARD).count()
    rec(n >= 1, "signed-in chat returns care options", n)
    chips = await page.locator("#chat").inner_text()
    rec("in-person" in chips.lower() or chosen.lower() in chips.lower(), "signed-in chat applied the saved questionnaire answer", chosen)
    await page.wait_for_function("1", timeout=1000)
    for _ in range(20):
        hist = rows("search_history", uid)
        if hist: break
        await asyncio.sleep(1)
    rec(len(hist) >= 1, "signed-in search is saved to History", len(hist))
    before = len(hist)
    await page.get_by_label("Private search", exact=False).check()
    r = await say(page, "New search: anxiety counseling in Denver, CO, community provider, one-on-one, by video.")
    if OFFER in r: await say(page, "yes")
    await close(page); await asyncio.sleep(4)
    rec(len(rows("search_history", uid)) == before, "private search saves nothing to History", f"{before} -> {len(rows('search_history', uid))}")
    await page.get_by_label("Private search", exact=False).uncheck()
    await page.goto(B + "/history", wait_until="domcontentloaded")
    items = page.get_by_role("listitem").filter(has=page.get_by_role("link", name="Reopen"))
    await step("History page lists the saved search", expect(items).to_have_count(before))
    await items.first.get_by_role("link", name="Reopen").click()
    await step("reopened search shows its care options again", expect(page.locator(CARD).first).to_be_visible(timeout=60000))
    await expect(page.get_by_text("Checking saved care options", exact=False)).to_have_count(0, timeout=120000)
    notes = await page.get_by_role("status").all_inner_texts(); print("REOPEN NOTES", [x[:160] for x in notes])
    labels = await page.locator(CARD).evaluate_all("es => es.map(e => (e.innerText.match(/(Matches your need|Not listed for)[^\\n]*/)||[''])[0])"); print("REOPEN LABELS", labels)
    rec(all(("PTSD" in l) for l in labels if l), "reopened search keeps the right need labels", labels)
    rec(len(rows("search_history", uid)) == before, "reopening does not save a duplicate", len(rows("search_history", uid)))
    # download
    await page.goto(B + "/account", wait_until="domcontentloaded")
    async def dl():
        async with page.expect_download() as d: await page.get_by_role("button", name="Download my data").click()
        f = await (await d.value).path(); data = json.load(open(f)); txt = json.dumps(data)
        print("EXPORT KEYS", list(data.keys()) if isinstance(data, dict) else type(data))
        assert "PTSD counseling in Atlanta" in txt, "search missing from export"
        assert email in txt or uid in txt, "account identity missing"
    await step("Download my data includes the saved search and account", dl())
    await rm.first.click(); await step("a saved preference can be removed", expect(page.get_by_text("Preference removed")).to_be_visible())
    await page.goto(B + "/history", wait_until="domcontentloaded")
    await items.first.get_by_role("button", name="Delete").click()
    await step("a history entry can be deleted", expect(items).to_have_count(before - 1))
    await page.goto(B + "/account", wait_until="domcontentloaded")
    await page.get_by_role("button", name="Sign out").click()
    await step("sign out returns to the sign-in screen", expect(page.get_by_role("heading", name="Sign in")).to_be_visible())
    await page.goto(B + "/account", wait_until="domcontentloaded")
    await step("after sign out the account page is closed again", expect(page.get_by_role("heading", name="Sign in")).to_be_visible())
    # delete account
    await signin(page, email, pw); await expect(nav.get_by_role("link", name="My account")).to_be_visible()
    await page.goto(B + "/account", wait_until="domcontentloaded")
    page.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
    await page.get_by_role("button", name="Delete my account & all data").click()
    await step("account deletion confirms and signs out", expect(page.get_by_text("Your account and data were deleted")).to_be_visible(timeout=30000))
    await asyncio.sleep(2)
    rec(not exists(uid), "deleted account no longer exists")
    left = {t: len(rows(t, uid)) for t in ["search_history", "user_preferences", "user_security"]}
    rec(not any(left.values()), "deleted account leaves no saved searches, preferences or security records", left)
    rec(not errs, "account journey: no page errors", errs[:3])
    await ctx.close()
async def user2(br):
    email, pw, uid = mk()
    ctx = await br.new_context(viewport={"width": 1280, "height": 1800}); page = await ctx.new_page()
    await signin(page, email, pw); await expect(page.get_by_role("navigation", name="Main").get_by_role("link", name="My account")).to_be_visible()
    await page.goto(B + "/questionnaire", wait_until="domcontentloaded")
    await page.locator("fieldset").filter(has_text="How would you pay?").locator("button[aria-pressed]").first.click()
    await page.get_by_role("button", name="⭐ Save & start chatting").click(); await expect(page.get_by_text("Saved to your preferences")).to_be_visible()
    await page.goto(B + "/account", wait_until="domcontentloaded")
    await page.get_by_role("button", name="Turn on sign-in codes").click()
    await step("email sign-in codes can be turned on", expect(page.get_by_text("Sign-in codes are on.", exact=False)).to_be_visible())
    await step("recovery codes section appears once codes are on", expect(page.get_by_role("heading", name="Recovery codes")).to_be_visible())
    print("SECURITY", (await page.locator("section").filter(has_text="Sign-in security").first.inner_text())[:500].replace("\n", " | "))
    await page.get_by_role("button", name="Sign out").click(); await expect(page.get_by_role("heading", name="Sign in")).to_be_visible()
    await signin(page, email, pw)
    await step("next sign-in stops at the emailed-code step", expect(page.get_by_role("heading", name="Check your email")).to_be_visible(timeout=30000))
    tok = await page.evaluate("(() => { for (const k of Object.keys(localStorage)) { if (k.endsWith('auth-token')) { try { return JSON.parse(localStorage.getItem(k)).access_token } catch { } } } return null })()")
    if tok:
        r = requests.get(f"{URL}/rest/v1/user_preferences?select=*", headers={"apikey": ANON, "Authorization": f"Bearer {tok}"}, timeout=30)
        rec(r.status_code == 200 and r.json() == [] and len(rows("user_preferences", uid)) == 1, "password-only session cannot read personal data until the code is entered", f"{r.status_code} rows={len(r.json()) if r.ok else '-'}")
    else: rec(False, "locked session check", "no session token found")
    await page.goto(B + "/account", wait_until="domcontentloaded")
    await expect(page.locator("h1").filter(visible=True)).to_be_visible()
    body = (await page.locator("main").inner_text())[:400].replace("\n", " | "); print("LOCKED /account:", body)
    btn = page.get_by_role("button", name="Delete my account & all data")
    if await btn.count():
        page.once("dialog", lambda d: asyncio.ensure_future(d.accept())); await btn.click()
        await step("account deletion is refused without the emailed code", expect(page.get_by_text("Couldn't delete your account.", exact=False)).to_be_visible())
    rec(exists(uid), "account with sign-in codes on still exists after a password-only deletion attempt")
    await page.screenshot(path=str(OUT / "locked.png")); await ctx.close()
async def main():
    try:
        async with async_playwright() as pw:
            br = await pw.chromium.launch(headless=True)
            for f in (user1, user2):
                try: await f(br)
                except Exception as e: rec(False, f"{f.__name__}: aborted", str(e).split("\n")[0])
            await br.close()
    finally:
        for uid in made:
            if exists(uid): requests.delete(f"{URL}/auth/v1/admin/users/{uid}", headers=H, timeout=30)
            for t in ["search_history", "user_preferences"]: requests.delete(f"{URL}/rest/v1/{t}?user_id=eq.{uid}", headers=H, timeout=30)
        print("test accounts removed:", len(made), [exists(u) for u in made]); save(Path("/tmp/browser/ft") / "account.json")
asyncio.run(main())
