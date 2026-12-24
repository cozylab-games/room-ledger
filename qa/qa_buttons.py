"""버튼 전수 검사 (2026-12-08): claude.ai 아티팩트처럼 막힌 iframe 안에서 모든 화면의 버튼을 눌러 봄.
claude.ai 아티팩트 iframe은 form 제출과 브라우저 확인 창(confirm·prompt)이 막혀 있을 수 있어서
여기서는 sandbox="allow-scripts allow-same-origin" 만 열어 둔 가장 엄한 조건으로 돌림.
- A. 버튼 하나하나: 누르면 화면·저장값·알림 중 하나라도 바뀌는지(아무 일도 안 일어나는 버튼 찾기), 오류가 없는지
- B. 입력 칸 + 추가·저장 버튼: 매달 들어오는 돈·나가는 돈, 지출·수입 항목, 주식·저금 통장, 노후 목표 — 버튼·엔터 둘 다,
     빠진 칸이 있으면 안내, 추가한 뒤 칸이 비는지, 삭제
- C. 확인 창: 모든 기록 지우기·테스트 처음부터 — 취소하면 그대로, 확인하면 실행
사용법: python3 qa/qa_buttons.py   (먼저 node tools/build.js)"""
import sys, json, pathlib, threading, http.server, functools, tempfile, shutil, os
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from qa import CHROME, check, results, settings, store, INC3
from playwright.sync_api import sync_playwright

DIST = pathlib.Path(__file__).resolve().parent.parent / 'dist'
tmp = tempfile.mkdtemp()
for f in ('index.html', 'index-test.html'): shutil.copy(DIST / f, tmp)
for f in ('index.html', 'index-test.html'):
    open(os.path.join(tmp, 'frame-' + f), 'w').write(f'<body style="margin:0"><iframe id="f" src="{f}" sandbox="allow-scripts allow-same-origin" style="border:0;width:390px;height:844px"></iframe></body>')
class _Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(_Q, directory=tmp))
threading.Thread(target=srv.serve_forever, daemon=True).start()
SERVER = f'http://127.0.0.1:{srv.server_port}'

class Frame:
    def __init__(self, b, g, page='index-test.html', storage=None):
        self.g = g
        self.ctx = b.new_context(viewport={'width': 390, 'height': 844}, timezone_id='Asia/Seoul', locale='ko-KR', reduced_motion='reduce')
        self.page = self.ctx.new_page(); self.errs = []; self.dialogs = []
        self.page.on('pageerror', lambda e: self.errs.append(str(e)))
        self.page.on('dialog', lambda d: (self.dialogs.append(d.message), d.dismiss()))
        self.page.clock.install(time='2026-12-03T10:00:00+09:00')
        if storage: self.ctx.add_init_script('(s => { if (!sessionStorage.getItem("seeded")) { for (const k in s) localStorage.setItem(k, s[k]); sessionStorage.setItem("seeded", 1); } })(' + json.dumps(storage) + ')')
        self.page.goto(SERVER + '/frame-' + page); self.page.wait_for_timeout(700)
        self.fr = self.page.frames[1]; self.p = self.page.frame_locator('#f')
        self.pre = 'room-ledger-test:' if 'test' in page else 'room-ledger:'
    def ok(self, n, c, d=''): check(self.g, n, c, d)
    def has(self, sel): return self.p.locator(sel).count() > 0
    def t(self, sel): return self.p.locator(sel).first.inner_text()
    def click(self, sel): self.p.locator(sel).first.click(); self.page.wait_for_timeout(80)
    def ls(self, k='settings'): return json.loads(self.fr.evaluate(f"localStorage.getItem('{self.pre}{k}')") or 'null')
    def sig(self):
        return self.fr.evaluate("""() => {
          const t = document.getElementById('toast'), s = document.getElementById('sheet'), a = document.getElementById('ask');
          const vis = [...document.querySelectorAll('#screen *')].filter(e => !e.closest('[hidden]')).map(e => e.id + e.className + (e.getAttribute('aria-pressed') || '') + (e.getAttribute('aria-selected') || '') + (e.childElementCount ? '' : e.textContent)).join('|');
          return JSON.stringify([vis.length, vis.slice(0, 4000), [...vis].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0), t && !t.hidden ? t.textContent : '', s && !s.hidden ? s.dataset.kind : '', !!a,
            [...Object.keys(localStorage).map(k => k + localStorage.getItem(k)).join('')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0), (document.activeElement || {}).id || '', document.body.className, [...document.querySelectorAll('#screen select')].map(x => x.value).join()]);
        }""")
    def close(self):
        self.ok('오류 없음 · 브라우저 확인 창 안 씀', not self.errs and not self.dialogs, '; '.join(self.errs[:3] + self.dialogs[:3])); self.ctx.close()

