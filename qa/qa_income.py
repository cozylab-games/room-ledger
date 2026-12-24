"""소득·저축률별 방 단계와 문구 검사 (2026-12-08)
- A. 계산 엔진: 소득 50만 ~ 2,000만 원을 촘촘히 바꿔 가며 평균 저축률 E, 방 단계, "N만 원 더 모으면" 약속, 적자, 말풍선 문구를 모두 확인
- B. 화면: 소득 9단계 × 방 6단계(적자·빈털터리~황금) = 54가지 홈 화면을 열어 방 이름, 내 저축률, 평균 줄, 안내 칸, 출처 줄, 오류를 확인
- C. 흐름: 기록 → 카드 숫자·"내일 아침" 예고 줄 → 다음 날 아침 방·말풍선 (올라감, 내려감, 적자, 감옥, 감옥에서 나감, 새 달 전날)
기대값은 HANDOFF 문서의 공식을 이 파일에서 따로 계산해서 비교합니다 (앱 코드를 그대로 베끼지 않음).
사용법: python3 qa/qa_income.py   (먼저 node tools/build.js)"""
import sys, json, math, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from qa import CHROME, check, results, settings, store
from qa_features_base import P, hist, SAVE, URL
from playwright.sync_api import sync_playwright

# ---- 문서 공식 (HANDOFF "확정된 기획" 1번) ----
POINTS = [(1126000, -0.231), (4381000, 0.328), (9066000, 0.451)]
def E_of(inc):
    if inc >= POINTS[-1][0]: e = POINTS[-1][1]
    else:
        i = 0
        while i < len(POINTS) - 2 and inc > POINTS[i + 1][0]: i += 1
        (x0, y0), (x1, y1) = POINTS[i], POINTS[i + 1]
        e = y0 + math.log(inc / x0) / math.log(x1 / x0) * (y1 - y0)
    return max(0.10, min(0.451, e))
NAMES = {-1: '감옥 방', 0: '파리 날리는 방', 1: '빈털터리 방', 2: '살 만한 방', 3: '아늑한 방', 4: '여유로운 방', 5: '황금 방', 6: '다이아몬드 방', 7: '우주 방'}
def stage(inc, saved, spent=0, fixed=0):
    if inc - fixed - spent - saved < 0: return 0
    C = saved / inc / E_of(inc)
    return 1 + sum(C >= t - 1e-9 for t in (0.25, 0.5, 0.75, 1.0))
man = lambda n: max(1, math.ceil(n / 10000 - 1e-9))
def man_txt(n):
    n = round(n / 1e4); ok, r = divmod(n, 10000)
    return (f'{ok}억' + (' ' if r else '') if ok else '') + (f'{r:,}만' if r or not ok else '')
def hint(inc, saved, spent=0, fixed=0):
    E = E_of(inc); margin = inc - fixed - spent - saved; lv = stage(inc, saved, spent, fixed)
    if margin < 0: return '수입보다 %d만 원 더 나갔어요' % man(-margin)
    if lv < 5:
        need = max(0, (0.25, 0.5, 0.75, 1.0)[lv - 1] * E * inc - saved)
        return '%d만 원 더 모으면 %s으로 올라가요' % (man(need), NAMES[lv + 1])
    return '평균보다 %d만 원 더 모았어요' % man(max(0, saved - E * inc))

