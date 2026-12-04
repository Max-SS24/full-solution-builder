"""Live signed-in regression: exclusions are scoped to different-options turns.

Run lovable auth-session --json --self first. Uses private search, with no
saved-history fixtures or provider edits. Evidence stays under /tmp/browser.
"""
import asyncio
import json
from pathlib import Path
from urllib.parse import unquote

from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
from browser_signed_need_emergency import say, reveal

OUT = Path('/tmp/browser/different-refinements')


async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        context = await signed_in_context(browser)
        page = await context.new_page()
        requests = []

        def exclusions(node):
            if isinstance(node, dict):
                props = node.get('p', {})
                if isinstance(props, dict) and 'excludeIds' in props.get('k', []):
                    value = props['v'][props['k'].index('excludeIds')]
                    return [item['s'] for item in value.get('a', [])]
                for child in node.values():
                    found = exclusions(child)
                    if found is not None:
                        return found
            elif isinstance(node, list):
                for child in node:
                    found = exclusions(child)
                    if found is not None:
                        return found
            return None

        def observe(request):
            if '_serverFn' not in request.url:
                return
            payload = unquote(request.post_data or request.url)
            try:
                found = exclusions(json.loads(payload))
                if found is not None:
                    requests.append(found)
            except (ValueError, KeyError, TypeError):
                pass

        page.on('request', observe)
        await page.goto('http://localhost:8080/')
        await expect(page.get_by_role('link', name='My account', exact=True)).to_be_visible(timeout=30000)
        await page.evaluate("localStorage.setItem('van_private','1')")
        await page.reload()
        await expect(page.get_by_role('link', name='My account', exact=True)).to_be_visible(timeout=30000)
        records = []

        async def turn(name, text):
            before = len(requests)
            reply = await say(page, text)
            result = await reveal(page)
            assert len(requests) > before, 'No observable search request for ' + name
            record = {'turn': name, 'reply': reply, 'state': result, 'excludeIds': requests[before]}
            records.append(record)
            await page.screenshot(path=str(OUT / (name + '.png')))
            return record

        try:
            initial = await turn('initial', 'I am a veteran in Atlanta, GA. I want in-person community therapy for anxiety, payment is self-pay. I already applied and registered for VA care at the Atlanta VA Medical Center.')
            assert initial['state']['cards'] > 0, 'Initial search has no listings'
            first_keys = set(initial['state']['keys'])
            different = await turn('different', 'Show me different options for anxiety with the same preferences.')
            assert different['excludeIds'], 'Different options did not exclude shown listings'
            assert not first_keys.intersection(different['state']['keys']), 'Different options repeated listings'
            telehealth = await turn('telehealth', 'Actually, telehealth only for anxiety, community therapy in Atlanta, self-pay.')
            assert telehealth['excludeIds'] == [], 'Telehealth refinement still excludes earlier listings'
            restored = await turn('restored', 'Actually, return to in-person community therapy for anxiety in Atlanta, self-pay, with the same original preferences.')
            assert restored['excludeIds'] == [], 'Ordinary refinement still excludes earlier listings'
            assert restored['state']['cards'] > 0, 'Original preferences cannot resume results'
            assert first_keys.intersection(restored['state']['keys']), 'Earlier matching listings did not become eligible again'
            again = await turn('different-again', 'Show me different options for anxiety with these same preferences.')
            assert set(different['excludeIds']).issubset(again['excludeIds']), 'Repeated different-options request lost cumulative shown IDs'
            seen = first_keys | set(different['state']['keys']) | set(telehealth['state']['keys']) | set(restored['state']['keys'])
            assert not seen.intersection(again['state']['keys']), 'Repeated different-options request repeats seen listings'
            print('PASS: alternatives exclude seen listings; telehealth and ordinary refinements reset exclusions; later alternatives retain cumulative exclusions.')
        finally:
            (OUT / 'report.json').write_text(json.dumps(records, indent=2))
            await context.close()
            await browser.close()


if __name__ == '__main__':
    asyncio.run(main())