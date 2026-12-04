import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright
from lovable_playwright_defaults import signed_in_context
OUT=Path('/tmp/browser/local-socks-check')
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await signed_in_context(browser)
  page=await context.new_page()
  errors=[]
  page.on('pageerror',lambda e: errors.append(str(e)))
  await page.goto('http://localhost:8080/admin',wait_until='domcontentloaded')
  await page.get_by_role('heading',name='Admin',exact=False).first.wait_for(timeout=30000)
  await page.get_by_role('tab',name='Weekly checks',exact=True).click()
  button=page.get_by_role('button',name='Local SOCKS5 check failed websites',exact=True)
  await button.wait_for(timeout=30000)
  print('Signed-in admin accessible; local button enabled:',await button.is_enabled())
  await button.click()
  dialog=page.get_by_role('dialog')
  await dialog.get_by_label('SSH destination',exact=True).fill('admin@server.example')
  async with page.expect_download() as d:
   await dialog.get_by_role('button',name='Download website list',exact=True).click()
  download=await d.value
  await download.save_as(str(OUT/'job.json'))
  job=json.loads((OUT/'job.json').read_text())
  assert 1<=len(job['targets'])<=25
  async with page.expect_download() as d:
   await dialog.get_by_role('button',name='Download checker',exact=True).click()
  download=await d.value
  await download.save_as(str(OUT/'local-socks5-check.py'))
  assert (OUT/'local-socks5-check.py').read_text().startswith('#!/usr/bin/env python3')
  await dialog.get_by_role('button',name='Copy command',exact=True).click()
  await page.screenshot(path=str(OUT/'desktop.png'))
  # Import an all-unconfirmed report to exercise the real UI without writing any provider rows.
  report={'version':1,'jobId':job['jobId'],'results':[{'id':t['id'],'url':t['url'],'status':'unconfirmed','reason':'Test report: no actual network verification performed','checkedAt':'2026-12-04T05:00:00Z'} for t in job['targets']]}
  (OUT/'report.json').write_text(json.dumps(report))
  await dialog.get_by_label('Local SOCKS5 report',exact=True).set_input_files(str(OUT/'report.json'))
  await dialog.get_by_text('Report loaded.',exact=False).wait_for()
  assert not await dialog.get_by_role('button',name='Confirm manual validation',exact=False).is_enabled()
  print('Downloads succeeded; unconfirmed report cannot be marked validated; targets:',len(job['targets']))
  await dialog.screenshot(path=str(OUT/'report.png'))
  await page.set_viewport_size({'width':390,'height':844})
  await page.screenshot(path=str(OUT/'mobile.png'))
  assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
  print('Mobile: no horizontal overflow. Runtime errors:',errors)
  await browser.close()
asyncio.run(main())
