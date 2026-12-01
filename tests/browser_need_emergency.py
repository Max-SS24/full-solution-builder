"""Live guest checks: need stays put with everyday words; 911 is turn-scoped.
Run: python3 tests/browser_need_emergency.py
"""
import asyncio, importlib.util
from playwright.async_api import async_playwright, expect
spec = importlib.util.spec_from_file_location('pr', __file__.replace('browser_need_emergency', 'browser_persona_rerun'))
src = open(spec.origin).read().split('async def main')[0]
ns = {'__file__': spec.origin}; exec(src, ns)
say, fresh, ff = ns['say'], ns['fresh'], ns['ff']
CARD = 'article[data-care-option-key]'

async def finish(page, log):
    for _ in range(4):
        if await page.get_by_role('button', name='Show my results').count() or await page.locator(CARD).count(): break
        r = await say(page, 'Yes, show my results'); log.append('BOT: ' + r[:220])
    await page.keyboard.press('Escape')
    btn = page.get_by_role('button', name='Show my results')
    if await btn.count() and await btn.first.is_visible(): await btn.first.click()
    try: await expect(page.locator(CARD).first).to_be_visible(timeout=20000)
    except Exception: pass
    return await page.locator(CARD).count()

async def case(b, name, msgs, need_word, bad_words):
    page = await fresh(b); log = []; fails = []
    for m in msgs:
        r = await say(page, m); log.append('U: ' + m); log.append('BOT: ' + r[:260])
    n = await finish(page, log)
    body = await page.locator('body').inner_text()
    labels = [l for l in body.splitlines() if 'Matches your need' in l or 'Not listed' in l or 'None of these listings' in l]
    print(f'--- {name}: cards={n}'); print('\n'.join(log)); print('LABELS:', labels[:8])
    if n == 0: fails.append(f'{name}: no results')
    if not any(need_word in l.lower() for l in labels): fails.append(f'{name}: labels not about {need_word}')
    for w in bad_words:
        if any(w in l.lower() for l in labels): fails.append(f'{name}: label mentions {w}')
    return fails

async def emergency(b, name, first, follow, need_word):
    page = await fresh(b); fails = []
    r1 = await say(page, first)
    await say(page, 'Atlanta, GA') if 'where' in r1.lower() or 'location' in r1.lower() else None
    r = await say(page, 'Right now I have chest tightness and I can hardly breathe.')
    print(f'--- {name}\nEMERGENCY TURN: {r[:300]}')
    if 'Call 911' not in await page.locator('body').inner_text(): fails.append(f'{name}: no 911 guidance')
    if 'What matters most' in r: fails.append(f'{name}: comparison sentence on 911 turn')
    if await page.locator(CARD).count(): fails.append(f'{name}: listings on 911 turn')
    r2 = await say(page, follow); print('FOLLOW-UP:', r2[:300])
    if 'Call 911 now' in r2: fails.append(f'{name}: 911 repeated on follow-up')
    log = []; n = await finish(page, log); print('\n'.join(log))
    body = await page.locator('body').inner_text()
    labels = [l for l in body.splitlines() if 'Matches your need' in l or 'Not listed' in l or 'None of these listings' in l]
    print(f'cards={n} LABELS:', labels[:6])
    if n == 0: fails.append(f'{name}: results did not resume')
    if labels and not any(need_word in l.lower() for l in labels): fails.append(f'{name}: labels not about {need_word}')
    return fails

async def main():
    fails = []
    async with async_playwright() as p:
        b = await p.chromium.launch()
        fails += await case(b, 'PTSD+wife', ['I am an Army veteran and I need help with my PTSD. I live in Atlanta, GA.',
            'My wife says I have been distant since I came home. I want in-person therapy, community care is fine.'], 'ptsd', ['relationship', 'family'])
        fails += await case(b, 'anxiety+job', ['I am a Navy veteran in Chicago, IL and my job makes my anxiety worse.',
            'I want in-person counseling for the anxiety, community care is fine.'], 'anxiety', ['employment', 'job'])
        fails += await emergency(b, 'emergency->anxiety', 'I am a veteran in Atlanta, GA looking for in-person counseling for anxiety, community care is fine.',
            'I called 911 and the paramedics checked me, it was a panic attack. I am okay now and still want anxiety counseling in Atlanta.', 'anxiety')
        fails += await emergency(b, 'emergency->grief', 'I am a veteran in Denver, CO. My brother died of an overdose and I want in-person grief counseling, community care is fine.',
            'The ER said my heart is fine. Can we continue finding grief counseling in Denver?', 'grief')
        ff.cleanup(); await b.close()
    print('FAILS:', fails or 'none')
asyncio.run(main())
