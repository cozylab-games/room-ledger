"""방구석 가계부 화면 테스트 (새 화면 · 새 계산 규칙).
사용법: python3 qa/qa.py            → dist/index.html 을 헤드리스 크롬으로 열어 시나리오를 돌림
기준 시각은 한국 시간. 방은 매일 아침 8시에 바뀌는 규칙이라 시계를 직접 움직임."""
import json, sys, pathlib, re
from playwright.sync_api import sync_playwright
import os as _os
# 크롬 경로: 환경 변수 CHROME, 없으면 이 경로가 있을 때만 씀 (윈도우는 playwright install chromium 후 비워 두면 됨)
CHROME = _os.environ.get('CHROME') or ('/usr/bin/google-chrome' if _os.path.exists('/usr/bin/google-chrome') else None)

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = (ROOT / 'dist' / 'index.html').as_uri()
results = []
def check(group, name, ok, detail=''):
    results.append((group, name, bool(ok), str(detail)[:300]))

class S:
    """한 사람의 사용 흐름. storage: localStorage에 미리 넣을 값"""
    def __init__(self, b, group, when='2026-12-03T10:00:00+09:00', storage=None, w=390, h=844, query='', reduced=True):
        self.g = group
        self.ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, timezone_id='Asia/Seoul', locale='ko-KR',
                                 reduced_motion='reduce' if reduced else 'no-preference', has_touch=True)
        self.p = self.ctx.new_page(); self.errors = []
        self.p.on('pageerror', lambda e: self.errors.append(str(e)))
        self.p.on('console', lambda m: self.errors.append(m.text) if m.type == 'error' and 'fonts.g' not in m.text and 'ERR_' not in m.text else None)
        self.p.on('dialog', lambda d: d.accept())
        self.p.clock.install(time=when)
        if storage: self.p.add_init_script('(s => { if (!sessionStorage.getItem("seeded")) { for (const k in s) localStorage.setItem(k, s[k]); sessionStorage.setItem("seeded", 1); } })(' + json.dumps(storage) + ')')
        self.p.goto(URL + query); self.p.wait_for_timeout(300)
    def ok(self, name, cond, detail=''): check(self.g, name, cond, detail)
    def t(self, sel): return self.p.locator(sel).first.inner_text()
    def has(self, sel): return self.p.locator(sel).count() > 0
    def visible(self, sel): return self.p.locator(sel).first.is_visible()
    def ls(self, k='settings'): return json.loads(self.p.evaluate(f"localStorage.getItem('room-ledger:{k}')") or 'null')
    def storage(self): return self.p.evaluate('Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]))')
    def tick(self, when=None):
        if when: self.p.clock.set_system_time(when)
        self.p.evaluate("window.dispatchEvent(new Event('focus'))"); self.p.wait_for_timeout(150)
    def tab(self, k): self.p.click('#tab-' + k); self.p.wait_for_timeout(80)
    def record(self, cat, amt, mode='tx'):
        if not self.visible('#sheet') or not self.has('#amtIn'): self.p.click('#tab-record')
        self.p.click('#seg-' + mode); self.p.fill('#amtIn', str(amt)); self.p.click(f'[aria-label="{cat} 기록"]'); self.p.wait_for_timeout(80)
    def close_sheet(self): self.p.keyboard.press('Escape'); self.p.wait_for_timeout(50)
    def no_errors(self):
        banner = self.p.evaluate("(document.getElementById('err')||{hidden:true}).hidden ? '' : document.getElementById('err').textContent")
        self.ok('오류 없음', not self.errors and not banner, '; '.join(self.errors[:3]) + banner)
    def close(self): self.no_errors(); self.ctx.close()

def settings(**kw):
    base = {'v': 5, 'start': '2026-12', 'cats': [{'name': n, 'type': t} for n, t in [('식비', 'food'), ('카페', 'cafe'), ('쇼핑', 'shop'), ('교통', 'move'), ('병원비', 'med'), ('반려동물', 'pet'), ('취미', 'hobby'), ('기타', 'etc')]],
            'incCats': ['월급', '부수입', '기타'], 'fixed': [], 'fixedInc': [], 'stocks': [], 'savings': [], 'goal': 0, 'hist': {}, 'letters': []}
    base.update(kw); return base
def store(st, months=None):
    s = {'room-ledger:settings': json.dumps(st)}
    for m, d in (months or {}).items(): s['room-ledger:m-' + m] = json.dumps(d)
    return s
INC3 = [{'id': 'i1', 'name': '월급', 'amt': 3000000}]
SAV30 = [{'id': 'v1', 'name': '적금', 'monthly': 300000, 'start': '2026-01', 'base': 0, 'value': None}]

