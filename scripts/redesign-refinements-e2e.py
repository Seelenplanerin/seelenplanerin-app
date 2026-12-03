"""Unveröffentlichte Vorschau: reine Browser-/Audio-Lesetests, keine echten Logins oder Sendungen."""
import json, os, time, re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
BASE = os.getenv('PREVIEW_URL', 'https://8081-ia4qzma8m5vxkwvxkb6r2-64b733ed.us5.manus.computer').rstrip('/')
OUT = Path(os.getenv('PREVIEW_REPORT_DIR', str(ROOT / 'docs/preview-checks/refinements')))
OUT.mkdir(parents=True, exist_ok=True)
ORIGINAL = json.loads((ROOT / 'data/redesign/seelenplan-original.json').read_text())
TITLES = ['Mut zur Veränderung', 'Selbstliebe']
report = {'base': BASE, 'layouts': [], 'audio': [], 'redirects': [], 'errors': []}


def complete(page):
    page.get_by_role('button', name='Meinen Seelenplan öffnen', exact=True).click()
    for q in ORIGINAL['F'][:5]:
        page.get_by_role('button', name=q[2][0][1], exact=True).click()
    page.get_by_role('button', name='Karte 1', exact=True).click()
    page.get_by_role('heading', name='Mein Seelenplan', exact=True).wait_for()


