"""Live mobile-review regression. Run lovable auth-session --json --self first.
Uses signed-in private chats and real care listings; does not save conversations,
modify preferences, visit provider websites or consume a guest search allowance.
Evidence goes under /tmp/browser/mobile-fixes.
"""
import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
from lovable_playwright_defaults import signed_in_context
OUT=Path('/tmp/browser/mobile-fixes')
async def shot(p,name): await p.screenshot(path=str(OUT/(name+'.png')))
async def say(p,text):
 if not await p.locator('#msg-big').is_visible(): await p.locator('#msg').click()
 await p.locator('#msg-big').fill(text)
 await p.get_by_role('button',name='Send →',exact=True).last.click()
 await p.wait_for_timeout(400)
 await p.get_by_text('Thinking…',exact=True).wait_for(state='detached',timeout=150000)
 await p.wait_for_timeout(500)
 bots=p.locator('[role=dialog] p.w-fit:not(.ml-auto)')
 print('REPLY',text,await bots.last.inner_text() if await bots.count() else 'dialog closed')
async def reveal(p):
 await p.keyboard.press('Escape');buttons=p.get_by_role('button',name='Show my results')
 for i in range(4):
  if await buttons.count(): await buttons.first.click();break
  await say(p,'Yes, show my results');await p.keyboard.press('Escape')
 await p.wait_for_timeout(700)
 await expect(p.locator('article[data-care-option-key]').first).to_be_visible()
 print('FOCUS',await p.evaluate('document.activeElement.id'))
 print('HEADING_TOP',await p.locator('#care-options-heading').bounding_box())
