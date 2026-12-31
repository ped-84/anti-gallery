"""Browser checks for shared links (run by hand; needs Python Playwright):
  npm run build && DATA_DIR=$(mktemp -d) NODE_ENV=production PORT=3100 npx tsx server.ts &
  python3 scripts/e2e-links.py http://localhost:3100 [screenshot-dir]
External requests are blocked; the routing service answers late, so a stale route can show up.
"""
import json
import re, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3100'
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
OLD = [193, 752, 28]
SERVER_ONLY = 999001  # a gallery the server knows and the bundled list does not
BUNDLE = Path(__file__).resolve().parent.parent / 'src' / 'data' / 'galleries.json'
failed = []


def check(name, ok, detail=''):
    print(('✔ ' if ok else '✘ ') + name + ('' if ok else f'  {detail}'))
    if not ok:
        failed.append(name)




def slow_routing(delay_ms, first_only):
    """Routing requests fail late, inside the page, so only the chosen calls are delayed."""
    return (
        "(()=>{const real=window.fetch;let n=0;window.fetch=async(u,o)=>{"
        "if(String(u).includes('project-osrm')){const route=String(u).includes('/route/');"
        f"const slow={'route&&n++===0' if first_only else 'true'};"
        f"await new Promise(r=>setTimeout(r,slow?{delay_ms}:0));throw new Error('offline')}}"
        "return real(u,o)}})()"
    )


# A Thursday, when no verified gallery is closed, and shows that never end: the route checks then
# do not depend on the day they are run or on what the last data sync brought.
THURSDAY = '2026-12-31T16:30:00+03:30'
ON_SHOW = OLD + [24, 443, SERVER_ONLY]


def on_show(body):
    def current(g):
        show = dict(g.get('activeExhibition') or {'eventId': g['id'], 'title': 'نمایشگاه آزمون', 'artist': ''},
                    openingDate='', closingDate='29 اسفند 1499', fullDateRange='')
        return dict(g, activeExhibition=show, exhibitions=[show])
    return [current(g) if g['id'] in ON_SHOW else g for g in body]


