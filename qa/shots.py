"""화면 캡처를 docs/ui/screens 목업과 겹쳐 비교합니다.
사용법: python3 qa/shots.py [화면이름 ...]   → qa/out/ 에 캡처·겹침·차이 그림
기준 시각은 2026-12-03 10:00 (한국 시간)."""
import json, sys, os, pathlib
from playwright.sync_api import sync_playwright
import os as _os
# 크롬 경로: 환경 변수 CHROME, 없으면 이 경로가 있을 때만 씀 (윈도우는 playwright install chromium 후 비워 두면 됨)
CHROME = _os.environ.get('CHROME') or ('/usr/bin/google-chrome' if _os.path.exists('/usr/bin/google-chrome') else None)
from PIL import Image, ImageChops

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = (ROOT / 'dist' / 'index.html').as_uri()
MOCK = pathlib.Path(os.environ.get('MOCKS', ROOT / 'docs' / 'ui' / 'screens'))
OUT = ROOT / 'qa' / 'out'; OUT.mkdir(parents=True, exist_ok=True)
NOW = '2026-12-03T10:00:00+09:00'

def T(y, m, d, h=8):  # 한국 시간 → ms
    import datetime
    return int(datetime.datetime(y, m, d, h, tzinfo=datetime.timezone(datetime.timedelta(hours=9))).timestamp() * 1000)

# 목업과 같은 숫자: 수입 300만, 고정비 180만(월세 80만이 가장 큼), 지출 70만, 저금·투자 30만, 노후 목표 5억의 52%
SETTINGS = {
    'v': 5, 'start': '2026-07',
    'cats': [{'name': n, 'type': t} for n, t in [('식비', 'food'), ('카페', 'cafe'), ('쇼핑', 'shop'), ('교통', 'move'), ('병원비', 'med'), ('반려동물', 'pet'), ('취미', 'hobby'), ('기타', 'etc')]],
    'fixedInc': [{'id': 'i1', 'name': '월급', 'amt': 3000000}],
    'fixed': [{'id': 'f1', 'name': '월세', 'amt': 800000}, {'id': 'f2', 'name': '보험', 'amt': 500000}, {'id': 'f3', 'name': '관리비', 'amt': 300000}, {'id': 'f4', 'name': '통신비', 'amt': 200000}],
    'stocks': [{'id': 's1', 'name': '미국 S&P500 ETF', 'monthly': 200000, 'start': '2026-01', 'base': 205320000, 'value': 233480000}, {'id': 's2', 'name': 'KOSPI200', 'monthly': 50000, 'start': '2026-01', 'base': 22800000, 'value': 24120000}],
    'savings': [{'id': 'v1', 'name': '비상금 통장', 'monthly': 50000, 'start': '2026-01', 'base': 0, 'value': 2400000}],
    'goal': 500000000, 'plantSeen': 6, 'rate': 7, 'srate': 3,
    'hist': {m: {'lv': lv, 'rate': r, 'top': tp, 'n': n, 'spent': 0, 'rule': 'avg'} for m, lv, r, tp, n in [('2026-07', 2, .06, 'food', 2), ('2026-08', 1, .02, 'shop', 3), ('2026-09', 3, .1, 'cafe', 1), ('2026-10', 3, .11, None, 0), ('2026-11', 3, .1, 'pet', 1)]},
    'letters': [
        {'id': 'L1', 'kind': 'news', 'key': '2026-12-03', 'title': '오늘의 경제 뉴스', 'at': T(2026, 12, 3), 'read': False, 'posted': True, 'data': {'items': [{'title': f'기사 {i}', 'summary': '요약', 'url': ''} for i in range(5)]}},
        {'id': 'L2', 'kind': 'report', 'key': '2026-11', 'title': '11월 방 성적표', 'at': T(2026, 12, 1), 'read': False, 'posted': True, 'data': {'ym': '2026-11', 'rate': .27, 'lv': 3, 'income': 3000000, 'fixed': 1200000, 'spent': 990000, 'saved': 810000, 'top': 'food', 'topAmt': 420000, 'rule': 'avg'}}],
    # 어제 아침까지 아늑한 방 4일 → 오늘 8시 갱신으로 5일째 (말풍선)
    'daily': {'key': '2026-12-02', 'ym': '2026-12', 'd': 2, 'cut': T(2026, 12, 2), 'lv': 3, 'prev': 3, 'since': '2026-11-29', 'newMonth': False, 'noInc': False},
    'prefs': {'notify': True, 'reduce': False},
}
MONTH_HOME = None  # 아래 MONTH와 같음 (적자 주의를 빼서 목업 숫자 그대로 씀)
MONTH = {'tx': [{'id': 't1', 'd': 3, 'cat': '식비', 'type': 'food', 'amt': 8500, 'memo': '점심', 'at': 2}, {'id': 't2', 'd': 3, 'cat': '카페', 'type': 'cafe', 'amt': 4800, 'memo': '', 'at': 1}, {'id': 't3', 'd': 2, 'cat': '쇼핑', 'type': 'shop', 'amt': 686700, 'memo': '', 'at': 1}], 'inc': []}