def run():
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=CHROME)

        # 1. 처음 쓰는 사람: 빈 화면, 탭 바, 수입 안내
        s = S(b, '1 처음 사용')
        s.ok('탭 5개 (방·자산·기록·편지함·친구)', [s.p.get_attribute(f'#tab-{k}', 'aria-label') for k in ['home', 'assets', 'record', 'mail', 'friends']] == ['방', '자산', '기록', '편지함', '친구'])
        s.ok('방 탭이 켜짐', s.p.get_attribute('#tab-home', 'aria-current') == 'page')
        s.ok('빈털터리 방에서 시작', s.t('#roomName') == '빈털터리 방', s.t('#roomName'))
        s.ok('수입이 없으면 안내', '수입을 기록하면 방이 바뀌어요' in s.t('#hint'), s.t('#hint'))
        s.ok('수입 전엔 내 저축률이 —', s.t('#myRate') == '—' and not s.has('#rateBadge'), s.t('#myRate'))
        s.ok('제목은 이번 달', s.t('#hTitle') == '12월')
        s.ok('처음 켠 날 말풍선', s.p.locator('canvas#bubble').count() == 1 and not s.p.locator('canvas#bubble').is_hidden())
        s.ok('설정 저장됨 (v7, 매일 갱신 기록)', (s.ls() or {}).get('v') == 7 and (s.ls() or {}).get('daily', {}).get('key') == '2026-12-03', s.ls().get('daily'))
        s.ok('편지 없음 → 탭 배지 없음', not s.has('#tab-mail .dot'))
        s.ok('기본 지출 항목 8개 순서', [c['name'] for c in s.ls()['cats']] == ['식비', '카페', '쇼핑', '교통', '병원비', '반려동물', '취미', '기타'])
        # 수입을 적으면 그날 바로 반영 (수입 없던 날만)
        s.record('월급', 3000000, 'inc')
        s.close_sheet()
        s.ok('수입을 적으면 바로 방 계산', '약 52만 원' in s.t('#avgLine') and s.t('#myRate') == '0%', s.t('#avgLine'))
        s.ok('저금이 없으면 빈털터리 방 그대로', s.t('#roomName') == '빈털터리 방')
        s.ok('다음 단계 안내 (살 만한 방까지)', '더 모으면 살 만한 방으로' in s.t('#hint'), s.t('#hint'))
        s.close()

        # 2. 기록 시트
        s = S(b, '2 기록 시트', storage=store(settings(fixedInc=INC3)))
        s.p.click('#tab-record')
        s.ok('시트가 열림', s.visible('#sheet') and s.visible('#dim'))
        s.ok('지출이 먼저 선택', s.p.get_attribute('#seg-tx', 'aria-selected') == 'true')
        s.ok('항목 8칸', s.p.locator('#sheet .cell').count() == 8)
        s.ok('기록 시트 위치 y 184 (r2)', abs(s.p.locator('#sheet').bounding_box()['y'] - 184) < 1)
        s.ok('항목 제목 줄 (r2)', s.t('#recQ') == '어디에 썼나요?' and s.t('#recHint') == '누르면 바로 기록돼요', s.t('#recHint'))
        s.p.click('[aria-label="식비 기록"]')
        s.ok('금액 없이 누르면 안내', '금액을 먼저' in s.t('#toast'))
        s.ok('금액 없이 누르면 기록 안 됨', not (s.ls('m-2026-12') or {}).get('tx'))
        s.p.fill('#amtIn', '12000')
        s.ok('금액 칸에 쉼표·원', s.p.input_value('#amtIn') == '12,000원', s.p.input_value('#amtIn'))
        s.p.click('[aria-label="식비 기록"]')
        tx = s.ls('m-2026-12')['tx']
        s.ok('식비 12,000원 기록', len(tx) == 1 and tx[0]['amt'] == 12000 and tx[0]['type'] == 'food' and tx[0]['d'] == 3, tx)
        s.ok('기록 시각 저장 (8시 갱신용)', tx[0].get('at', 0) > 0)
        s.ok('완료 알림', '식비 12,000원 기록했어요' in s.t('#toast'))
        s.ok('누른 항목 표시', s.p.get_attribute('[aria-label="식비 기록"]', 'aria-pressed') == 'true')
        s.ok('금액 칸 비움', s.p.input_value('#amtIn') == '')
        s.ok('기록 줄 표시 (오늘 · −12,000원)', '−12,000원' in s.t('#sheet') and '오늘' in s.t('#sheet'))
        # 날짜 바꿔 기록
        s.p.select_option('#daySel', '1'); s.p.fill('#amtIn', '5000'); s.p.click('[aria-label="카페 기록"]')
        tx = s.ls('m-2026-12')['tx']
        s.ok('1일로 기록', any(t['d'] == 1 and t['cat'] == '카페' for t in tx), tx)
        s.ok('날짜별로 묶음 (12월 1일)', '12월 1일' in s.t('#sheet'))
        # 삭제 (밀어서 나오는 삭제 버튼)
        s.p.locator('.del[aria-label^="카페"]').evaluate('e => e.click()')
        s.ok('삭제됨', len(s.ls('m-2026-12')['tx']) == 1)
        # 메모
        s.p.fill('#amtIn', '9000'); s.p.fill('#memoIn', '친구랑 점심'); s.p.click('[aria-label="식비 기록"]')
        tx = s.ls('m-2026-12')['tx']
        s.ok('메모 저장', any(t['memo'] == '친구랑 점심' and t['amt'] == 9000 for t in tx), tx)
        s.ok('메모가 기록 줄에 보임', '친구랑 점심' in s.t('#sheet'))
        s.ok('기록 뒤 메모 칸 비움', s.p.input_value('#memoIn') == '')
        s.ok('메모는 방 물건 종류에 영향 없음 (항목 종류 그대로)', all(t['type'] == 'food' for t in tx if t['cat'] == '식비'))
        s.p.locator('.del[aria-label^="식비 9,000원"]').evaluate('e => e.click()')
        # 수입 모드
        s.p.click('#seg-inc')
        s.ok('수입 안내 문구', '얼마 들어왔나요?' in s.t('#sheet'))
        s.p.fill('#amtIn', '200000'); s.p.click('[aria-label="부수입 기록"]')
        s.ok('수입 기록', s.ls('m-2026-12')['inc'][0]['amt'] == 200000)
        s.ok('수입은 + 로 표시', '+200,000원' in s.t('#sheet'))
        # 저금 모드: 통장이 없으면 안내
        s.p.click('#seg-sav')
        s.ok('저금 칸 3번째', s.p.get_attribute('#seg-sav', 'aria-selected') == 'true' and '얼마를 모았나요?' in s.t('#sheet') and '얼마나 꺼냈나요?' in s.t('#sheet'))
        s.ok('처음부터 기본 "주식"·"저금"', s.p.locator('#sheet .cell:not([aria-label$="꺼냄 기록"])').count() == 2 and s.p.locator('#sheet .cell[aria-label$="꺼냄 기록"]').count() == 2 and s.has('[aria-label="주식 기록"]') and s.has('[aria-label="저금 기록"]'))
        s.p.click('#catEdit'); s.p.click('#addAcct'); s.p.click('#acKind-v'); s.p.fill('#acName', '적금'); s.p.click('#acSave')
        s.ok('통장을 만들면 투자와 저금 시트로 돌아옴', s.t('#sheetTitle') == '투자와 저금' and '적금' in s.t('#svList'), s.t('#sheetTitle'))
        s.p.click('#sheetClose')
        s.ok('새 통장이 저금 항목으로', s.p.locator('#sheet .cell:not([aria-label$="꺼냄 기록"])').count() == 3)
        s.p.fill('#amtIn', '300000'); s.p.click('[aria-label="적금 기록"]')
        sv = s.ls('m-2026-12')['sav']
        s.ok('저금 기록', len(sv) == 1 and sv[0]['amt'] == 300000 and sv[0]['acct'] == s.ls()['savings'][-1]['id'], sv)
        s.ok('저금은 → 로 표시', '→300,000원' in s.t('#sheet'))
        # 닫기
        s.close_sheet(); s.ok('Esc로 닫힘', not s.visible('#sheet'))
        s.p.click('#tab-record'); s.p.mouse.click(195, 100); s.p.wait_for_timeout(50)
        s.ok('바깥(어두운 곳) 누르면 닫힘', not s.visible('#sheet'))
        s.close()

        # 3. 항목 편집 (예전 버그: 직접 고른 종류가 '기타'로 덮어써짐)
        s = S(b, '3 항목 편집', storage=store(settings()))
        s.p.click('#tab-record'); s.p.click('#catEdit')
        s.p.fill('#catName', '사료'); s.ok('이름으로 종류 추측 (사료 → 반려동물)', s.p.get_attribute('#type-pet', 'aria-pressed') == 'true')
        s.p.fill('#catName', ''); s.p.click('#type-hobby'); s.p.fill('#catName', '꽃집')
        s.ok('직접 고른 종류는 이름을 적어도 유지', s.p.get_attribute('#type-hobby', 'aria-pressed') == 'true' and s.p.get_attribute('#type-etc', 'aria-pressed') == 'false')
        s.p.click('#catAdd'); s.p.wait_for_timeout(50)
        cats = s.ls()['cats']; s.ok('항목 추가', cats[-1] == {'name': '꽃집', 'type': 'hobby'}, cats[-1])
        s.p.click('[aria-label="꽃집 삭제"]'); s.ok('항목 삭제', all(c['name'] != '꽃집' for c in s.ls()['cats']))
        s.ok('항목 편집 시트 모양 (r6): 제목, 지출·수입 전환, "지출 항목 8개", 줄 8개', s.t('#sheetTitle') == '항목 편집' and s.p.get_attribute('#catMode-tx', 'aria-selected') == 'true' and '지출 항목 8개' in s.t('#sheet') and '끌어서 순서 바꾸기' in s.t('#sheet') and s.p.locator('#catList .gr').count() == 8)
        s.p.locator('#grip-0').press('ArrowDown'); s.p.wait_for_timeout(50)
        s.ok('순서 바꾸기 (손잡이에서 화살표 키)', [c['name'] for c in s.ls()['cats']][:2] == ['카페', '식비'])
        bb = s.p.locator('#grip-0').bounding_box(); s.p.mouse.move(bb['x'] + 8, bb['y'] + 16); s.p.mouse.down(); s.p.mouse.move(bb['x'] + 8, bb['y'] + 16 + 100, steps=8); s.p.mouse.up(); s.p.wait_for_timeout(80)
        s.ok('순서 바꾸기 (손잡이를 끌어서 두 칸 아래로)', [c['name'] for c in s.ls()['cats']][:3] == ['식비', '쇼핑', '카페'], [c['name'] for c in s.ls()['cats']][:3])
        s.p.click('[aria-label^="식비의 방에 쌓일 물건 바꾸기"]'); s.ok('아이콘을 누르면 그 항목의 물건을 고름', s.t('#typeLbl') == '「식비」 방에 쌓일 물건' and s.p.get_attribute('#type-food', 'aria-pressed') == 'true', s.t('#typeLbl'))
        s.p.click('#type-cafe'); s.ok('있던 항목의 물건 종류 바꾸기', s.ls()['cats'][0] == {'name': '식비', 'type': 'cafe'}, s.ls()['cats'][0])
        s.p.click('#type-food')
        s.p.click('#sheetClose'); s.ok('닫기 → 기록으로 돌아감', s.has('#amtIn'))
        s.p.click('#seg-inc'); s.p.click('#catEdit')
        s.ok('수입 칸에서 열면 수입 항목, 물건 고르기 없음', s.p.get_attribute('#catMode-inc', 'aria-selected') == 'true' and not s.has('#typeGrid') and '수입 항목' in s.t('#sheet'))
        s.p.fill('#icName', '중고 판매'); s.p.click('#catAdd')
        s.ok('수입 항목 추가', '중고 판매' in s.ls()['incCats'])
        s.close()

        # 4. 매일 아침 8시 갱신
        st = settings(fixedInc=INC3, savings=SAV30, daily={'key': '2026-12-02', 'ym': '2026-12', 'd': 2, 'cut': 0, 'lv': 3, 'prev': 3, 'since': '2026-11-29', 'newMonth': False, 'noInc': False})
        s = S(b, '4 아침 8시 갱신', storage=store(st))
        s.ok('300만·30만 → 아늑한 방', s.t('#roomName') == '아늑한 방')
        s.ok('유지 일수 칩 5일째 (r1)', s.t('#streak') == '5일째' and '유지 중' not in s.t('#homeBody'), s.t('#streak'))
        s.ok('내 저축률 10% (글자)', s.t('#myRate') == '10%', s.t('#myRate'))
        s.ok('평균 줄 (글자만)', s.t('#avgLine').replace('\n', ' ').replace('  ', ' ') == '17% 약 52만 원', s.t('#avgLine'))
        s.ok('비율·막대·단계 이름 줄 없음 (12-08)', not s.has('#cmpPct') and not s.has('#knob') and not s.has('#barFill') and '평균의' not in s.t('#homeBody'))
        s.ok('출처에 월 수입', '월 수입 300만 원 기준' in s.t('#srcLine'), s.t('#srcLine'))
        s.ok('방이 그대로면 예고 줄 없음', not s.has('#tomorrow'))
        s.ok('다음 단계 9만 원', s.t('#hint') == '9만 원 더 모으면 여유로운 방으로 올라가요', s.t('#hint'))
        s.ok('출처 표시', '국가데이터처 가계동향조사(2025)' in s.t('#homeBody'))
        s.ok('저축률 배지 없음 (r1: 카드의 내 저축률로)', not s.has('#rateBadge'))
        s.ok('안내 한 줄이 카드 밖, 방 이름 아래 (r1)', s.p.locator('#hint').bounding_box()['y'] < s.p.locator('#savedCard').bounding_box()['y'] and s.p.locator('#hint').bounding_box()['y'] > s.p.locator('#roomName').bounding_box()['y'])
        s.ok('모은 돈 300,000원', s.t('#savedAmt') == '300,000원')
        # 지금(10시) 큰 지출을 적어도 오늘은 그대로
        s.record('쇼핑', 2900000); s.close_sheet()
        s.ok('8시 이후 기록은 내일 반영 (오늘은 아늑한 방)', s.t('#roomName') == '아늑한 방')
        s.ok('카드 숫자는 바로 반영 (적자 안내)', '더 나갔어요' in s.t('#hint'), s.t('#hint'))
        s.ok('예고 줄 "이대로면 내일 아침 파리 날리는 방이 돼요"', s.has('#tomorrow') and s.t('#tomorrowTxt') == '이대로면 내일 아침 파리 날리는 방이 돼요', s.t('#tomorrowTxt') if s.has('#tomorrow') else '')
        s.tab('assets')
        s.ok('자산 탭은 바로 반영 (남은 돈 −)', s.t('#leftAmt').startswith('-') or s.t('#leftAmt').startswith('−'), s.t('#leftAmt'))
        s.tab('home')
        s.tick('2026-12-04T07:30:00+09:00')
        s.ok('다음 날 8시 전엔 그대로', s.t('#roomName') == '아늑한 방')
        s.tick('2026-12-04T08:00:30+09:00')
        s.ok('다음 날 8시에 적자 방으로', s.t('#roomName') == '파리 날리는 방', s.t('#roomName'))
        s.ok('적자 안내는 빨강', '더 나갔어요' in s.t('#hint') and 'red' in (s.p.locator('#hint').get_attribute('style') or ''), s.t('#hint'))
        s.ok('바뀐 날부터 다시 1일째', s.t('#streak') == '1일째')
        s.ok('여러 칸 한 번에 내려감 허용 (3 → 0)', s.ls()['daily']['lv'] == 0 and s.ls()['daily']['prev'] == 3)
        s.close()

        # 4-2. 배달 시간을 7시로 바꾸면 7시에 방이 바뀜
        st = settings(fixedInc=INC3, prefs={'notify': True, 'reduce': False, 'hour': 7, 'size': 'big'}, daily={'key': '2026-12-02', 'ym': '2026-12', 'd': 2, 'cut': 0, 'lv': 1, 'prev': 1, 'since': '2026-12-01', 'newMonth': False, 'noInc': False})
        s = S(b, '4 아침 8시 갱신', when='2026-12-03T06:59:00+09:00', storage=store(st))
        s.ok('7시 전엔 어제 방', s.ls()['daily']['key'] == '2026-12-02')
        s.tick('2026-12-03T07:00:30+09:00')
        s.ok('배달 시간 7시면 7시에 갱신', s.ls()['daily']['key'] == '2026-12-03')
        s.tab('mail'); s.ok('편지함 안내도 7시', '아침 7시' in s.t('#p-mail'))
        s.close()

        # 4-3. 버전 5 데이터: 매달 자동 저금 → 직접 기록으로 옮김
        st = settings(fixedInc=INC3, savings=[{'id': 'v1', 'name': '적금', 'monthly': 300000, 'start': '2026-10', 'base': 0, 'value': None}])
        s = S(b, '8 옛 데이터', storage=store(st))
        sv = s.ls()['savings'][0]; mo = s.ls('m-2026-12')
        s.ok('아직 마감 안 한 달(10·11월)은 그달 1일 저금 기록으로', sv['base'] == 0 and 'monthly' not in sv and len(s.ls('m-2026-10')['sav']) == 1 and len(s.ls('m-2026-11')['sav']) == 1, sv)
        s.ok('이번 달 몫은 1일 저금 기록으로', len(mo['sav']) == 1 and mo['sav'][0]['amt'] == 300000 and mo['sav'][0]['d'] == 1, mo)
        s.ok('방은 그대로 (아늑한 방)', s.t('#roomName') == '아늑한 방')
        s.ok('v7로 저장', s.ls()['v'] == 7)
        s.close()

        # 5. 꺼져 있다가 며칠 뒤 켬 / 새 달
        st = settings(start='2026-11', fixedInc=INC3, savings=SAV30, daily={'key': '2026-11-28', 'ym': '2026-11', 'd': 28, 'cut': 0, 'lv': 3, 'prev': 3, 'since': '2026-11-20', 'newMonth': False, 'noInc': False},
                      furn={'own': {'base_piggy_bank': {'d': '2026-11-01', 'why': '처음 저금 기록', 'new': False}}})  # 저금통은 이미 받은 사람 (새 달 아침에 가구 소포가 같이 오지 않게)
        nov = {'tx': [{'id': 'a', 'd': 5, 'cat': '식비', 'type': 'food', 'amt': 400000, 'memo': '', 'at': 0}], 'inc': []}
        s = S(b, '5 새 달·성적표', when='2026-12-01T07:00:00+09:00', storage=store(st, {'2026-11': nov}))
        s.ok('1일 8시 전엔 지난달 방', s.t('#hTitle') == '11월', s.t('#hTitle'))
        s.ok('지난달 월별 방 저장', '2026-11' in s.ls()['hist'] and s.ls()['hist']['2026-11']['rule'] == 'avg')
        rep = [l for l in s.ls()['letters'] if l['kind'] == 'report']
        s.ok('11월 성적표 편지 생김', len(rep) == 1 and rep[0]['title'] == '11월 방 성적표', rep)
        s.ok('8시 전이라 아직 배달 안 됨', not s.has('#tab-mail .dot'))
        s.tick('2026-12-01T08:00:10+09:00'); s.tick()
        s.ok('8시에 이번 달 방으로', s.t('#hTitle') == '12월')
        s.ok('새 달 표시', s.ls()['daily']['newMonth'] is True)
        s.ok('성적표 배달 → 탭 배지 1', s.has('#tab-mail .dot') and s.t('#tab-mail .dot') == '1')
        s.tab('mail')
        s.ok('편지함 안 읽음 배지', s.t('#unreadBadge') == '안 읽음 1')
        s.ok('성적표 줄 설명', '저축률 10% · 아늑한 방' in s.t('#p-mail'), s.t('#p-mail'))
        s.p.click('.letter[aria-label*="성적표"]'); s.p.wait_for_timeout(50)
        s.ok('성적표: 내 저축률과 같은 소득대 평균', s.t('#letterMine') == '10%' and s.t('#letterAvg').startswith('17%') and '비슷하게 버는 사람 평균' in s.t('#sheet'), s.t('#sheet'))
        s.ok('성적표: 가장 많이 쓴 곳', s.t('#letterTop') == '식비', s.t('#sheet'))
        s.close_sheet()
        s.ok('읽으면 배지 사라짐', not s.has('#unreadBadge') and not s.has('#tab-mail .dot'))
        s.close()

        # 6. 자산 탭과 고정비 경고
        fx = [{'id': 'f1', 'name': '월세', 'amt': 800000}, {'id': 'f2', 'name': '보험', 'amt': 500000}, {'id': 'f3', 'name': '관리비', 'amt': 300000}, {'id': 'f4', 'name': '통신비', 'amt': 200000}]
        st = settings(fixedInc=INC3, fixed=fx, savings=SAV30, goal=500000000, stocks=[{'id': 's1', 'name': 'ETF', 'monthly': 0, 'start': '2026-12', 'base': 259700000, 'value': None}])
        s = S(b, '6 자산', storage=store(st, {'2026-12': {'tx': [{'id': 't', 'd': 1, 'cat': '식비', 'type': 'food', 'amt': 700000, 'memo': '', 'at': 1}], 'inc': []}}))
        s.tab('assets')
        s.ok('요약 4줄', [s.t(f'#sum{i}') for i in range(4)] == ['3,000,000원', '−1,800,000원', '−700,000원', '300,000원'], [s.t(f'#sum{i}') for i in range(4)])
        s.ok('남은 돈 200,000원', s.t('#leftAmt') == '200,000원')
        s.ok('저축률 줄', s.t('#rateLine') == '저축률 10% · 같은 소득대 평균의 58%')
        s.ok('나눔 막대 4조각 (고정비·지출·저금·투자·남은 돈)', [e.get_attribute('data-k') for e in s.p.locator('#splitBar i').all()] == ['fixed', 'spent', 'saved', 'left'])
        bw = [e.bounding_box()['width'] for e in s.p.locator('#splitBar i').all()]
        s.ok('막대 너비가 수입 대비 비율 (60·23·10·7%)', abs(bw[0] / sum(bw) - .6) < .02 and abs(bw[2] / sum(bw) - .1) < .02, bw)
        s.ok('줄마다 비율 글자', [s.t(f'#pct{i}') for i in (1, 2, 3)] == ['60%', '23%', '10%'], [s.t(f'#pct{i}') for i in (1, 2, 3)])
        s.ok('고정비 60% → 주황 경고', s.t('#warnTitle') == '고정비가 수입의 60%예요')
        s.ok('가장 큰 항목 안내', '월세 80만 원이' in s.t('#p-assets'))
        s.ok('들어오는 돈: 항목 이름 대신 합계만', s.t('#autoIn') == '3,000,000원' and '월급' not in s.t('#p-assets'), s.t('#autoIn'))
        s.ok('나가는 돈 4개', '나가는 돈 · 4개' in s.t('#p-assets'))
        s.ok('노후 목표 5억 원 중 52%', s.t('#goalTxt') == '5억 원 중 52%', s.t('#goalTxt'))
        s.ok('화분 한 줄 요약', s.t('#goalName') == '지금은 작은 나무예요', s.t('#goalName'))
        s.ok('10년·20년 예상 표시', '억' in s.t('#fv10') and '억' in s.t('#fv20'))
        # 고정비 추가 → 빨강
        s.p.click('#autoEdit'); s.p.fill('#fxName', '대출'); s.p.fill('#fxAmt', '400000'); s.p.click('#fxAdd')
        s.ok('고정비 입력할 때 경고', '73%' in s.t('#fixWarn') and '줄일 수 있는 항목' in s.t('#fixWarn'), s.t('#fixWarn'))
        s.ok('매달 자동 시트 모양 (r7): 합계 줄, 경고면 합계가 빨강 굵게', s.t('#sheetTitle') == '매달 자동' and s.t('#fiSum') == '합계 3,000,000원' and s.t('#fxSum') == '합계 2,200,000원 · 수입의 73%' and 'red' in s.p.get_attribute('#fxSum', 'style'), (s.t('#fiSum'), s.t('#fxSum')))
        s.close_sheet()
        s.ok('70% 넘으면 빨강 경고', s.t('#warnTitle') == '고정비가 수입의 73%예요' and 'red' in s.p.locator('#warnTitle').get_attribute('style'))
        s.p.click('#autoEdit'); s.p.click('[aria-label="대출 삭제"]'); s.p.click('[aria-label="보험 삭제"]'); s.close_sheet()
        s.ok('50% 이하면 경고 칸 없음', not s.has('#warnBox'))
        # 노후 목표 고치기
        s.p.click('#goalEdit')
        s.ok('노후 목표 시트 모양 (r8): 화분 단계, 모은 돈, 빠른 선택', s.t('#sheetTitle') == '노후 목표' and '12단계 중' in s.t('#goalStage') and s.t('#goalPct').endswith('%') and s.p.locator('#goalSteps i').count() == 12 and s.p.get_attribute('#goalChip-5억', 'aria-pressed') == 'true', (s.t('#goalStage'), s.t('#goalPct')))
        s.p.click('#goalChip-3억'); s.ok('빠른 선택 3억 → 칸과 화분이 바로 바뀜', s.p.input_value('#goalIn') == '300,000,000' and s.t('#goalMan') == '3억 원' and s.ls()['goal'] == 500000000, s.p.input_value('#goalIn'))
        s.p.fill('#goalIn', '1000000000'); s.ok('직접 적으면 "10억" 칩', s.p.get_attribute('#goalChip-10억', 'aria-pressed') == 'true'); s.p.click('#goalSave')
        s.ok('목표 10억 저장', s.ls()['goal'] == 1000000000)
        s.close_sheet(); s.ok('목표 표시 10억 원', s.t('#goalTxt').startswith('10억 원 중'), s.t('#goalTxt'))
        # 투자 추가
        s.p.click('#investEdit'); s.p.click('#addAcct'); s.p.fill('#acName', 'KOSPI200'); s.p.fill('#acVal', '1000000'); s.p.fill('#acRate', '8'); s.p.click('#acSave')
        s.ok('주식 추가 (매달 칸 없음)', any(x['name'] == 'KOSPI200' and x['base'] == 1000000 and 'monthly' not in x for x in s.ls()['stocks']))
        s.ok('예상 연 수익률은 통장마다', [x for x in s.ls()['stocks'] if x['name'] == 'KOSPI200'][0]['rate'] == 8)
        s.close_sheet()
        s.ok('종목만 만들면 이번 달 저금액은 그대로', s.t('#sum3') == '300,000원', s.t('#sum3'))
        s.record('KOSPI200', 100000, 'sav'); s.close_sheet()
        s.ok('저금 기록하면 저금·투자액 늘어남', s.t('#sum3') == '400,000원', s.t('#sum3'))
        s.ok('투자 줄에 이번 달 넣은 돈', '이번 달 100,000원' in s.t('#p-assets'))
        s.close()

        # 7. 편지함 (뉴스 연결 지점) · 친구 · 설정
        s = S(b, '7 편지·친구·설정', storage=store(settings(fixedInc=INC3)))
        s.p.evaluate("window.ROOM_NEWS = async () => [1,2,3,4,5,6].map(i => ({title: '기사 ' + i, summary: '요약', url: 'https://example.com/' + i}))")
        s.tick(); s.tick()
        news = [l for l in s.ls()['letters'] if l['kind'] == 'news']
        s.ok('뉴스 편지 1통 (기사 5개)', len(news) == 1 and len(news[0]['data']['items']) == 5, news)
        s.ok('뉴스 배달 (움직임 줄이기라 바로)', news and news[0]['posted'])
        s.tab('mail')
        s.ok('뉴스 줄 설명', '기사 5개' in s.t('#p-mail'))
        s.p.click('.letter'); s.ok('기사 원문 링크', s.p.locator('#sheet a[href="https://example.com/1"]').count() == 1)
        s.close_sheet()
        s.ok('다음 배달 안내', s.t('#nextPost') == '내일 아침 8시')
        s.tab('friends')
        s.ok('친구 탭: 서버 전에도 "우리 아파트" 빈 땅 화면 (r26)', s.t('#friendsEmpty') == '친구를 초대하면 여기에 아파트가 생겨요' and s.has('#aptEmpty') and s.t('#aptName') == '우리 아파트' and s.t('#friendCount') == '친구 0명' and s.t('#inviteBtn') == '+ 친구 초대')
        s.p.click('#aptNameBtn'); s.p.fill('#aptNameIn', '우리집'); s.p.click('#aptOk'); s.ok('아파트 이름 바꾸기 (본 버전)', s.t('#aptName') == '우리집' and s.ls()['aptName'] == '우리집')
        s.p.click('#inviteBtn'); s.ok('초대 예시', '초대 예시' in s.t('#toast'))
        s.tab('home'); s.p.click('#gearBtn')
        s.ok('설정 열림, 탭 바 숨김', s.visible('#p-settings') and not s.visible('#tabbar'))
        s.ok('계산 기준 줄', '평균의 25·50·75·100%' in s.t('#p-settings'))
        s.p.click('#tog-reduce'); s.ok('움직임 줄이기 켜기', s.ls()['prefs']['reduce'] is True)
        s.p.click('#tog-notify'); s.ok('편지 알림 끄기', s.ls()['prefs']['notify'] is False)
        s.p.select_option('#set-hour', '7'); s.ok('배달 시간 7시로', s.ls()['prefs']['hour'] == 7 and s.t('#val-hour') == '7:00')
        s.p.select_option('#set-size', 'small'); s.ok('방 크기 작게', s.ls()['prefs']['size'] == 'small' and s.t('#val-size') == '작게')
        s.p.select_option('#set-hour', '8')
        s.p.click('[aria-label="방 단계 기준"]'); s.ok('계산 기준 설명 시트', s.t('#sheetTitle') == '방 단계 계산 기준' and '월 수입 300만 원일 때' in s.t('#calcInc') and s.t('#calcAmt5') == '52만 원부터', s.t('#sheet'))
        s.close_sheet()
        with s.p.expect_download() as d: s.p.click('[aria-label="백업하기"]')
        s.ok('백업 파일', d.value.suggested_filename.endswith('.json'))
        with s.p.expect_download() as d: s.p.click('[aria-label="내보내기"]')
        s.ok('CSV 내보내기', d.value.suggested_filename.endswith('.csv'))
        s.p.click('#backBtn'); s.ok('뒤로 가면 방', s.visible('#p-home') and s.visible('#tabbar'))
        rb = s.p.locator('#room').bounding_box()
        s.ok('작게: 방 1배 (154×128), 가운데', rb['width'] == 154 and abs(rb['x'] + 77 - 195) < 1, rb)
        s.ok('작게: 방 이름이 방 바로 아래로', abs(s.p.locator('#roomName').bounding_box()['y'] - (308 - 128)) < 4, s.p.locator('#roomName').bounding_box())
        s.p.click('#gearBtn'); s.p.select_option('#set-size', 'big'); s.p.click('#backBtn')
        s.ok('크게: 방 2배', s.p.locator('#room').bounding_box()['width'] == 308)
        # "모든 기록 지우기"는 qa_features.py D 묶음에서 로컬 서버로 검사 (file:// 에서는 헤드리스 크롬이 새로 고침 때 저장소를 잃는 경우가 있음)
        s.close()

        # 8. 예전 데이터 옮기기
        old = {'v': 4, 'start': '2026-09', 'cats': [{'name': '병원비', 'type': 'med'}, {'name': '반려동물 식비', 'type': 'pet'}, {'name': '식비', 'type': 'food'}, {'name': '쇼핑', 'type': 'shop'}],
               'fixedInc': INC3, 'hist': {'2026-10': {'lv': 4, 'rate': .35, 'top': 'food', 'n': 1, 'spent': 1}}, 'letters': []}
        s = S(b, '8 옛 데이터', storage=store(old))
        st = s.ls()
        s.ok('v7로 저장', st['v'] == 7)
        s.ok('옛 기본 항목 4개 → 새 기본 8개', len(st['cats']) == 8)
        s.ok('지난 월별 방은 그대로 (옛 규칙 표시)', st['hist']['2026-10']['lv'] == 4 and st['hist']['2026-10']['rule'] == 'old')
        s.ok('11월 방도 마감됨', '2026-11' in st['hist'])
        # 월별 방 (UI_SPEC 12-7, r19): 홈 카드 안에 벌집 모양으로 한 번에. 최근 달이 위, 이번 달은 위에 크게 있으니 지난달만
        chips = lambda: [e.inner_text() for e in s.p.locator('#mhive .mchip').all()]
        s.ok('월별 방 모음: 지난달 3칸, 최근 달부터 (11·10·9월)', chips() == ['11월', '10월', '9월'], chips())
        bx = [e.bounding_box() for e in s.p.locator('#mhive .mcell').all()]
        s.ok('칸 130×126, 한 줄 2칸 (x 36 · 162), 둘째 줄은 반 칸 엇갈리고 92 아래', all(abs(c['width'] - 130) < .5 and abs(c['height'] - 126) < .5 for c in bx)
             and abs(bx[0]['x'] - 36) < 1 and abs(bx[1]['x'] - 162) < 1 and abs(bx[2]['x'] - 99) < 1 and abs(bx[2]['y'] - bx[0]['y'] - 92) < 1, bx)
        s.ok('옆으로 넘기는 줄과 "전체 보기"는 없음', not s.has('#mstrip') and not s.has('#hiveAll') and '전체 보기' not in s.t('#p-home'))
        s.ok('안내 한 줄', s.t('#hiveSub') == '방을 누르면 그달의 방을 볼 수 있어요')
        s.p.click('#mhive .mcell[aria-label="2026년 10월 방 보기"]'); s.ok('지난달 방 보기', s.t('#hTitle') == '10월' and s.t('#roomName') == '여유로운 방')
        s.ok('지난달은 모은 돈 카드 대신 성적표 카드', '10월 마지막 날의 방' in s.t('#hint') and not s.has('#savedCard') and s.t('#reportTitle') == '10월 성적표')
        s.ok('성적표가 없는 달은 "이 달은 기록이 없어요"', s.t('#reportEmpty') == '이 달은 기록이 없어요' and not s.has('#reportOpen'))
        s.ok('지난달을 볼 땐 모음 맨 앞에 이번 달 칸 (빨간 라벨)', chips()[0] == '12월' and s.has('#mhive .mchip.cur'), chips())
        s.p.click('#mhive .mcell[aria-label="2026년 12월 방 보기"]'); s.ok('이번 달로 돌아옴', s.t('#hTitle') == '12월')
        # 11월: 성적표 편지가 있는 달 → 성적표 카드에 내용, "편지로 보기"로 편지 시트
        s.p.click('#mhive .mcell[aria-label="2026년 11월 방 보기"]')
        s.ok('성적표 카드: 내 저축률 · 평균 · 모은 돈 · 고정비 · 가장 많이 쓴 곳', s.t('#reportTitle') == '11월 성적표' and s.t('#repRate').endswith('%') and '약' in s.t('#repAvg') and s.t('#repSaved').endswith('원') and s.has('#repFixed') and s.t('#repTop') in ('식비', '없음'), [s.t('#repRate'), s.t('#repAvg'), s.t('#repSaved'), s.t('#repTop')])
        cb = s.p.locator('#reportCard').bounding_box(); s.ok('성적표 카드 자리 y 375, x 16~374', abs(cb['y'] - 375) < 1 and abs(cb['x'] - 16) < 1 and abs(cb['width'] - 358) < 1, cb)
        s.p.click('#reportOpen'); s.p.wait_for_timeout(60)
        s.ok('"편지로 보기" → 그달 성적표 편지', s.visible('#sheet') and '11월 방 성적표' in s.t('#sheet'))
        s.ok('성적표 편지에 "예전 기준" 줄 없음, "방 카드 만들기" 버튼 있음', '예전 기준' not in s.t('#sheet') and s.has('#letterCard'))
        s.p.click('#letterCard'); s.p.wait_for_timeout(80)
        s.ok('성적표 편지 → 방 카드 (11월의 방)', s.t('#cardTitle') == '방 카드' and '2026년 11월' in s.p.locator('#cardPrev').get_attribute('aria-label'), s.p.locator('#cardPrev').get_attribute('aria-label'))
        s.close_sheet(); s.p.select_option('#monthSel', '2026-12'); s.ok('제목 ▾로 이번 달', s.t('#hTitle') == '12월')
        s.p.select_option('#monthSel', '2026-10'); s.ok('제목 ▾로 달 고르기', s.t('#hTitle') == '10월')
        s.close()
        cust = dict(old, cats=[{'name': '사료', 'type': 'pet'}, {'name': '식비', 'type': 'food'}])
        s = S(b, '8 옛 데이터', storage=store(cust))
        s.ok('직접 고친 항목은 그대로', [c['name'] for c in s.ls()['cats']] == ['사료', '식비'])
        s.close()

        # 9. 화면 폭·스크롤
        for w in (360, 390, 430):
            s = S(b, '9 화면 폭', w=w, storage=store(settings(fixedInc=INC3, savings=SAV30)))
            for k in ['home', 'assets', 'mail', 'friends']:
                s.tab(k)
                over = s.p.evaluate("document.documentElement.scrollWidth - innerWidth")
                s.ok(f'{w}px {k}: 가로로 넘치지 않음', over <= 0, over)
            s.tab('home')
            sh = s.p.evaluate("[document.getElementById('scroller').scrollHeight, document.getElementById('p-home').offsetHeight]")
            s.ok(f'{w}px 홈: 마지막 카드 아래 여백 (탭 바 + 24)', sh[1] >= 654 + 100, sh)
            tb = s.p.locator('#tabbar').bounding_box()
            s.ok(f'{w}px 탭 바가 화면 아래', abs(tb['y'] + tb['height'] - 844) < 1, tb)
            s.close()

        # 10. 데스크톱 모드
        s = S(b, '10 데스크톱', w=1920, h=1080, query='?desktop', storage=store(settings(fixedInc=INC3, savings=SAV30)))
        rb = s.p.locator('#room').bounding_box()
        s.ok('닫힘: 방 윗변 y 756, 오른쪽 60 안쪽', abs(rb['y'] - 756) < 1 and abs(rb['x'] - (1470 + 41)) < 1, rb)
        s.ok('닫힘: 메뉴 투명', s.p.evaluate("getComputedStyle(document.getElementById('screen')).getPropertyValue('--a').trim()") == '0')
        s.ok('바탕 투명', s.p.evaluate("getComputedStyle(document.body).backgroundColor") in ('rgba(0, 0, 0, 0)', 'transparent'))
        s.p.mouse.click(1511 + 200, 756 + 140); s.p.wait_for_timeout(50)
        sb = s.p.locator('#screen').bounding_box()
        s.ok('열기: 화면 390×844, 윗변 176', abs(sb['y'] - 176) < 1 and sb['width'] == 390 and sb['height'] == 844, sb)
        s.p.keyboard.press('Escape'); s.p.wait_for_timeout(50)
        s.ok('Esc로 닫힘', abs(s.p.locator('#room').bounding_box()['y'] - 756) < 1)
        s.p.mouse.click(1711, 896); s.p.mouse.click(300, 300); s.p.wait_for_timeout(50)
        s.ok('바깥 클릭으로 닫힘', abs(s.p.locator('#room').bounding_box()['y'] - 756) < 1)
        s.p.mouse.move(1711, 896); s.p.mouse.down(); s.p.mouse.move(1600, 700, steps=5); s.p.mouse.up(); s.p.wait_for_timeout(50)
        rb2 = s.p.locator('#room').bounding_box()
        s.ok('끌면 위치 이동 (열리지 않음)', abs(rb2['x'] - (1511 - 111)) < 2 and abs(rb2['y'] - (756 - 196)) < 2 and 'closed' in s.p.evaluate('document.body.className'), rb2)
        mb = s.p.locator('#mailBtn').bounding_box()
        s.p.mouse.click(mb['x'] + mb['width'] / 2, mb['y'] + mb['height'] / 2); s.p.wait_for_timeout(50)
        s.ok('우체통 클릭 → 열리며 편지함', s.visible('#p-mail'))
        s.close()
        # 움직임 곡선: 열 때 목표보다 조금 더 올라갔다 돌아옴
        s = S(b, '10 데스크톱', w=1920, h=1080, query='?desktop', reduced=False, storage=store(settings()))
        s.p.mouse.click(1711, 896)
        ys = []
        for _ in range(12): s.p.clock.run_for(80); s.p.wait_for_timeout(20); ys.append(s.p.locator('#screen').bounding_box()['y'])
        s.ok('열기 0.8초 안에 도착', abs(ys[-1] - 176) < 1, ys)
        s.ok('중간에 목표보다 위로 넘어감 (튕김)', min(ys) < 176 - 4, ys)
        s.p.keyboard.press('Escape'); ys = []
        for _ in range(10): s.p.clock.run_for(80); s.p.wait_for_timeout(20); ys.append(s.p.locator('#screen').bounding_box()['y'])
        s.ok('닫기는 튕김 없이', all(ys[i] <= ys[i + 1] + 0.5 for i in range(len(ys) - 1)) and max(ys) <= 694 + 1, ys)
        s.close()
        b.close()

    groups = {}
    for g, n, ok, d in results: groups.setdefault(g, []).append((n, ok, d))
    fails = 0
    for g, items in groups.items():
        bad = [x for x in items if not x[1]]; fails += len(bad)
        print(f'{g}: {len(items) - len(bad)}/{len(items)}')
        for n, ok, d in bad: print('   실패:', n, '|', d)
    print(f'화면 테스트: {len(results) - fails}개 통과, {fails}개 실패')
    return fails

if __name__ == '__main__':
    sys.exit(1 if run() else 0)
