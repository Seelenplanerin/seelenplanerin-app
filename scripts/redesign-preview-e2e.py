"""Read-only preview acceptance. No real login, posting, booking, push or mail.
Run: python scripts/redesign-preview-e2e.py
"""
import json, os
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = os.getenv('PREVIEW_URL', 'https://8081-ia4qzma8m5vxkwvxkb6r2-64b733ed.us5.manus.computer').rstrip('/')
OUT = Path(os.getenv('PREVIEW_REPORT_DIR', str(ROOT / 'docs/preview-checks')))
OUT.mkdir(parents=True, exist_ok=True)
ORIGINAL = json.loads((ROOT / 'data/redesign/seelenplan-original.json').read_text())
PLAN = 'seelenplanerin_seelenplan_v1'
HISTORY = 'seelenplanerin_seelenplan_verlauf_v1'
CARD = 'seelenplanerin_lenormand_tageskarte_v1'
INIT = """window.__opens=[];window.open=(url,target,features)=>{window.__opens.push({url,target,features});return null;};window.__permissionRequests=0;if(window.Notification){Notification.requestPermission=()=>{window.__permissionRequests++;return Promise.resolve('denied');};}"""
report = {'base': BASE, 'results': [], 'navigation': [], 'links': [], 'errors': []}

def stored(page, key):
    return page.evaluate('(key)=>JSON.parse(localStorage.getItem(key))', key)

