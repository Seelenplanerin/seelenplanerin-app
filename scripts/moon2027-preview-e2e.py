"""Unveröffentlichter Browsernachtest: keine echten Logins, Buchungen, Nachrichten oder Backendwrites."""
import json, os, re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT = Path(__file__).resolve().parents[1]
BASE = os.getenv('PREVIEW_URL', 'https://8081-ia4qzma8m5vxkwvxkb6r2-64b733ed.us5.manus.computer').rstrip('/')
OUT = Path(os.getenv('PREVIEW_REPORT_DIR', str(ROOT / 'docs/preview-checks/moon2027')))
RAW = json.loads((ROOT/'data/moon-calendar-2027.json').read_text())
ORIGINAL = json.loads((ROOT/'data/redesign/seelenplan-original.json').read_text())
INIT = "window.__opens=[];window.open=(url)=>{window.__opens.push(url);return null;};"
report = {'base':BASE,'details':[],'yearCircle':[],'home':[],'layouts':[],'errors':[],'realLogin':False,'liveChanges':False}

def add_context(browser, width=375, fixed=None):
    ctx = browser.new_context(viewport={'width':width,'height':812 if width<700 else 900}, timezone_id='Europe/Berlin')
    ctx.add_init_script(INIT)
    if fixed:
        ctx.add_init_script("""(() => {const D=Date;const fixed=D.parse(FIXED);class PreviewDate extends D {constructor(...a){super(...(a.length?a:[fixed]));}static now(){return fixed;}}window.Date=PreviewDate;})()""".replace('FIXED',json.dumps(fixed)))
    page = ctx.new_page()
    page.on('pageerror', lambda e:report['errors'].append({'url':page.url,'fixedClock':fixed,'error':str(e)}))
    return ctx,page

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    OUT.mkdir(parents=True,exist_ok=True)
    for width in [375,1280]:
        ctx,page = add_context(browser,width)
        page.goto(BASE+'/lara',wait_until='networkidle')
        expect(page.get_by_text('Der Inbound-Effekt',exact=True)).to_be_visible()
        expect(page.get_by_text('Kostenloses Webinar mit Meditation, 43 Minuten',exact=True)).to_be_visible()
        page.get_by_role('button',name='Platz sichern',exact=True).click()
        assert page.evaluate('window.__opens.at(-1)') == 'https://www.seelenplanerin.de/inbound-termine'
        assert page.get_by_role('button',name='Zum Set',exact=True).count() == 5
        page.get_by_role('button',name=re.compile('^Shop')).click()
        assert page.evaluate('window.__opens.at(-1)') == 'https://dieseelenplanerin.de/shop'
        body = page.inner_text('body')
        assert not re.search(r'\d[\d,.]*\s*€',body)
        sets = {r['passendes_set']['name']:r['passendes_set'] for r in RAW['mond'] if 'passendes_set' in r}
        for name,product in sets.items():
            assert name in body
            page.get_by_test_id('ritual-set-'+name).get_by_role('button',name='Zum Set',exact=True).click()
            assert page.evaluate('window.__opens.at(-1)') == product['link']
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.screenshot(path=str(OUT/f'{width}-mit-lara.png'),full_page=True)
        page.goto(BASE+'/mond',wait_until='networkidle')
        expect(page.get_by_role('button',name='Alle Rituale',exact=True)).to_be_visible()
        page.get_by_role('button',name='Alle 49',exact=True).click()
        body = page.inner_text('body')
        for event in RAW['mond']:
            assert event['uhrzeit']+' Uhr' in body
            assert event.get('titel',event.get('impuls')) in body
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.get_by_role('button').filter(has=page.get_by_role('heading',name='Mein erster Schritt',exact=True)).click()
        expect(page).to_have_url(re.compile('/ritual-2027/mond-2027-01-07$'))
        page.goto(BASE+'/mond',wait_until='networkidle')
        page.screenshot(path=str(OUT/f'{width}-mondkalender.png'),full_page=True)
        report['layouts'].append({'width':width,'webinar':True,'fiveSetTargets':True,'shopFallback':True,'all49Rendered':True,'calendarNavigation':True,'noPrices':True})
        print(f'Layout {width}: bestanden',flush=True)
        ctx.close()
    ctx,page = add_context(browser)
    for event in RAW['mond']:
        response = page.goto(BASE+'/ritual-2027/mond-'+event['datum'],wait_until='networkidle')
        assert response.status == 200
        body = page.inner_text('body')
        assert RAW['hinweis'] in body
        if 'titel' in event:
            for text in [event['titel'],event['worum'],event['dein_satz'],*event['schritte'],event['passendes_set']['name'],event['passendes_set']['inhalt'],event['dazu_passt']['name']]:
                assert text in body,(event['datum'],text)
            assert page.get_by_role('button',name='Zum Set',exact=True).count() == 1
            page.get_by_role('button',name='Zum Set',exact=True).click()
            assert page.evaluate('window.__opens.at(-1)') == event['passendes_set']['link']
            page.get_by_role('link',name=event['dazu_passt']['name'],exact=True).click()
            assert page.evaluate('window.__opens.at(-1)') == event['dazu_passt']['link']
        else:
            assert event['impuls'] in body
            assert page.get_by_role('button',name='Zum Set',exact=True).count() == 0
        assert not re.search(r'\d[\d,.]*\s*€',body)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        report['details'].append({'datum':event['datum'],'phase':event['phase'],'originalContent':True})
        if event['datum'] in ['2027-01-07','2027-01-15','2027-08-02','2027-12-27']:
            page.screenshot(path=str(OUT/('ritual-'+event['datum']+'.png')),full_page=True)
        if len(report['details'])%10 == 0:
            print(f"Mond-Detailseiten {len(report['details'])}/49 bestanden",flush=True)
    for event in RAW['jahreskreis']:
        page.goto(BASE+'/ritual-2027/jahreskreis-'+event['datum'],wait_until='networkidle')
        body = page.inner_text('body')
        assert event['name'] in body
        assert RAW['hinweis'] in body
        assert '2026' not in body
        assert page.get_by_role('button',name='Zum Set',exact=True).count() == 1
        assert page.get_by_test_id('ritual-accessory-2027').count() == 0
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        report['yearCircle'].append({'datum':event['datum'],'name':event['name'],'existingRitualAndSet':True})
    ctx.close()
    print('49 Mond- und neun Jahreskreisdetails bestanden',flush=True)
    for fixed,visible in [('2027-01-03T22:59:00Z',False),('2027-01-03T23:00:00Z',True),('2027-01-07T22:59:00Z',True),('2027-01-07T23:00:00Z',False)]:
        ctx,page = add_context(browser,fixed=fixed)
        page.goto(BASE,wait_until='networkidle')
        tile = page.get_by_test_id('next-ritual-preview')
        if visible:
            expect(tile).to_be_visible()
            assert 'Mein erster Schritt' in tile.inner_text()
            tile.get_by_role('button').click()
            expect(page).to_have_url(re.compile('/ritual-2027/mond-2027-01-07$'))
        else:
            expect(tile).to_have_count(0)
        report['home'].append({'fixed':fixed,'ritualVisible':visible})
        ctx.close()
    for event in [RAW['mond'][0], RAW['mond'][1], RAW['mond'][24], RAW['mond'][-1]]:
        ctx,page = add_context(browser,fixed=event['datum']+'T12:00:00Z')
        page.goto(BASE+'/mond',wait_until='networkidle')
        assert event['phase'] in page.inner_text('body')
        assert event['uhrzeit']+' Uhr · Europe/Berlin' in page.inner_text('body')
        ctx.close()
    ctx,page = add_context(browser)
    page.goto(BASE+'/seelenplan',wait_until='networkidle')
    assert page.get_by_test_id('webinar-inbound').count() == 0
    page.get_by_role('button',name='Meinen Seelenplan öffnen',exact=True).click()
    for q in ORIGINAL['F'][:5]:
        page.get_by_role('button',name=q[2][0][1],exact=True).click()
    page.get_by_role('button',name='Karte 1',exact=True).click()
    expect(page.get_by_role('heading',name='Mein Seelenplan',exact=True)).to_be_visible()
    expect(page.get_by_test_id('webinar-inbound')).to_be_visible()
    page.get_by_role('button',name='Platz sichern',exact=True).click()
    assert page.evaluate('window.__opens.at(-1)') == 'https://www.seelenplanerin.de/inbound-termine'
    report['planWebinar'] = True
    ctx.close()
    browser.close()
assert len(report['details']) == 49
assert len(report['yearCircle']) == 9
assert not report['errors'],report['errors']
(OUT/'acceptance.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(report,ensure_ascii=False,indent=2),flush=True)