async def main():
 async with async_playwright() as pw:
  b=await pw.chromium.launch(headless=True)
  g=await b.new_context(viewport={'width':411,'height':738},is_mobile=True,has_touch=True);p=await g.new_page();await p.goto('http://localhost:8080/',wait_until='networkidle');await shot(p,'guest-initial');pos=await p.locator('#msg').bounding_box();print('INPUT_POSITION',pos);assert pos and pos['y']+pos['height']<=738;print('GUEST_COUNT',await p.get_by_text('5 of 5 free searches left',exact=True).inner_text());await g.close()
  c=await signed_in_context(b,viewport={'width':411,'height':738},is_mobile=True,has_touch=True);p=await c.new_page();errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
  await p.goto('http://localhost:8080/',wait_until='networkidle');await p.evaluate("localStorage.setItem('van_private','1')");await p.reload(wait_until='networkidle');await expect(p.get_by_text("Private search, don't save to my history",exact=False)).to_be_visible(timeout=30000)
  summary=p.get_by_text('Using your saved answers — review or change',exact=True)
  if await summary.count():
   await summary.click();print('SAVED_REVIEW',await summary.locator('..').inner_text());await shot(p,'saved-answers');await summary.click()
  await say(p,'I am registered for VA care at Atlanta VA Clinic. I need individual in-person PTSD therapy near Decatur, GA, through VA.');await reveal(p);await shot(p,'va-results')
  cards=p.locator('article[data-care-option-key]');before=await cards.evaluate_all('(es)=>es.map(e=>e.dataset.careOptionKey)');print('INITIAL_CARDS',len(before));print('FIRST_CARD',await cards.first.inner_text());print('PHONE_HREF',await cards.first.locator('a[href^="tel:"]').get_attribute('href'))
  await cards.first.get_by_role('button',name='Show full details').click();await cards.first.locator('summary').click();await cards.first.scroll_into_view_if_needed();await shot(p,'expanded-card');print('EXPANDED_HAS_HOURS', 'Hours may not be accurate' in await cards.first.inner_text());await cards.first.locator('summary').click()
  await say(p,'Actually, phone appointments only.');await p.keyboard.press('Escape');print('OLD_CARDS_AFTER_CHANGE',await cards.count());assert await cards.count()==0;assert await p.get_by_role('region',name='Your care card',exact=True).count()==0;await p.locator('#care-options-heading').scroll_into_view_if_needed();await shot(p,'awaiting-updated-consent')
  await reveal(p);await shot(p,'new-phone-results');print('NEW_PHONE_CARDS',await cards.count())
  await p.get_by_role('navigation',name='Results sections').get_by_role('button',name=__import__('re').compile('^Next steps')).click();fac=p.get_by_role('region',name='Your VA facility',exact=True);await fac.scroll_into_view_if_needed();await shot(p,'facility-contact');print('FACILITY_PHONE',await fac.locator('a[href^="tel:"]').get_attribute('href'));assert 'ext.' not in await fac.locator('a[href^="tel:"]').get_attribute('href')
  await fac.get_by_role('button',name='Not my facility?',exact=False).click();assert await p.locator('#msg-big').input_value()=='My VA facility is actually ';await p.keyboard.press('Escape')
  for width in [320,390,411,768,1280]:
   await p.set_viewport_size({'width':width,'height':738 if width<768 else 900});assert not await p.evaluate('document.documentElement.scrollWidth>innerWidth');print('NO_OVERFLOW',width)
  await p.set_viewport_size({'width':320,'height':738});await p.evaluate("document.documentElement.dataset.text='xlarge'");await p.evaluate('scrollTo(0,0)');await shot(p,'large-text-320');print('LARGE_NO_OVERFLOW',not await p.evaluate('document.documentElement.scrollWidth>innerWidth'))
  print('RUNTIME_ERRORS',errors);assert not errors;await c.close()
  c=await signed_in_context(b,viewport={'width':411,'height':738},is_mobile=True,has_touch=True);p=await c.new_page();await p.goto('http://localhost:8080/',wait_until='networkidle');await p.evaluate("localStorage.setItem('van_private','1')");await p.reload(wait_until='networkidle');await expect(p.get_by_text("Private search, don't save to my history",exact=False)).to_be_visible(timeout=30000)
  await say(p,'I need individual in-person PTSD counseling with a community provider in Atlanta, GA. I am self-pay.');await reveal(p);await shot(p,'community-results')
  cards=p.locator('article[data-care-option-key]');first=await cards.evaluate_all('(es)=>es.map(e=>e.dataset.careOptionKey)');await cards.first.scroll_into_view_if_needed();await shot(p,'community-card');await cards.first.get_by_role('button',name='Show full details').click();assert await cards.first.get_by_role('link',name='Visit provider website').count()+await cards.first.get_by_text('Provider website not listed by the source.',exact=False).count()>0;await cards.first.get_by_role('button',name='Show less').click()
  print('COMPACT_CARD_HEIGHT', (await cards.first.bounding_box())['height']);assert await cards.first.locator('details').count()==0
  await say(p,'Show me different options.');await p.keyboard.press('Escape');assert await cards.count()==0;await reveal(p);second=await cards.evaluate_all('(es)=>es.map(e=>e.dataset.careOptionKey)');assert not set(first)&set(second);print('DIFFERENT_OPTIONS_NO_REPEATS',len(second))
  await say(p,'Actually, telehealth only.');await p.keyboard.press('Escape');assert await cards.count()==0;await reveal(p);await shot(p,'community-refinement')
  print('COMMUNITY_REFINEMENT_CARDS',await cards.count())
  await say(p,'Right now I have chest tightness and I can hardly breathe.');assert await cards.count()==0;await expect(p.get_by_role('alert').filter(has_text='This could be a medical emergency')).to_be_visible();await shot(p,'emergency')
  await say(p,'The paramedics checked me. I am okay now and want PTSD counseling.');await p.keyboard.press('Escape');assert await p.get_by_role('alert').filter(has_text='This could be a medical emergency').count()==0;print('EMERGENCY_RECOVERY_CLEARS_ALERT',True)
  await c.close();await b.close()
if __name__ == '__main__':
 asyncio.run(main())