def engine_checks(pg):
    g = 'A 계산 엔진'
    ok = lambda n, c, d='': check(g, n, c, d)
    # 1) 평균 저축률 E: 문서 예시, 범위, 순서, 이어짐
    for inc, e in [(2000000, .10), (3000000, .172), (4000000, .291), (5000000, .350), (7000000, .407)]:
        got = pg.evaluate(f'Engine.expectedRate({inc})')
        ok(f'E({inc // 10000}만) = {e * 100:.1f}% (문서 예시)', abs(got - e) < 0.0006, got)
    incs = list(range(500000, 20000001, 50000)) + [1126000, 4381000, 9066000, 4380999, 4381001, 9065999, 9066001]
    incs = sorted(set(incs))
    Es = pg.evaluate('xs => xs.map(x => Engine.expectedRate(x))', incs)
    ok('E가 항상 10% ~ 45.1% 안', all(0.1 - 1e-9 <= e <= 0.451 + 1e-9 for e in Es), [x for x, e in zip(incs, Es) if not (0.1 <= e <= 0.451)][:5])
    ok('소득이 늘면 E는 줄지 않음 (%d개 소득)' % len(incs), all(b >= a - 1e-12 for a, b in zip(Es, Es[1:])))
    ok('기준점(438.1만·906.6만)에서 끊기지 않음', all(abs(pg.evaluate(f'Engine.expectedRate({x - 1}) - Engine.expectedRate({x + 1})')) < 1e-4 for x in (4381000, 9066000)))
    ok('앱 E = 문서 공식 E (모든 소득)', all(abs(a - E_of(x)) < 1e-9 for x, a in zip(incs, Es)))
    ok('906.6만 넘으면 45.1%', pg.evaluate('Engine.expectedRate(15000000)') == 0.451)
    # 2) 방 단계와 "N만 원 더 모으면" 약속: 소득 × 비교값
    Cs = [0, .05, .1, .2499, .25, .2501, .3, .4999, .5, .6, .7499, .75, .9, .9999, 1.0, 1.2, 2.0]
    cases = [(inc, round(c * E_of(inc) * inc)) for inc in range(800000, 15000001, 200000) for c in Cs]
    cases = [(i, s) for i, s in cases if s <= i]
    got = pg.evaluate('cs => cs.map(([i, s]) => Engine.evaluate({ income: i, saved: s }))', cases)
    bad = [(i, s, r['lv'], stage(i, s)) for (i, s), r in zip(cases, got) if r['lv'] != stage(i, s)]
    ok('방 단계 = 문서 기준 (%d가지 소득·저금)' % len(cases), not bad, bad[:5])
    # "N만 원 더 모으면 다음 방" 문구대로 모으면 정말 올라가는지, 1만 원 덜 모으면 안 올라가는지
    promise = []
    for (i, s), r in zip(cases, got):
        if r['need'] is None: continue
        n = man(r['need']) * 10000
        promise.append((i, s, n, r['next']))
    after = pg.evaluate('cs => cs.map(([i, s, n]) => [Engine.evaluate({ income: i, saved: s + n }).lv, Engine.evaluate({ income: i, saved: s + n - 10000 }).lv])', promise)
    br = [(i, s, n, nx, a) for (i, s, n, nx), a in zip(promise, after) if a[0] < nx]
    ok('안내대로 N만 원 더 모으면 다음 방이 됨 (%d가지)' % len(promise), not br, br[:5])
    tight = [(i, s, n, nx, a) for (i, s, n, nx), a in zip(promise, after) if n > 10000 and a[1] >= nx]
    ok('N은 가장 작은 만 원 단위 (1만 원 덜 모으면 못 올라감)', not tight, tight[:5])
    # 3) 적자: 1원이라도 넘게 쓰면 파리 날리는 방, 안내 금액은 올림
    dcs = [(i, s, i - s + extra) for i in (1000000, 3000000, 6000000, 12000000) for s in (0, 300000) for extra in (1, 9999, 10000, 10001, 420000)]
    dg = pg.evaluate('cs => cs.map(([i, s, sp]) => Engine.evaluate({ income: i, saved: s, spent: sp }))', dcs)
    ok('수입보다 1원만 더 써도 적자(0단계)', all(r['lv'] == 0 and r['deficit'] for r in dg))
    ok('적자 안내 금액 = 넘은 금액을 만 원 단위로 올림', all(man(-r['margin']) == man(sp - (i - s)) for (i, s, sp), r in zip(dcs, dg)))
    ok('딱 수입만큼 쓰면 적자 아님', not pg.evaluate('Engine.evaluate({ income: 3000000, saved: 300000, spent: 2700000 }).deficit'))
    ok('기록이 하나도 없으면 빈털터리 + 수입 없음 표시', pg.evaluate('(() => { const r = Engine.evaluate({}); return r.lv === 1 && r.noIncome; })()'))
    ok('수입 0원이어도 나간 돈(저금 포함)이 있으면 적자 (2026-12-10)', pg.evaluate('(() => { const r = Engine.evaluate({ income: 0, saved: 100000 }); return r.lv === 0 && r.deficit && !r.noIncome && r.margin === -100000; })()'))
    ok('저금이 마이너스(꺼낸 돈이 더 많음)면 빈털터리', pg.evaluate('Engine.evaluate({ income: 3000000, saved: -200000 }).lv') == 1)
    # 4) 특별 단계 판정
    sp = pg.evaluate("""() => {
      const ev = (lv, d) => Object.assign({ lv, deficit: !!d, noIncome: false });
      const r = [];
      r.push(Engine.special(ev(0, 1), [0], true).lv === -1 && Engine.special(ev(0, 1), [0]).lv === 0); // 감옥 표시가 있을 때만 감옥 (2026-12-10: 적자로 끝난 달의 다음 달)
      r.push(Engine.special(ev(0, 1), [-1, 0]).J === 3);          // 감옥으로 끝난 달도 적자로 셈
      r.push(Engine.special(ev(0, 1), [1]).lv === 0);             // 지난달 적자 아님 → 파리
      r.push(Engine.special(ev(3, 0), [0]).lv === 3);             // 적자 벗어나면 바로 평소 단계
      r.push(Engine.special(ev(5, 0), [5,5,5,5]).lv === 5);       // 황금 5달 → 아직 황금
      r.push(Engine.special(ev(5, 0), [5,5,5,5,5]).lv === 6);     // 6달 → 다이아몬드
      r.push(Engine.special(ev(5, 0), [6,5,5,5,5,5,5,5,5,5,5]).lv === 7); // 12달 → 우주
      r.push(Engine.special(ev(5, 0), [5,5,null,5,5,5]).K === 3); // 기록 없는 달에서 끊김
      r.push(Engine.special(ev(4, 0), [5,5,5,5,5,5]).lv === 4);   // 이번 달이 황금 아니면 특별 단계 아님
      return r; }""")
    ok('특별 단계 판정 9가지 (감옥·다이아몬드·우주·끊김)', all(sp), sp)
    # 5) 말풍선 문구: 어제 단계 × 오늘 단계 81가지 + 새 달
    rows = pg.evaluate("""() => { const o = []; for (let p = -1; p <= 7; p++) for (let l = -1; l <= 7; l++) o.push([p, l, Engine.message({ lv: l }, { prevLv: p, streak: 4 }).text]); return o; }""")
    def want(p, l):
        if l == -1 and p != -1: return '감옥 방이 됐어요'
        if p == -1 and l != -1: return '적자를 벗어나 감옥에서 나왔어요!'
        if l == 7 and p != 7: return '우주 방으로 떠나요!'
        if l == 6 and p not in (6, 7): return '다이아몬드 방이 됐어요!'
        if l > p: return '저금해서 한 단계 올랐어요'
        if l < p: return '어제보다 한 단계 내려갔어요'
        return NAMES[l] + ' 4일째!'
    wrong = [(p, l, t, want(p, l)) for p, l, t in rows if t != want(p, l)]
    ok('말풍선 문구 81가지 (어제 −1~7 × 오늘 −1~7)', not wrong, wrong[:5])
    ok('새 달 첫날 말풍선', pg.evaluate("Engine.message({ lv: 1 }, { prevLv: 4, newMonth: true }).text") == '새 달 시작! 이번 달도 모아 볼까요?')
    ok('처음 켠 날(어제 없음)은 유지 문구', pg.evaluate("Engine.message({ lv: 3 }, { prevLv: null, streak: 1 }).text") == '아늑한 방 1일째!')

