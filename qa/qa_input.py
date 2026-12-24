"""입력 칸 전수 검사 (휴대폰 조건).
칸마다: 터치 → 키보드가 올라온 것처럼 화면 높이 줄이기 → 글자 입력 → 앱 복귀(focus)·30초 확인 →
키보드 내림 → 값이 그대로인지, 저장까지 되는지. 마지막에 모든 버튼을 눌러 오류가 없는지 봄.
claude.ai 아티팩트처럼 iframe 안에서도 한 번 더 돌림.
사용법: python3 qa/qa_input.py"""
import sys, json, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from qa import URL, CHROME, settings, store, INC3, check, results
from playwright.sync_api import sync_playwright

class Phone:
    def __init__(self, b, group, storage=None, frame=False):
        self.g = group; self.frame = frame
        self.ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, timezone_id='Asia/Seoul', locale='ko-KR')
        self.page = self.ctx.new_page(); self.errors = []
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.on('dialog', lambda d: d.accept())
        self.page.clock.install(time='2026-12-03T10:00:00+09:00')
        if storage: self.page.add_init_script('(s => { if (!sessionStorage.getItem("seeded")) { for (const k in s) localStorage.setItem(k, s[k]); sessionStorage.setItem("seeded", 1); } })(' + json.dumps(storage) + ')')
        if frame:  # 아티팩트처럼 iframe 안에 띄움 (file://는 iframe에 못 띄워 작은 로컬 서버로)
            self.page.goto(SERVER + '/frame.html')
            self.page.wait_for_timeout(600); self.p = self.page.frame_locator('#f'); self.fr = self.page.frames[1]
        else:
            self.page.goto(URL); self.page.wait_for_timeout(300); self.p = self.page; self.fr = self.page.main_frame
    def ok(self, n, c, d=''): check(self.g, n, c, d)
    def loc(self, sel): return self.p.locator(sel).first
    def tap(self, sel):  # 플레이라이트는 iframe 안 터치를 못 보내서 iframe에서는 클릭으로
        (self.loc(sel).click() if self.frame else self.loc(sel).tap()); self.page.wait_for_timeout(60)
    def ls(self, k='settings'): return json.loads(self.fr.evaluate(f"localStorage.getItem('room-ledger:{k}')") or 'null')
    def type_in(self, sel, text, expect=None, label=None):
        """휴대폰처럼 입력하고 방해 상황을 일으킨 뒤 값이 남는지 확인"""
        self.tap(sel)
        self.page.set_viewport_size({'width': 390, 'height': 480})       # 키보드 올라옴
        self.page.wait_for_timeout(80)
        self.page.keyboard.type(text, delay=5)
        self.fr.evaluate("window.dispatchEvent(new Event('focus'))")     # 앱 복귀·주기 확인과 같은 새로 그리기
        self.page.clock.run_for(31000)                                   # 30초 자동 확인
        self.page.wait_for_timeout(120)
        v = self.loc(sel).input_value(); f = self.fr.evaluate('document.activeElement && document.activeElement.id')
        self.page.set_viewport_size({'width': 390, 'height': 844})       # 키보드 내림
        self.page.wait_for_timeout(60)
        want = expect if expect is not None else text
        self.ok((label or sel) + ': 입력한 값 유지', v == want, f'{v!r} (원함 {want!r})')
        self.ok((label or sel) + ': 키보드가 닫히지 않음 (초점 유지)', f == sel.lstrip('#'), f)
    def submit(self, sel):  # 같은 줄의 추가·저장 버튼
        b = self.loc(sel + " >> xpath=ancestor::div[contains(@class,'pair') or contains(@class,'row2')][1]/button[last()]"); (b.click() if self.frame else b.tap()); self.page.wait_for_timeout(80)
    def close(self):
        self.ok('오류 없음', not self.errors, self.errors[:3]); self.ctx.close()

