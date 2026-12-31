"""Browser checks for shared links (run by hand; needs Python Playwright):
  npm run build && DATA_DIR=$(mktemp -d) NODE_ENV=production PORT=3100 npx tsx server.ts &
  python3 scripts/e2e-links.py http://localhost:3100 [screenshot-dir]
External requests are blocked; the routing service answers late, so a stale route can show up.
"""
import json, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3100'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
OLD = [193, 752, 28]
BUNDLE = Path(__file__).resolve().parent.parent / 'src' / 'data' / 'galleries.json'
failed = []


def check(name, ok, detail=''):
    print(('✔ ' if ok else '✘ ') + name + ('' if ok else f'  {detail}'))
    if not ok:
        failed.append(name)


SERVER_ONLY = 999001  # a gallery the server knows and the bundled list does not


def slow_routing(delay_ms, first_only):
    """Routing requests fail late, inside the page, so only the chosen calls are delayed."""
    return (
        "(()=>{const real=window.fetch;let n=0;window.fetch=async(u,o)=>{"
        "if(String(u).includes('project-osrm')){const route=String(u).includes('/route/');"
        f"const slow={'route&&n++===0' if first_only else 'true'};"
        f"await new Promise(r=>setTimeout(r,slow?{delay_ms}:0));throw new Error('offline')}}"
        "return real(u,o)}})()"
    )


def page_for(browser, old_tour=False, width=1280, height=800, dark=False, seed_extra=None, init=None, galleries=None):
    ctx = browser.new_context(viewport={'width': width, 'height': height}, locale='fa-IR', service_workers='block')
    seed = {}
    if old_tour:
        seed.update({'gallerygardi_selected_ids': OLD, 'gallerygardi_ordered_ids': OLD, 'gallerygardi_start_id': 193})
    if dark:
        seed['gallerygardi_dark_mode'] = True
    seed.update(seed_extra or {})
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
    if init:
        ctx.add_init_script(init)
    if galleries:
        def changed(route):
            body = route.fetch().json()
            route.fulfill(json=galleries(body))
        ctx.route('**/api/galleries', changed)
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

    def with_server_only(body):
        base = next(g for g in body if g['id'] == 24)
        return body + [dict(base, id=SERVER_ONLY, name='Test Space', nameFa='گالری آزمون', address='تهران، آزمون', addressFa='تهران، آزمون', lat=35.7301, lng=51.4502, instagram='', phone='')]

    # Review of 1.233: a saved tour holding a gallery newer than the bundle must still get a route.
    saved = [193, 752, SERVER_ONLY]
    page = page_for(browser, seed_extra={'gallerygardi_selected_ids': saved, 'gallerygardi_ordered_ids': saved},
                    init=slow_routing(1500, False), galleries=with_server_only)
    page.goto(f'{BASE}/')
    page.wait_for_timeout(6000)
    check('saved tour keeps its route when the server list arrives first', 'توالی توقف‌ها' in panel(page), panel(page)[:200].replace('\n', ' | '))

    # Review of 1.233: a late restore must not undo a shared link with the same galleries.
    page = page_for(browser, seed_extra={'gallerygardi_selected_ids': OLD, 'gallerygardi_ordered_ids': OLD},
                    init=slow_routing(5000, True))
    page.goto(f'{BASE}/?g=28,752,193&mode=walk')
    page.wait_for_timeout(8000)
    order = stored(page, 'gallerygardi_ordered_ids')
    check('a late restore does not undo a shared link with the same galleries', order and order[0] == 28, str(order))

    page = page_for(browser, galleries=with_server_only)
    page.goto(f'{BASE}/?gallery={SERVER_ONLY}')
    page.wait_for_timeout(3000)
    first = page.get_by_role('dialog').count()
    page.reload()
    page.wait_for_timeout(3000)
    check('link to a gallery newer than the bundle survives a refresh', first == 1 and page.get_by_role('dialog').count() == 1, f'{first}')
    page.keyboard.press('Escape')
    page.wait_for_timeout(500)
    check('closing the gallery removes it from the address', 'gallery=' not in page.url, page.url)

    page = page_for(browser, galleries=lambda body: [g for g in body if g['id'] != 193])
    page.goto(f'{BASE}/?gallery=193')
    page.wait_for_timeout(4000)
    check('a gallery removed on the server does not open from the bundle', page.get_by_role('dialog').count() == 0)

    page = page_for(browser)
    page.goto(f'{BASE}/?gallery=193')
    page.wait_for_timeout(3000)
    check('the gallery dialog has a name and takes focus', page.evaluate(
        "(()=>{const d=document.querySelector('[role=dialog]');return !!d&&!!d.getAttribute('aria-label')&&d.contains(document.activeElement)})()"))

    page = page_for(browser)
    page.goto(f'{BASE}/?gallery=999999999')
    page.wait_for_timeout(4000)
    check('unknown gallery id opens nothing and does not crash', page.get_by_role('dialog').count() == 0 and not page.errors, str(page.errors[:2]))

    # A saved tour must show the shows the server knows now, not the ones frozen in the bundle.
    def newer_shows(body):
        out = []
        for g in body:
            if g['id'] == 28:
                g = dict(g, activeExhibition=dict(g.get('activeExhibition') or {}, title='نمایشگاه تازه آزمون', titleFa='نمایشگاه تازه آزمون'))
            if g['id'] == 752:
                g = {k: v for k, v in g.items() if k != 'activeExhibition'}
                g['exhibitions'] = []
            out.append(g)
        return out

    bundled = {g['id']: g for g in json.load(open(BUNDLE, encoding='utf-8'))}
    gone_title = (bundled[752].get('activeExhibition') or {}).get('title', '')
    page = page_for(browser, old_tour=True, galleries=newer_shows)
    page.goto(f'{BASE}/')
    page.wait_for_timeout(5000)
    text = panel(page)
    check('saved tour shows the show the server has now', 'نمایشگاه تازه آزمون' in text, text[:600].replace('\n', ' | '))
    if gone_title:
        check('saved tour drops a show the server no longer has', gone_title not in text, gone_title)
    else:
        print('- skipped: gallery 752 has no show in the bundle today')

    browser.close()

if failed:
    sys.exit(f'{len(failed)} browser check(s) failed')
print('all browser checks passed')
