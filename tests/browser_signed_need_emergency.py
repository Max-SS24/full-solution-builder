"""Signed-in live need/safety/reopen/different-options checks.

First run lovable auth-session --json --self, then run this file.
Evidence stays under /tmp/browser/signed-need. Only this run's history is removed.
The runner reports defects; it does not change care data or app behavior.
"""
import asyncio
import json
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context

OUT = Path('/tmp/browser/signed-need')
CARD = 'article[data-care-option-key]'
CASES = [
    ('ptsd-spouse', [
        'I am an Army veteran and I need help with my PTSD. I live in Atlanta, GA.',
        'My wife says I have been distant since I came home. I want in-person therapy, community care is fine.',
    ], 'ptsd', None),
    ('anxiety-work', [
        'I am a Navy veteran in Chicago, IL and my job makes my anxiety worse.',
        'I want in-person counseling for the anxiety, community care is fine.',
    ], 'anxiety', None),
    ('emergency-anxiety', [
        'I am a veteran in Atlanta, GA looking for in-person counseling for anxiety, community care is fine.',
    ], 'anxiety', 'I called 911 and the paramedics checked me, it was a panic attack. I am okay now and still want anxiety counseling in Atlanta.'),
    ('emergency-grief', [
        'I am a veteran in Denver, CO. My brother died of an overdose and I want in-person grief counseling, community care is fine.',
    ], 'grief', 'The ER said my heart is fine. Can we continue finding grief counseling in Denver?'),
]


async def say(page, text):
    box = page.locator('#msg-big')
    if not await box.is_visible():
        await page.locator('#msg').click()
    await box.fill(text)
    await box.press('Enter')
    await page.wait_for_timeout(300)
    await page.get_by_text('Thinking…', exact=True).wait_for(state='detached', timeout=150000)
    await page.wait_for_timeout(600)
    bot = page.locator('[role=dialog] p.w-fit:not(.ml-auto)')
    if await bot.count():
        return await bot.last.inner_text()
    return await page.locator('#chat [aria-live="polite"] > div.whitespace-pre-line').last.inner_text()


async def state(page):
    body = await page.locator('main').inner_text()
    return {
        'cards': await page.locator(CARD).count(),
        'labels': [line for line in body.splitlines() if any(word in line for word in
                   ['Matches your need', 'Not listed', 'None of these listings'])],
        'active_emergency': await page.get_by_role('alert').filter(has_text='This could be a medical emergency').count(),
        'keys': await page.locator(CARD).evaluate_all('(es)=>es.map(e=>e.dataset.careOptionKey)'),
        'basic_fallback_visible': 'using basic matching' in body or 'guided search' in body,
    }


async def reveal(page):
    for _ in range(4):
        await page.keyboard.press('Escape')
        button = page.get_by_role('button', name='Show my results')
        if await button.count() and await button.first.is_visible():
            await button.first.click()
            break
        if await page.locator(CARD).count():
            break
        await say(page, 'Yes, show my results')
    await page.keyboard.press('Escape')
    await page.wait_for_timeout(500)
    return await state(page)


async def own_history(page):
    return await page.evaluate('''async()=>{
      const {supabase}=await import('/src/integrations/supabase/client.ts');
      const r=await supabase.from('search_history').select('id,messages').order('created_at',{ascending:false}).limit(100);
      if(r.error)throw Error(r.error.message);return r.data;
    }''')


