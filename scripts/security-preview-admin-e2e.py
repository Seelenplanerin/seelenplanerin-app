"""Read-only sandbox acceptance; no real passwords, customer login, writes or sending."""
import json, os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
BASE = os.getenv('PREVIEW_URL', 'https://8081-ia4qzma8m5vxkwvxkb6r2-64b733ed.us5.manus.computer').rstrip('/')
OUT = Path(os.getenv('PREVIEW_REPORT_DIR', str(Path(__file__).resolve().parents[1] / 'docs/security-review-20261201')))
OUT.mkdir(parents=True, exist_ok=True)
report = {'base': BASE, 'admin': [], 'errors': [], 'liveChanges': False}
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])
    for spoof in [False, True]:
        context = browser.new_context(viewport={'width': 375, 'height': 812}, is_mobile=True, has_touch=True)
        if spoof:
            context.add_init_script("localStorage.setItem('admin_auth','true'); localStorage.setItem('isAdmin','true'); localStorage.setItem('admin_token','forged-local-test-value');")
        page = context.new_page()
        page.on('pageerror', lambda error: report['errors'].append(str(error)))
        api_requests = []
        page.on('request', lambda req: api_requests.append(req.url) if '/api/' in req.url else None)
        page.goto(BASE + '/admin', wait_until='networkidle')
        expect(page.get_by_label('Serverseitiges Adminpasswort', exact=True)).to_be_visible()
        expect(page.get_by_role('button', name='Anmelden', exact=True)).to_be_visible()
        assert not any(x in url for url in api_requests for x in ['communityUsers.list', 'push.history', 'academy.listWaitlist', 'meditations.listAll']), api_requests
        report['admin'].append({'spoofedLocalFlags': spoof, 'serverPasswordRequired': True, 'dashboardNotMounted': True})
        page.screenshot(path=str(OUT / ('admin-local-spoof-blocked.png' if spoof else 'admin-server-login.png')))
        context.close()
    browser.close()
assert not report['errors'], report['errors']
(OUT / 'admin-preview-acceptance.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)
