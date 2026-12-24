"""Browser checks for shared links (run by hand; needs Python Playwright):
  npm run build && DATA_DIR=$(mktemp -d) NODE_ENV=production PORT=3100 npx tsx server.ts &
  python3 scripts/e2e-links.py http://localhost:3100 [screenshot-dir]
External requests are blocked; the routing service answers late, so a stale route can show up.
"""
import json, sys, time
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3100'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
OLD = [193, 752, 28]
failed = []


def check(name, ok, detail=''):
    print(('✔ ' if ok else '✘ ') + name + ('' if ok else f'  {detail}'))
    if not ok:
        failed.append(name)


def page_for(browser, old_tour=False, width=1280, height=800, dark=False):
    ctx = browser.new_context(viewport={'width': width, 'height': height}, locale='fa-IR', service_workers='block')
    seed = {}
    if old_tour:
        seed.update({'gallerygardi_selected_ids': OLD, 'gallerygardi_ordered_ids': OLD, 'gallerygardi_start_id': 193})
    if dark:
        seed['gallerygardi_dark_mode'] = True
    ctx.add_init_script(
        "if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');"
        f"for(const [k,v] of Object.entries({json.dumps(seed)}))localStorage.setItem(k,JSON.stringify(v));}}"
    )

    def handle(route):
        url = route.request.url
        if url.startswith(BASE):
            return route.continue_()
        if 'project-osrm' in url:
            time.sleep(0.4)  # late answer, then the app falls back to its own estimate
        return route.abort()

    ctx.route('**/*', handle)
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.errors = errors
    return page


def stored(page, key):
    return page.evaluate(f"JSON.parse(localStorage.getItem('{key}') || 'null')")


def panel(page):
    return page.evaluate("document.getElementById('route-summary-section')?.innerText || ''")


with sync_playwright() as p:
    browser = p.chromium.launch()

    # Bug seen on 3 Dey 1405: ?g=<one id> kept the previous 3-stop route on screen.
    page = page_for(browser, old_tour=True)
    page.goto(f'{BASE}/?g=193')
    page.wait_for_timeout(5000)
    text = panel(page)
    check('one-gallery shared link drops the previous route', 'توالی توقف‌ها' not in text, text[:300].replace('\n', ' | '))

    page = page_for(browser, old_tour=True)
    page.goto(f'{BASE}/?g=24,443')
    page.wait_for_timeout(5000)
    text = panel(page)
    check('two-gallery shared link shows its own route, not the old one', 'توالی توقف‌ها (۲ گالری)' in text, text[:300].replace('\n', ' | '))

    for width, height, dark, lang in [(360, 780, False, ''), (360, 780, True, ''), (1280, 800, False, ''), (1280, 800, True, ''), (360, 780, False, '/en')]:
        tag = f"{width}{'-dark' if dark else ''}{'-en' if lang else ''}"
        page = page_for(browser, old_tour=True, width=width, height=height, dark=dark)
        page.goto(f'{BASE}{lang}/?gallery=193&utm_source=gal_193')
        dialog = page.get_by_role('dialog')
        try:
            dialog.first.wait_for(timeout=8000)
            opened = True
        except Exception:
            opened = False
        check(f'[{tag}] gallery link opens that gallery', opened and any(n in dialog.first.inner_text().lower() for n in ('e1 gallery', 'ایوان')))
        page.wait_for_timeout(1200)
        check(f'[{tag}] gallery link leaves the visitor tour alone', stored(page, 'gallerygardi_selected_ids') == OLD, str(stored(page, 'gallerygardi_selected_ids')))
        check(f'[{tag}] no page errors', not page.errors, str(page.errors[:2]))
        overflow = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
        check(f'[{tag}] no sideways scroll', overflow <= 0, f'{overflow}px')
        if SHOTS:
            page.screenshot(path=f'{SHOTS}/gallery-{tag}.png')

    page = page_for(browser)
    page.goto(f'{BASE}/?gallery=999999999')
    page.wait_for_timeout(4000)
    check('unknown gallery id opens nothing and does not crash', page.get_by_role('dialog').count() == 0 and not page.errors, str(page.errors[:2]))

    browser.close()

if failed:
    sys.exit(f'{len(failed)} browser check(s) failed')
print('all browser checks passed')
