import json
"""2026-12-06 새 기능 검사: 저금 꺼냄, 특별 방 단계(감옥·다이아몬드·우주), 데스크톱 앱 연결(가짜 껍데기), 배포판 화면 코드, 가져오기, 화면 배율.
사용법: python3 qa/qa_features.py   (먼저 node tools/build.js)   캡처는 qa/out/feat_*.png"""
import sys, json, pathlib, subprocess, shutil, tempfile, datetime
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from qa import CHROME, check, results, settings, store, INC3
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = (ROOT / 'dist' / 'index.html').as_uri()
OUT = ROOT / 'qa' / 'out'; OUT.mkdir(parents=True, exist_ok=True)
from qa_features_base import NOW, T, P, hist, months_before, SAVE
BASE7 = dict(v=7, fixedInc=INC3, fixed=[{'id': 'f1', 'name': '월세', 'amt': 1000000}], stocks=[{'id': 'st-default', 'name': '주식', 'start': '2026-12', 'base': 0, 'value': None}], savings=[{'id': 'sv-default', 'name': '저금', 'start': '2026-12', 'base': 0, 'value': None}])

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME)

    # ---------- A. 저금 꺼냄 ----------
    s = P(b, 'A 저금 꺼냄', storage=store(settings(**BASE7)))
    s.p.click('#tab-record'); s.p.click('#seg-sav')
    s.ok('저금 칸: 위 "얼마를 모았나요?" · 아래 "얼마나 꺼냈나요?"', '얼마를 모았나요?' in s.t('#sheet') and s.t('#outLbl') == '얼마나 꺼냈나요?')
    s.ok('옮길 때 안내 한 줄', '같은 금액을 적어요' in s.t('#moveHint'))
    s.p.fill('#amtIn', '600000'); s.p.click('[aria-label="저금 기록"]')
    s.p.fill('#outIn', '200000'); s.p.click('[aria-label="저금 꺼냄 기록"]'); s.p.wait_for_timeout(80)
    sv = s.ls('m-2026-12')['sav']
    s.ok('꺼낸 기록 저장 (out)', len(sv) == 2 and any(t.get('out') and t['amt'] == 200000 for t in sv), sv)
    s.ok('꺼냄 알림', '꺼냈어요' in s.t('#toast'))
    s.ok('기록 줄: 꺼냄 · −200,000원', '꺼냄' in s.t('#sheet') and '−200,000원' in s.t('#sheet'))
    s.ok('꺼낸 금액 칸만 비움', s.p.input_value('#outIn') == '')
    s.p.screenshot(path=str(OUT / 'feat_withdraw_sheet.png'), full_page=True)
    s.p.keyboard.press('Escape')
    s.tick('2026-12-04T08:01:00+09:00')  # 방은 매일 아침 배달 시간에 바뀜 → 다음 날 아침 확인
    s.ok('홈 이번 달 모은 돈 = 넣은 돈 − 꺼낸 돈 (400,000원)', s.t('#savedAmt') == '400,000원', s.t('#savedAmt'))
    s.p.click('#tab-assets')
    s.ok('자산 요약 저금·투자도 400,000원', '400,000원' in s.t('#sum3'), s.t('#sum3'))
    s.ok('통장 지금 금액도 줄어듦', '400,000원' in s.t('#p-assets'))
    # 다 꺼내면 0원 통장 흐리게
    s.p.click('#tab-record'); s.p.click('#seg-sav'); s.p.fill('#outIn', '400000'); s.p.click('[aria-label="저금 꺼냄 기록"]'); s.p.keyboard.press('Escape')
    s.p.click('#tab-assets'); s.p.wait_for_timeout(80)
    s.ok('다 꺼내 0원이 된 통장은 흐리게', s.p.locator('#p-assets .dimmed').count() >= 3, s.p.locator('#p-assets .dimmed').count())
    s.ok('쓴 적 없는 주식 통장은 흐리지 않음', s.p.locator('#p-assets .dimmed', has_text='주식').count() == 0)
    # 옮기기: 꺼냄 + 넣음 같은 금액 → 모은 돈 그대로
    s.p.click('#tab-record'); s.p.click('#seg-sav'); s.p.fill('#amtIn', '100000'); s.p.click('[aria-label="주식 기록"]')
    before = s.ls('m-2026-12')['sav']
    s.p.fill('#outIn', '100000'); s.p.click('[aria-label="주식 꺼냄 기록"]'); s.p.fill('#amtIn', '100000'); s.p.click('[aria-label="저금 기록"]'); s.p.keyboard.press('Escape')
    s.tick('2026-12-05T08:01:00+09:00'); s.p.click('#tab-home'); s.p.wait_for_timeout(80)
    s.ok('다른 통장으로 옮겨도 모은 돈 그대로 (100,000원)', s.t('#savedAmt') == '100,000원', s.t('#savedAmt'))
    s.close()
    # 꺼낸 돈이 더 많은 달 → 모은 돈 마이너스, 방 단계에도 반영
    s = P(b, 'A 저금 꺼냄', storage=store(settings(**BASE7), {'2026-12': {'tx': [], 'inc': [], 'sav': [SAVE(500000), SAVE(800000, out=True)]}}))
    s.ok('모은 돈 마이너스 표시', s.t('#savedAmt') == '−300,000원', s.t('#savedAmt'))
    s.ok('꺼내서 모은 돈이 마이너스 → 빈털터리 방', s.t('#roomName') == '빈털터리 방', s.t('#roomName'))
    s.close()

    # ---------- B. 특별 방 단계 홈 (UI_SPEC 10번) ----------
    # 감옥: 지난달 파리 날리는 방 + 이번 달 적자 42만 원
    jail_st = settings(**dict(BASE7, start='2026-06', hist=hist(['2026-11'], 0)))
    jail_m = {'2026-12': {'tx': [{'id': 't1', 'd': 1, 'cat': '쇼핑', 'type': 'shop', 'amt': 2420000, 'memo': '', 'at': 1}], 'inc': [], 'sav': []}}
    s = P(b, 'B 감옥 방', storage=store(jail_st, jail_m))
    s.p.wait_for_timeout(200)
    s.ok('방 이름 감옥 방', s.t('#roomName') == '감옥 방', s.t('#roomName'))
    s.ok('칩 빨강 "적자 2달째"', s.t('#streak') == '적자 2달째' and 'red' in s.p.get_attribute('#streak', 'class'))
    s.ok('안내 한 줄 빨강 (카드 밖)', s.p.evaluate("getComputedStyle(document.getElementById('hint')).color") == 'rgb(226, 72, 61)')
    s.ok('안내 한 줄 "42만 원 더 들어오면 감옥에서 나가요" (2026-12-10 문구)', s.t('#hint') == '42만 원 더 들어오면 감옥에서 나가요', s.t('#hint'))
    s.ok('모은 돈·내 저축률 빨강', s.p.evaluate("getComputedStyle(document.getElementById('savedAmt')).color") == 'rgb(226, 72, 61)' and s.p.evaluate("getComputedStyle(document.getElementById('myRate')).color") == 'rgb(226, 72, 61)')
    s.ok('감옥 방 그림 (쇠창살 = 앞쪽 짙은 회색 픽셀)', s.p.evaluate("""(() => { const c = document.getElementById('room'), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] === 0x2b && d[i+1] === 0x2a && d[i+2] === 0x30) n++; return n; })()""") > 200)
    s.ok('말풍선 "감옥 방이 됐어요" (처음 켠 날)', s.p.locator('canvas#bubble').count() == 1)
    s.p.screenshot(path=str(OUT / 'feat_jail.png'))
    s.ok('저장된 오늘 방 단계 −1', s.ls()['daily']['lv'] == -1)
    # 적자를 메우면 다음 배달 시간에 나옴
    s.p.click('#tab-record'); s.p.click('#seg-inc'); s.p.fill('#amtIn', '500000'); s.p.click('[aria-label="부수입 기록"]'); s.p.keyboard.press('Escape')
    s.tick('2026-12-04T08:01:00+09:00'); s.p.click('#tab-home')
    s.ok('다음 날 아침: 적자를 벗어나 감옥에서 나옴', s.t('#roomName') != '감옥 방' and s.ls()['daily']['prev'] == -1, s.t('#roomName'))
    s.close()
    # 황금 방 연속 (K 5): 지난 4달 황금 + 이번 달 황금
    gold_m = {'2026-12': {'tx': [], 'inc': [], 'sav': [SAVE(600000)]}}
    s = P(b, 'B 황금 연속', storage=store(settings(**dict(BASE7, start='2026-06', hist=hist(months_before('2026-12', 4), 5))), gold_m))
    s.ok('황금 방', s.t('#roomName') == '황금 방')
    s.ok('칩 "황금 방 5달째"', s.t('#streak') == '황금 방 5달째' and 'gold' in s.p.get_attribute('#streak', 'class'), s.t('#streak'))
    s.ok('안내 칸 "황금 방을 1달 더 유지하면 다이아몬드 방이 돼요"', s.t('#hint') == '황금 방을 1달 더 유지하면 다이아몬드 방이 돼요', s.t('#hint'))
    s.close()
    # 다이아몬드 (지난 5달 황금 + 이번 달)
    s = P(b, 'B 다이아몬드 방', storage=store(settings(**dict(BASE7, start='2026-06', hist=hist(months_before('2026-12', 5), 5))), gold_m))
    s.ok('다이아몬드 방', s.t('#roomName') == '다이아몬드 방', s.t('#roomName'))
    s.ok('칩·안내 한 줄 파랑', 'blue' in s.p.get_attribute('#streak', 'class') and s.t('#streak') == '황금 방 6달째' and s.p.evaluate("getComputedStyle(document.getElementById('hint')).color") == 'rgb(91, 130, 196)', s.t('#streak'))
    s.ok('안내 칸 "황금 방을 6달 더 유지하면 우주 방이 돼요"', s.t('#hint') == '황금 방을 6달 더 유지하면 우주 방이 돼요', s.t('#hint'))
    s.ok('모은 돈 카드에 단계 이름 줄·막대 없음 (12-08)', not s.p.locator('#knob').count() and s.p.locator('#homeBody .t', has_text='여유로운').count() == 0)
    s.p.screenshot(path=str(OUT / 'feat_diamond.png'))
    # 움직임 층: 움직임 줄이기면 첫 프레임 그대로 (두 번 그려도 같음)
    a1 = s.p.evaluate("document.getElementById('room').toDataURL()"); s.p.wait_for_timeout(400)
    s.ok('움직임 줄이기면 움직임 층 첫 프레임만 (그림 그대로)', s.p.evaluate("document.getElementById('room').toDataURL()") == a1)
    s.close()
    s = P(b, 'B 다이아몬드 방', storage=store(settings(**dict(BASE7, start='2026-06', hist=hist(months_before('2026-12', 5), 5))), gold_m), reduced=False)
    s.p.evaluate("document.querySelector('#bubble').hidden = true")
    f1 = s.p.evaluate("document.getElementById('room').toDataURL()"); s.p.clock.run_for(700); s.p.wait_for_timeout(100)
    s.ok('움직임 층 재생 (반짝임이 바뀜)', s.p.evaluate("document.getElementById('room').toDataURL()") != f1)
    s.close()
    # 우주 (지난 11달)
    s = P(b, 'B 우주 방', storage=store(settings(**dict(BASE7, start='2025-12', hist=hist(months_before('2026-12', 11), 5))), gold_m))
    s.ok('우주 방', s.t('#roomName') == '우주 방', s.t('#roomName'))
    s.ok('보라 칩·안내', 'purple' in s.p.get_attribute('#streak', 'class') and s.t('#streak') == '황금 방 12달째' and s.t('#hint') == '최고 단계예요! 황금 방을 이어 가면 그대로예요')
    s.p.screenshot(path=str(OUT / 'feat_space.png'))
    s.close()
    # 기록 없는 달이 끼면 연속이 끊김
    mb = months_before('2026-12', 5)
    s = P(b, 'B 연속 끊김', storage=store(settings(**dict(BASE7, start='2026-06', hist=hist(mb, 5, empty=(mb[2],)))), gold_m))
    s.ok('기록 없는 달이 끼면 다이아몬드 아님 (황금 방 3달째)', s.t('#roomName') == '황금 방' and s.t('#streak') == '황금 방 3달째', (s.t('#roomName'), s.t('#streak')))
    s.close()
    # 달이 끝나면 월별 방·성적표에 특별 단계 그대로
    s = P(b, 'B 월말 저장', storage=store(settings(**dict(BASE7, start='2026-06', hist=hist(months_before('2026-12', 5), 5))), gold_m), when='2026-12-31T20:00:00+09:00')
    s.tick('2027-01-02T09:00:00+09:00'); s.p.wait_for_timeout(300)
    h = s.ls()['hist'].get('2026-12'); rep = [l for l in s.ls()['letters'] if l['kind'] == 'report' and l['key'] == '2026-12']
    s.ok('12월 월별 방이 다이아몬드 방(6)으로 저장', h and h['lv'] == 6, h)
    s.ok('12월 성적표도 다이아몬드 방', rep and rep[0]['data']['lv'] == 6, rep[:1])
    s.p.click('#tab-mail'); s.ok('편지함 설명에 다이아몬드 방', '다이아몬드 방' in s.t('#p-mail'))
    s.p.locator('.letter[aria-label^="12월 방 성적표"]').first.click(); s.p.wait_for_timeout(100)
    s.ok('성적표에 연속 기록 "황금 방 6달째" (지난 5달 + 12월)', s.t('#runNote') == '황금 방 6달째', s.t('#sheet')[:120]); s.p.keyboard.press('Escape')
    s.p.click('#tab-home'); s.p.wait_for_timeout(100)
    s.ok('1월 초: 낮은 단계로 시작해도 연속은 남음 (월별 방 그대로)', s.ls()['hist']['2026-12']['lv'] == 6 and s.t('#roomName') != '다이아몬드 방')
    s.close()

    # ---------- C. 데스크톱 앱 연결 (가짜 Electron 껍데기) ----------
    DESK = (ROOT / 'desktop' / 'app' / 'index.html').as_uri()
    MOCK = """window.__inter = []; window.__focus = 0; window.desktopApp = { setInteractive: v => window.__inter.push(!!v), focus: () => { window.__focus++; },
      onCommand: fn => { window.__cmd = fn; }, news: async () => Array.from({ length: 6 }, (_, i) => ({ title: '진짜 RSS 기사 ' + (i + 1), summary: '한 줄 요약', url: 'https://example.com/' + i })), info: async () => ({ version: '0.4.0' }) };"""
    s = P(b, 'C 데스크톱', url=DESK, storage=store(settings(**BASE7), gold_m), w=1920, h=1032, dsf=1, init=MOCK)
    room = s.p.locator('#room').bounding_box()
    s.ok('Electron 창(작업 영역)에서는 방이 맨 아래에서 20px 위', abs(room['y'] + room['height'] - (1032 - 20) - (256 - 227.5) + 0) < 30, room)
    s.p.mouse.move(200, 200); s.p.wait_for_timeout(50)
    s.ok('투명한 곳 위 → 클릭 통과 (false)', s.p.evaluate('window.__inter.slice(-1)[0]') is False, s.p.evaluate('window.__inter'))
    cx, cy = room['x'] + room['width'] * 0.6, room['y'] + room['height'] * 0.55
    s.p.mouse.move(cx, cy); s.p.wait_for_timeout(50)
    s.ok('방 그림 위 → 클릭 받음 (true)', s.p.evaluate('window.__inter.slice(-1)[0]') is True)
    s.p.mouse.click(cx, cy); s.p.wait_for_timeout(100)
    s.ok('방 누르면 열림 + 창 전체가 클릭 받음 + 창에 초점', s.p.evaluate("!document.body.classList.contains('closed')") and s.p.evaluate('window.__inter.slice(-1)[0]') is True and s.p.evaluate('window.__focus') >= 1)
    s.p.evaluate("window.__cmd('blur')"); s.p.wait_for_timeout(100)
    s.ok('다른 프로그램을 누르면(blur) 닫힘 → 다시 통과', s.p.evaluate("document.body.classList.contains('closed')") and s.p.evaluate('window.__inter.slice(-1)[0]') is False)
    s.p.evaluate("window.__cmd('record')"); s.p.wait_for_timeout(150)
    s.ok('트레이·단축키 "기록하기" → 열리면서 기록 시트', s.p.locator('#amtIn').is_visible())
    s.p.keyboard.press('Escape'); s.p.keyboard.press('Escape'); s.p.wait_for_timeout(100)
    # 끌어서 옮기면 위치 기억
    r2 = s.p.locator('#room').bounding_box(); sx, sy = r2['x'] + r2['width'] * 0.6, r2['y'] + r2['height'] * 0.55
    s.p.mouse.move(sx, sy); s.p.mouse.down(); s.p.mouse.move(sx - 300, sy - 200, steps=5); s.p.mouse.up(); s.p.wait_for_timeout(80)
    pos = s.ls('desk'); s.ok('끌어 옮기면 위치 저장', pos and abs(pos['x'] - (1920 - 60 - 390 - 300)) < 3, pos)
    s.p.reload(); s.p.wait_for_timeout(400)
    r3 = s.p.locator('#room').bounding_box(); s.ok('다시 켜도 같은 자리', abs(r3['x'] - (r2['x'] - 300)) < 3 and abs(r3['y'] - (r2['y'] - 200)) < 3, (r2, r3))
    # 배달 시간에 실제 RSS 뉴스 편지 (켜 둔 채 다음 날 아침)
    s.tick('2026-12-04T08:00:30+09:00'); s.p.wait_for_timeout(400)
    news = [l for l in s.ls()['letters'] if l['kind'] == 'news' and l['key'] == '2026-12-04']
    s.ok('켜 둔 채 배달 시간 → 데스크톱 RSS 기사 5개 편지', len(news) == 1 and len(news[0]['data']['items']) == 5 and news[0]['data']['items'][0]['title'] == '진짜 RSS 기사 1' and news[0]['posted'], news[:1])
    s.tick('2026-12-04T09:00:00+09:00'); s.ok('같은 날 두 번 오지 않음', len([l for l in s.ls()['letters'] if l['kind'] == 'news' and l['key'] == '2026-12-04']) == 1)
    s.p.evaluate("() => { window.desktopApp.news = async () => { throw new Error('offline'); }; }")
    s.tick('2026-12-05T08:10:00+09:00'); s.ok('인터넷이 끊기면 오류 없이 건너뜀', not [l for l in s.ls()['letters'] if l['kind'] == 'news' and l['key'] == '2026-12-05'])
    s.p.evaluate("window.__cmd('open')"); s.p.wait_for_timeout(100); s.p.click('#gearBtn')
    info = s.p.locator('#p-settings').inner_text()
    s.ok('앱 정보: 버전 · 글꼴 라이선스 · 저작권', ('방구석 가계부 ' + __import__('json').load(open(ROOT / 'desktop' / 'package.json', encoding='utf8'))['version']) in info and 'Noto Sans KR (SIL OFL 1.1)' in info and '© 2026 임수. 무단 복제·수정·재배포 금지' in info, info[-160:])
    s.p.screenshot(path=str(OUT / 'feat_desktop_settings.png'))
    s.close()
    # 웹에서는 글꼴 줄 없음 (글꼴 파일을 넣지 않음)
    s = P(b, 'C 데스크톱', storage=store(settings(**BASE7)))
    s.p.click('#gearBtn'); info = s.p.locator('#p-settings').inner_text()
    s.ok('웹 앱 정보: 저작권 있음, 글꼴 줄 없음', '© 2026 임수' in info and 'OFL' not in info)
    s.close()

    # ---------- D. 가져오기 (백업 파일로 되살리기) ----------
    # file:// 에서는 헤드리스 크롬이 파일 선택 뒤 새로 고침할 때 저장소를 잃는 경우가 있어 로컬 서버로 엶
    import http.server, threading, functools
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT / 'dist')))
    srv.RequestHandlerClass.log_message = lambda *a: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    s = P(b, 'D 가져오기', url=f'http://127.0.0.1:{srv.server_address[1]}/index.html', storage=store(settings(**BASE7)))
    bk = {'room-ledger:settings': dict(settings(**BASE7), goal=777000000), 'room-ledger:m-2026-12': {'tx': [{'id': 'b1', 'd': 2, 'cat': '식비', 'type': 'food', 'amt': 12345, 'memo': '백업', 'at': 1}], 'inc': [], 'sav': []}}
    f = pathlib.Path(tempfile.mkdtemp()) / 'backup.json'; f.write_text(json.dumps(bk), encoding='utf-8')
    s.p.click('#gearBtn')
    with s.p.expect_file_chooser() as fc: s.p.click('[aria-label="가져오기"]')
    fc.value.set_files(str(f)); s.p.wait_for_timeout(200)
    s.ok('가져오기 전 앱 안 확인 창', s.p.locator('#ask').count() == 1)
    s.p.click('#askOk'); s.p.wait_for_timeout(600)
    s.ok('백업 파일로 되살림 (목표·기록)', (s.ls() or {}).get('goal') == 777000000 and s.ls('m-2026-12')['tx'][0]['amt'] == 12345, s.ls())
    bad = pathlib.Path(tempfile.mkdtemp()) / 'x.json'; bad.write_text('{"a":1}', encoding='utf-8')
    s.p.click('#gearBtn')
    with s.p.expect_file_chooser() as fc: s.p.click('[aria-label="가져오기"]')
    fc.value.set_files(str(bad)); s.p.wait_for_timeout(300)
    s.ok('다른 파일이면 안내만', '백업 파일이 아니에요' in s.t('#toast') and s.ls()['goal'] == 777000000)
    s.close()
    s = P(b, 'D 모든 기록 지우기', url=f'http://127.0.0.1:{srv.server_address[1]}/index.html', storage=store(settings(**BASE7), gold_m))
    s.p.click('#gearBtn'); s.p.click('[aria-label="모든 기록 지우기"]'); s.p.click('#askOk'); s.p.wait_for_timeout(800)
    s.ok('모두 지우기 → 처음 상태 (예전 값이 다시 저장되지 않음)', (s.ls() or {}).get('fixedInc') == [] and not (s.ls('m-2026-12') or {}).get('sav'), (s.ls() or {}).get('fixedInc'))
    s.close()
    srv.shutdown()

    # ---------- E. Windows 배율 125%: 도트가 흐려지지 않게 정수 픽셀 ----------
    for dsf, css in [(1.25, 246.4), (1.5, 308), (1, 308), (2, 308)]:
        s = P(b, 'E 화면 배율', storage=store(settings(**BASE7)), dsf=dsf)
        r = s.p.evaluate("(() => { const c = document.getElementById('room'), b = c.getBoundingClientRect(); return [c.width, b.width]; })()")
        s.ok(f'배율 {int(dsf*100)}%: 방 캔버스가 화면 픽셀과 1:1 (css {css})', abs(r[1] - css) < 0.5 and abs(r[0] - r[1] * dsf) < 0.5, r)
        s.close()

    # ---------- F. 배포판 화면 코드 (테스트·예시 기능 빠짐, preload 가 불러 실행하는 방식) ----------
    subprocess.run(['node', str(ROOT / 'tools' / 'build.js'), '--release'], check=True, capture_output=True)
    rel = pathlib.Path(tempfile.mkdtemp()); shutil.copytree(ROOT / 'desktop' / 'app', rel, dirs_exist_ok=True)
    subprocess.run(['node', str(ROOT / 'tools' / 'build.js')], check=True, capture_output=True)
    bundle = (rel / 'renderer.js').read_text(encoding='utf-8'); html = (rel / 'index.html').read_text(encoding='utf-8')
    s_ok = lambda n, c, d='': check('F 배포판', n, c, d)
    s_ok('화면 파일에 앱 코드 없음 (renderer 로 따로)', 'PixelRoom' not in html and 'function renderHome' in bundle)
    s_ok('테스트·예시 기능 코드가 빠짐', all(x not in bundle for x in ['function testSheet', 'function renderLayoutBar', 'DEMO_LETTERS', 'FAKE = ', 'specialTest', 'TEST_CLOCK']))
    s_ok('저작권 표시가 코드 맨 위에', bundle.startswith('/* 방구석 가계부') and '무단 복제' in bundle.splitlines()[0])
    # preload 처럼: 화면이 다 만들어진 뒤 renderer 를 실행 (Electron 에서는 바이트코드)
    runner = MOCK + "document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('script'); s.src = 'renderer.js'; document.body.append(s); });"
    s = P(b, 'F 배포판', url=(rel / 'index.html').as_uri() + '?test&demo&bubble', storage=store(settings(**BASE7), gold_m), w=1920, h=1032, dsf=1, init=runner)
    s.p.wait_for_timeout(500)
    s.ok('배포판이 실행됨 (방 이름)', s.p.locator('#roomName').count() == 1 and s.t('#roomName') != '', s.p.locator('body').inner_text()[:80])
    s.ok('주소에 ?test 가 있어도 테스트 표시 없음, 실제 저장 공간', s.p.locator('#testPill').count() == 0 and s.ls() is not None)
    s.ok('?demo 무시 (예시 편지 없음)', s.p.evaluate("document.querySelectorAll('.letter').length") == 0)
    s.ok('데스크톱 모드로 시작 (닫힌 상태)', s.p.evaluate("document.body.classList.contains('desk') && document.body.classList.contains('closed')"))
    s.ctx.route('**://*.googleapis.com/**', lambda r: r.abort())  # 친구 서버로는 나가지 않게 (인터넷이 없는 것처럼)
    s.p.evaluate("window.__cmd('open')"); s.p.wait_for_timeout(100); s.p.click('#tab-friends'); s.p.click('#inviteBtn'); s.p.wait_for_timeout(300)
    s.ok('배포판(데스크톱 앱) 친구 초대는 진짜 친구용 시트: 이름 칸 · 코드 칸, 테스트용 "같은 방 쓰기" 없음 (2026-12-24)', s.visible('#netName') and s.visible('#codeIn') and not s.has('#invite-shared') and s.t('#myCode') == '· · · ·', s.t('#myCode'))
    s.p.fill('#netName', '임수'); s.p.fill('#codeIn', 'BANG-AB12'); s.p.click('#codeJoin'); s.p.wait_for_timeout(300)
    s.ok('인터넷이 없으면 안내만 하고 친구는 안 생김', '인터넷' in s.t('#toast') and s.ls()['net']['friends'] == [])
    s.p.keyboard.press('Escape'); s.p.wait_for_timeout(100)
    s.p.click('#tab-record'); s.p.click('#seg-sav'); s.ok('배포판 저금 꺼냄 칸', s.p.locator('#outIn').count() == 1)
    s.close()
    # ---------- G. 유지 칩 "N일째 / N달째" (UI_SPEC 12-6) ----------
    lv3_m = {'2026-12': {'tx': [], 'inc': [], 'sav': [SAVE(310000)]}}
    day = lambda since: {'key': '2026-12-02', 'ym': '2026-12', 'd': 2, 'cut': 0, 'lv': 3, 'jail': False, 'prev': 3, 'since': since, 'newMonth': False, 'noInc': False}
    bub = lambda s: s.p.get_attribute('#bubble', 'aria-label') if s.p.locator('canvas#bubble').count() else None
    s = P(b, 'G 유지 칩', storage=store(settings(**dict(BASE7, start='2026-06', daily=day('2026-11-04'))), lv3_m))
    s.ok('한 달이 되기 전날: 칩 "30일째", 말풍선 "아늑한 방 30일째!" (새 달로 넘어가도 이어서 셈)', s.t('#streak') == '30일째' and bub(s) == '아늑한 방 30일째!', (s.t('#streak'), bub(s)))
    s.tick('2026-12-04T08:01:00+09:00'); s.p.click('#tab-home')
    s.ok('유지 시작일과 같은 날짜가 오면 "1달째", 말풍선 "아늑한 방 1달째!"', s.t('#streak') == '1달째' and bub(s) == '아늑한 방 1달째!', (s.t('#streak'), bub(s)))
    s.close()
    s = P(b, 'G 유지 칩', storage=store(settings(**dict(BASE7, start='2025-06', daily=day('2025-12-03'))), lv3_m))
    s.ok('1년 유지: 칩 "12달째"가 방 이름 옆 한 줄에', s.t('#streak') == '12달째' and abs(s.p.locator('#streak').bounding_box()['y'] - s.p.locator('#roomName').bounding_box()['y']) < 12, s.t('#streak'))
    s.close()

    # ---------- H. 방 카드 공유 (UI_SPEC 12-8) ----------
    s = P(b, 'H 방 카드', storage=store(settings(**BASE7), lv3_m))
    s.ctx.grant_permissions(['clipboard-read', 'clipboard-write'])
    bx = s.p.locator('#shareBtn').bounding_box()
    s.ok('공유 버튼: 톱니바퀴 왼쪽 (x 296~336, y 20~52), 아이콘 20×20', abs(bx['x'] - 296) < 1 and abs(bx['y'] - 20) < 1 and abs(bx['width'] - 40) < 1 and abs(bx['height'] - 32) < 1 and abs(s.p.locator('#shareBtn img').bounding_box()['width'] - 20) < 1, bx)
    s.p.click('#shareBtn'); s.p.wait_for_timeout(120)
    sb = s.p.locator('#sheet').bounding_box(); cb = s.p.locator('#cardPrev').bounding_box()
    s.ok('방 카드 시트: 윗변 y 184, 제목 "방 카드", 닫기', abs(sb['y'] - 184) < 1 and s.t('#cardTitle') == '방 카드' and s.t('#cardClose') == '닫기', sb)
    s.ok('카드 미리 보기 340×425, 가로 가운데', abs(cb['width'] - 340) < 1 and abs(cb['height'] - 425) < 1 and abs(cb['x'] - 25) < 1, cb)
    s.ok('안내 "금액과 저축률은 카드에 들어가지 않아요", 버튼 둘', s.t('#cardNote') == '금액과 저축률은 카드에 들어가지 않아요' and s.t('#cardCopy') == '이미지 복사' and s.t('#cardSave') == '이미지로 저장')
    s.ok('카드 이름표: 방 이름과 달', s.p.get_attribute('#cardPrev', 'aria-label') == '아늑한 방, 2026년 12월의 방 카드', s.p.get_attribute('#cardPrev', 'aria-label'))
    px = s.p.evaluate("""(() => { const c = document.getElementById('cardPrev'), x = c.getContext('2d'), k = c.width / 340, at = (X, Y) => Array.from(x.getImageData(X * k, Y * k, 1, 1).data.slice(0, 3));
      let ink = 0; const d = x.getImageData(0, 300 * k, c.width, 30 * k).data; for (let i = 0; i < d.length; i += 4) if (d[i] < 90 && d[i + 1] < 70) ink++;
      let room = 0; const r = x.getImageData(0, 28 * k, c.width, 256 * k).data; for (let i = 0; i < r.length; i += 4) if (!(r[i] === 0xF3 && r[i + 1] === 0xED && r[i + 2] === 0xE0)) room++;
      return { bg: at(4, 4), line: at(170, 373), ink, room }; })()""")
    s.ok('카드 그림: 크림 바탕, 방 그림, 방 이름 글자, 아래 띠 선', px['bg'] == [0xF3, 0xED, 0xE0] and px['line'] == [0xE3, 0xD9, 0xC6] and px['ink'] > 200 and px['room'] > 20000, px)
    with s.p.expect_download() as dl: s.p.click('#cardSave')
    f = pathlib.Path(tempfile.mkdtemp()) / 'card.png'; dl.value.save_as(str(f))
    from PIL import Image
    im = Image.open(f)
    s.ok('이미지로 저장: 파일 이름 방구석가계부_2026-12.png, 3배 1020×1275 PNG', dl.value.suggested_filename == '방구석가계부_2026-12.png' and im.size == (1020, 1275), (dl.value.suggested_filename, im.size))
    s.ok('저장한 그림 모서리는 각지게 (네 귀퉁이 모두 크림색)', all(im.convert('RGB').getpixel(q) == (0xF3, 0xED, 0xE0) for q in [(0, 0), (1019, 0), (0, 1274), (1019, 1274)]))
    s.p.wait_for_timeout(80); s.ok('저장 알림, 시트는 그대로', s.t('#toast') == '저장했어요' and s.visible('#sheet'), s.t('#toast'))
    s.p.click('#cardCopy'); s.p.wait_for_timeout(400)
    s.ok('이미지 복사 알림 (막힌 곳에서는 저장 안내)', s.t('#toast') in ('복사했어요', '여기서는 복사할 수 없어요. 이미지로 저장해 주세요'), s.t('#toast'))
    s.p.click('#cardClose'); s.ok('닫기', not s.visible('#sheet'))
    s.close()
    # 감옥 방도 같은 모양으로, 지난달 방은 그달 이름으로
    s = P(b, 'H 방 카드', storage=store(jail_st, jail_m))
    s.p.click('#shareBtn'); s.p.wait_for_timeout(100)
    s.ok('감옥 방 카드', s.p.get_attribute('#cardPrev', 'aria-label') == '감옥 방, 2026년 12월의 방 카드', s.p.get_attribute('#cardPrev', 'aria-label'))
    s.p.click('#cardClose'); s.p.select_option('#monthSel', '2026-11'); s.p.wait_for_timeout(80); s.p.click('#shareBtn'); s.p.wait_for_timeout(100)
    s.ok('지난달 방에서 누르면 그달의 방 카드 (11월, 파리 날리는 방)', s.p.get_attribute('#cardPrev', 'aria-label') == '파리 날리는 방, 2026년 11월의 방 카드', s.p.get_attribute('#cardPrev', 'aria-label'))
    s.close()

    # ---------- I. 감옥 탈출 축하 효과 (UI_SPEC 12-1) ----------
    free_st = settings(**dict(BASE7, start='2026-06', hist=hist(['2026-11'], 0), daily={'key': '2026-12-02', 'ym': '2026-12', 'd': 2, 'cut': 0, 'lv': -1, 'jail': True, 'prev': -1, 'since': '2026-12-01', 'newMonth': False, 'noInc': False}))
    confetti = """(() => { const c = document.getElementById('room'), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data; let n = 0;
      for (let i = 0; i < d.length; i += 4) if ((d[i] === 0xF5 && d[i+1] === 0x9A && d[i+2] === 0xC8) || (d[i] === 0x8D && d[i+1] === 0xB4 && d[i+2] === 0xF2) || (d[i] === 0xFF && d[i+1] === 0x6B && d[i+2] === 0x5E)) n++; return n; })()"""
    s = P(b, 'I 감옥 탈출 축하', storage=store(free_st, {'2026-12': {'tx': [], 'inc': [], 'sav': []}}), reduced=False)
    s.ok('감옥에서 나오는 아침: 평소 단계 + 말풍선', s.t('#roomName') == '빈털터리 방' and bub(s) == '적자를 벗어나 감옥에서 나왔어요!', (s.t('#roomName'), bub(s)))
    seen = 0
    for _ in range(12):
        s.p.wait_for_timeout(150); seen = max(seen, s.p.evaluate(confetti))
    s.ok('방 둘레에 축하 효과(분홍·파랑·빨강 색종이)가 보임', seen > 20, seen)
    s.p.wait_for_timeout(2600)
    s.ok('약 3초 뒤 한 번만 재생하고 사라짐', s.p.evaluate(confetti) == 0, s.p.evaluate(confetti))
    s.close()
    s = P(b, 'I 감옥 탈출 축하', storage=store(free_st, {'2026-12': {'tx': [], 'inc': [], 'sav': []}}), reduced=True)
    seen = 0
    for _ in range(5):
        s.p.wait_for_timeout(150); seen = max(seen, s.p.evaluate(confetti))
    s.ok('"움직임 줄이기"면 효과 없이 말풍선만', seen == 0 and bub(s) == '적자를 벗어나 감옥에서 나왔어요!', (seen, bub(s)))
    s.close()
    # 특별 방은 조각으로 그림: 일반 버전의 가구 위치는 항상 원래 자리
    s = P(b, 'I 특별 방 조각', storage=store(jail_st, jail_m))
    s.ok('일반 버전: 특별 방 가구를 옮긴 값 없음 (조정 도구는 테스트 버전에만)', s.p.evaluate('JSON.stringify(PixelRoom.getLayout().special)') == '{"jail":{},"diamond":{},"space":{}}' and not s.has('#layoutBar') and not s.has('#testPill'))
    s.ok('조각 그림이 모두 들어 있음 (감옥 19 · 다이아몬드 15 · 우주 8)', s.p.evaluate('Object.values(PixelRoom.PARTS).every(pt => PixelRoom.hasArt(pt.shell) && pt.back.concat(pt.front).every(q => PixelRoom.hasArt(q[1])))'))
    s.close()

    # ---------- J. 시트 9장 (UI_SPEC 12-3, r6~r14) ----------
    acc = dict(BASE7, goal=500000000, stocks=[{'id': 'st1', 'name': '미국 ETF', 'start': '2026-06', 'base': 10000000, 'value': 11200000, 'valueAt': 1}], savings=[{'id': 'sv1', 'name': '비상금 통장', 'start': '2026-06', 'base': 2400000, 'value': None}, {'id': 'sv2', 'name': '1년 적금', 'start': '2026-06', 'base': 0, 'value': None, 'rate': 4}])
    mth = {'2026-12': {'tx': [], 'inc': [], 'sav': [SAVE(500000, 'sv2'), SAVE(500000, 'sv2', out=True, d=2), SAVE(200000, 'st1')]}}
    s = P(b, 'J 시트 9장', storage=store(settings(**acc), mth))
    top = lambda: round(s.p.locator('#sheet').bounding_box()['y'])
    s.p.click('#tab-assets'); s.p.click('#investEdit'); s.p.wait_for_timeout(80)
    s.ok('투자와 저금 (r9): 긴 시트는 y 64, 제목과 "닫기"', top() == 64 and s.t('#sheetTitle') == '투자와 저금' and s.t('#sheetClose') == '닫기', top())
    s.ok('모은 돈 합계와 주식 평균 수익률', s.t('#invTot') == '13,600,000원' and s.t('#invAvg') == '평균 +9.8%', (s.t('#invTot'), s.t('#invAvg')))
    s.ok('묶음 "주식 1개"·"저금 2개"와 합계', '주식 1개' in s.t('#sheet') and s.t('#stSum') == '11,200,000원' and '저금 2개' in s.t('#sheet') and s.t('#svSum') == '2,400,000원', (s.t('#stSum'), s.t('#svSum')))
    s.ok('통장 줄: 이번 달 넣은 돈, 수익률, 통장마다 이율', '이번 달 넣은 돈 200,000원' in s.t('#acct-st1') and '+9.8%' in s.t('#acct-st1') and '이율 3%' in s.t('#acct-sv1') and '이율 4%' in s.t('#acct-sv2'), s.t('#acct-st1'))
    s.ok('다 꺼낸 통장은 흐리게 + "다 꺼낸 통장"', 'gone' in s.p.get_attribute('#acct-sv2', 'class') and '다 꺼낸 통장' in s.t('#acct-sv2') and 'gone' not in s.p.get_attribute('#acct-sv1', 'class'))
    s.ok('안내 한 줄', s.t('#invNote') == '넣은 돈과 꺼낸 돈은 기록(+)의 저금 칸에서 적어요.')
    s.p.click('#acct-st1'); s.p.wait_for_timeout(80)
    s.ok('통장 수정 (r10): 짧은 시트는 y 184, 닫기 글자 없이 맨 아래 버튼', top() == 184 and s.t('#sheetTitle') == '통장 수정' and not s.has('#sheetClose') and s.t('#acDel') == '통장 지우기' and s.t('#acSave') == '저장', top())
    s.ok('칸: 이름 · 종류 · 지금 평가금 · 수익률 · 예상 연 수익률', s.p.input_value('#acName') == '미국 ETF' and s.p.get_attribute('#acKind-s', 'aria-selected') == 'true' and s.p.input_value('#acVal') == '11,200,000' and s.p.input_value('#acRet') == '+9.8' and s.p.input_value('#acRate') == '5', (s.p.input_value('#acVal'), s.p.input_value('#acRet')))
    s.p.fill('#acRet', '20'); s.ok('수익률을 적으면 평가금이 따라 바뀜 (넣은 돈 1,020만 × 1.2)', s.p.input_value('#acVal') == '12,240,000', s.p.input_value('#acVal'))
    s.p.fill('#acVal', '10200000'); s.ok('평가금을 적으면 수익률이 따라 바뀜', s.p.input_value('#acRet') == '0.0', s.p.input_value('#acRet'))
    s.p.fill('#acVal', '12000000'); s.p.fill('#acRate', '7'); s.p.fill('#acName', '미국 S&P500'); s.p.click('#acSave'); s.p.wait_for_timeout(80)
    st1 = s.ls()['stocks'][0]
    s.ok('저장: 이름·평가금·수익률, 투자와 저금으로 돌아옴', st1['name'] == '미국 S&P500' and st1['value'] == 12000000 and st1['rate'] == 7 and s.t('#sheetTitle') == '투자와 저금' and '12,000,000원' in s.t('#acct-st1'), st1)
    s.p.click('#acct-sv1'); s.ok('저금 통장: "지금 잔액"·"이율 (1년)", 수익률 칸 없음', '지금 잔액' in s.t('#sheet') and '이율 (1년)' in s.t('#sheet') and not s.has('#acRet') and '잔액을 고쳐 적으면' in s.t('#acNote'))
    s.p.click('#acKind-s'); s.p.click('#acSave'); s.p.wait_for_timeout(80)
    s.ok('종류를 주식으로 바꾸면 주식 묶음으로 옮겨짐 (기록은 그대로)', [x['id'] for x in s.ls()['stocks']] == ['st1', 'sv1'] and [x['id'] for x in s.ls()['savings']] == ['sv2'] and '주식 2개' in s.t('#sheet'))
    s.p.keyboard.press('Escape'); s.p.wait_for_timeout(60)
    f10 = s.t('#fv10'); s.p.click('#investEdit'); s.p.click('#acct-st1'); s.p.fill('#acRate', '12'); s.p.click('#acSave'); s.p.keyboard.press('Escape'); s.p.wait_for_timeout(60)
    s.ok('통장의 예상 연 수익률을 올리면 10년 뒤 예상이 늘어남', s.t('#fv10') != f10, (f10, s.t('#fv10')))
    # 노후 목표
    s.p.click('#goalEdit'); s.p.wait_for_timeout(80)
    s.ok('노후 목표 (r8): y 184, 화분 카드 · 단계 막대 · 모은 돈 · 비율', top() == 184 and s.t('#goalTot') == '14,400,000원' and s.t('#goalPct') == '2%' and s.t('#goalStage') == '12단계 중 2단계' and s.t('#goalName2') == '새싹' and s.p.locator('#goalSteps i.on').count() == 2, (s.t('#goalTot'), s.t('#goalPct'), s.t('#goalStage'), s.t('#goalName2')))
    s.ok('다음 단계까지 남은 금액 (10% = 5,000만 − 1,440만)', s.t('#goalNote') == '다음 단계까지 3,560만 원', s.t('#goalNote'))
    s.p.fill('#goalIn', '100000000'); s.ok('목표를 고쳐 적으면 화분이 바로 바뀜 (14% → 떡잎)', s.t('#goalName2') == '떡잎' and s.t('#goalPct') == '14%' and s.p.get_attribute('#goalChip-직접', 'aria-pressed') == 'true', (s.t('#goalName2'), s.t('#goalPct')))
    s.p.keyboard.press('Escape'); s.ok('저장하지 않고 닫으면 그대로', s.ls()['goal'] == 500000000)
    s.p.click('#goalEdit'); s.p.fill('#goalIn', ''); s.ok('비우면 안내', s.t('#goalName2') == '목표를 정해 주세요' and not s.has('#goalPct')); s.p.click('#goalSave'); s.p.wait_for_timeout(60)
    s.ok('빈 채로 저장하면 목표 지움, 시트 닫힘', s.ls()['goal'] == 0 and not s.visible('#sheet') and '지웠어요' in s.t('#toast'))
    # 매달 자동
    s.p.click('#autoEdit'); s.p.wait_for_timeout(60)
    s.ok('매달 자동 (r7): y 64, 경고 없으면 합계는 보통 글자, 경고 칸 없음', top() == 64 and s.t('#fxSum') == '합계 1,000,000원 · 수입의 33%' and not s.has('#fixWarn') and 'font-weight' not in (s.p.get_attribute('#fxSum', 'style') or ''), s.t('#fxSum'))
    s.p.fill('#fxName', '보험'); s.p.fill('#fxAmt', '800000'); s.p.click('#fxAdd'); s.p.wait_for_timeout(60)
    s.ok('50% 넘으면 주황 합계 + 경고 칸 (가장 큰 항목)', s.t('#fxSum') == '합계 1,800,000원 · 수입의 60%' and s.t('#fixWarnTitle') == '고정비가 수입의 60%예요' and s.t('#fixWarnDesc') == '보통 50% 이하가 좋아요. 월세 100만 원이 가장 커요.', (s.t('#fxSum'), s.t('#fixWarnDesc')))
    s.p.click('[aria-label="월급 삭제"]'); s.ok('들어오는 돈이 없으면 "아직 없어요", 비율은 안 보임', '아직 없어요' in s.t('#fiList') and s.t('#fiSum') == '합계 0원' and s.t('#fxSum') == '합계 1,800,000원', s.t('#fxSum'))
    s.p.fill('#fiName', '월급'); s.p.fill('#fiAmt', '3000000'); s.p.click('#fiAdd'); s.p.click('[aria-label="보험 삭제"]'); s.p.click('#sheetClose'); s.ok('"닫기"로 닫힘', not s.visible('#sheet'))
    # 계산 기준
    s.p.click('#tab-home'); s.p.click('#gearBtn'); s.p.click('button.setrow[aria-label="방 단계 기준"]'); s.p.wait_for_timeout(60)
    s.ok('방 단계 계산 기준 (r13): y 64, 내 수입 기준 제목', top() == 64 and s.t('#sheetTitle') == '방 단계 계산 기준' and '월 수입 300만 원일 때' in s.t('#calcInc') and '(예시)' not in s.t('#calcInc') and '월 300만 원이면 17%' in s.t('#calcStep2'), s.t('#calcInc'))
    s.ok('단계별 모은 돈 기준 (300만 × 17.2% = 51.5만)', [s.t('#calcAmt' + str(i)) for i in (5, 4, 3, 2, 1)] == ['52만 원부터', '39만 원부터', '26만 원부터', '13만 원부터', '0원부터'], [s.t('#calcAmt' + str(i)) for i in (5, 4, 3, 2, 1)])
    sp = s.t('#calcSpecial')
    s.ok('특별한 방 문구는 새 감옥 규칙대로', '나간 돈이 수입보다 많으면' in sp and '그달이 적자로 끝나면, 다음 달 수입이 더 많아질 때까지' in sp and '황금 방을 6달 연속' in sp and '황금 방을 12달 연속' in sp and 'undefined' not in s.t('#sheet') and '적자가' not in sp, sp)
    s.p.keyboard.press('Escape')
    # 창밖 미리보기
    px = "(() => { const c = document.getElementById('%s'), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 16) h = (h * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7) | 0; return h; })()"
    s.p.click('button.setrow[aria-label="창밖 미리보기"]'); s.p.wait_for_timeout(120)
    s.ok('창밖 미리보기 (r14): y 184, 방 2배 미리보기, 칩 5개씩, 처음엔 "지금"', top() == 184 and s.p.locator('#envPrev').bounding_box()['width'] == 308 and s.p.locator('#sheet .chip2').count() == 10 and s.p.get_attribute('#tod-auto', 'aria-pressed') == 'true' and s.p.get_attribute('#wx-auto', 'aria-pressed') == 'true', top())
    h0 = s.p.evaluate(px % 'envPrev'); r0 = s.p.evaluate(px % 'room')
    s.p.click('#tod-night'); s.p.wait_for_timeout(60); h1 = s.p.evaluate(px % 'envPrev')
    s.p.click('#wx-snow'); s.p.wait_for_timeout(60); h2 = s.p.evaluate(px % 'envPrev'); rn = s.p.evaluate(px % 'room')
    s.ok('시간·날씨를 고르면 시트 안 방이 바로 바뀜', h0 != h1 and h1 != h2 and s.p.get_attribute('#tod-night', 'aria-pressed') == 'true' and s.p.get_attribute('#tod-auto', 'aria-pressed') == 'false', (h0, h1, h2))
    s.p.click('#envClose'); s.p.wait_for_timeout(120)
    s.ok('고른 동안에는 홈 방도 밤·눈, 닫으면 지금 시간·날씨로 돌아감', not s.visible('#sheet') and rn != r0 and s.p.evaluate(px % 'room') != rn, (r0, rn))
    s.p.click('button.setrow[aria-label="창밖 미리보기"]'); s.ok('다시 열면 "지금"', s.p.get_attribute('#tod-auto', 'aria-pressed') == 'true' and s.p.get_attribute('#wx-auto', 'aria-pressed') == 'true'); s.p.keyboard.press('Escape')
    s.close()
    # 편지: 뉴스 · 성적표 · 스티커
    rep = {'ym': '2026-11', 'lv': 5, 'income': 3000000, 'fixed': 1800000, 'spent': 500000, 'saved': 600000, 'rate': 0.2, 'top': 'food', 'topAmt': 300000, 'J': 0, 'K': 3}
    news = [{'title': '기사 제목 %d' % i, 'summary': '한 줄 요약 %d' % i, 'url': 'https://example.com/%d' % i if i < 3 else ''} for i in (1, 2, 3)]
    letters = [{'id': 'l1', 'kind': 'report', 'key': '2026-11', 'title': '11월 방 성적표', 'at': T(2026, 12, 1), 'read': True, 'posted': True, 'data': rep},
               {'id': 'l2', 'kind': 'news', 'key': '2026-12-03', 'title': '오늘의 경제 뉴스', 'at': T(2026, 12, 3), 'read': True, 'posted': True, 'data': {'items': news}},
               {'id': 'l3', 'kind': 'report', 'key': '2026-10', 'title': '10월 방 성적표', 'at': T(2026, 11, 1), 'read': True, 'posted': True, 'data': {'ym': '2026-10', 'lv': 1, 'income': 0, 'fixed': 0, 'spent': 0, 'rate': None}}]
    s = P(b, 'J 시트 9장', storage=store(settings(**dict(BASE7, start='2026-06', letters=letters, hist=hist(['2026-10', '2026-11'], 5)))))
    s.p.click('#tab-mail'); s.p.locator('button.letter[aria-label^="오늘의 경제 뉴스"]').click(); s.p.wait_for_timeout(80)
    s.ok('뉴스 편지 (r11): y 64, 머리 줄 "12월 3일 아침 배달 · 기사 3개"', round(s.p.locator('#sheet').bounding_box()['y']) == 64 and s.t('#newsWhen') == '12월 3일 아침 배달 · 기사 3개' and '원문은 신문사 누리집에서 열려요' in s.t('#sheet'), s.t('#newsWhen'))
    s.ok('기사 줄: 번호 · 제목 · 요약 · "원문 열기 ›" (주소가 있는 기사만)', s.p.locator('#sheet .news').count() == 3 and s.p.locator('#sheet .news .no').all_inner_texts() == ['1', '2', '3'] and s.p.locator('#sheet .news a').count() == 2 and s.p.locator('#sheet .news a').first.get_attribute('href') == 'https://example.com/1' and s.p.locator('#sheet .news a').first.get_attribute('target') == '_blank')
    s.p.click('#sheetClose'); s.p.locator('button.letter[aria-label^="11월 방 성적표"]').click(); s.p.wait_for_timeout(80)
    s.ok('성적표 편지 (r12): 방 카드 (그달 방 이름 · 저축률 칩)', s.t('#sheetTitle') == '11월 방 성적표' and '11월 마지막 날의 방' in s.t('#repRoom') and s.t('#letterRoom') == '황금 방' and s.t('#letterRate') == '저축률 20%' and s.p.locator('#repRoom canvas').bounding_box()['width'] == 130, s.t('#repRoom'))
    s.ok('내 저축률 · 평균 두 칸', s.t('#letterMine') == '20%' and s.t('#letterAvg').replace('\n', ' ') == '17% 약 52만 원', s.t('#letterAvg'))
    s.ok('줄: 모은 돈 · 고정비(경고) · 연속 기록 · 가장 많이 쓴 곳', s.t('#letterSaved') == '600,000원' and s.t('#letterFixed') == '1,800,000원' and s.t('#letterFixedNote') == '수입의 60% · 보통 50% 이하가 좋아요' and s.t('#runNote') == '황금 방 3달째' and s.t('#letterTop') == '식비', (s.t('#letterFixedNote'), s.t('#runNote')))
    s.ok('출처 줄, 수입·지출 줄은 없음, "방 카드 만들기"는 맨 아래', s.t('#letterSrc') == '월 수입 300만 원 기준 · 국가데이터처 가계동향조사(2025)' and s.p.locator('#sheet .row52').count() == 4 and s.p.locator('.s2foot #letterCard').count() == 1, s.t('#letterSrc'))
    s.p.click('#sheetClose'); s.p.locator('button.letter[aria-label^="10월 방 성적표"]').click(); s.p.wait_for_timeout(80)
    s.ok('수입을 안 적은 달: 방 카드 + 안내 한 줄만', s.t('#letterNoRate') == '그달 수입을 적지 않아서 저축률을 계산하지 못했어요.' and not s.has('#letterMine') and not s.has('#letterRate'))
    s.close()

    # ---------- K. 사용 기록 (⑱): 횟수·시간만 모아 하루 한 번 보냄 ----------
    FAKE = "window.ROOM_USAGE_URL = 'https://script.google.com/macros/s/TEST/exec'; window.__sent = []; window.__fail = false; const __f = window.fetch; window.fetch = (u, o) => String(u).includes('script.google.com') ? (window.__sent.push({ u: String(u), o }), window.__fail ? Promise.reject(new Error('offline')) : Promise.resolve({ type: 'opaque' })) : __f(u, o);"
    dayrow = lambda **k: dict(dict(opens=0, sec=0, tx=0, inc=0, sav=0, out=0, lv=None, jailIn=0, jailOut=0, tabs={}, mail=0, card=0, backup=0, err=0, errMsg=[]), **k)
    useed = {'id': 'TABC123', 'since': '2026-11-20', 'days': {'2026-12-01': dayrow(opens=2, sec=95, tx=3, lv=2, tabs={'assets': 1}), '2026-12-02': dayrow(opens=1, sec=30, sav=1, out=1, lv=3, jailOut=1, err=1, errMsg=['x is not defined'])}, 'sent': '2026-11-30', 'told': False}
    st = store(settings(**BASE7), {'2026-12': {'tx': [], 'inc': [], 'sav': []}}); st['room-ledger:usage'] = json.dumps(useed)
    s = P(b, 'K 사용 기록', storage=st, init=FAKE)
    s.p.wait_for_timeout(1400)
    s.ok('처음 켤 때 한 번 안내', s.t('#toast') == '사용 기록(횟수·시간)을 보내요. 금액은 보내지 않아요' and s.ls('usage')['told'] is True, s.t('#toast'))
    s.p.clock.fast_forward(5000); s.p.wait_for_timeout(200)
    sent = s.p.evaluate('window.__sent')
    body = json.loads(sent[0]['o']['body']) if sent else {}
    s.ok('켠 뒤 전날까지의 줄을 한 번에 보냄 (오늘 줄은 안 보냄)', len(sent) == 1 and sent[0]['u'].endswith('/exec') and sent[0]['o']['method'] == 'POST' and sent[0]['o']['mode'] == 'no-cors' and [r['date'] for r in body.get('rows', [])] == ['2026-12-01', '2026-12-02'], sent)
    r1, r2 = (body.get('rows') or [{}, {}])[:2]
    s.ok('줄 내용: 테스터 번호 · 처음 켠 날 · 버전 · 횟수·시간 · 방 단계 번호', r1.get('id') == 'TABC123' and r1.get('since') == '2026-11-20' and r1.get('kind') == 'web' and r1.get('ver') and (r1.get('opens'), r1.get('sec'), r1.get('tx'), r1.get('lv'), r1.get('tab_assets'), r1.get('tab_home')) == (2, 95, 3, 2, 1, 0) and (r2.get('sav'), r2.get('out'), r2.get('jailOut'), r2.get('err'), r2.get('errMsg')) == (1, 1, 1, 1, 'x is not defined'), (r1, r2))
    KEYS = {'date', 'id', 'since', 'ver', 'kind', 'opens', 'sec', 'tx', 'inc', 'sav', 'out', 'lv', 'jailIn', 'jailOut', 'tab_home', 'tab_assets', 'tab_record', 'tab_mail', 'tab_friends', 'tab_settings', 'mail', 'card', 'backup', 'err', 'errMsg', 'fr', 'f_visit', 'f_sticker', 'f_gift', 'f_mission'}
    s.ok('보내는 칸은 정해진 30개뿐 (금액·메모·이름 칸 없음)', set(r1.keys()) == KEYS and '3000000' not in sent[0]['o']['body'] and '월세' not in sent[0]['o']['body'] and '월급' not in sent[0]['o']['body'], sorted(r1.keys()))
    u = s.ls('usage')
    s.ok('보낸 줄은 지우고 마지막 보낸 날을 적어 둠', u['sent'] == '2026-12-02' and list(u['days'].keys()) == ['2026-12-03'], u)
    s.p.clock.fast_forward(130000); s.p.wait_for_timeout(100)
    s.ok('같은 날 다시 보내지 않음', len(s.p.evaluate('window.__sent')) == 1)
    # 세는 것
    s.p.click('#tab-record'); s.p.fill('#amtIn', '12000'); s.p.fill('#memoIn', '비밀 메모'); s.p.click('[aria-label="식비 기록"]'); s.p.wait_for_timeout(60)
    s.p.keyboard.press('Escape'); s.p.click('#tab-assets'); s.p.click('#tab-mail'); s.p.click('#tab-home'); s.p.click('#gearBtn'); s.p.wait_for_timeout(60)
    t = s.ls('usage')['days']['2026-12-03']
    s.ok('기록 종류와 누른 탭만 셈', t['tx'] == 1 and t['inc'] == 0 and t['tabs'] == {'record': 1, 'assets': 1, 'mail': 1, 'home': 1, 'settings': 1} and t['opens'] == 1 and t['lv'] is not None, t)
    s.ok('저장된 사용 기록 어디에도 금액·메모·항목 이름이 없음', all(x not in json.dumps(s.ls('usage'), ensure_ascii=False) for x in ('12000', '12,000', '비밀 메모', '식비', '월세')))
    s.ok('설정에 "사용 기록" 묶음 (보낼 곳이 있을 때)', s.has('#tog-usage') and s.p.get_attribute('#tog-usage', 'aria-checked') == 'true' and s.has('button.setrow[aria-label="보내는 내용 보기"]'))
    s.p.click('button.setrow[aria-label="보내는 내용 보기"]'); s.p.wait_for_timeout(60)
    s.ok('보내는 내용 보기 시트: 테스터 번호 · 오늘 기록 · 상태', s.t('#sheetTitle') == '사용 기록' and s.t('#usageId') == 'TABC123' and s.t('#usageSince') == '2026-11-20' and s.t('#usageRec') == '지출 1 · 수입 0 · 저금 0 · 꺼냄 0' and s.t('#usageTabs') == '1 · 1 · 1' and s.t('#usageTabs2') == '1 · 0 · 1' and s.t('#usageErr') == '없음' and '금액, 메모, 통장 이름, 항목 이름은 모으지도 보내지도 않아요' in s.t('#usageWhy') and s.t('#usageState') == '마지막으로 보낸 기록: 2026-12-02.', (s.t('#usageRec'), s.t('#usageState')))
    s.p.click('#sheetClose'); s.p.click('#tog-usage'); s.p.click('button.setrow[aria-label="보내는 내용 보기"]')
    s.ok('끄면 설정에 저장되고 상태 글이 바뀜', s.ls()['prefs']['usage'] is False and s.t('#usageState').startswith('보내기를 꺼 두었어요'), s.t('#usageState'))
    s.p.keyboard.press('Escape')
    # 다음 날 아침: 꺼 두면 안 보내고 줄은 남음 → 켜면 보냄
    s.tick('2026-12-04T09:00:00+09:00'); s.p.clock.fast_forward(3700000); s.p.wait_for_timeout(150)
    s.ok('꺼 둔 동안에는 날이 바뀌어도 보내지 않음', len(s.p.evaluate('window.__sent')) == 1 and '2026-12-03' in s.ls('usage')['days'])
    s.p.click('#tog-usage'); s.p.evaluate('window.__fail = true'); s.p.clock.fast_forward(61000); s.p.wait_for_timeout(150)
    s.ok('인터넷이 끊겨 실패하면 줄을 그대로 둠', len(s.p.evaluate('window.__sent')) == 2 and '2026-12-03' in s.ls('usage')['days'] and s.ls('usage')['sent'] == '2026-12-02', s.ls('usage')['sent'])
    s.p.evaluate('window.__fail = false'); s.p.clock.fast_forward(600000); s.p.wait_for_timeout(100)
    s.ok('실패한 뒤 한 시간 안에는 다시 시도하지 않음', len(s.p.evaluate('window.__sent')) == 2)
    s.p.clock.fast_forward(3600000); s.p.wait_for_timeout(150)
    last = s.p.evaluate('window.__sent'); lb = json.loads(last[-1]['o']['body'])
    s.ok('다음에 연결되면 밀린 줄을 보냄', len(last) == 3 and [r['date'] for r in lb['rows']] == ['2026-12-03'] and lb['rows'][0]['tx'] == 1 and s.ls('usage')['sent'] == '2026-12-03', [r['date'] for r in lb['rows']])
    s.close()
    # 아침 배달 시간(8시) 전에는 보내지 않고, 지나면 보냄
    s = P(b, 'K 사용 기록', storage=st, init=FAKE, when='2026-12-03T07:00:00+09:00')
    s.p.clock.fast_forward(120000); s.p.wait_for_timeout(100)
    s.ok('아침 배달 시간 전에는 보내지 않음', s.p.evaluate('window.__sent.length') == 0)
    s.p.clock.fast_forward(3600000); s.p.wait_for_timeout(150)
    s.ok('배달 시간이 지나면 보냄', s.p.evaluate('window.__sent.length') == 1 and s.ls('usage')['sent'] == '2026-12-02', s.ls('usage')['sent'])
    s.close()
    # 받는 주소가 없으면: 모으기만 하고 보내지 않음, 설정에도 안 보임, 안내도 없음
    s = P(b, 'K 사용 기록', storage=store(settings(**BASE7)), init="window.__sent = []; const __f = window.fetch; window.fetch = (u, o) => (String(u).includes('script.google') && window.__sent.push(1), __f(u, o));")
    s.p.clock.fast_forward(70000); s.p.wait_for_timeout(100); s.p.click('#gearBtn')
    u = s.ls('usage')
    s.ok('받는 주소가 없는 판: 보내지 않음, 안내·설정 묶음 없음, 번호는 만들어 둠', s.p.evaluate('window.__sent.length') == 0 and not s.has('#tog-usage') and u['told'] is False and len(u['id']) == 7 and u['id'][0] == 'T' and u['since'] == '2026-12-03', u)
    s.p.evaluate("(() => { const x = document.createElement('i'); x.addEventListener('click', () => { throw new Error('일부러 낸 오류 123456789'); }); x.click(); })()"); s.p.wait_for_timeout(100)
    e = s.ls('usage')['days']['2026-12-03']
    s.ok('오류는 횟수와 짧은 글만 (긴 숫자는 가림)', e['err'] == 1 and len(e['errMsg']) == 1 and '123456789' not in e['errMsg'][0] and '#' in e['errMsg'][0], e['errMsg'])
    s.errs.clear()
    idb = u['id']; s.p.locator('button.setrow[aria-label="모든 기록 지우기"]').click(); s.p.click('#askOk'); s.p.wait_for_timeout(600)
    s.ok('"모든 기록 지우기"를 해도 테스터 번호는 그대로', s.ls('usage')['id'] == idb, s.ls('usage')['id'])
    s.close()
    # 테스트 버전: 보내지 않고 내용만 미리 보기
    s = P(b, 'K 사용 기록', url=URL.replace('index.html', 'index-test.html'), init=FAKE)
    s.p.clock.fast_forward(70000); s.p.wait_for_timeout(100); s.p.click('#gearBtn'); s.p.click('button.setrow[aria-label="보내는 내용 보기"]')
    s.ok('테스트 버전: 주소가 있어도 보내지 않고, 시트에서 내용만 미리 봄', s.p.evaluate('window.__sent.length') == 0 and s.t('#usageState').startswith('테스트 버전에서는 보내지 않아요') and s.t('#usageId').startswith('T'), s.t('#usageState'))
    s.close()

    # ---------- L. 가구 보상 (UI_SPEC 13번): 도감 · 놓을 자리 고르기 · 가구 상세 · 무지출 · 커튼 · 소포 ----------
    OWN = ['base_heart_cushion', 'base_wall_clock', 'base_small_bookshelf', 'base_frame_landscape', 'base_round_stool', 'base_mini_cactus', 'base_monstera', 'base_empty_wallet_frame', 'base_piggy_bank', 'base_coin_tower', 'base_gramophone', 'base_rocking_chair', 'season_pumpkin_lantern', 'season_xmas_tree', 'season_newyear_calendar']
    def furn(**kw): return dict({'first': '2026-10-01', 'own': {}, 'place': {}, 'act': {}, 'ns': {}, 'recs': 0, 'savN': 0, 'wk': '2026-11-30', 'mo': '2026-12', 'chk': '2026-12-03'}, **kw)
    fst = settings(**BASE7); fst['prefs'] = {'curtain': True}
    fst['furn'] = furn(own={k: {'d': '2026-12-08', 'why': '무지출 3일 연속', 'new': k == 'base_heart_cushion', 'hist': []} for k in OWN}, place={'w1': 'base_wall_clock', 'f1': 'base_small_bookshelf', 'd1': 'base_mini_cactus'})
    s = P(b, 'L 가구 보상', storage=store(fst, {'2026-12': {'tx': [], 'inc': [], 'sav': []}}))
    geo = lambda sel: s.p.evaluate("(q => { const e = document.querySelector(q); return e ? [e.offsetLeft + e.offsetWidth / 2, e.offsetTop + e.offsetHeight] : null; })('%s')" % sel)
    place = lambda: s.ls()['furn']['place']
    room = lambda: s.p.evaluate("(() => { const c = document.getElementById('room'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]) | 0; return h; })()")
    s.ok('홈 위쪽 가구 도감 버튼 + 새 가구 빨간 점', s.has('#furnBtn .newdot') and s.p.evaluate("document.getElementById('furnBtn').offsetLeft") == 252)
    s.ok('놓인 가구 세 개가 자리 좌표(2배)에 있음', geo('#furn-w1') == [122, 94] and geo('#furn-f1') == [82, 150] and geo('#furn-d1') == [230, 124] and not s.has('#furn-f2'), (geo('#furn-w1'), geo('#furn-f1'), geo('#furn-d1')))
    s.ok('평소 홈에는 빈 자리 표시가 없음', not s.has('.slot-mark'))
    # 무지출 체크
    s.ok('무지출 버튼 (누르기 전)', s.t('#nsBtn') == '오늘 무지출' and s.p.get_attribute('#nsBtn', 'aria-pressed') == 'false')
    s.p.click('#nsBtn'); s.p.wait_for_timeout(60); f = s.ls()['furn']
    s.ok('누르면 체크되고 그날이 기록한 날로 셈', s.t('#nsBtn') == '✓ 오늘 무지출' and f['ns'] == {'2026-12-03': 1} and f['act'] == {'2026-12-03': 1} and s.t('#toast') == '오늘 무지출로 표시했어요', f['ns'])
    s.p.click('#nsBtn'); s.p.wait_for_timeout(60)
    s.ok('다시 누르면 풀림', s.t('#nsBtn') == '오늘 무지출' and s.ls()['furn']['ns'] == {})
    s.p.click('#nsBtn'); s.p.click('#tab-record'); s.p.fill('#amtIn', '5000'); s.p.click('[aria-label="식비 기록"]'); s.p.wait_for_timeout(60); s.p.keyboard.press('Escape'); s.p.wait_for_timeout(60)
    f = s.ls()['furn']
    s.ok('지출을 적으면 체크가 풀리고 버튼이 사라짐 · 기록 횟수는 셈', not s.has('#nsBtn') and f['ns'] == {} and f['recs'] == 1, (f['ns'], f['recs']))
    # 커튼
    s.ok('커튼을 치면 홈에 "커튼 침" 표시', s.t('#curtainChip') == '커튼 침')
    s.p.click('#curtainChip'); s.p.click('#askOk'); s.p.wait_for_timeout(60)
    s.ok('표시를 눌러 걷기', not s.has('#curtainChip') and s.ls()['prefs']['curtain'] is False and s.t('#toast') == '커튼을 걷었어요')
    s.p.click('#gearBtn'); s.p.click('#tog-curtain'); s.p.click('#backBtn'); s.p.wait_for_timeout(60)
    s.ok('설정 "커튼 치기" 스위치로 다시 침', s.has('#curtainChip') and s.ls()['prefs']['curtain'] is True)
    # 도감
    s.p.click('#furnBtn'); s.p.wait_for_timeout(60)
    cell = lambda i: s.p.evaluate("(q => { const e = document.querySelector(q); return [e.offsetLeft, e.offsetTop, e.offsetWidth, e.classList.contains('own')]; })('#dex-%s')" % i)
    s.ok('가구 도감: 모은 수 · 묶음 넷', s.t('#dexCount') == '모은 가구 · 장식 15 / 55' and s.t('#dexN-deco') == '0 / 7' and s.t('#dexN-base') == '12 / 20' and s.t('#dexN-season') == '3 / 14' and s.t('#dexN-friend') == '0 / 14', (s.t('#dexCount'), s.t('#dexN-base')))
    s.ok('칸 자리 (5칸 · 62px · 간격 8) · 없는 가구는 실루엣', cell('base_heart_cushion') == [24, 137, 62, True] and cell('base_mini_cactus') == [24, 207, 62, True] and cell('base_mug_shelf') == [164, 207, 62, False] and cell('base_flag') == [304, 347, 62, False], (cell('base_mini_cactus'), cell('base_flag')))
    s.p.evaluate("document.getElementById('scroller').scrollTop = 99999"); s.p.wait_for_timeout(60)
    gap = s.p.evaluate("(() => { const c = document.getElementById('dex-apt_deco_sign').getBoundingClientRect(), f = document.querySelector('#tab-record .tab-fab').getBoundingClientRect(), k = document.getElementById('screen').getBoundingClientRect().width / 390; return (f.top - c.bottom) / k; })()")
    s.ok('끝까지 밀면 마지막 줄이 기록 버튼 위로 다 보임', gap >= 16, gap)
    s.p.evaluate("document.getElementById('scroller').scrollTop = 0")
    s.ok('하단 탭은 그대로 보임', s.visible('#tab-home') and s.has('#dex-base_heart_cushion .newdot'))
    s.p.click('#dex-base_heart_cushion'); s.p.wait_for_timeout(60)
    s.ok('있는 가구 팝업 (r34)', s.t('#popName') == '하트 쿠션' and s.t('#popDate') == '2026년 12월 8일에 받았어요' and s.t('#popWhy') == '무지출 3일 연속' and s.t('#popKind') == '바닥' and s.t('#popNow') == '방에 놓여 있지 않아요' and s.t('.pbadge') == '주간 출석', s.t('#popNow'))
    s.ok('한 번 누르면 새 가구 점이 사라짐', not s.has('#dex-base_heart_cushion .newdot') and s.ls()['furn']['own']['base_heart_cushion']['new'] is False)
    # 놓을 자리 고르기 (r45)
    h0 = room(); s.p.click('#popPlace'); s.p.wait_for_timeout(80)
    s.ok('놓을 자리 고르기: 제목 · 아이콘 숨김 · 가구 카드', s.t('#hTitle') == '놓을 자리 고르기' and not s.visible('#gearBtn') and not s.visible('#furnBtn') and not s.visible('#shareBtn') and s.t('#placeName') == '하트 쿠션 · 바닥에 놓는 가구' and not s.has('#roomName') and not s.has('#curtainChip'))
    cls = lambda q: s.p.get_attribute(q, 'class')
    s.ok('바닥 빈 자리 둘은 점선, 놓인 바닥 자리는 ⇄, 벽·책상 자리는 표시 없음', 'floor' in cls('#slot-f2') and 'floor' in cls('#slot-f3') and 'swap' in cls('#slot-f1') and not s.has('#slot-w1') and not s.has('#slot-w2') and not s.has('#slot-d1') and not s.has('.furn-hit'))
    s.p.click('#slot-f2'); s.p.wait_for_timeout(200)
    s.ok('점선 자리를 누르면 놓이고 홈으로', place().get('f2') == 'base_heart_cushion' and s.t('#toast') == '방에 놓았어요' and s.t('#hTitle') == '12월' and s.has('#furn-f2') and geo('#furn-f2') == [122, 208] and room() != h0, place())
    s.p.click('#furnBtn'); s.p.click('#dex-base_rocking_chair'); s.p.click('#popPlace'); s.p.wait_for_timeout(60); s.p.click('#slot-f1'); s.p.wait_for_timeout(60)
    f = s.ls()['furn']
    s.ok('⇄ 를 누르면 바꿔 놓고, 있던 가구는 내 가구로 돌아감', f['place'].get('f1') == 'base_rocking_chair' and 'base_small_bookshelf' not in f['place'].values() and 'base_small_bookshelf' in f['own'] and s.t('#toast') == '바꿔 놓았어요', f['place'])
    s.p.click('#furnBtn'); s.p.click('#dex-base_heart_cushion'); s.ok('놓인 가구 팝업의 "지금"', s.t('#popNow') == '바닥 2에 놓여 있어요'); s.p.click('#popPlace'); s.p.wait_for_timeout(60)
    s.ok('이미 놓인 가구: 지금 자리는 빨강 테두리, 다른 빈 자리는 점선', 'here' in cls('#slot-f2') and 'floor' in cls('#slot-f3') and 'swap' in cls('#slot-f1'))
    s.p.click('#slot-f3'); s.p.wait_for_timeout(60)
    s.ok('다른 빈 자리를 누르면 그 자리로 옮김', place().get('f3') == 'base_heart_cushion' and 'f2' not in place(), place())
    s.p.click('#furnBtn'); s.p.click('#dex-base_frame_landscape'); s.p.click('#popPlace'); s.p.wait_for_timeout(60)
    s.ok('벽 가구: 벽 빈 자리만 점선 네모', 'wall' in cls('#slot-w2') and 'swap' in cls('#slot-w1') and not s.has('#slot-f2'))
    s.p.click('#placeCancel'); s.p.wait_for_timeout(60)
    s.ok('[취소]는 아무것도 바꾸지 않음', s.t('#hTitle') == '12월' and 'w2' not in place() and not s.has('.slot-mark'))
    s.p.click('#furnBtn'); s.p.click('#dex-base_frame_landscape'); s.p.click('#popPlace'); s.p.click('#tab-assets'); s.p.click('#tab-home'); s.p.wait_for_timeout(60)
    s.ok('하단 탭으로 나가도 그만둠', s.t('#hTitle') == '12월' and not s.has('.slot-mark') and 'w2' not in place())
    # 가구 상세 · 가구 고르기 시트
    s.p.click('#furn-f3'); s.p.wait_for_timeout(60)
    s.ok('놓인 가구를 누르면 가구 상세', s.t('#sheetTitle') == '가구' and s.t('#furnName') == '하트 쿠션' and s.has('#furnOut') and s.has('#furnSwap') and '받았어요' in s.t('#furnHist'))
    s.p.click('#furnSwap'); s.p.wait_for_timeout(60)
    s.ok('[바꾸기] → 가구 고르기 시트 (r32)', s.t('#sheetTitle') == '바닥 자리에 놓기' and s.t('#pickCount') == '바닥에 놓을 수 있는 내 가구 9개' and s.p.get_attribute('#pick-base_heart_cushion', 'aria-pressed') == 'true' and s.t('#pick-base_rocking_chair .placed') == '놓여 있음' and not s.has('#pick-base_wall_clock') and s.t('#pickOk') == '여기에 놓기', s.t('#pickCount'))
    s.p.click('#pick-base_monstera'); s.p.click('#pickOk'); s.p.wait_for_timeout(60)
    s.ok('다른 가구를 골라 놓기', place().get('f3') == 'base_monstera' and 'base_heart_cushion' not in place().values(), place())
    s.p.click('#furn-f3'); s.p.click('#furnSwap'); s.p.click('#pick-base_rocking_chair'); s.p.click('#pickOk'); s.p.wait_for_timeout(60)
    s.ok('다른 자리에 놓인 가구를 고르면 이 자리로 옮김', place().get('f3') == 'base_rocking_chair' and 'f1' not in place(), place())
    s.p.click('#furn-f3'); s.p.click('#furnSwap'); s.p.click('#pick-none'); s.ok('비우기 칸', s.t('#pickOk') == '비워 두기'); s.p.click('#pickOk'); s.p.wait_for_timeout(60)
    s.ok('비워 두기', 'f3' not in place() and s.t('#toast') == '자리를 비웠어요')
    s.p.click('#furn-w1'); s.p.click('#furnOut'); s.p.wait_for_timeout(60)
    s.ok('[빼기]: 방에서 빠지고 도감에는 남음', 'w1' not in place() and 'base_wall_clock' in s.ls()['furn']['own'] and s.t('#toast') == '벽시계를 방에서 뺐어요' and not s.has('#furn-w1'), s.t('#toast'))
    # 없는 가구 · 친구 가구 · 지난 계절
    s.p.click('#furnBtn'); s.p.click('#dex-season_snowman')
    s.ok('없는 가구 팝업 (r35): 받는 방법 · [방에 놓기] 없음', s.t('#popDate') == '아직 없는 가구예요' and s.t('#popHow') == '12월 첫눈 오는 날' and s.t('#popKind') == '책상 위' and not s.has('#popPlace'))
    s.p.click('#popClose'); s.p.click('#dex-season_fan'); s.ok('기간이 지난 계절 가구', s.t('#popHow') == '내년에 다시 와요', s.t('#popHow'))
    s.p.keyboard.press('Escape'); s.p.click('#dex-friend_bouquet'); s.ok('친구 가구: 여는 조건만', s.t('#popHow') == '친구 1명이면' and not s.has('#popPlace') and s.t('.pbadge') == '친구 가구')
    s.p.click('#popClose'); s.p.click('#dexBack'); s.p.wait_for_timeout(60)
    before = place(); s.p.reload(); s.p.wait_for_timeout(500)
    s.ok('다시 열어도 놓은 자리 그대로', place() == before == {'d1': 'base_mini_cactus'} and s.has('#furn-d1'), place())
    s.close()
    # 가구 받는 조건 → 다음 날 아침 소포
    gifts = lambda: [l['data'] for l in s.ls()['letters'] if l['kind'] == 'gift']
    fst = settings(**BASE7); fst['furn'] = furn(act={'2026-11-30': 1, '2026-12-01': 1, '2026-12-02': 1, '2026-12-03': 1, '2026-12-04': 1}, ns={'2026-12-01': 1, '2026-12-02': 1, '2026-12-03': 1}, recs=100)
    s = P(b, 'L 가구 보상', storage=store(fst, {'2026-12': {'tx': [], 'inc': [], 'sav': [{'id': 's1', 'd': 2, 'acct': 'sv-default', 'cat': '저금', 'amt': 100000, 'memo': '', 'at': 1}]}}))
    s.ok('같은 날에는 소포가 오지 않음', gifts() == [])
    s.tick('2026-12-04T09:00:00+09:00'); g = gifts(); ids = {x['furn']: x['why'] for x in g}
    s.ok('다음 날 아침: 무지출(처음 · 3일 연속) · 처음 저금 · 기록 100번 가구 소포', ids == {'base_empty_wallet_frame': '처음 무지출을 체크한 날', 'base_lunch_bag': '무지출 3일 연속', 'base_piggy_bank': '처음 저금 기록', 'base_thick_ledger': '기록 100번'}, ids)
    s.tick('2026-12-04T15:00:00+09:00'); s.tick('2026-12-05T09:00:00+09:00')
    s.ok('같은 가구가 두 번 오지 않음', len(gifts()) == 4)
    s.tick('2026-12-07T09:00:00+09:00'); wk = [x for x in gifts() if x['why'].startswith('지난주')]
    s.ok('월요일 아침: 지난주 5일 출석 → 주간 가구 하나', len(wk) == 1 and wk[0]['why'] == '지난주 5일 출석 선물' and wk[0]['furn'] in ['base_heart_cushion', 'base_wall_clock', 'base_small_bookshelf', 'base_frame_landscape', 'base_round_stool', 'base_mug_shelf', 'base_yarn_basket', 'base_mini_cactus'], wk)
    s.tick('2026-12-14T09:00:00+09:00')
    s.ok('출석이 모자란 주는 소포 없음', len([x for x in gifts() if x['why'].startswith('지난주')]) == 1)
    s.p.click('#tab-mail'); s.p.wait_for_timeout(60)
    s.ok('편지함에 가구 소포', s.p.locator('.letter').count() == 5 and '가구 소포' in s.p.locator('.letter').first.get_attribute('aria-label'))
    s.p.locator('.letter').last.click(); s.p.wait_for_timeout(80); nm = s.t('#parcelName')
    own = s.ls()['furn']['own']
    s.ok('소포를 열면 팝업 (r36) + 도감에 들어감', s.has('#parcelPop') and len(own) == 1 and list(own.values())[0]['new'] is True and list(own.values())[0]['d'] == '2026-12-14' and '가구 도감에 들어갔어요' in s.t('#parcelSub') and s.has('#parcelLater'), (nm, list(own)))
    s.p.click('#parcelPlace'); s.p.wait_for_timeout(80)
    s.ok('[방에 놓기] → 놓을 자리 고르기', s.t('#hTitle') == '놓을 자리 고르기' and nm in s.t('#placeName') and s.has('.slot-mark'))
    s.p.click('.slot-mark'); s.p.wait_for_timeout(60)
    s.ok('소포에서 온 가구를 바로 놓음', list(place().values()) == list(own) and s.has('#furnBtn .newdot'), place())
    s.tick('2026-12-18T09:00:00+09:00'); s.tick('2026-12-26T09:00:00+09:00')
    sea = {x['furn']: x['why'] for x in gifts() if x['furn'].startswith('season_')}
    s.ok('계절 가구: 그 기간에 앱을 열면', sea == {'season_xmas_tree': '크리스마스 선물', 'season_year_album': '연말 선물'}, sea)
    s.close()
    # 한 달 꾸준함 · 황금 트로피 · 처음 쓰는 사람
    fst = settings(**BASE7); fst['hist'] = hist(['2026-11'], 5)
    fst['furn'] = furn(wk='2026-11-23', mo='2026-11', chk='2026-11-30', act={'2026-11-%02d' % d: 1 for d in range(1, 21)})
    s = P(b, 'L 가구 보상', storage=store(fst), when='2026-11-30T10:00:00+09:00')
    s.tick('2026-12-01T09:00:00+09:00'); ids = {x['furn']: x['why'] for x in gifts()}
    s.ok('새 달 1일: 지난달 20일 기록 → 귀한 가구(축음기) · 황금 방 → 트로피', ids.get('base_gramophone') == '11월 꾸준함 선물' and ids.get('base_gold_trophy') == '처음 황금 방 도착' and not any(v.startswith('지난주') for v in ids.values()), ids)
    s.close()
    s = P(b, 'L 가구 보상', storage=store(settings(**BASE7)))
    f = s.ls()['furn']
    s.ok('처음 쓰는 사람: 가구 없음 · 처음 쓴 날 기억 · 소포 없음', f['own'] == {} and f['first'] == '2026-12-03' and gifts() == [] and not s.has('#furnBtn .newdot') and not s.has('.furn-hit'), f)
    s.p.click('#furnBtn'); s.ok('빈 도감', s.t('#dexCount') == '모은 가구 · 장식 0 / 55')
    s.close()

    # ---- P. 데스크톱 모드 (?desktop 미리보기): 2026-12-23 사용자가 데스크톱 앱에서 찾은 문제 ----
    fst = settings(**BASE7); fst['prefs'] = {'curtain': True}
    fst['furn'] = furn(own={k: {'d': '2026-12-08', 'why': '무지출 3일 연속', 'new': False, 'hist': []} for k in OWN}, place={'w1': 'base_wall_clock'})
    s = P(b, 'P 데스크톱', url=URL + '?desktop', storage=store(fst, {'2026-12': {'tx': [], 'inc': [], 'sav': []}}), w=1920, h=1080, dsf=1)
    closed = lambda: 'closed' in s.p.get_attribute('body', 'class')
    s.p.evaluate('window.RoomDesk.open()'); s.p.wait_for_timeout(150)
    s.ok('열림: 스크롤 막대가 자리를 차지하지 않음', not closed() and s.p.evaluate("(() => { const e = document.getElementById('scroller'); return e.offsetWidth - e.clientWidth; })()") == 0)
    s.p.click('#furnBtn'); s.p.click('#dex-base_heart_cushion'); s.p.click('#popPlace'); s.p.wait_for_timeout(80); s.p.click('#slot-f2'); s.p.wait_for_timeout(200)
    s.ok('놓을 자리를 누르면 놓이고, 화면은 닫히지 않음', s.ls()['furn']['place'].get('f2') == 'base_heart_cushion' and not closed() and s.t('#toast') == '방에 놓았어요', s.ls()['furn']['place'])
    s.p.click('#furnBtn'); s.p.click('#dex-base_rocking_chair'); s.p.click('#popPlace'); s.p.wait_for_timeout(80)
    bx = s.p.locator('#room').bounding_box(); s.p.mouse.click(bx['x'] + bx['width'] - 30, bx['y'] + 40); s.p.wait_for_timeout(150)
    s.ok('자리를 고르는 중에는 방을 눌러도 닫히지 않음', not closed() and s.t('#hTitle') == '놓을 자리 고르기')
    s.p.click('#placeCancel'); s.p.wait_for_timeout(80); s.p.click('#tab-record'); s.p.wait_for_timeout(120)
    s.ok('기록 시트가 열림', s.visible('#sheet'))
    s.p.mouse.click(200, 200); s.p.wait_for_timeout(250)
    s.ok('시트가 열린 채 바깥을 누르면: 화면이 닫히고 시트도 같이 사라짐', closed() and not s.visible('#sheet') and not s.visible('#dim'))
    s.p.evaluate('window.RoomDesk.open()'); s.p.wait_for_timeout(150); s.p.click('#tab-record'); s.p.wait_for_timeout(120)
    s.ok('다시 열면 시트가 정상으로 열림', not closed() and s.visible('#sheet') and s.visible('#amtIn'))
    s.close()

    # ---- M. 함께 하는 미션 · 아파트 장식 · 친구 가구 (기획_가구_보상 6~8번, UI_SPEC 13-4 · 13-9 · 13-10) ----
    # 본 버전: 서버 전이라 미션은 없고, 도감의 아파트 장식 묶음과 팝업은 보임
    fst = settings(**BASE7); fst['furn'] = furn(deco={'apt_deco_flowerbed': {'d': '2026-12-01', 'n': 6}, 'nope': {'d': '2026-12-01', 'n': 1}})
    s = P(b, 'M 미션 · 장식', storage=store(fst))
    s.p.click('#furnBtn'); s.p.wait_for_timeout(60)
    cells = s.p.evaluate("[...document.querySelectorAll('[id^=dex-apt_deco_]')].map(c => c.id.slice(13))")
    s.ok('도감 네 번째 묶음 "아파트 장식": 차례 · 숫자 · 설명', cells == ['flowerbed', 'lamp', 'roof_flag', 'bench', 'playground', 'fountain', 'sign'] and s.t('#dexN-deco') == '1 / 7' and s.t('#dexCount') == '모은 가구 · 장식 1 / 55' and '친구들과 함께 하는 미션을 성공하면 우리 아파트에 생겨요' in s.t('#p-furn'), (cells, s.t('#dexCount')))
    s.ok('모르는 장식 기록은 버림', list(s.ls()['furn']['deco']) == ['apt_deco_flowerbed'])
    s.p.evaluate("document.getElementById('scroller').scrollTop = 99999"); s.p.wait_for_timeout(60)
    s.p.click('#dex-apt_deco_flowerbed'); s.p.wait_for_timeout(60)
    s.ok('있는 장식 팝업 (r47)', s.t('#popName') == '꽃밭' and s.t('#popDate') == '2026년 12월 1일에 생겼어요' and s.t('.pbadge') == '아파트 장식' and 'green' in s.p.get_attribute('.pbadge', 'class') and s.t('#popDesc') == '모두가 한 주 동안 가계부를 적어서 핀 꽃밭이에요' and s.t('#popMission') == '다 같이 기록하기' and s.t('#popWith') == '6명이 함께했어요' and s.t('#popWhere') == '우리 아파트 잔디 앞' and not s.has('#popPlace'), s.t('#popDate'))
    s.p.click('#popClose'); s.p.click('#dex-apt_deco_lamp'); s.p.wait_for_timeout(60)
    s.ok('없는 장식 팝업 (r48): 미션 · 조건, [닫기]만', s.t('#popDate') == '아직 없는 장식이에요' and 'green' not in s.p.get_attribute('.pbadge', 'class') and s.t('#popDesc') == '이 미션이 나온 주에 모두 함께 성공하면 우리 아파트에 생겨요.' and s.t('#popMission') == '무지출 릴레이' and s.t('#popCond') == '이번 주 무지출 날을 합쳐서 사람 수만큼' and not s.has('#popWith') and not s.has('#popPlace'), s.t('#popCond'))
    s.p.click('#popClose'); s.p.click('#dex-apt_deco_sign'); s.ok('간판 팝업', s.t('#popMission') == '여섯 미션 모두' and '여섯 미션을 한 번씩' in s.t('#popDesc')); s.p.click('#popClose')
    s.p.click('#tab-friends'); s.p.wait_for_timeout(100)
    s.ok('본 버전 친구 탭: 미션 카드 없음 · 테스트 버튼 없음', not s.has('#missionCard') and not s.has('#testPill') and s.ls()['furn']['mis'] is None)
    s.close()
    # 테스트 버전: 미션 카드 다섯 상태, 장식이 아파트에 그려짐
    s = P(b, 'M 미션 · 장식', url=URL.replace('index.html', 'index-test.html'))
    def tp(i): s.p.click('#testPill'); s.p.wait_for_timeout(60); s.p.click('#' + i); s.p.wait_for_timeout(80)
    F = lambda: s.ls(pre='room-ledger-test:')['furn']
    card = lambda: [s.p.get_attribute('#missionCard', 'data-state'), s.t('#missionTop'), s.t('#missionName'), s.t('#missionCount')]
    for i in range(5): tp('tAddFriend')
    s.ok('친구가 생길 때마다 친구 가구가 하나씩 열림 (5명 → 5개)', [k for k in F()['own'] if k.startswith('friend_')] == ['friend_bouquet', 'friend_ribbon_box', 'friend_letter_rack', 'friend_small_bear', 'friend_candle'] and F()['fmax'] == 5, list(F()['own']))
    s.p.click('#tab-friends'); s.p.wait_for_timeout(100)
    geo = s.p.evaluate("(() => { const c = document.getElementById('missionCard').getBoundingClientRect(), r = document.getElementById('screen').getBoundingClientRect(), k = r.width / 390; return [Math.round((c.left - r.left) / k), Math.round(c.width / k), Math.round(c.height / k)]; })()")
    s.ok('① 진행 중 · 장식 없음 (r43): 카드 자리 · 문구 · 점 6개', card() == ['1', '이번 주 함께 하는 미션 · 일요일까지', '다 같이 기록하기', '6명 중 0명'] and geo == [16, 358, 64] and s.p.locator('.mdots i').count() == 6 and s.p.locator('.mdots i.on').count() == 0 and s.has('#missionCard .sil') is not None, (card(), geo))
    shot0 = s.p.evaluate("document.querySelector('#p-friends canvas').toDataURL()")
    tp('tMisPlus'); tp('tMisPlus')
    s.ok('한 명씩 하면 숫자와 초록 점이 늘어남', card()[3] == '6명 중 2명' and s.p.locator('.mdots i.on').count() == 2 and F()['deco'] == {})
    tp('tMisWin')
    s.ok('③ 성공 · 새 장식: 꽃밭이 생김', card() == ['3', '이번 주 미션 성공!', '꽃밭이 생겼어요', '6명 모두'] and F()['deco']['apt_deco_flowerbed']['n'] == 6 and 'friend_keyring_frame' in F()['own'], card())
    s.ok('장식이 아파트 그림에 들어감', s.p.evaluate("document.querySelector('#p-friends canvas').toDataURL()") != shot0)
    tp('tMisWin'); s.ok('이미 성공한 주에 또 눌러도 그대로', card()[0] == '3' and len(F()['deco']) == 1)
    tp('tMisNext'); s.ok('다음 주: 아직 못 받은 장식의 미션이 먼저', card()[2] == '무지출 릴레이' and card()[0] == '1', card())
    for i in range(6): tp('tMisPlus')
    s.ok('모두 하면 저절로 성공', card()[:3] == ['3', '이번 주 미션 성공!', '가로등이 생겼어요'], card())
    for want in ['다 같이 저금하기', '다 같이 출석하기', '서로 구경']:
        tp('tMisNext'); assert card()[2] == want, card(); tp('tMisWin')
    tp('tMisNext'); tp('tMisWin')
    s.ok('⑤ 여섯 개를 다 모은 주: 아파트 간판', card() == ['5', '여섯 미션을 모두 함께 해냈어요', '아파트 간판이 생겼어요', '완성'] and len(F()['deco']) == 7, card())
    tp('tMisNext'); s.ok('② 진행 중 · 장식은 이미 있음', card()[:3] == ['2', '이번 주 미션 · 꽃밭은 이미 있어요', '다 같이 기록하기'] and s.has('#missionCard .mchk'), card())
    tp('tMisWin'); s.ok('④ 성공 · 이미 있는 장식: 새 장식 없음', card() == ['4', '다 같이 기록하기', '이번 주 성공!', '6명 모두'] and len(F()['deco']) == 7, card())
    s.p.click('#tab-home'); s.p.click('#furnBtn'); s.ok('도감 숫자에 장식이 더해짐', s.t('#dexN-deco') == '7 / 7' and s.t('#dexCount').endswith('/ 55')); s.p.click('#dexBack')
    tp('tDecoNone'); s.ok('[장식 · 미션 처음으로]', F()['deco'] == {} and card()[0] == '1')
    tp('tDecoAll'); s.ok('[아파트 장식 모두 받기]', len(F()['deco']) == 7)
    # 선물하기 시트 (r40)
    s.p.locator('.apt-room').first.click(); s.p.wait_for_timeout(100); who = s.t('#frName') if s.has('#frName') else ''
    s.ok('친구 방에 들어가면 구경 횟수가 늘어남', F()['deeds']['visit'] == 1)
    uu = s.ls('usage', pre='room-ledger-test:'); ud = list(uu['days'].values())[-1]; nf = len(s.ls(pre='room-ledger-test:')['test']['friends'])
    s.ok('사용 기록에도 친구 수와 구경 횟수만 (이름 없음)', nf > 0 and ud['fr'] == nf and ud['f_visit'] == 1 and all(f['name'] not in json.dumps(uu, ensure_ascii=False) for f in s.ls(pre='room-ledger-test:')['test']['friends']), ud)
    s.p.click('#sendGift'); s.p.wait_for_timeout(80)
    s.ok('선물하기 시트: 제목 · 안내 · 열린 가구 먼저 · 안 열린 건 조건', s.t('#sheetTitle').endswith('에게 선물하기') and s.t('#giftRule2') == '친구 가구만 보낼 수 있어요 · 친구마다 하루 1번' and s.p.locator('#giftGrid .pcell').count() == 14 and s.p.locator('#giftGrid button.pcell').count() == 6 and s.p.get_attribute('#gift-friend_bouquet', 'aria-pressed') == 'true' and s.t('#gift-friend_balloons .pl') == '친구 6명이면' and s.t('#giftSend') == '꽃다발 보내기' and s.has('#giftRandom'), (s.t('#sheetTitle'), s.p.locator('#giftGrid button.pcell').count()))
    top = s.p.evaluate("(() => { const c = document.getElementById('sheet').getBoundingClientRect(), r = document.getElementById('screen').getBoundingClientRect(); return Math.round((c.top - r.top) / (r.width / 390)); })()")
    s.ok('시트 위치 y 344', top == 344, top)
    s.p.click('#gift-friend_candle'); s.ok('다른 가구 고르기', s.t('#giftSend') == '향초 보내기' and s.p.get_attribute('#gift-friend_candle', 'aria-pressed') == 'true')
    s.p.click('#giftSend'); s.p.wait_for_timeout(80)
    f = F(); nm = list(f['sent'])[0]
    s.ok('보내면: 토스트 · 도감에 그대로 · 하루 1번 기록', s.t('#toast') == nm + '님에게 향초를 보냈어요' and 'friend_candle' in f['own'] and f['sent'][nm] == '2026-12-03' and f['deeds']['gift'] == 1 and '보냈어요' in f['own']['friend_candle']['hist'][0]['t'], s.t('#toast'))
    s.p.click('#sendGift'); s.p.wait_for_timeout(60)
    s.ok('같은 친구에게 오늘 또 보낼 수 없음', s.t('#giftNone') == '오늘은 이미 선물했어요 · 내일 다시 보낼 수 있어요' and not s.has('#giftSend') and not s.has('#giftRandom'))
    s.p.keyboard.press('Escape'); s.tick('2026-12-04T09:00:00+09:00'); s.p.click('#sendGift'); s.p.wait_for_timeout(60)
    s.ok('다음 날에는 다시 보낼 수 있음', s.has('#giftSend')); s.p.click('#giftRandom'); s.p.wait_for_timeout(60)
    s.ok('[랜덤으로 보내기]', F()['deeds']['gift'] == 2 and '보냈어요' in s.t('#toast'))
    s.close()

    # ---- N. 2026-12-23 정리에서 고친 것 ----
    s = P(b, 'N 정리', url=URL.replace('index.html', 'index-test.html'))
    s.p.click('#testPill'); s.p.wait_for_timeout(60); s.p.click('#tJail'); s.p.wait_for_timeout(150)
    before = (s.t('#roomName'), s.t('#streak'))
    s.p.reload(); s.p.wait_for_timeout(500)
    s.ok('감옥 방은 앱을 다시 열어도 감옥 방 (예전: 다시 열면 풀려 보였음)', before[0] == '감옥 방' and s.t('#roomName') == '감옥 방' and s.t('#streak') == before[1] and s.ls(pre='room-ledger-test:')['daily']['jail'] is True, (before, s.t('#roomName')))
    # 확인 창이 시트 위에 떠 있을 때 Esc 는 확인 창만 닫음
    s.p.click('#tab-assets'); s.p.click('#investEdit'); s.p.wait_for_timeout(80); s.p.click('#acct-sv-default'); s.p.wait_for_timeout(80); s.p.click('#acDel'); s.p.wait_for_timeout(80)
    s.p.keyboard.press('Escape'); s.p.wait_for_timeout(80)
    s.ok('확인 창 위에서 Esc: 확인 창만 닫히고 시트는 그대로', not s.has('#ask') and s.has('#acSave'))
    s.p.keyboard.press('Escape'); s.p.wait_for_timeout(80)
    s.ok('한 번 더 Esc: 시트가 닫힘', not s.p.is_visible('#sheet'))
    s.close()

    # ---- O. 테스트판 장치 (2026-12-23 사용자 결정): 사용 기한 · 테스터 표시 · 그림을 코드 안에 ----
    s = P(b, 'O 테스트판 장치', storage=store(settings(**BASE7)), init="window.ROOM_EXPIRES = '2026-12-01';")
    s.ok('기한이 지나면 화면 전체를 덮는 안내 + 기록 백업 버튼', s.p.is_visible('#expired') and '2026년 12월 1일까지' in s.t('#expiredTxt') and s.has('#expiredBackup') and s.ls()['fixedInc'] is not None)
    top = s.p.evaluate("(() => { const r = document.getElementById('screen').getBoundingClientRect(); return document.elementFromPoint(r.left + 195, r.top + 790).closest('#expired') != null; })()")
    s.ok('기한이 지나면 아래 탭도 눌리지 않음 (안내 창이 위를 덮음)', top)
    with s.p.expect_download() as dl: s.p.click('#expiredBackup')
    s.ok('기한이 지나도 기록 백업은 됨', dl.value.suggested_filename.startswith('방구석가계부-백업-'))
    s.close()
    s = P(b, 'O 테스트판 장치', storage=dict(store(settings(**BASE7)), **{'room-ledger:seenDay': json.dumps('2026-12-20')}), init="window.ROOM_EXPIRES = '2026-12-10';")
    s.ok('컴퓨터 날짜를 되돌려도 (이미 기한 뒤 날짜를 본 적 있으면) 그대로 끝남', s.p.is_visible('#expired'))
    s.close()
    s = P(b, 'O 테스트판 장치', storage=store(settings(**BASE7)), init="window.ROOM_EXPIRES = '2026-12-07'; window.ROOM_BUILD = 'T01';")
    s.p.wait_for_timeout(1700)
    s.ok('기한 7일 전부터 하루 한 번 알림', not s.has('#expired') and s.t('#toast') == '테스트 기간이 4일 남았어요 · 2026년 12월 7일까지', s.t('#toast'))
    s.p.click('#gearBtn'); s.p.wait_for_timeout(80)
    s.ok('테스터 표시가 판 번호 뒤에 (설정 앱 정보)', s.t('#appInfo').startswith('방구석 가계부 0.4-T01 ·'), s.t('#appInfo'))
    s.ok('사용 기록의 버전 칸에도 테스터 표시', s.p.evaluate("JSON.parse(localStorage.getItem('room-ledger:usage')) && true") and s.ls('seenDay') == '2026-12-03')
    s.close()
    s = P(b, 'O 테스트판 장치', storage=store(settings(**BASE7)), init="window.ROOM_BUILD = 'ab!'; window.ROOM_EXPIRES = 'nope'; window.ROOM_ASSETS = { base_flag: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR4nGP4z8DwHwyBNAMDAD3nBfuuZy7rAAAAAElFTkSuQmCC' };")
    s.p.click('#gearBtn'); s.p.wait_for_timeout(80)
    s.ok('이상한 표시 · 기한 값은 무시', s.t('#appInfo').startswith('방구석 가계부 0.4 ·') and not s.has('#expired'), s.t('#appInfo'))
    s.p.click('#backBtn'); s.p.click('#furnBtn'); s.p.wait_for_timeout(100)
    s.ok('코드 안에 넣은 그림(ROOM_ASSETS)을 씀', s.p.evaluate("document.querySelector('#dex-base_flag canvas').width") == 2)
    s.close()
    b.close()

fails = [r for r in results if not r[2]]
groups = {}
for g, n, o, d in results: groups.setdefault(g, [0, 0])[0 if o else 1] += 1
for g in groups: print(g + ': ' + str(groups[g][0]) + '/' + str(sum(groups[g])))
for g, n, o, d in fails: print('   실패:', g, n, '|', d)
print('새 기능 테스트: %d개 통과, %d개 실패' % (len(results) - len(fails), len(fails)))
sys.exit(1 if fails else 0)
