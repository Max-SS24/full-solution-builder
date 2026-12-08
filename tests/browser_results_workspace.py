import asyncio, importlib.util, sys, os, hashlib, requests
guest_ids = []
sys.path.insert(0, '/dev-server/tests')
from playwright.async_api import async_playwright, expect
src = open('/dev-server/tests/browser_persona_rerun.py').read().split('async def main')[0]
ns = {'__file__': '/dev-server/tests/browser_persona_rerun.py'}; exec(src, ns)
say = ns['say']
CARD = 'article[data-care-option-key]'
import os; OUT = '/tmp/browser/workspace/'; os.makedirs(OUT, exist_ok=True)

async def get_results(page):
    for m in ['I am a veteran in Decatur, GA with PTSD, I want community care, in person, one on one.', 'Yes, show my results']:
        r = await say(page, m); print('BOT:', r[:160].replace('\n', ' '))
    for _ in range(3):
        if await page.locator(CARD).count(): break
        if await page.get_by_role('button', name='Show my results').count():
            await page.get_by_role('button', name='Show my results').first.click(); break
        r = await say(page, 'yes'); print('BOT:', r[:160].replace('\n', ' '))
    await expect(page.locator(CARD).first).to_be_visible(timeout=30000)

async def run(b, w, h, tag):
    ctx = await b.new_context(viewport={'width': w, 'height': h})
    page = await ctx.new_page(); errs = []
    page.on('pageerror', lambda e: errs.append(str(e)))
    await page.goto('http://localhost:8080/')
    await expect(page.locator('#msg')).to_be_visible()
    try:
        await get_results(page)
        guest_ids.append(await page.evaluate("localStorage.getItem('van_guest')"))
        await page.keyboard.press('Escape')
        tabs = page.get_by_role('tab')
        await expect(tabs).to_have_count(3); print(tag, 'tabs:', await tabs.all_inner_texts())
        await page.screenshot(path=OUT + f'{tag}-options.png')
        dialog = page.locator('#msg-big')
        if tag == 'desktop':
            chat = page.locator('#chat')
            await expect(chat).to_be_visible()
            box1 = await chat.bounding_box(); await page.mouse.wheel(0, 900); await page.wait_for_timeout(400)
            box2 = await chat.bounding_box(); print('chat y before/after scroll', box1['y'], box2['y'])
            await page.get_by_role('button', name='What is this?').click()
            await expect(page.get_by_text('Are you asking about', exact=False).last).to_be_visible(); print('ambiguous ok')
            await page.locator(CARD).first.click(position={'x': 30, 'y': 30})
            await page.get_by_role('button', name='What is this?').click()
            await expect(page.get_by_text("You're looking at", exact=False).last).to_be_visible(); print('focused ok:', (await page.get_by_text("You're looking at", exact=False).last.inner_text())[:140])
            await page.get_by_role('tab', name='Next steps').click(); await page.screenshot(path=OUT + 'desktop-steps.png')
            await page.get_by_role('tab', name='Care Card & prep').click(); await page.screenshot(path=OUT + 'desktop-card.png')
            await page.get_by_role('button', name='What is this?').click()
            await expect(page.get_by_text("That's your Care Card", exact=False).last).to_be_visible(); print('card ok')
            await page.get_by_role('tab', name='Care options').click()
            await page.get_by_role('button', name='Detailed', exact=True).click(); await expect(page.get_by_text('Services, hours & source details').first).to_be_visible(); print('detailed ok')
        else:
            bar = page.get_by_role('region', name='Chat with Navigator')
            await expect(bar).to_be_visible(); await page.screenshot(path=OUT + 'mobile-options.png')
            await page.locator(CARD).first.get_by_role('button', name='Show full details').click()
            await bar.get_by_role('button', name='What is this?').click()
            await expect(dialog).to_be_visible(); await expect(page.get_by_text("You're looking at", exact=False).last).to_be_in_viewport(); await page.wait_for_timeout(400); await page.screenshot(path=OUT + 'mobile-whatis.png')
            await page.keyboard.press('Escape')
            sw = await page.evaluate('document.documentElement.scrollWidth'); print('mobile scrollWidth', sw)
        print(tag, 'errors', errs)
    except Exception:
        print('URL', page.url); await page.screenshot(path=OUT + f'{tag}-failure.png'); raise

def cleanup():
    # Test searches never use up real visitors' free allowance.
    url = os.environ['SUPABASE_URL'].rstrip('/'); key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
    for gid in filter(None, guest_ids):
        for ip in ('', '127.0.0.1', '::1'):
            digest = 'g:' + hashlib.sha256(f'guest|{gid}|{ip}'.encode()).hexdigest()
            assert requests.delete(f'{url}/rest/v1/guest_usage', params={'key': f'eq.{digest}'}, headers={'apikey': key, 'Authorization': f'Bearer {key}'}, timeout=30).ok

async def main():
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(headless=True)
            await run(b, 1280, 1800, 'desktop')
            await run(b, 411, 738, 'mobile')
    finally:
        cleanup(); print('guest usage cleaned', len(guest_ids))
asyncio.run(main())