INCOMES = [1000000, 1500000, 2000000, 3000000, 4381000, 5000000, 7000000, 9066000, 12000000]
TARGET_C = {1: .10, 2: .30, 3: .60, 4: .85, 5: 1.20}
BASE = dict(v=7, start='2026-12', fixed=[], stocks=[{'id': 'st-default', 'name': '주식', 'start': '2026-12', 'base': 0, 'value': None}],
            savings=[{'id': 'sv-default', 'name': '저금', 'start': '2026-12', 'base': 0, 'value': None}])

def ui_sweep(b):
    g = 'B 소득·단계별 홈 화면'
    n = 0
    for inc in INCOMES:
        E = E_of(inc)
        plans = [(lv, round(TARGET_C[lv] * E * inc / 10000) * 10000, 0) for lv in TARGET_C] + [(0, 200000, inc)]  # 0: 저금 20만 + 수입만큼 지출 → 적자
        for lv, saved, spent in plans:
            saved = min(saved, inc)
            exp_lv = stage(inc, saved, spent)
            mo = {'2026-12': {'tx': ([{'id': 't1', 'd': 1, 'cat': '쇼핑', 'type': 'shop', 'amt': spent, 'memo': '', 'at': 1}] if spent else []), 'inc': [], 'sav': [SAVE(saved)] if saved else []}}
            st = settings(**dict(BASE, fixedInc=[{'id': 'i1', 'name': '월급', 'amt': inc}]))
            s = P(b, g, storage=store(st, mo))
            tag = f'{inc // 10000}만·{NAMES[exp_lv]}'
            R = saved / inc
            got = {k: s.t(k) for k in ('#roomName', '#myRate', '#avgLine', '#hint', '#srcLine')}; got['#avgLine'] = ' '.join(got['#avgLine'].split())
            exp = {'#roomName': NAMES[exp_lv], '#myRate': f'{math.floor(R * 100 + 1e-6)}%', '#avgLine': f'{round(E * 100)}% 약 {man_txt(E * inc)} 원',
                   '#hint': hint(inc, saved, spent), '#srcLine': f'월 수입 {man_txt(inc)} 원 기준 · 국가데이터처 가계동향조사(2025)'}
            diff = {k: (got[k], exp[k]) for k in exp if got[k] != exp[k]}
            s.ok(tag + ': 방·저축률·평균·안내·출처', not diff, diff)
            s.ok(tag + ': 의도한 단계', exp_lv == lv, (exp_lv, lv))
            red = 'red' in (s.p.locator('#hint').get_attribute('style') or '')
            s.ok(tag + ': 안내 칸 색 (적자만 빨강)', red == (exp_lv == 0))
            s.ok(tag + ': 처음 켠 날은 예고 줄 없음', s.p.locator('#tomorrow').count() == 0)
            box = s.p.evaluate("(() => { const c = document.getElementById('savedCard').getBoundingClientRect(), t = document.getElementById('srcLine').getBoundingClientRect(), h = document.getElementById('hint').getBoundingClientRect(), a = document.getElementById('avgLine').getBoundingClientRect(), sv = document.getElementById('savedAmt').getBoundingClientRect(); return [t.bottom <= c.bottom - 4 && t.right <= c.right - 12, h.right <= 374 && h.bottom <= c.top, a.right <= c.right - 16 && sv.right <= c.right - 16] })()")
            s.ok(tag + ': 글자가 카드·화면 밖으로 안 나감', all(box), box)
            s.close(); n += 1
    check(g, f'화면 {n}가지 확인', n == len(INCOMES) * 6)