def complete(page, variant):
    page.get_by_role('button', name='Meinen Seelenplan öffnen', exact=True).click()
    for q in ORIGINAL['F'][:4]:
        page.get_by_role('button', name=q[2][0][1], exact=True).click()
    answer = next(x[1] for x in ORIGINAL['F'][4][2] if x[0] == variant)
    page.get_by_role('button', name=answer, exact=True).click()
    page.get_by_role('button', name='Karte 1', exact=True).click()
    page.get_by_role('heading', name='Mein Seelenplan', exact=True).wait_for()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])
    for width, height in [(375, 812), (1280, 900)]:
        context = browser.new_context(viewport={'width': width, 'height': height}, timezone_id='Europe/Berlin')
        context.add_init_script(INIT)
        page = context.new_page()
        page.on('pageerror', lambda error: report['errors'].append({'url': page.url, 'error': str(error)}))
        requests = []
        page.on('request', lambda req: requests.append({'method': req.method, 'url': req.url, 'body': req.post_data}))
        page.goto(BASE, wait_until='networkidle')
        for label, path in [('Heute','/'),('Seelenplan','/seelenplan'),('Mit Lara','/lara'),('Ich','/ich')]:
            page.get_by_role('tab', name=label, exact=True).click()
            page.wait_for_timeout(250)
            assert page.url.rstrip('/').endswith(path.rstrip('/')) if path != '/' else page.url.rstrip('/') == BASE
            assert page.get_by_role('tab').count() == 4
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'Horizontal overflow'
            page.screenshot(path=str(OUT / f'{width}-{label.replace(" ", "-")}.png'))
            report['navigation'].append({'width': width, 'tab': label, 'url': page.url})
        assert page.evaluate('window.__permissionRequests') == 0
        context.close()
        for variant, offer in [('nein','klang'),('idee','akademie'),('voll','table')]:
            context = browser.new_context(viewport={'width': width, 'height': height}, timezone_id='Europe/Berlin')
            context.add_init_script(INIT)
            page = context.new_page()
            page.on('pageerror', lambda error: report['errors'].append({'url': page.url, 'error': str(error)}))
            sent = []
            page.on('request', lambda req: sent.append({'method': req.method, 'url': req.url, 'body': req.post_data}))
            page.goto(BASE + '/seelenplan', wait_until='networkidle')
            complete(page, variant)
            result = stored(page, PLAN)
            assert result['answers']['eigenes'] == variant
            assert page.get_by_role('heading', name=ORIGINAL['T'][offer][1], exact=True).count() == 1
            assert result['completed'] == []
            assert page.get_by_role('checkbox', name='Tag 2', exact=True).is_disabled()
            page.get_by_role('checkbox', name='Tag 1', exact=True).click()
            page.wait_for_timeout(100)
            assert stored(page, PLAN)['completed'] == [1]
            page.reload(wait_until='networkidle')
            page.get_by_role('heading', name='Mein Seelenplan', exact=True).wait_for()
            assert stored(page, PLAN)['completed'] == [1]
            page.screenshot(path=str(OUT / f'{width}-Ergebnis-{offer}.png'))
            for req in sent:
                assert not (req['method'] != 'GET' and '/api/' in req['url']), req
                assert not req['body'] or 'schutz' not in req['body'], req
            if width == 375 and variant == 'nein':
                page.get_by_role('button', name='Noch einmal von vorn', exact=True).click()
                assert stored(page, PLAN) == {**result, 'completed':[1]}
                complete(page, 'voll')
                assert len(stored(page, HISTORY)) == 1
                assert stored(page, HISTORY)[0]['completed'] == [1]
            report['results'].append({'width': width, 'variant': variant, 'offer': offer, 'persisted': True, 'futureLocked': True, 'answersNotTransmitted': True})
            context.close()
    context = browser.new_context(viewport={'width':375,'height':812}, timezone_id='Europe/Berlin')
    context.add_init_script(INIT)
    page = context.new_page()
    page.on('pageerror', lambda error: report['errors'].append({'url': page.url, 'error': str(error)}))
    page.goto(BASE + '/deine-karte', wait_until='networkidle')
    page.get_by_role('button', name='Meine Karte aufdecken', exact=True).wait_for()
    before = stored(page, CARD)
    assert before['revealed'] is False
    page.get_by_role('button', name='Meine Karte aufdecken', exact=True).click()
    page.get_by_text('Bedeutung', exact=True).wait_for()
    after = stored(page, CARD)
    assert before['number'] == after['number'] and after['revealed'] is True
    page.reload(wait_until='networkidle')
    page.get_by_text('Bedeutung', exact=True).wait_for()
    assert stored(page, CARD) == after
    report['card'] = {'number': after['number'], 'manualReveal': True, 'stableAfterReload': True}
    for offer in ['klang','akademie','table']:
        page.goto(BASE + '/angebot/' + offer, wait_until='networkidle')
        page.get_by_role('button', name='Mit Lara besprechen', exact=True).click()
        page.get_by_role('button', name='Infos per WhatsApp anfordern', exact=True).click()
        page.get_by_role('link', name='Alles über', exact=False).click()
        opened = page.evaluate('window.__opens')
        assert len(opened) == 3, opened
        assert opened[0]['url'] == 'https://calendly.com/hallo-seelenplanerin/30min'
        expected = 'Hallo Lara, ich komme aus deiner App und hätte gern mehr Infos: ' + ORIGINAL['T'][offer][1] + '.'
        from urllib.parse import urlparse, parse_qs
        assert parse_qs(urlparse(opened[1]['url']).query)['text'] == [expected]
        assert opened[2]['url'] == ORIGINAL['L'][offer]
        for link in opened:
            assert link['target'] == '_blank' and link['features'] == 'noopener,noreferrer'
        report['links'].append({'offer': offer, 'correctOrderAndTargets': True})
    page.goto(BASE + '/community-premium', wait_until='networkidle')
    assert 'Dieser Bereich ist für Mitglieder.' in page.inner_text('body')
    page.evaluate("localStorage.setItem('community_current_user',JSON.stringify({id:1,email:'forged@example.invalid',isActive:1}));localStorage.setItem('seelenplanerin_community_token_v1','forged-token')")
    page.reload(wait_until='networkidle')
    assert 'Dieser Bereich ist für Mitglieder.' in page.inner_text('body')
    assert 'Zyklustracker' not in page.inner_text('body')
    report['premium'] = {'anonymousBlocked': True, 'forgedStorageBlocked': True}
    assert page.evaluate('window.__permissionRequests') == 0
    context.close()
    browser.close()
report['errors'] = [json.loads(x) for x in dict.fromkeys(json.dumps(e,sort_keys=True) for e in report['errors'])]
(OUT / 'browser-acceptance.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(report, ensure_ascii=False, indent=2))
assert not report['errors'], report['errors']
