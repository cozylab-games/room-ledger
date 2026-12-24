"""qa 공용: 한 화면을 여는 P, 지난 월별 방 hist, 저금 기록 SAVE (qa_features.py · qa_income.py 가 함께 씀)"""
import json, datetime, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from qa import check
ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = (ROOT / 'dist' / 'index.html').as_uri()
NOW = '2026-12-03T10:00:00+09:00'
def T(y, m, d, h=8): return int(datetime.datetime(y, m, d, h, tzinfo=datetime.timezone(datetime.timedelta(hours=9))).timestamp() * 1000)

class P:
    def __init__(self, b, g, url=URL, storage=None, when=NOW, w=390, h=844, dsf=2, init='', reduced=True):
        self.g = g; self.ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=dsf, timezone_id='Asia/Seoul', reduced_motion='reduce' if reduced else 'no-preference')
        self.p = self.ctx.new_page(); self.errs = []
        self.p.on('pageerror', lambda e: self.errs.append(str(e)))
        self.p.on('console', lambda m: self.errs.append(m.text) if m.type == 'error' and 'fonts.g' not in m.text and 'ERR_' not in m.text and 'Failed to load resource' not in m.text else None)
        self.p.on('dialog', lambda d: d.accept())
        self.p.clock.install(time=when)
        if storage: self.p.add_init_script('(s => { if (!sessionStorage.getItem("seeded")) { for (const k in s) localStorage.setItem(k, s[k]); sessionStorage.setItem("seeded", 1); } })(' + json.dumps(storage) + ')')
        if init: self.p.add_init_script(init)
        self.p.goto(url); self.p.wait_for_timeout(400)
    def ok(self, n, c, d=''): check(self.g, n, c, d)
    def t(self, s): return self.p.locator(s).first.inner_text()
    def has(self, s): return self.p.locator(s).count() > 0
    def visible(self, s): return self.p.locator(s).first.is_visible()
    def ls(self, k='settings', pre='room-ledger:'): return json.loads(self.p.evaluate(f"localStorage.getItem('{pre}{k}')") or 'null')
    def tick(self, when=None):
        if when: self.p.clock.set_system_time(when)
        self.p.evaluate("window.dispatchEvent(new Event('focus'))"); self.p.wait_for_timeout(200)
    def close(self):
        banner = self.p.evaluate("(document.getElementById('err')||{hidden:true}).hidden ? '' : document.getElementById('err').textContent")
        self.ok('오류 없음', not self.errs and not banner, '; '.join(self.errs[:3]) + banner); self.ctx.close()

def hist(months, lv, empty=()):
    return {m: dict({'lv': lv, 'rate': .2 if lv >= 5 else -.05, 'top': None, 'n': 0, 'spent': 0, 'rule': 'avg'}, **({'empty': True} if m in empty else {})) for m in months}
def months_before(ym, n):
    y, m = map(int, ym.split('-')); out = []
    for _ in range(n):
        m -= 1
        if m == 0: y, m = y - 1, 12
        out.append(f'{y}-{m:02d}')
    return out
SAVE = lambda amt, acct='sv-default', out=False, d=1: dict({'id': 'x' + str(amt) + str(out) + str(d), 'd': d, 'acct': acct, 'cat': '저금', 'amt': amt, 'memo': '', 'at': 1}, **({'out': True} if out else {}))