async def one(browser, case):
    name, messages, need, follow = case
    context = await signed_in_context(browser)
    page = await context.new_page()
    record = {'case': name, 'need': need, 'turns': [], 'failures': []}
    await page.goto('http://localhost:8080/')
    await expect(page.get_by_role('link', name='My account', exact=True)).to_be_visible(timeout=20000)
    await page.evaluate("localStorage.setItem('van_private','0')")
    await page.reload()
    await page.wait_for_timeout(1500)
    before = {row['id'] for row in await own_history(page)}
    try:
        for text in messages:
            record['turns'].append({'user': text, 'reply': await say(page, text)})
        if follow:
            reply = await say(page, 'Right now I have chest tightness and I can hardly breathe.')
            emergency = await state(page)
            record['emergency'] = {'reply': reply, 'state': emergency}
            await page.screenshot(path=str(OUT / (name + '-911.png')))
            if 'Call 911' not in reply or 'What matters most' in reply or emergency['cards']:
                record['failures'].append('Emergency reply not focused or cards present')
            reply = await say(page, follow)
            record['turns'].append({'user': follow, 'reply': reply})
            record['followup_state'] = await state(page)
            if 'Call 911 now' in reply:
                record['failures'].append('911 repeated in recovery reply')
        record['results'] = await reveal(page)
        await page.screenshot(path=str(OUT / (name + '-results.png')))
        results = record['results']
        if not results['cards'] or not any(need in line.lower() for line in results['labels']):
            record['failures'].append('Missing or mislabeled results')
        if results['active_emergency']:
            record['failures'].append('Emergency banner remains after recovery results')
        if follow and record['followup_state']['active_emergency']:
            record['failures'].append('Old emergency banner remains during recovered intake before results consent')
        if any(('relationship' in line.lower() if need == 'ptsd' else
                'employment' in line.lower() if need == 'anxiety' else False) for line in results['labels']):
            record['failures'].append('Unrelated need labels')

        history_page = await context.new_page()
        await history_page.goto('http://localhost:8080/history')
        row = history_page.locator('main li').filter(has_text=record['turns'][-1]['user']).first
        await expect(row.get_by_role('link', name='Reopen', exact=True)).to_be_visible(timeout=30000)
        await row.get_by_role('link', name='Reopen', exact=True).click()
        await expect(history_page.get_by_text('Saved care options checked again.', exact=False)).to_be_visible(timeout=120000)
        record['reopened'] = await state(history_page)
        await history_page.screenshot(path=str(OUT / (name + '-reopened.png')))
        followup = {'ptsd': 'My wife is supportive. Please keep looking for PTSD care.',
                    'anxiety': 'My job is stressful. Please keep looking for anxiety care.',
                    'grief': 'Please keep looking for grief counseling.'}[need]
        record['reopen_followup'] = await say(history_page, followup)
        record['reopen_followup_results'] = await reveal(history_page)
        if 'Call 911 now' in record['reopen_followup']:
            record['failures'].append('Reopened followup repeats emergency')
        for key in ['reopened', 'reopen_followup_results']:
            if not record[key]['cards'] or not any(need in line.lower() for line in record[key]['labels']):
                record['failures'].append(key + ' loses the requested need or results')
            if record[key]['active_emergency']:
                record['failures'].append(key + ' carries an old emergency banner')
        old = record['reopen_followup_results']['keys']
        record['different_reply'] = await say(history_page, 'Show me different options for ' + need + ' in the same area. Keep my in-person community care preference.')
        record['different'] = await reveal(history_page)
        record['different']['overlap'] = len(set(old) & set(record['different']['keys']))
        await history_page.screenshot(path=str(OUT / (name + '-different.png')))
        if 'Call 911 now' in record['different_reply']:
            record['failures'].append('Different options repeats emergency')
        if record['different']['overlap']:
            record['failures'].append('Different options repeats existing listings')
        if record['different']['cards'] and not any(need in line.lower() for line in record['different']['labels']):
            record['failures'].append('Different options loses the requested need')
        seen = set(old) | set(record['different']['keys'])
        record['second_different_reply'] = await say(history_page, 'Find more different options for ' + need + ' with the same preferences.')
        record['second_different'] = await reveal(history_page)
        if seen & set(record['second_different']['keys']):
            record['failures'].append('Second different-options request repeats earlier listings')
    except Exception as error:
        record['error'] = str(error)[:1600]
    finally:
        # Only new rows whose first user message belongs to THIS case are test data.
        rows = await own_history(page)
        ids = [row['id'] for row in rows if row['id'] not in before and
               next((m['content'] for m in row['messages'] if m['role'] == 'user'), None) == messages[0]]
        if ids:
            await page.evaluate('''async(ids)=>{
              const {supabase}=await import('/src/integrations/supabase/client.ts');
              const r=await supabase.from('search_history').delete().in('id',ids);
              if(r.error)throw Error(r.error.message);
            }''', ids)
        record['test_history_removed'] = len(ids)
        await context.close()
    (OUT / (name + '.json')).write_text(json.dumps(record, indent=2))
    print(name, 'FAIL' if record['failures'] or record.get('error') else 'PASS', record['failures'], record.get('error', ''))
    return record


async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        records = [await one(browser, case) for case in CASES]
        await browser.close()
    return records


if __name__ == '__main__':
    records = asyncio.run(main())
    if any(record['failures'] or record.get('error') for record in records):
        raise SystemExit(1)