# 누르면 파일 고르기·내려받기·새 창이 열리는 버튼 (막힌 iframe에서는 화면이 안 바뀌는 게 정상) — 따로 확인
EXTERNAL = {'백업하기', '내보내기', '가져오기'}

def buttons(f, scope):
    """지금 보이는 버튼 목록 (id 또는 aria-label 또는 글자)"""
    return f.fr.evaluate("""scope => [...document.querySelectorAll(scope + ' button, ' + scope + ' select')]
      .filter(e => !e.disabled && e.offsetParent !== null && !e.closest('[hidden]'))
      .map(e => ({ id: e.id, label: e.getAttribute('aria-label') || '', text: (e.innerText || '').trim().slice(0, 30), tag: e.tagName,
        nth: [...document.querySelectorAll(scope + ' ' + e.tagName)].filter(x => (x.getAttribute('aria-label') || '') === (e.getAttribute('aria-label') || '') && (x.innerText || '').trim().slice(0, 30) === (e.innerText || '').trim().slice(0, 30)).indexOf(e) }))""", scope)

def sweep(b, g, page, setup, scope, skip=()):
    """setup(f) 로 화면을 만든 뒤 버튼을 하나씩 눌러 변화 확인. 버튼마다 새로 열어 서로 영향이 없게"""
    f = Frame(b, g, page); setup(f); items = buttons(f, scope); f.close()
    dead = []; n = 0
    for it in items:
        name = (it['id'] or it['label'] or it['text']) + ('' if it['id'] or not it['nth'] else f' #{it["nth"] + 1}')
        if not name or any(s in name for s in skip) or name in EXTERNAL: continue
        f = Frame(b, g, page); setup(f)
        sel = ('#' + it['id']) if it['id'] else (f'{scope} {it["tag"].lower()}[aria-label="{it["label"]}"]' if it['label'] else f'{scope} {it["tag"].lower()}:has-text("{it["text"]}")')
        try:
            before = f.sig(); loc = f.p.locator(sel).first if it['id'] else f.p.locator(sel).nth(it['nth'])
            if it['tag'] == 'SELECT':
                opts = loc.evaluate("e => [...e.options].map(o => o.value).filter(v => v !== e.value)")
                if not opts: f.ctx.close(); continue
                loc.select_option(opts[-1])
            else: loc.click(timeout=2000)
            f.page.wait_for_timeout(150)
            if f.sig() == before: dead.append(name)
        except Exception as e: dead.append(name + ' (못 누름: ' + str(e).split('\n')[0][:60] + ')')
        n += 1
        f.ok(f'"{name}" 누르면 오류 없음', not f.errs and not f.dialogs, '; '.join(f.errs[:2] + f.dialogs[:2])); f.ctx.close()
    check(g, f'버튼 {n}개 모두 눌러서 뭔가 바뀜', not dead, dead)