def page_for(browser, old_tour=False, width=1280, height=800, dark=False, seed_extra=None, init=None, galleries=None, now=THURSDAY):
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
    def changed(route):
        body = on_show(route.fetch().json())
        route.fulfill(json=galleries(body) if galleries else body)
    ctx.route('**/api/galleries', changed)
    page = ctx.new_page()
    page.clock.set_fixed_time(now)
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

    # Route rule (10 Dey 1405): only a gallery that is open today and has a current show.
    def no_show(*ids):
        return lambda body: [dict({k: v for k, v in g.items() if k != 'activeExhibition'}, exhibitions=[]) if g['id'] in ids else g for g in body]

    def aside(page):
        loc = page.get_by_test_id('set-aside')
        return loc.first.inner_text() if loc.count() else ''

    for width, dark, lang, button, stops in [(390, False, '', 'با این حال در مسیر بگذار', 'توالی توقف‌ها (۳ گالری)'),
                                             (390, True, '/en', 'Add to the route anyway', 'Stops Sequence (3)')]:
        tag = f"{width}{'-dark-en' if lang else ''}"
        page = page_for(browser, old_tour=True, width=width, height=844, dark=dark, galleries=no_show(752))
        page.goto(f'{BASE}{lang}/')
        page.wait_for_timeout(5000)
        tab = 'Map & Route' if lang else 'نقشه و مسیر'
        page.get_by_role('button', name=tab).click()  # on a phone the route has its own tab
        page.wait_for_timeout(1000)
        check(f'[{tag}] a gallery without a show is left out, with its reason',
              ('نمایشگاهی ثبت نشده' if not lang else 'No exhibition listed') in aside(page) and stops not in panel(page), panel(page)[-400:].replace('\n', ' | '))
        if SHOTS:
            page.locator('#route-summary-section').screenshot(path=f'{SHOTS}/aside-{tag}.png')
        page.get_by_role('button', name=button).click()
        page.wait_for_timeout(2500)
        check(f'[{tag}] the button puts it in the route', stops in panel(page) and not aside(page), panel(page)[-400:].replace('\n', ' | '))
        if SHOTS:
            page.locator('#route-summary-section').screenshot(path=f'{SHOTS}/anyway-{tag}.png')
        page.reload()
        page.wait_for_timeout(5000)
        page.get_by_role('button', name=tab).click()
        page.wait_for_timeout(1000)
        check(f'[{tag}] it stays in the route after a reload', stops in panel(page) and not aside(page), panel(page)[-400:].replace('\n', ' | '))
        overflow = page.evaluate('document.documentElement.scrollWidth - window.innerWidth')
        check(f'[{tag}] no sideways scroll or errors with the list', overflow <= 0 and not page.errors, f'{overflow}px {page.errors[:2]}')

    def ended(body):  # dates only: emptying 193 would hand it over to its twin record, 470
        def past(g):
            shows = [dict(e, closingDate='1 فروردین 1400', fullDateRange='') for e in g.get('exhibitions') or []]
            return dict(g, exhibitions=shows, activeExhibition=shows[0] if shows else None)
        return [past(g) if g['id'] in OLD + [470] else g for g in body]

    page = page_for(browser, old_tour=True, galleries=ended)
    page.goto(f'{BASE}/')
    page.wait_for_timeout(5000)
    text = panel(page)
    check('all left out: no route, only the list', 'توالی توقف‌ها' not in text and 'بیرون از مسیر (۳ گالری)' in text and not page.errors, text[-400:].replace('\n', ' | '))
    page2 = page_for(browser, old_tour=True, galleries=no_show(752, 193))
    page2.goto(f'{BASE}/')
    page2.wait_for_timeout(5000)
    check('one gallery left: says a route needs two', 'دست‌کم ۲ گالری' in panel(page2), panel(page2)[-500:].replace('\n', ' | '))
    check('the bottom bar does not offer a route then', page.get_by_role('button', name='حداقل').count() == 1)

    page = page_for(browser, old_tour=True, now='2027-01-02T16:30:00+03:30')  # Saturday, 12 Dey
    page.goto(f'{BASE}/')
    page.wait_for_timeout(5000)
    check('closed today is left out on a Saturday', 'امروز تعطیل است' in aside(page), panel(page)[-400:].replace('\n', ' | '))

    # A phone browser opens only 4 stops of a Google Maps link, so a longer route comes in parts.
    five = [193, 752, 28, 24, 443]
    seed_five = {'gallerygardi_selected_ids': five, 'gallerygardi_ordered_ids': five, 'gallerygardi_start_id': 193}
    phone = "Object.defineProperty(navigator,'userAgent',{get:()=>'Mozilla/5.0 (Linux; Android 15) Mobile'})"
    for tag, init, want in (('phone', phone, 2), ('desktop', None, 1)):
        page = page_for(browser, seed_extra=seed_five, init=init)
        page.goto(f'{BASE}/')
        page.wait_for_timeout(5000)
        links = [a.get_attribute('href') for a in page.get_by_test_id('maps-part').all()]
        stops_in = [len(re.findall(r'%7C', h)) + 1 + (1 if 'waypoints=' in h else 0) for h in links]
        check(f'[{tag}] five stops: every stop is in a Google Maps link', len(links) == want and sum(stops_in) == 5, f'{links}')

    # Choosing another day: a show that opens tomorrow enters the route when the visit is for Friday.
    def opens_friday(body):
        return [dict(g, activeExhibition=dict(g['activeExhibition'], openingDate='جمعه ۱۱ دی'), exhibitions=[])
                if g['id'] == 752 and g.get('activeExhibition') else g for g in body]

    page = page_for(browser, old_tour=True, galleries=opens_friday)
    page.goto(f'{BASE}/')
    page.wait_for_timeout(5000)
    before = aside(page)
    page.get_by_role('button', name='امروز، پنجشنبه ۱۰ دی').first.click()
    page.get_by_role('option', name='فردا، جمعه ۱۱ دی').or_(page.get_by_role('button', name='فردا، جمعه ۱۱ دی')).first.click()
    page.wait_for_timeout(4000)
    check('a show opening tomorrow is set aside today and routed for Friday',
          'هنوز باز نشده' in before and not aside(page) and 'توالی توقف‌ها (۳ گالری)' in panel(page),
          f'before {before[:120]!r} after {aside(page)[:120]!r} {panel(page)[-200:]}')

    # Findings of the 1.255 review.
    button = 'با این حال در مسیر بگذار'
    stops = 'توالی توقف‌ها (۴ گالری)'

    # A ready tour with a stop that the route sets aside (its show opens tomorrow).
    # Ready tours come from the week's openings, so give the Karimkhan stops fixed ones: without
    # that the tour (and this check) disappears whenever the synced data has a quiet week.
    def this_week(body):
        def show(g):
            opening = 'جمعه ۱۱ دی' if g['id'] == 24 else 'پنجشنبه ۱۰ دی'
            one = dict(g.get('activeExhibition') or {'eventId': g['id'], 'title': 'نمایشگاه آزمون', 'artist': ''},
                       openingDate=opening, closingDate='29 اسفند 1499', fullDateRange='')
            return dict(g, activeExhibition=one, exhibitions=[one])
        def undated(g):  # no other opening may move the week the tour is built from
            one = g.get('activeExhibition')
            return dict(g, activeExhibition=dict(one, openingDate=''), exhibitions=[]) if one else g

        return [show(g) if g['id'] in (65, 443, 24, 406) else undated(g) for g in body]

    page = page_for(browser, galleries=this_week)
    page.goto(f'{BASE}/')
    page.wait_for_timeout(5000)
    labels = page.locator('button:visible', has_text='(').all_inner_texts()
    tour = None
    for label in [t for t in labels if t.strip().endswith(')') and ' و ' in t and 'نقشه و مسیر' not in t]:
        tour = page.get_by_role('button', name=label.strip(), exact=True).first
        tour.click()
        page.wait_for_timeout(2500)
        if aside(page):
            break
    def stops_now():
        return page.evaluate("JSON.parse(localStorage.getItem('gallerygardi_ordered_ids') || '[]')")

    # The tour belongs to Friday's openings, so tapping it on Thursday plans the visit for Friday.
    def pick_day(now_label, label):
        page.get_by_role('button', name=now_label).first.click()
        page.get_by_role('option', name=label).or_(page.get_by_role('button', name=label)).first.click()
        page.wait_for_timeout(3000)

    today, friday = 'امروز، پنجشنبه ۱۰ دی', 'فردا، جمعه ۱۱ دی'
    check('a ready tour of tomorrow\'s openings plans the visit for tomorrow',
          page.get_by_role('button', name=friday).count() > 0 and 24 in stops_now() and not aside(page),
          f'{labels[:12]} route {stops_now()} aside {aside(page)[:120]!r}')
    pick_day(friday, today)
    left = page.get_by_test_id('set-aside').get_by_role('button', name=button)
    if left.count():
        left.first.click()
        page.wait_for_timeout(2500)
        tour.click()
        page.wait_for_timeout(3000)
    anyway = page.evaluate("JSON.parse(localStorage.getItem('artgasht_route_anyway') || '[]')")
    check('a put-back gallery stays in the route when the ready tour is tapped again',
          24 in stops_now(), f'anyway {anyway} route {stops_now()} | {panel(page)[-300:]}')

    # A second rebuild before the first one ends (slow routing) must not fall back to evening traffic.
    def weekend_on():
        button = page.locator('#route-summary-section button', has_text='(تعطیلات)').first
        return button.count() > 0 and 'text-[#F76B1C]' in (button.get_attribute('class') or '')

    check('a shared Friday route is timed as weekend traffic on slow routing', weekend_on(), panel(page)[:200])
    page.get_by_role('button', name='پاک کردن همه').or_(page.get_by_role('button', name='حذف همه')).first.click()
    page.wait_for_timeout(1500)
    check('clearing the plan starts from today again', page.get_by_role('button', name=friday).count() == 0)

    # «رو به پایان»: one tap from the home page shows only shows in their last five days.
    def one_closing(body):
        def dated(g, closing):
            one = dict(g.get('activeExhibition') or {}, eventId=g['id'], title='نمایشگاه آزمون', artist='',
                       openingDate='جمعه 4 دی 1405', closingDate=closing, fullDateRange='')
            return dict(g, activeExhibition=one, exhibitions=[one])
        return [dated(g, '12 دی 1405' if g['id'] == 752 else '29 اسفند 1405') if g.get('activeExhibition') else g for g in body]

    page = page_for(browser, galleries=one_closing)
    page.goto(f'{BASE}/')
    page.wait_for_timeout(5000)
    chip = page.get_by_role('group', name='فیلتر بر اساس موضوع').get_by_role('button', name='رو به پایان')
    check('the ending-soon chip says how many', chip.count() == 1 and '۱' in chip.inner_text(), str(chip.count()))
    chip.click()
    page.wait_for_timeout(1500)
    cards = page.locator('text=روزهای پایانی').count()
    group = page.get_by_role('group', name='فیلتر بر اساس موضوع').inner_text()
    check('one tap lists the ending show only', chip.get_attribute('aria-pressed') == 'true' and cards >= 1 and 'همهٔ موضوع‌ها\n۱' in group,
          f'{cards} {group!r}')
    page.screenshot(path='/tmp/ag-view/closing-390.png', full_page=False)

    # A shared link keeps the planned day.
    page = page_for(browser)
    page.goto(f'{BASE}/?g=193,752,28&day=2027-01-01&hour=16&mode=drive')
    page.wait_for_timeout(5000)
    check('a shared route opens on the planned day and hour',
          page.get_by_role('button', name=friday).count() > 0 and 'ساعت ۱۶' in panel(page)
          and 'day=' not in page.url and 'hour=' not in page.url, f'{page.url} {panel(page)[:300]!r}')

    page = page_for(browser, galleries=no_show(752))
    page.goto(f'{BASE}/?g=193,752,28&any=752&mode=drive')
    page.wait_for_timeout(5000)
    check('a shared route brings the put-back gallery with it', 'توالی توقف‌ها (۳ گالری)' in panel(page) and not aside(page),
          panel(page)[-400:].replace('\n', ' | '))
    check('and the address is cleaned', 'any=' not in page.url and 'g=' not in page.url, page.url)

    page = page_for(browser, old_tour=True, galleries=no_show(752))
    page.goto(f'{BASE}/')
    page.wait_for_timeout(5000)
    page.get_by_test_id('set-aside').get_by_role('button', name=button).wait_for(state='attached')
    before = page.evaluate("localStorage.getItem('gallerygardi_ordered_ids')")
    page.get_by_role('button', name='مسیر معکوس').click()
    page.wait_for_timeout(2500)
    reversed_order = page.evaluate("localStorage.getItem('gallerygardi_ordered_ids')")
    page.get_by_test_id('set-aside').get_by_role('button', name='حذف از گشت').click()
    page.wait_for_timeout(2500)
    after = page.evaluate("localStorage.getItem('gallerygardi_ordered_ids')")
    check('removing a left-out gallery keeps the manual order', before != reversed_order == after and not aside(page),
          f'{before} {reversed_order} {after}')

    # Two open findings of the 1.254 review.
    page = page_for(browser, old_tour=True, galleries=lambda body: [g for g in body if g['id'] != 752])
    page.goto(f'{BASE}/')
    page.wait_for_timeout(5000)
    check('a gallery deleted on the server leaves the saved tour route', 'توالی توقف‌ها (۲ گالری)' in panel(page), panel(page)[-400:].replace('\n', ' | '))

    saved = [193, 752, SERVER_ONLY]
    page = page_for(browser, seed_extra={'gallerygardi_selected_ids': saved, 'gallerygardi_ordered_ids': saved}, galleries=with_server_only)
    page.goto(f'{BASE}/')
    page.wait_for_timeout(6000)
    check('a gallery newer than the bundle stays in the saved tour route', 'گالری آزمون' in panel(page) and 'توالی توقف‌ها (۳ گالری)' in panel(page), panel(page)[-400:].replace('\n', ' | '))

    browser.close()

if failed:
    sys.exit(f'{len(failed)} browser check(s) failed')
print('all browser checks passed')