def page_for(pw, month, query='', settings=SETTINGS, w=390, h=844):
    b = pw.chromium.launch(executable_path=CHROME, args=['--force-color-profile=srgb'])
    ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, timezone_id='Asia/Seoul', reduced_motion='reduce')
    p = ctx.new_page()
    p.clock.install(time=NOW)
    p.add_init_script('localStorage.setItem("room-ledger:settings",' + json.dumps(json.dumps(settings)) + ');localStorage.setItem("room-ledger:m-2026-12",' + json.dumps(json.dumps(month)) + ');')
    errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(DIST + query); p.wait_for_timeout(400)
    return b, p, errs

def compare(name, mock):
    a = Image.open(OUT / f'{name}.png').convert('RGB'); m = Image.open(MOCK / mock).convert('RGB').resize(a.size)
    Image.blend(a, m, .5).save(OUT / f'{name}_blend.png')
    d = ImageChops.difference(a, m).convert('L').point(lambda v: 255 if v > 40 else 0)
    side = Image.new('RGB', (a.width * 3, a.height), 'white'); side.paste(m, (0, 0)); side.paste(a, (a.width, 0)); side.paste(d.convert('RGB'), (a.width * 2, 0))
    side.save(OUT / f'{name}_side.png')
    print(name, '다른 픽셀 비율 %.2f%%' % (100 * sum(1 for v in d.getdata() if v) / (a.width * a.height)))

MONTH_HOME = MONTH
SHOTS = {
    'tab':      (MONTH_HOME, '', None, 'r1_홈_개선_390x844.png'),
    'home':     (MONTH_HOME, '?bubble', None, 'r1_홈_개선_390x844.png'),
    'record':   (MONTH, '?bubble', 'record', 'r2_기록_개선_390x844.png'),
    'assets':   (MONTH, '', 'assets', 'r16_자산_막대_390x844.png'),  # 12-5 나눔 막대 (수입 = 100%)
    'mail':     (MONTH, '?demo', 'mail', 'r4_편지함_개선_390x844.png'),
    'friends':  (MONTH, '?demo', 'friends', 'r5_친구_개선_390x844.png'),
    'settings': (MONTH, '', 'settings', 's6_설정_390x844.png'),
}

# 특별 방 단계 홈 (s11~s14, UI_SPEC 10번): 목업 숫자 — 수입 300만, 감옥은 42만 원 적자, 황금 이상은 60만 원 저금(평균의 116%)
def special(hist_lv, n):
    st = json.loads(json.dumps(SETTINGS)); st['start'] = '2025-06'; st['daily'] = None; st['v'] = 7  # 버전 7: 예전 "매달" 자동 저금 없이
    for a in st['stocks'] + st['savings']: a.pop('monthly', None)
    ms = []; y, m = 2026, 12
    for _ in range(n):
        m -= 1
        if m == 0: y, m = y - 1, 12
        ms.append(f'{y}-{m:02d}')
    st['hist'] = {k: {'lv': hist_lv, 'rate': .2 if hist_lv >= 5 else -.05, 'top': None, 'n': 0, 'spent': 0, 'rule': 'avg'} for k in ms}
    return st
JAIL_M = {'tx': [{'id': 't1', 'd': 1, 'cat': '쇼핑', 'type': 'shop', 'amt': 1620000, 'memo': '', 'at': 1}], 'inc': [], 'sav': []}
GOLD_M = {'tx': [], 'inc': [], 'sav': [{'id': 'g1', 'd': 1, 'acct': 'v1', 'cat': '저금', 'amt': 600000, 'memo': '', 'at': 1}]}
SPECIAL = {
    'jail':    (JAIL_M, '?bubble', None, 's11_감옥방홈_390x844.png', special(0, 1)),
    'goldrun': (GOLD_M, '?bubble', None, 's12_황금방_연속안내_390x844.png', special(5, 3)),
    'diamond': (GOLD_M, '?bubble', None, 's13_다이아몬드방홈_390x844.png', special(5, 6)),
    'space':   (GOLD_M, '?bubble', None, 's14_우주방홈_390x844.png', special(5, 12)),
}

def run(names):
    with sync_playwright() as pw:
        for n in names:
            month, q, act, mock = (SHOTS.get(n) or SPECIAL[n])[:4]
            st = SPECIAL[n][4] if n in SPECIAL else SETTINGS
            b, p, errs = page_for(pw, month, q, settings=st)
            if n in SPECIAL: p.wait_for_timeout(300)
            if act == 'record':
                p.click('#tab-record'); p.fill('#amtIn', '12000'); p.wait_for_timeout(100)
                p.evaluate("document.activeElement.blur()")
                # 식비를 고른 상태처럼 보이게: 마지막에 누른 항목 표시
                p.evaluate("document.querySelector('[aria-label=\"식비 기록\"]').setAttribute('aria-pressed','true')")
            elif act == 'settings': p.click('#gearBtn')
            elif act: p.click('#tab-' + act)
            p.wait_for_timeout(200)
            p.screenshot(path=str(OUT / f'{n}.png'))
            if errs: print(n, '오류:', errs)
            b.close()
            compare(n, mock)

if __name__ == '__main__':
    run(sys.argv[1:] or list(SHOTS) + list(SPECIAL))
