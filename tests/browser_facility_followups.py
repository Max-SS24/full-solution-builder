"""Live guest regression: retry facility names/places, confirm, then retain on results.

Run: python3 tests/browser_facility_followups.py
Uses local preview and backend credentials only to clean up its own guest usage.
"""
import asyncio
import hashlib
import os
import re
from pathlib import Path

import requests
from playwright.async_api import async_playwright

SHOTS = Path('/tmp/browser/facility-followups')
SHOTS.mkdir(parents=True, exist_ok=True)
guest_ids = set()


async def say(page, text):
    box = page.locator('#msg-big')
    if not await box.is_visible():
        await page.locator('#msg').click()
    await box.wait_for(state='visible')
    await box.fill(text)
    await box.press('Enter')
    await page.wait_for_timeout(1000)
    await page.get_by_text('Thinking…', exact=True).wait_for(state='detached', timeout=90000)
    await page.wait_for_timeout(700)
    gid = await page.evaluate("localStorage.getItem('van_guest')")
    if gid:
        guest_ids.add(gid)
    bot = page.locator('[role=dialog] p.w-fit:not(.ml-auto)')
    return await bot.last.inner_text() if await bot.count() else ''


async def case(browser, empty_lookup, answer_place):
    label = f'{"empty" if empty_lookup else "none"}-{"place" if answer_place else "name"}'
    context = await browser.new_context()
    page = await context.new_page()
    try:
        await page.goto('http://localhost:8080', wait_until='domcontentloaded')
        await page.locator('#msg').wait_for()
        await page.wait_for_function("Object.keys(document.querySelector('#msg') ?? {}).some(k => k.startsWith('__reactProps'))", timeout=60000)
        reply = await say(page, 'I need PTSD help near Decatur, GA, VA care, one-on-one, in person. I have applied and I am registered.')
        assert 'Which VA facility' in reply, label
        reply = await say(page, 'near Adak, AK' if empty_lookup else 'near Decatur, GA')
        if empty_lookup:
            assert "I couldn't find VA locations" in reply, reply
        else:
            assert 'Which one is yours?' in reply, reply
            reply = await say(page, 'none of these')
            assert "What's the name of your VA facility" in reply, reply
        reply = await say(page, 'Decatur, GA' if answer_place else 'Atlanta VA Medical Center')
        if answer_place:
            assert 'Which one is yours?' in reply, reply
            assert 'Atlanta VA Clinic' in reply, reply
            assert 'Would you like to see your results now?' not in reply, reply
            await page.keyboard.press('Escape')
            assert await page.get_by_text('VA facility:', exact=False).count() == 0
            reply = await say(page, '1')
            expected = 'Atlanta VA Clinic'
        else:
            expected = 'Atlanta VA Medical Center'
        assert 'Would you like to see your results now?' in reply, reply
        await page.keyboard.press('Escape')
        assert expected in await page.get_by_text('VA facility:', exact=False).inner_text()
        # A subsequent short turn must replay the accepted name/pick, not lose it again.
        await say(page, 'yes')
        await page.keyboard.press('Escape')
        await page.get_by_role('navigation', name='Results sections').get_by_role('button', name=re.compile('^Next steps')).click()
        card = page.get_by_role('region', name='Your VA facility', exact=True)
        await card.wait_for(state='visible', timeout=15000)
        await card.screenshot(path=str(SHOTS / f'{label}.png'))
        assert expected in await card.inner_text(), (await card.inner_text()).replace('\n', ' | ')
        source = card.get_by_role('link', name=re.compile('Official VA.gov page'))
        if answer_place or await source.count():
            assert re.match(r'https://www\.va\.gov/', await source.get_attribute('href'))
        else:
            # A retained alias without a directory match must not invent contact details.
            assert await card.locator('a[href^="tel:"]').count() == 0
        await card.screenshot(path=str(SHOTS / f'{label}.png'))
        print(f'PASS {label}: accepted answer retained after results consent; confirmed contacts or listing uncertainty preserved')
    finally:
        await context.close()


def cleanup():
    url = os.environ['SUPABASE_URL'].rstrip('/')
    key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
    for gid in guest_ids:
        for ip in ('', '127.0.0.1', '::1'):
            digest = 'g:' + hashlib.sha256(f'guest|{gid}|{ip}'.encode()).hexdigest()
            response = requests.delete(f'{url}/rest/v1/guest_usage', params={'key': f'eq.{digest}'}, headers={'apikey': key, 'Authorization': f'Bearer {key}'}, timeout=30)
            assert response.ok, 'Could not clean up test guest usage'


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        try:
            for empty in (False, True):
                for place in (False, True):
                    await case(browser, empty, place)
        finally:
            cleanup()
            await browser.close()


if __name__ == '__main__':
    asyncio.run(main())