def scenario(b, group, frame=False):
    s = Phone(b, group, storage=store(settings(fixedInc=INC3, stocks=[], savings=[], v=6)), frame=frame)
    # --- 기록 시트: 세 가지 모드 모두
    s.tap('#tab-record')
    for mode, cat, amt, shown in [('tx', '식비', '12000', '12,000원'), ('inc', '부수입', '50000', '50,000원'), ('sav', '저금', '300000', '300,000원')]:
        s.tap('#seg-' + mode)
        if mode == 'sav': s.ok('저금 칸: 기본 "주식"·"저금"이 처음부터 보임', s.p.locator('#sheet .cell:not([aria-label$="꺼냄 기록"])').count() == 2, s.p.locator('#sheet .cell').count())
        s.type_in('#amtIn', amt, shown, f'[{mode}] 금액')
        s.type_in('#memoIn', '메모' + mode, None, f'[{mode}] 메모')
        s.tap(f'[aria-label="{cat} 기록"]')
        rec = s.ls('m-2026-12')[mode]
        s.ok(f'[{mode}] 기록 저장 (금액·메모)', any(r['amt'] == int(amt) and r['memo'] == '메모' + mode for r in rec), rec)
        s.ok(f'[{mode}] 기록 뒤 칸 비움', s.loc('#amtIn').input_value() == '' and s.loc('#memoIn').input_value() == '')
    # 모드를 바꿔도 적던 금액 유지
    s.type_in('#amtIn', '7000', '7,000원', '모드 바꾸기 전 금액')
    s.tap('#seg-tx'); s.ok('모드를 바꿔도 금액 유지', s.loc('#amtIn').input_value() == '7,000원', s.loc('#amtIn').input_value())
    # 날짜 고르기 뒤에도 금액 유지
    s.loc('#daySel').select_option('2'); s.page.wait_for_timeout(60)
    s.ok('날짜를 골라도 금액 유지', s.loc('#amtIn').input_value() == '7,000원')
    s.tap('[aria-label="카페 기록"]')
    s.ok('고른 날짜(2일)로 기록', any(r['d'] == 2 and r['amt'] == 7000 for r in s.ls('m-2026-12')['tx']))
    # 백스페이스로 지우기 ("원" 앞 숫자가 지워져야 함)
    s.tap('#amtIn'); s.page.keyboard.type('1234'); s.page.keyboard.press('Backspace'); s.page.keyboard.press('Backspace')
    s.ok('백스페이스로 숫자 지우기', s.loc('#amtIn').input_value() == '12원', s.loc('#amtIn').input_value())
    s.page.keyboard.press('Backspace'); s.page.keyboard.press('Backspace')
    s.ok('다 지우면 빈칸', s.loc('#amtIn').input_value() == '')
    # --- 항목 편집
    s.tap('#seg-tx'); s.tap('#catEdit')
    s.type_in('#catName', '꽃집', None, '지출 항목 이름')
    s.tap('#type-hobby'); s.ok('방에 쌓일 물건 고르기 (취미)', s.loc('#type-hobby').get_attribute('aria-pressed') == 'true'); s.submit('#catName')
    s.ok('지출 항목 추가', any(c['name'] == '꽃집' and c['type'] == 'hobby' for c in s.ls()['cats']))
    s.tap('#sheetClose'); s.tap('#seg-inc'); s.tap('#catEdit')
    s.type_in('#icName', '중고 판매', None, '수입 항목 이름'); s.submit('#icName')
    s.ok('수입 항목 추가', '중고 판매' in s.ls()['incCats'])
    s.tap('#sheetClose'); s.tap('#seg-sav'); s.tap('#catEdit')
    s.ok('저금 칸 "통장·종목 편집" → 투자와 저금', s.p.locator('#addAcct').count() == 1)
    s.tap('#addAcct')
    s.type_in('#acName', 'ETF', None, '종목 이름'); s.type_in('#acVal', '1000000', '1,000,000', '종목 처음 금액'); s.type_in('#acRate', '8', None, '예상 연 수익률'); s.tap('#acSave')
    s.ok('종목 추가', any(x['name'] == 'ETF' and x['base'] == 1000000 for x in s.ls()['stocks']))
    s.ok('예상 연 수익률 저장 (통장마다)', [x for x in s.ls()['stocks'] if x['name'] == 'ETF'][0].get('rate') == 8, s.ls()['stocks'])
    s.tap('#addAcct'); s.type_in('#acName', '비상금', None, '통장 이름'); s.tap('#acKind-v')
    s.ok('종류를 바꿔도 적던 이름이 남음', s.loc('#acName').input_value() == '비상금', s.loc('#acName').input_value())
    s.type_in('#acVal', '500000', '500,000', '통장 처음 금액'); s.tap('#acSave')
    s.ok('통장 추가', any(x['name'] == '비상금' and x['base'] == 500000 for x in s.ls()['savings']))
    sid = [x for x in s.ls()['stocks'] if x['name'] == 'ETF'][0]['id']
    s.tap(f'#acct-{sid}'); s.type_in('#acVal', '1100000', '1,100,000', '평가금'); s.tap('#acSave')
    s.ok('평가금 저장', [x for x in s.ls()['stocks'] if x['id'] == sid][0]['value'] == 1100000)
    s.tap('#sheetClose'); s.ok('기록으로 돌아가면 새 종목이 저금 항목에', s.p.locator('[aria-label="ETF 기록"]').count() == 1)
    s.page.keyboard.press('Escape'); s.page.wait_for_timeout(60)
    # --- 자산 탭 편집들
    s.tap('#tab-assets'); s.tap('#autoEdit')
    s.type_in('#fiName', '부업', None, '매달 수입 이름'); s.type_in('#fiAmt', '200000', '200,000', '매달 수입 금액'); s.submit('#fiName')
    s.ok('매달 수입 추가', any(x['name'] == '부업' and x['amt'] == 200000 for x in s.ls()['fixedInc']))
    s.type_in('#fxName', '월세', None, '고정비 이름'); s.type_in('#fxAmt', '600000', '600,000', '고정비 금액'); s.submit('#fxName')
    s.ok('고정비 추가', any(x['name'] == '월세' and x['amt'] == 600000 for x in s.ls()['fixed']))
    s.page.keyboard.press('Escape'); s.page.wait_for_timeout(60)
    s.tap('#goalEdit'); s.type_in('#goalIn', '500000000', '500,000,000', '노후 목표'); s.tap('#goalSave')
    s.ok('노후 목표 저장', s.ls()['goal'] == 500000000)
    s.page.keyboard.press('Escape'); s.page.wait_for_timeout(60)
    # --- 설정의 고르는 칸
    s.tap('#tab-home'); s.tap('#gearBtn')
    s.loc('#set-hour').select_option('9'); s.ok('배달 시간 고르기', s.ls()['prefs']['hour'] == 9)
    s.loc('#set-size').select_option('small'); s.ok('방 크기 고르기', s.ls()['prefs']['size'] == 'small')
    s.tap('[aria-label="창밖 미리보기"]'); s.tap('#wx-rain'); s.tap('#tod-night')
    s.ok('창밖 미리보기 고르기', s.loc('#wx-rain').get_attribute('aria-pressed') == 'true' and s.loc('#tod-night').get_attribute('aria-pressed') == 'true' and s.loc('#tod-auto').get_attribute('aria-pressed') == 'false')
    s.page.keyboard.press('Escape'); s.tap('#backBtn')
    # --- 모든 버튼 눌러 보기 (지우기·내보내기 같은 것 빼고)
    for t in ['home', 'assets', 'mail', 'friends']:
        s.tap('#tab-' + t)
        n = s.p.locator('#scroller button:visible').count()
        for i in range(n):
            bt = s.p.locator('#scroller button:visible').nth(i)
            try:
                if bt.get_attribute('aria-label') in ('모든 기록 지우기', '백업하기', '내보내기'): continue
                (bt.click(timeout=1500) if s.frame else bt.tap(timeout=1500)); s.page.wait_for_timeout(40)
                s.page.keyboard.press('Escape'); s.page.wait_for_timeout(20)
                if s.p.locator('#p-settings:visible').count(): s.tap('#backBtn')
                s.tap('#tab-' + t)
            except Exception as e:
                pass
    s.close()

import threading, http.server, functools, tempfile, shutil, os
DIST = pathlib.Path(__file__).resolve().parent.parent / 'dist'
tmp = tempfile.mkdtemp(); shutil.copy(DIST / 'index.html', tmp)
open(os.path.join(tmp, 'frame.html'), 'w').write('<body style="margin:0"><iframe id="f" src="index.html" sandbox="allow-scripts allow-same-origin" style="border:0;width:390px;height:844px"></iframe></body>')
class _Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(_Q, directory=tmp))
threading.Thread(target=srv.serve_forever, daemon=True).start()
SERVER = f'http://127.0.0.1:{srv.server_port}'
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME)
    scenario(b, 'A 휴대폰')
    scenario(b, 'B 아티팩트(iframe)', frame=True)
    b.close()
groups = {}
for g, n, ok, d in results: groups.setdefault(g, []).append((n, ok, d))
fails = 0
for g, items in groups.items():
    bad = [x for x in items if not x[1]]; fails += len(bad)
    print(f'{g}: {len(items) - len(bad)}/{len(items)}')
    for n, ok, d in bad: print('   실패:', n, '|', d)
print(f'입력 테스트: {len(results) - fails}개 통과, {fails}개 실패')
sys.exit(1 if fails else 0)