def run(b):
    T = 'index-test.html'
    tab = lambda k: (lambda f: f.click('#tab-' + k))
    def sheet(k, btn):
        return lambda f: (f.click('#tab-' + k), f.click(btn))
    # ---------- A. 화면별 버튼 전수 ----------
    sweep(b, 'A 하단 탭·홈', T, lambda f: None, '#screen', skip=('testPill', 'tab-home', '2026년 12월 방 보기'))  # 이미 홈·이번 달이라 그대로인 게 정상
    sweep(b, 'A 지난달 방 (성적표 카드)', T, lambda f: f.p.locator('#mhive .mcell').first.click(), '#p-home', skip=('2026년 11월 방 보기',))  # 보고 있는 달 칸은 그대로인 게 정상
    sweep(b, 'A 방 카드 시트', T, lambda f: f.click('#shareBtn'), '#sheet')
    sweep(b, 'A 자산 탭', T, tab('assets'), '#p-assets')
    sweep(b, 'A 편지함 탭', T, tab('mail'), '#p-mail')
    sweep(b, 'A 친구 탭', T, tab('friends'), '#p-friends')
    sweep(b, 'A 설정', T, lambda f: f.click('#gearBtn'), '#p-settings', skip=('모든 기록 지우기',))
    for mode in ('tx', 'inc', 'sav'):
        def rec(f, mode=mode):
            f.click('#tab-record'); f.click('#seg-' + mode)
            f.p.locator('#amtIn').fill('12000')
            if f.has('#outIn'): f.p.locator('#outIn').fill('5000')
        sweep(b, 'A 기록 시트 ' + mode, T, rec, '#sheet', skip=(' 삭제',))  # 밀어서 삭제는 아래 B에서
    sweep(b, 'A 매달 자동 시트', T, sheet('assets', '#autoEdit'), '#sheet')
    sweep(b, 'A 노후 목표 시트', T, sheet('assets', '#goalEdit'), '#sheet', skip=('goalChip-3억',))  # 이미 고른 칩은 그대로인 게 정상
    sweep(b, 'A 투자와 저금 시트', T, sheet('assets', '#investEdit'), '#sheet')
    sweep(b, 'A 통장 수정 시트', T, lambda f: (f.click('#tab-assets'), f.click('#investEdit'), f.click('#sheet .gr.acct')), '#sheet', skip=('acKind-s',))
    sweep(b, 'A 항목 편집 시트', T, lambda f: (f.click('#tab-record'), f.click('#catEdit')), '#sheet', skip=(' 삭제', 'grip-', 'catMode-tx', 'type-etc'))  # 손잡이는 끌기·화살표 키 전용
    sweep(b, 'A 계산 기준 시트', T, lambda f: (f.click('#gearBtn'), f.click('button.setrow[aria-label="방 단계 기준"]')), '#sheet')
    sweep(b, 'A 창밖 미리보기 시트', T, lambda f: (f.click('#gearBtn'), f.click('button.setrow[aria-label="창밖 미리보기"]')), '#sheet', skip=('tod-auto', 'wx-auto'))
    sweep(b, 'A 편지 읽기', T, lambda f: (f.click('#testPill'), f.click('#tNews'), f.page.keyboard.press('Escape'), f.click('#tab-mail'), f.p.locator('#p-mail .letter').first.click(), f.page.wait_for_timeout(100)), '#sheet')
    sweep(b, 'A 테스트 패널', T, lambda f: f.click('#testPill'), '#sheet', skip=('처음부터', '1분 뒤'))
    # ---------- B. 입력 칸 + 추가 버튼 ----------
    g = 'B 입력 + 추가'
    f = Frame(b, g)
    f.click('#tab-assets'); f.click('#autoEdit')
    for nid, aid, key, nm, amt in (('#fiName', '#fiAmt', 'fixedInc', '부업', '500000'), ('#fxName', '#fxAmt', 'fixed', '구독료', '15000')):
        before = len(f.ls()[key])
        f.p.locator(aid).fill(amt); f.click(f'{nid[:3]}Add')
        f.ok(f'{key}: 이름 없이 추가 → 안내 알림, 안 늘어남', len(f.ls()[key]) == before and '이름' in f.t('#toast'), f.t('#toast'))
        f.p.locator(nid).fill(nm); f.p.locator(aid).fill(''); f.click(f'{nid[:3]}Add')
        f.ok(f'{key}: 금액 없이 추가 → 안내 알림', len(f.ls()[key]) == before and '금액' in f.t('#toast'), f.t('#toast'))
        f.p.locator(aid).fill(amt); f.click(f'{nid[:3]}Add')
        got = f.ls()[key]
        f.ok(f'{key}: 버튼으로 추가 ({nm})', len(got) == before + 1 and got[-1]['name'] == nm and got[-1]['amt'] == int(amt), got[-1:])
        f.ok(f'{key}: 추가 뒤 칸 비움 (같은 걸 두 번 넣지 않게)', f.p.locator(nid).input_value() == '' and f.p.locator(aid).input_value() == '')
        f.ok(f'{key}: 목록에 보임', f.p.locator('#sheet .gr', has_text=nm).count() == 1)
        f.p.locator(nid).fill(nm + '2'); f.p.locator(aid).fill(amt); f.p.locator(aid).press('Enter'); f.page.wait_for_timeout(80)
        f.ok(f'{key}: 엔터로 추가', len(f.ls()[key]) == before + 2, len(f.ls()[key]))
        f.click(f'#sheet [aria-label="{nm}2 삭제"]')
        f.ok(f'{key}: 삭제', len(f.ls()[key]) == before + 1)
    f.page.keyboard.press('Escape'); f.click('#tab-home')
    f.ok('추가한 부업이 홈 카드 월 수입에 반영 (300만 + 50만)', '월 수입 350만 원 기준' in f.t('#srcLine'), f.t('#srcLine'))
    f.close()
    f = Frame(b, g)
    f.click('#tab-record'); f.click('#catEdit')
    f.p.locator('#catName').fill('꽃집'); f.p.locator('#catName').press('Enter'); f.page.wait_for_timeout(80)
    f.ok('지출 항목 추가 (엔터)', any(c['name'] == '꽃집' for c in f.ls()['cats']))
    f.p.locator('#catName').fill('꽃집'); f.click('#catAdd')
    f.ok('같은 이름은 안내', '이미 있는' in f.t('#toast') and sum(c['name'] == '꽃집' for c in f.ls()['cats']) == 1)
    f.click('#sheetClose'); f.click('#seg-tx'); f.p.locator('#amtIn').fill('7000'); f.click('[aria-label="카페 기록"]')
    n0 = len(f.ls('m-2026-12')['tx']); row = f.p.locator('#sheet .del').first.locator('xpath=..'); bb = row.bounding_box()
    f.page.mouse.move(bb['x'] + 250, bb['y'] + 25); f.page.mouse.down(); f.page.mouse.move(bb['x'] + 150, bb['y'] + 25, steps=6); f.page.mouse.up(); f.page.wait_for_timeout(150)
    f.p.locator('#sheet .del').first.click(); f.page.wait_for_timeout(80)
    f.ok('마우스로 밀어서 삭제', len(f.ls('m-2026-12')['tx']) == n0 - 1 and '지웠어요' in f.t('#toast'), (n0, len(f.ls('m-2026-12')['tx'])))
    f.click('#seg-inc'); f.click('#catEdit')
    f.p.locator('#icName').fill('용돈'); f.click('#catAdd'); f.page.wait_for_timeout(80)
    f.ok('수입 항목 추가 (버튼)', '용돈' in f.ls()['incCats'], f.ls()['incCats'])
    f.page.keyboard.press('Escape')
    f.click('#tab-assets')
    for btn in ('#p-assets button:has-text("투자와 저금")', '[aria-label*="투자와 저금"]'):
        if f.has(btn): f.click(btn); break
    if f.has('#addAcct'):
        f.click('#addAcct'); f.click('#acSave')
        f.ok('통장: 이름 없이 저장 → 안내 알림', '이름' in f.t('#toast') and f.has('#acName'), f.t('#toast'))
        f.p.locator('#acName').fill('미국 ETF'); f.click('#acSave')
        f.ok('주식 종목 추가', any(s['name'] == '미국 ETF' for s in f.ls()['stocks']), [s['name'] for s in f.ls()['stocks']])
        f.click('#addAcct'); f.click('#acKind-v'); f.p.locator('#acName').fill('비상금'); f.p.locator('#acName').press('Enter'); f.page.wait_for_timeout(80)
        f.ok('저금 통장 추가 (엔터)', any(s['name'] == '비상금' for s in f.ls()['savings']))
        f.click('#addAcct'); f.click('#acCancel'); f.ok('통장 추가 취소 → 투자와 저금으로', f.has('#addAcct') and not f.has('#acName'))
        sid = [s for s in f.ls()['savings'] if s['name'] == '비상금'][0]['id']
        f.click(f'#acct-{sid}'); f.click('#acDel'); f.ok('통장 지우기 → 앱 안 확인 창', f.has('#ask') and '비상금' in f.t('#ask'))
        f.click('#askNo'); f.ok('취소하면 그대로', any(s['id'] == sid for s in f.ls()['savings']) and f.has('#acName'))
        f.click('#acDel'); f.click('#askOk'); f.page.wait_for_timeout(80)
        f.ok('확인하면 지워지고 투자와 저금으로', all(s['id'] != sid for s in f.ls()['savings']) and f.has('#addAcct'), [s['name'] for s in f.ls()['savings']])
    else: f.ok('투자와 저금 시트 열림', False, f.t('#p-assets')[:200])
    f.page.keyboard.press('Escape')
    goal = [x for x in ('#goalEdit', '[aria-label*="노후 목표"]') if f.has(x)]
    if goal: f.click(goal[0])
    f.ok('노후 목표 시트 열림', f.has('#goalIn'))
    if f.has('#goalIn'):
        f.p.locator('#goalIn').fill('400000000'); f.click('#goalSave')
        f.ok('노후 목표 저장', f.ls()['goal'] == 400000000 and '4억' in f.t('#toast'), (f.ls()['goal'], f.t('#toast')))
    f.close()
    # ---------- C. 확인 창 (브라우저 confirm 대신 앱 안 창) ----------
    g = 'C 확인 창'
    st0 = store(settings(v=7, fixedInc=INC3))
    f = Frame(b, g, page='index.html', storage=st0)  # 테스트 버전은 지우면 예시 데이터로 다시 시작해서 일반 화면으로 확인
    f.click('#gearBtn'); f.click('#p-settings [aria-label="모든 기록 지우기"]')
    f.ok('모든 기록 지우기 → 앱 안 확인 창', f.has('#ask') and '되돌릴 수 없어요' in f.t('#ask'))
    f.click('#askNo'); f.ok('취소하면 그대로', not f.has('#ask') and f.ls() is not None)
    f.click('#p-settings [aria-label="모든 기록 지우기"]'); f.page.keyboard.press('Escape'); f.page.wait_for_timeout(60)
    f.ok('Esc로도 취소', not f.has('#ask') and f.ls() is not None)
    f.click('#p-settings [aria-label="모든 기록 지우기"]'); f.click('#askOk'); f.page.wait_for_timeout(600)
    f.ok('확인하면 지워짐', not f.ls().get('fixedInc') if f.ls() else True, (f.ls() or {}).get('fixedInc'))
    f.close()
    f = Frame(b, g)
    f.click('#testPill'); f.click('#tReset')
    f.ok('테스트 처음부터 → 앱 안 확인 창', f.has('#ask'))
    f.click('#askNo'); f.ok('취소하면 패널 그대로', not f.has('#ask') and f.has('#tReset'))
    f.close()
    # ---------- D. 일반(테스트 아님) 화면도 같은 조건으로 ----------
    st = store(settings(v=7, fixedInc=INC3, stocks=[{'id': 'st-default', 'name': '주식', 'start': '2026-12', 'base': 0, 'value': None}], savings=[{'id': 'sv-default', 'name': '저금', 'start': '2026-12', 'base': 0, 'value': None}]))
    f = Frame(b, 'D 일반 화면', page='index.html', storage=st)
    f.click('#tab-assets'); f.click('#autoEdit'); f.p.locator('#fiName').fill('보너스'); f.p.locator('#fiAmt').fill('1000000'); f.click('#fiAdd')
    f.ok('일반 화면에서도 매달 들어오는 돈 추가', any(x['name'] == '보너스' for x in f.ls()['fixedInc']), f.ls()['fixedInc'])
    f.page.keyboard.press('Escape'); f.click('#tab-record'); f.click('#seg-inc'); f.p.locator('#amtIn').fill('5000000'); f.click('[aria-label="월급 기록"]')
    f.ok('수입 500만 기록', any(t['amt'] == 5000000 for t in f.ls('m-2026-12')['inc']))
    f.page.keyboard.press('Escape'); f.click('#tab-home')
    f.ok('홈 카드: 월 수입 = 매달 300만 + 보너스 100만 + 기록 500만 = 900만', '월 수입 900만 원 기준' in f.t('#srcLine'), f.t('#srcLine'))
    f.close()

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME)
    run(b); b.close()

fails = [r for r in results if not r[2]]
groups = {}
for g, n, o, d in results: groups.setdefault(g, [0, 0])[0 if o else 1] += 1
for g in groups: print(g + ': ' + str(groups[g][0]) + '/' + str(sum(groups[g])))
for g, n, o, d in fails: print('   실패:', g, n, '|', d)
print('버튼 테스트: %d개 통과, %d개 실패' % (len(results) - len(fails), len(fails)))
sys.exit(1 if fails else 0)