def flow(b):
    g = 'C 기록 → 예고 → 다음 날 아침'
    st = settings(**dict(BASE, fixedInc=[{'id': 'i1', 'name': '월급', 'amt': 3000000}]))
    s = P(b, g, storage=store(st, {'2026-12': {'tx': [], 'inc': [], 'sav': []}}))
    def rec(mode, cat, amt, out=False):
        s.p.click('#tab-record'); s.p.click('#seg-' + mode)
        s.p.fill('#outIn' if out else '#amtIn', str(amt)); s.p.click(f'[aria-label="{cat}{" 꺼냄" if out else ""} 기록"]'); s.p.wait_for_timeout(60)
        toast = s.t('#toast'); s.p.keyboard.press('Escape'); s.p.click('#tab-home'); s.p.wait_for_timeout(60); return toast
    pre = lambda: s.t('#tomorrowTxt') if s.p.locator('#tomorrow').count() else None
    bub = lambda: s.p.get_attribute('#bubble', 'aria-label') if s.p.locator('canvas#bubble').count() else None
    s.ok('시작: 저금 0 → 빈털터리 방, 예고 없음', s.t('#roomName') == '빈털터리 방' and pre() is None)
    # 저금을 조금씩 → 카드 숫자는 바로, 방은 그대로, 예고 줄 이름이 단계 따라 바뀜
    steps = [(100000, '빈털터리 방'), (50000, '살 만한 방'), (150000, '아늑한 방'), (100000, '여유로운 방'), (150000, '황금 방')]
    total = 0
    for amt, nxt in steps:
        total += amt
        toast = rec('sav', '저금', amt)
        s.ok(f'저금 {total // 10000}만: 방 그림은 그대로 (빈털터리)', s.t('#roomName') == '빈털터리 방')
        s.ok(f'저금 {total // 10000}만: 카드 숫자는 바로 ({total:,}원 · {math.floor(total / 3e6 * 100)}%)', s.t('#savedAmt') == f'{total:,}원' and s.t('#myRate') == f'{math.floor(total / 3e6 * 100 + 1e-6)}%', (s.t('#savedAmt'), s.t('#myRate')))
        s.ok(f'저금 {total // 10000}만: 안내 칸 = 문서 공식', s.t('#hint') == hint(3000000, total), (s.t('#hint'), hint(3000000, total)))
        want = None if nxt == '빈털터리 방' else f'내일 아침 {nxt}이 돼요'
        s.ok(f'저금 {total // 10000}만: 예고 줄 {want or "없음"}', pre() == want, pre())
        s.ok(f'저금 {total // 10000}만: 알림에는 예고 없음', '내일' not in toast and '모았어요' in toast, toast)
    s.ok('예고 줄에서 방 이름만 굵게', s.p.locator('#tomorrowTxt b').inner_text() == '황금 방')
    s.tick('2026-12-04T08:01:00+09:00'); s.p.click('#tab-home')
    s.ok('다음 날 아침: 예고했던 황금 방이 됨', s.t('#roomName') == '황금 방', s.t('#roomName'))
    s.ok('방이 바뀌면 예고 줄이 사라짐', pre() is None)
    s.ok('말풍선 "저금해서 한 단계 올랐어요"', bub() == '저금해서 한 단계 올랐어요', bub())
    s.ok('황금 방 안내 = 평균보다 N만 원 더 모았어요', s.t('#hint') == hint(3000000, total), s.t('#hint'))
    # 꺼내기 → 내려갈 예고 → 다시 넣으면 예고 사라짐
    rec('sav', '저금', 200000, out=True)
    s.ok('꺼내면 "내일 아침 아늑한 방이 돼요"', pre() == '내일 아침 아늑한 방이 돼요', pre())
    rec('sav', '저금', 200000)
    s.ok('다시 넣어 같은 단계로 돌아가면 예고 줄 사라짐', pre() is None, pre())
    rec('sav', '저금', 200000, out=True)
    s.tick('2026-12-05T08:01:00+09:00'); s.p.click('#tab-home')
    s.ok('다음 날: 아늑한 방 + 말풍선 "어제보다 한 단계 내려갔어요"', s.t('#roomName') == '아늑한 방' and bub() == '어제보다 한 단계 내려갔어요', (s.t('#roomName'), bub()))
    # 큰 지출 → 적자 예고
    rec('tx', '쇼핑', 2700000)
    s.ok('적자 예고 "이대로면 내일 아침 파리 날리는 방이 돼요"', pre() == '이대로면 내일 아침 파리 날리는 방이 돼요', pre())
    s.ok('적자 안내 칸 빨강 + 금액', s.t('#hint') == hint(3000000, total - 200000, 2700000), (s.t('#hint'), hint(3000000, total - 200000, 2700000)))
    s.tick('2026-12-06T08:01:00+09:00'); s.p.click('#tab-home')
    s.ok('다음 날: 파리 날리는 방', s.t('#roomName') == '파리 날리는 방')
    s.close()
    # 적자·감옥 판정 (2026-12-10·11): 달 중간 적자는 파리 날리는 방. 감옥 방은 적자로 끝난 달의 다음 달 1일부터
    st = settings(**dict(BASE, start='2026-06', fixedInc=[{'id': 'i1', 'name': '월급', 'amt': 3000000}], hist=hist(['2026-11'], 0)))
    s = P(b, 'C 달 중간 적자', storage=store(st, {'2026-12': {'tx': [], 'inc': [], 'sav': []}}))
    s.ok('지난달이 적자로 끝났어도 이번 달 수입이 나간 돈보다 많으면 감옥 아님', s.t('#roomName') == '빈털터리 방' and s.ls()['daily']['jail'] is False, s.t('#roomName'))
    rec('tx', '쇼핑', 3100000)
    s.ok('달 중간 적자 예고는 파리 날리는 방 (감옥 아님)', pre() == '이대로면 내일 아침 파리 날리는 방이 돼요', pre())
    s.ok('적자 안내 칸', s.t('#hint') == '수입보다 10만 원 더 나갔어요', s.t('#hint'))
    s.tick('2026-12-04T08:01:00+09:00'); s.p.click('#tab-home')
    s.ok('다음 날 파리 날리는 방 (나온 뒤에는 그달 안에 감옥으로 돌아가지 않음)', s.t('#roomName') == '파리 날리는 방' and s.ls()['daily']['lv'] == 0, s.t('#roomName'))
    rec('sav', '저금', 500000)
    s.ok('저금을 많이 해도 나간 돈이 수입보다 많으면 적자 그대로 (저축률로 계산하지 않음)', s.t('#hint') == '수입보다 60만 원 더 나갔어요' and pre() is None, (s.t('#hint'), pre()))
    s.close()
    # 달 마지막 날 적자 → 새 달 1일 아침부터 감옥 → 이번 달 수입이 나간 돈보다 많아진 다음 날 나옴 (수입은 직접 기록하는 사람)
    st = settings(**dict(BASE, start='2026-12'))
    dec = {'tx': [{'id': 't1', 'd': 20, 'cat': '쇼핑', 'type': 'shop', 'amt': 300000, 'memo': '', 'at': 1}], 'inc': [{'id': 'i1', 'd': 10, 'cat': '월급', 'amt': 200000, 'memo': '', 'at': 1}], 'sav': []}
    s = P(b, 'C 감옥 방', storage=store(st, {'2026-12': dec}), when='2026-12-31T10:00:00+09:00')
    s.ok('12월 31일: 적자인 채 → "이대로면 내일 아침 감옥 방이 돼요"', s.t('#roomName') == '파리 날리는 방' and pre() == '이대로면 내일 아침 감옥 방이 돼요', (s.t('#roomName'), pre()))
    s.tick('2027-01-01T08:01:00+09:00'); s.tick(); s.p.click('#tab-home')
    s.ok('새 달 1일 아침: 감옥 방 + 말풍선 "감옥 방이 됐어요"', s.t('#roomName') == '감옥 방' and bub() == '감옥 방이 됐어요', (s.t('#roomName'), bub()))
    s.ok('12월 월별 방은 파리 날리는 방(적자 난 달)으로 저장', s.ls()['hist']['2026-12']['lv'] == 0, s.ls()['hist'].get('2026-12'))
    s.ok('칩 "적자 1달째", 기록이 없는 날은 안내 "이번 달 수입이 나간 돈보다 많아지면 감옥에서 나가요"', s.t('#streak') == '적자 1달째' and s.t('#hint') == '이번 달 수입이 나간 돈보다 많아지면 감옥에서 나가요', (s.t('#streak'), s.t('#hint')))
    s.tick('2027-01-02T08:01:00+09:00'); s.p.click('#tab-home')
    s.ok('기록이 없으면(0원 대 0원) 다음 날도 감옥 그대로', s.t('#roomName') == '감옥 방' and pre() is None, (s.t('#roomName'), pre()))
    rec('tx', '식비', 100000)
    s.ok('지출만 적으면 감옥 그대로, 칩은 "적자 2달째"가 되기 전까지 그대로', s.t('#hint') == '이번 달 수입이 나간 돈보다 많아지면 감옥에서 나가요' and pre() is None, (s.t('#hint'), pre()))
    rec('inc', '부수입', 50000)
    s.ok('수입을 적었는데 모자라면 "N만 원 더 들어오면 감옥에서 나가요"', s.t('#hint') == '5만 원 더 들어오면 감옥에서 나가요' and pre() is None, (s.t('#hint'), pre()))
    rec('inc', '부수입', 100000)
    s.ok('수입이 나간 돈보다 많아지면 "내일 아침 감옥에서 나가요" (방은 아직 감옥)', pre() == '내일 아침 감옥에서 나가요' and s.t('#roomName') == '감옥 방', (pre(), s.t('#roomName')))
    s.tick('2027-01-03T08:01:00+09:00'); s.p.click('#tab-home')
    s.ok('다음 날 감옥에서 나옴 + 말풍선', s.t('#roomName') == '빈털터리 방' and bub() == '적자를 벗어나 감옥에서 나왔어요!', (s.t('#roomName'), bub()))
    rec('tx', '쇼핑', 200000); s.tick('2027-01-04T08:01:00+09:00'); s.p.click('#tab-home')
    s.ok('나온 뒤 같은 달에 다시 적자가 되면 파리 날리는 방 (감옥은 달 마지막 날 판정으로만)', s.t('#roomName') == '파리 날리는 방' and s.ls()['daily']['jail'] is False, s.t('#roomName'))
    s.close()
    # 매달 들어오는 돈이 있는 사람: 1일 아침은 감옥, 이미 수입이 나간 돈보다 많으므로 2일 아침에 나옴
    st = settings(**dict(BASE, start='2026-11', fixedInc=[{'id': 'i1', 'name': '월급', 'amt': 3000000}], hist=hist(['2026-11'], 0),
                         daily={'key': '2026-11-30', 'ym': '2026-11', 'd': 30, 'cut': 0, 'lv': 0, 'jail': False, 'prev': 0, 'since': '2026-11-20', 'newMonth': False, 'noInc': False}))
    s = P(b, 'C 감옥 하루', storage=store(st, {'2026-12': {'tx': [], 'inc': [], 'sav': []}}), when='2026-12-01T08:01:00+09:00')
    s.ok('적자로 끝난 달의 다음 날(1일) 아침은 감옥 방', s.t('#roomName') == '감옥 방', s.t('#roomName'))
    s.ok('이미 수입이 더 많으니 "내일 아침 감옥에서 나가요"', pre() == '내일 아침 감옥에서 나가요', pre())
    s.tick('2026-12-02T08:01:00+09:00'); s.p.click('#tab-home')
    s.ok('2일 아침에 나옴', s.t('#roomName') == '빈털터리 방' and bub() == '적자를 벗어나 감옥에서 나왔어요!', (s.t('#roomName'), bub()))
    s.close()
    # 수입이 0원이어도 기록대로: 지출만 있으면 다음 날 파리 날리는 방. 첫 수입을 적어도 방은 바로 바뀌지 않음
    s = P(b, 'C 수입 없는 달', storage=store(settings(**BASE), {'2026-12': {'tx': [], 'inc': [], 'sav': []}}))
    s.ok('기록이 하나도 없으면 빈털터리 방 + 안내', s.t('#roomName') == '빈털터리 방' and s.t('#hint') == '수입을 기록하면 방이 바뀌어요', s.t('#hint'))
    rec('tx', '식비', 30000)
    s.ok('수입 없이 지출만: 적자 안내 + 파리 날리는 방 예고', s.t('#hint') == '수입보다 3만 원 더 나갔어요' and pre() == '이대로면 내일 아침 파리 날리는 방이 돼요', (s.t('#hint'), pre()))
    s.ok('방은 아직 그대로', s.t('#roomName') == '빈털터리 방')
    rec('inc', '월급', 3000000)
    s.ok('첫 수입을 적어도 방은 바로 바뀌지 않음 (예외 없앰)', s.t('#roomName') == '빈털터리 방' and s.ls()['daily']['key'] == '2026-12-03', s.t('#roomName'))
    rec('sav', '저금', 400000)
    s.ok('예고 줄로 알려 줌', pre() == '내일 아침 여유로운 방이 돼요', pre())
    s.tick('2026-12-04T08:01:00+09:00'); s.p.click('#tab-home')
    s.ok('다음 날 아침에 바뀜', s.t('#roomName') == '여유로운 방', s.t('#roomName'))
    s.close()
    # 새 달 전날: 예고 줄 없음
    st = settings(**dict(BASE, fixedInc=[{'id': 'i1', 'name': '월급', 'amt': 3000000}]))
    s = P(b, 'C 새 달 전날', storage=store(st, {'2026-12': {'tx': [], 'inc': [], 'sav': []}}), when='2026-12-31T10:00:00+09:00')
    rec('sav', '저금', 600000)
    s.ok('12월 31일에 저금해도 예고 줄 없음 (다음 배달은 새 달)', pre() is None, pre())
    s.ok('카드 숫자는 바로 바뀜', s.t('#savedAmt') == '600,000원')
    s.close()
    # 8시 전: 다음 배달은 오늘 아침
    s = P(b, 'C 새벽 기록', storage=store(st, {'2026-12': {'tx': [], 'inc': [], 'sav': []}}), when='2026-12-03T10:00:00+09:00')
    s.tick('2026-12-04T06:30:00+09:00'); rec('sav', '저금', 300000)
    s.ok('새벽에 기록해도 예고 줄 ("내일 아침" = 다음 배달)', pre() == '내일 아침 아늑한 방이 돼요', pre())
    s.tick('2026-12-04T08:01:00+09:00'); s.p.click('#tab-home')
    s.ok('그날 8시에 바로 아늑한 방', s.t('#roomName') == '아늑한 방', s.t('#roomName'))
    s.close()

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME)
    s = P(b, 'A 계산 엔진', storage=None)
    engine_checks(s.p); s.close()
    ui_sweep(b)
    flow(b)
    b.close()

fails = [r for r in results if not r[2]]
groups = {}
for g, n, o, d in results: groups.setdefault(g, [0, 0])[0 if o else 1] += 1
for g in groups: print(g + ': ' + str(groups[g][0]) + '/' + str(sum(groups[g])))
for g, n, o, d in fails: print('   실패:', g, n, '|', d)
print('소득·문구 테스트: %d개 통과, %d개 실패' % (len(results) - len(fails), len(fails)))
sys.exit(1 if fails else 0)
