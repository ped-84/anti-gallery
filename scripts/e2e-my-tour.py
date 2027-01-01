"""
Browser walk-through of «گشت من» (run by hand when tours, route loading or links change):
  npm run build && DATA_DIR=/tmp/e2e PORT=3000 NODE_ENV=production npx tsx server.ts &
  python3 scripts/e2e-my-tour.py [http://localhost:3000/]
"""
import json
import sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3000/'
fails = []


def check(name, cond):
    print(('ok   ' if cond else 'FAIL ') + name)
    if not cond:
        fails.append(name)


with sync_playwright() as p:
    browser = p.chromium.launch()
    errors = []

    def context(width=393):
        ctx = browser.new_context(viewport={'width': width, 'height': 800}, is_mobile=width < 800,
                                  has_touch=width < 800, service_workers='block')
        ctx.route('**/*', lambda r: r.continue_() if 'localhost' in r.request.url else r.abort())
        return ctx

    def open_page(ctx, url=URL):
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(url)
        page.wait_for_timeout(5000)
        return page

    def wait(page, ms=1500):
        page.wait_for_timeout(ms)

    def stored(page, key):
        return json.loads(page.evaluate(f"localStorage.getItem('gallerygardi_{key}')") or 'null')

    def sel(page):
        return stored(page, 'selected_ids') or []

    def tab(page, name):
        button = page.get_by_role('button', name=name)
        if button.count() and button.first.is_visible():
            button.first.click()
            wait(page, 600)

    def listtab(page):
        tab(page, 'فهرست نمایشگاه')

    def maptab(page):
        tab(page, 'نقشه و مسیر')

    def mine(page):
        return page.locator('main section button', has_text='گشت من')

    def tap_mine(page):
        listtab(page)
        mine(page).click()
        wait(page, 2500)

    def tap_ready(page):
        listtab(page)
        page.get_by_role('button', name='کریم‌خان و سنایی').first.click()
        wait(page, 2500)

    def add(page, count=1):
        listtab(page)
        for _ in range(count):
            page.locator('button:visible', has_text='افزودن به گشت').first.click()
            wait(page, 500)

    def clear(page):
        maptab(page)
        page.locator('button:visible', has_text='پاک کردن همه').first.click()
        wait(page)

    def build(count=5):
        ctx = context()
        page = open_page(ctx)
        check('new visitor has no button', mine(page).count() == 0)
        page.get_by_role('button', name='همهٔ نمایشگاه‌های باز').first.click()
        wait(page)
        add(page, count)
        wait(page, 2000)
        return ctx, page

    # 1. Restore after a ready tour, also when it was tapped twice (same stops).
    ctx, page = build()
    own, own_route = sel(page), stored(page, 'ordered_ids')
    check('own tour saved', len(own) >= 5 and len(mine(page).all()) == 1)
    tap_ready(page)
    tap_ready(page)
    borrowed = sel(page)
    check('ready tour borrows the selection', borrowed != own)
    tap_mine(page)
    check('selection is back', sel(page) == own)
    check('the route on the map is back too', stored(page, 'ordered_ids') == own_route)

    # 2. Editing a ready tour does not replace «گشت من».
    tap_ready(page)
    add(page)
    check('adding to a ready tour keeps own tour', stored(page, 'my_tour')['ids'] == own)
    clear(page)
    add(page)
    check('one add after clearing keeps own tour', stored(page, 'my_tour')['ids'] == own)
    add(page)
    check('two make a new own tour', stored(page, 'my_tour')['ids'] == sel(page) and len(sel(page)) >= 2)
    clear(page)
    listtab(page)
    check('clearing own tour removes the button', mine(page).count() == 0)
    ctx.close()

    # 3. Manual order and travel mode come back.
    ctx, page = build()
    own = sel(page)
    maptab(page)
    first = stored(page, 'ordered_ids')
    page.locator('[aria-label="یک توقف عقب‌تر"]:visible:not([disabled])').first.click()
    wait(page, 2500)
    manual = stored(page, 'ordered_ids')
    check('manual order differs', manual != first)
    page.locator('button:visible', has_text='پیاده‌روی').last.click()
    wait(page, 3000)
    manual = stored(page, 'ordered_ids')
    tap_ready(page)
    listtab(page)
    page.locator('main section button:visible', has_text='با خودرو').first.click()
    wait(page, 2500)
    tap_mine(page)
    check('own stops back', sel(page) == own)
    check('own order back', stored(page, 'ordered_ids') == manual)
    check('own travel mode back', stored(page, 'my_tour')['mode'] == 'walking')

    # 4. Survives a reload, a shared link, and the road-map tour.
    tap_ready(page)
    theirs = sel(page)
    page.reload()
    wait(page, 5000)
    check('button survives reload', mine(page).count() == 1 and sel(page) == theirs)
    page.goto(URL + '?g=%d,%d' % (theirs[0], theirs[1]))
    wait(page, 6000)
    check('shared link keeps own tour', stored(page, 'my_tour')['ids'] == own)
    page.goto(URL)
    wait(page, 5000)
    listtab(page)
    page.get_by_role('button', name='گشت‌های آماده روی نقشه').first.click()
    wait(page)
    page.get_by_role('button', name='شروع این گشت').click()
    wait(page, 2000)
    tap_mine(page)
    check('back after shared link and road map', sel(page) == own)
    ctx.close()

    # 5. A second, older tab must not copy another tab's ready tour into «گشت من».
    ctx, page = build(3)
    own = sel(page)
    other = open_page(ctx)
    tap_ready(page)
    maptab(other)
    other.locator('button:visible', has_text='مسیر معکوس').first.click()
    wait(other, 2500)
    check('second tab leaves «گشت من» alone', stored(page, 'my_tour')['ids'] == own)
    ctx.close()

    # 6. Narrow screen.
    ctx = context(320)
    page = open_page(ctx)
    page.get_by_role('button', name='همهٔ نمایشگاه‌های باز').first.click()
    wait(page)
    add(page, 2)
    tap_ready(page)
    listtab(page)
    mine(page).scroll_into_view_if_needed()
    page.screenshot(path='/tmp/e2e-my-tour-320.png')
    check('320px: button visible, no sideways scroll',
          mine(page).is_visible() and page.evaluate('document.documentElement.scrollWidth') <= 320)
    ctx.close()

    check('no page errors %s' % errors[:2], not errors)

print('failed:', fails)
sys.exit(1 if fails else 0)
