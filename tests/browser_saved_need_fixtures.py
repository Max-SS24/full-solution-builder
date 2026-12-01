"""Live saved-search checks with controlled stale-need/unavailable fixtures.

Run lovable auth-session --json --self first. Only this run's history is deleted;
care_options and real providers are never changed. Evidence is stored in /tmp.
"""
import asyncio
import json
import uuid
from pathlib import Path
from playwright.async_api import async_playwright, expect
from lovable_playwright_defaults import signed_in_context
from browser_signed_need_emergency import say, reveal, state


async def main():
    out = Path('/tmp/browser/saved-need-fixtures')
    out.mkdir(parents=True, exist_ok=True)
    marker = str(uuid.uuid4())
    reports = []
    ids = []
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        context = await signed_in_context(browser)
        page = await context.new_page()
        await page.goto('http://localhost:8080/')
        await expect(page.get_by_role('link', name='My account', exact=True)).to_be_visible(timeout=30000)
        await page.evaluate("localStorage.setItem('van_private','0')")
        await page.reload()
        await page.wait_for_timeout(1000)
        text = f'I need in-person community therapy for PTSD in Atlanta, GA. My wife is supportive. Test reference {marker}.'
        try:
            await say(page, text)
            saved = await page.evaluate('''async(text)=>{
              const {supabase}=await import('/src/integrations/supabase/client.ts');
              const r=await supabase.from('search_history').select('*').eq('question',text).order('created_at',{ascending:false}).limit(1).single();
              if(r.error)throw Error(r.error.message);return r.data;
            }''', text)
            ids.append(saved['id'])
            for name, need, removed in [('stale-need', 'relationships', False), ('stale-anxiety', 'employment', False), ('unavailable-option', 'ptsd', True)]:
                row = {key: saved[key] for key in ['user_id', 'question', 'reply', 'messages', 'variables', 'results']}
                row['question'] = marker + ' ' + name
                row['variables'] = {**row['variables'], 'need': need}
                expected_need = 'anxiety' if name == 'stale-anxiety' else 'ptsd'
                if name == 'stale-anxiety':
                    row['messages'] = [{'role': 'user', 'content': f'My job makes my anxiety worse. I need in-person community counseling in Atlanta, GA. Test reference {marker}.'}, {'role': 'assistant', 'content': row['reply']}]
                if removed:
                    if not row['results']:
                        raise RuntimeError('No real search results available to form replacement fixture')
                    row['results'] = [{**row['results'][0], 'id': 'qa-unavailable-' + marker, 'name': 'QA unavailable saved option'}]
                id = await page.evaluate('''async(row)=>{
                  const {supabase}=await import('/src/integrations/supabase/client.ts');
                  const r=await supabase.from('search_history').insert(row).select('id').single();
                  if(r.error)throw Error(r.error.message);return r.data.id;
                }''', row)
                ids.append(id)
                await page.goto('http://localhost:8080/?h=' + id)
                await expect(page.get_by_text('Saved care options checked again.', exact=False)).to_be_visible(timeout=120000)
                report = {'case': name, 'before': await state(page)}
                if not removed:
                    assert report['before']['cards'], 'Reopened fixture has no listings'
                    assert any(expected_need in line.lower() for line in report['before']['labels']), 'Stale primary need was not recalculated'
                    assert not any('relationship' in line.lower() or 'employment' in line.lower() for line in report['before']['labels']), 'Stale need labels remain'
                    assert not report['before']['active_emergency'], 'Reopened fixture carries emergency alert'
                await page.screenshot(path=str(out / (name + '.png')))
                if removed:
                    button = page.get_by_role('button', name='Yes, find replacements', exact=True)
                    report['offer_visible'] = await button.is_visible()
                    await button.click()
                    await page.get_by_role('button', name='Checking replacements…', exact=True).wait_for(state='detached', timeout=120000)
                    await page.wait_for_timeout(500)
                    report['after'] = await state(page)
                    report['reply'] = await page.locator('#chat [aria-live="polite"] > div.whitespace-pre-line').last.inner_text()
                    await page.screenshot(path=str(out / (name + '-after.png')))
                reports.append(report)
        finally:
            # Replacement conversations copy the marker-bearing first user message.
            extra = await page.evaluate('''async(marker)=>{
              const {supabase}=await import('/src/integrations/supabase/client.ts');
              const r=await supabase.from('search_history').select('id,messages').order('created_at',{ascending:false}).limit(100);
              if(r.error)throw Error(r.error.message);
              return r.data.filter(x=>x.messages.some(m=>m.role==='user'&&m.content.includes(marker))).map(x=>x.id);
            }''', marker)
            ids = list(set(ids + extra))
            if ids:
                await page.evaluate('''async(ids)=>{
                  const {supabase}=await import('/src/integrations/supabase/client.ts');
                  const r=await supabase.from('search_history').delete().in('id',ids);
                  if(r.error)throw Error(r.error.message);
                }''', ids)
            await browser.close()
    (out / 'report.json').write_text(json.dumps(reports, indent=2))
    print(json.dumps(reports, indent=2))


if __name__ == '__main__':
    asyncio.run(main())