def audio_state(page):
    return page.evaluate("""() => [...document.querySelectorAll('audio')].map(a => ({
      src:a.currentSrc||a.src, paused:a.paused, time:a.currentTime,
      duration:a.duration, readyState:a.readyState, error:a.error?.message||null
    }))""")


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])
    for width, height in [(375, 812), (1280, 900)]:
        context = browser.new_context(viewport={'width': width, 'height': height}, timezone_id='Europe/Berlin',
                                      is_mobile=width < 700, has_touch=width < 700)
        page = context.new_page()
        page.on('pageerror', lambda error: report['errors'].append(str(error)))
        page.goto(BASE, wait_until='networkidle')
        hero = page.get_by_test_id('hero-home')
        expect(hero).to_be_visible()
        assert hero.bounding_box()['height'] >= 440
        expect(page.get_by_role('button', name='Meditation ', exact=False)).to_have_count(1)
        page.screenshot(path=str(OUT / f'{width}-heute.png'))
        page.get_by_role('tab', name='Seelenplan', exact=True).click()
        start = page.get_by_test_id('hero-start')
        expect(start).to_be_visible()
        assert start.bounding_box()['height'] >= height - 90
        page.screenshot(path=str(OUT / f'{width}-seelenplan-start.png'))
        complete(page)
        expect(page.get_by_role('heading', name='Deine sieben Tage', exact=True)).to_have_count(1)
        expect(page.get_by_text('Meine sieben Tage', exact=True)).to_have_count(0)
        assert page.get_by_text('Dein Satz', exact=True).evaluate('(e)=>getComputedStyle(e).textAlign') == 'center'
        for title in TITLES:
            expect(page.get_by_role('button', name=re.compile('^' + re.escape(title)))).to_have_count(1)
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.screenshot(path=str(OUT / f'{width}-seelenplan-ergebnis.png'))
        for offer in ['klang', 'akademie', 'table']:
            page.goto(BASE + '/angebot/' + offer, wait_until='networkidle')
            expect(page.get_by_role('heading', name=ORIGINAL['T'][offer][1], exact=True)).to_have_count(1)
        page.goto(BASE + '/community-premium', wait_until='networkidle')
        expect(page.get_by_text('Dieser Bereich ist für Mitglieder.', exact=True)).to_be_visible()
        expect(page.get_by_role('button', name='Anmelden', exact=True)).to_be_visible()
        assert 'Zyklustracker' not in page.inner_text('body')
        page.screenshot(path=str(OUT / f'{width}-mitgliederhinweis.png'))
        page.get_by_role('button', name='Anmelden', exact=True).click()
        page.wait_for_url('**/community')
        report['layouts'].append({'width': width, 'homeHigher': True, 'startFullHeight': True,
                                  'singleHeadings': True, 'sentenceCentered': True, 'bothMeditationsInPlan': True,
                                  'memberLoginLinked': True})
        context.close()

    # Real Chromium HTMLAudioElement playback, mobile touch viewport, no login.
    context = browser.new_context(viewport={'width':375,'height':812}, is_mobile=True, has_touch=True,
                                  timezone_id='Europe/Berlin')
    page = context.new_page()
    page.on('pageerror', lambda error: report['errors'].append(str(error)))
    page.goto(BASE + '/ich', wait_until='networkidle')
    page.get_by_role('button', name='Meine Meditationen', exact=False).click()
    page.wait_for_url('**/meditation')
    for title, expected_duration in zip(TITLES, [496, 567]):
        # Selection control is within the title's list row, distinct from the active player.
        heading = page.get_by_role('heading', name=title, exact=True).last
        row = heading.locator('..')
        opener = row.get_by_role('button')
        if opener.count():
            opener.last.click()
        else:
            heading.click()
        play = page.get_by_role('button', name='Abspielen', exact=True)
        expect(play).to_be_visible()
        play.tap()
        pause = page.get_by_role('button', name='Pause', exact=True)
        expect(pause).to_be_visible(timeout=15000)
        page.wait_for_timeout(1400)
        state = next((a for a in audio_state(page) if not a['paused']), None)
        assert state and state['time'] > 0.3 and not state['error'], audio_state(page)
        assert abs(state['duration'] - expected_duration) < 2, state
        pause.tap()
        expect(page.get_by_role('button', name='Abspielen', exact=True)).to_be_visible()
        paused = audio_state(page)
        assert all(a['paused'] for a in paused), paused
        paused_time = max(a['time'] for a in paused)
        page.wait_for_timeout(700)
        assert abs(max(a['time'] for a in audio_state(page)) - paused_time) < 0.15
        report['audio'].append({'title': title, 'duration': state['duration'], 'timeAdvanced': state['time'],
                                'playByTouch': True, 'pauseByTouch': True, 'publicWithoutLogin': True,
                                'physicalPhone': False})
        page.screenshot(path=str(OUT / ('375-audio-' + ('mut' if title == TITLES[0] else 'selbstliebe') + '.png')))
    context.close()

    # Direct bookmarks and client-side not-found must never display removed tools.
    context = browser.new_context(viewport={'width':375,'height':812})
    page = context.new_page()
    page.on('pageerror', lambda error: report['errors'].append(str(error)))
    for route in ['/runen', '/runen-screen', '/runen-quiz', '/runen/set/1', '/musik', '/aura',
                  '/heilstein-quiz', '/kerzen-quiz', '/mondtyp-quiz', '/entdecken', '/favoriten',
                  '/raunaechte', '/raunaechte-tag', '/shop', '/shop/index', '/onboarding', '/dev/theme-lab',
                  '/diese-seite-gibt-es-nicht', '/nicht/bekannt/123']:
        page.goto(BASE + route, wait_until='networkidle')
        page.wait_for_url(BASE + '/', timeout=10000)
        expect(page.get_by_role('heading', name='Dein Seelenplan', exact=True)).to_have_count(1)
        assert 'Unmatched Route' not in page.inner_text('body')
        report['redirects'].append(route)
    report['clientRedirects'] = []
    for route in ['/runen', '/unbekannte-client-seite']:
        page.evaluate("route => {history.pushState({}, '', route); window.dispatchEvent(new PopStateEvent('popstate'));}", route)
        page.wait_for_url(BASE + '/', timeout=10000)
        assert 'Unmatched Route' not in page.inner_text('body')
        report['clientRedirects'].append(route)
    page.goto(BASE + '/mond', wait_until='networkidle')
    expect(page.get_by_role('button', name='Alle Rituale', exact=True)).to_be_visible()
    assert 'im Jungfrau' not in page.inner_text('body')
    context.close()

    # The two original meditations alternate by local calendar day, stable on reload.
    report['dailyMeditations'] = []
    for day in [1, 2]:
        context = browser.new_context(viewport={'width':375,'height':812}, timezone_id='Europe/Berlin')
        context.add_init_script("""(() => {const OriginalDate=Date; const fixed=Date.UTC(2026,11,DAY,12);
          class FixedDate extends OriginalDate {constructor(...args){super(...(args.length?args:[fixed]));}
            static now(){return fixed;}}; window.Date=FixedDate;})()""".replace('DAY', str(day)))
        page = context.new_page()
        page.goto(BASE, wait_until='networkidle')
        tile = page.get_by_role('button', name='Meditation ', exact=False)
        label = tile.inner_text()
        selected = next(title for title in TITLES if title in label)
        page.reload(wait_until='networkidle')
        assert selected in tile.inner_text()
        report['dailyMeditations'].append({'day':day,'title':selected,'reloadStable':True})
        context.close()
    assert report['dailyMeditations'][0]['title'] != report['dailyMeditations'][1]['title']
    browser.close()

report['errors'] = list(dict.fromkeys(report['errors']))
(OUT / 'acceptance.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)
assert not report['errors'], report['errors']
