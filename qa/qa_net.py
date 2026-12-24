"""2026-12-24 친구 서버(진짜 친구) 검사: 초대 코드 · 친구 맺기 · 우리 아파트 · 친구 방 구경 · 스티커 · 서버에 올리는 내용.
진짜 서버(Firebase) 대신 같은 주소를 가로채는 가짜 서버(FakeFirebase)를 쓰고, 화면 두 개(두 사람)가 그 서버를 같이 씀.
가짜 서버는 docs/서버_친구.md 의 보안 규칙을 흉내 냄 (진짜 규칙은 진짜 서버에서 따로 확인).
사용법: python3 qa/qa_net.py   (먼저 node tools/build.js)"""
import sys, json, re, pathlib
from urllib.parse import urlparse, parse_qs, unquote
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from qa import CHROME, results, settings, store, INC3
from playwright.sync_api import sync_playwright
from qa_features_base import P, URL

CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
def dec(v):
    if 'stringValue' in v: return v['stringValue']
    if 'integerValue' in v: return int(v['integerValue'])
    if 'doubleValue' in v: return v['doubleValue']
    if 'booleanValue' in v: return v['booleanValue']
    if 'mapValue' in v: return {k: dec(x) for k, x in v['mapValue'].get('fields', {}).items()}
    if 'arrayValue' in v: return [dec(x) for x in v['arrayValue'].get('values', [])]
    return None

class FakeFirebase:
    def __init__(self): self.docs = {}; self.n = 0; self.bodies = []; self.down = False; self.auto = 0
    def attach(self, ctx): ctx.route(re.compile(r'https://(identitytoolkit|securetoken|firestore)\.googleapis\.com/.*'), self.handle)
    def get(self, path): return {k: dec(v) for k, v in self.docs[path].items()} if path in self.docs else None
    def allowed(self, op, parts, uid, data):
        ex = lambda p: p in self.docs
        if parts[0] == 'codes' and len(parts) == 2:
            return op == 'get' or (op == 'create' and re.fullmatch(r'BANG-[A-Z0-9]{4}', parts[1]) and set(data) == {'uid'} and data['uid'] == uid)
        if parts[0] != 'users': return False
        u = parts[1]
        if len(parts) == 2:
            if op == 'get': return uid == u or ex(f'users/{u}/friends/{uid}')
            return op in ('create', 'update') and uid == u and set(data) <= {'v', 'name', 'code', 'seen', 'room'} and (data.get('room') is None or set(data['room']) <= {'curtain', 'lv', 'top', 'n', 'plant', 'since', 'ym', 'place'})
        if parts[2] == 'friends':
            if len(parts) == 3: return op == 'list' and uid == u
            f = parts[3]
            if op == 'get': return uid in (u, f)
            if op == 'delete': return uid in (u, f)
            if op == 'create': return (uid == f and (self.get('codes/' + str(data.get('code'))) or {}).get('uid') == u) or (uid == u and ex(f'users/{f}/friends/{u}'))
            return False
        if parts[2] == 'inbox':
            if op == 'create': return ex(f'users/{u}/friends/{uid}') and data.get('from') == uid and data.get('kind') == 'sticker' and set(data) <= {'from', 'kind', 'emoji', 'at'} and len(str(data.get('emoji'))) <= 16
            return op in ('get', 'list', 'delete') and uid == u
        return False
    def handle(self, route):
        req = route.request; m = req.method; url = req.url
        out = lambda st, body=None: route.fulfill(status=st, headers=dict(CORS, **{'content-type': 'application/json'}), body=json.dumps(body if body is not None else {}))
        if m == 'OPTIONS': return route.fulfill(status=204, headers=CORS)
        if self.down: return route.abort()
        if req.post_data: self.bodies.append(req.post_data)
        if 'accounts:signUp' in url:
            self.n += 1; uid = 'user%d' % self.n
            return out(200, {'idToken': 'tok-' + uid, 'refreshToken': 'ref-' + uid, 'localId': uid, 'expiresIn': '3600'})
        if 'securetoken' in url:
            uid = json.loads(req.post_data)['refresh_token'][4:]
            return out(200, {'id_token': 'tok-' + uid, 'refresh_token': 'ref-' + uid, 'expires_in': '3600', 'user_id': uid})
        a = req.headers.get('authorization', '')
        if not a.startswith('Bearer tok-'): return out(401, {'error': {'status': 'UNAUTHENTICATED'}})
        uid = a[len('Bearer tok-'):]
        pu = urlparse(url); path = unquote(pu.path.split('/documents/')[1]).strip('/'); parts = path.split('/'); qs = parse_qs(pu.query)
        doc = lambda p: {'name': 'projects/x/databases/(default)/documents/' + p, 'fields': self.docs[p]}
        if m == 'GET' and len(parts) % 2 == 0:
            if not self.allowed('get', parts, uid, None): return out(403, {'error': {'status': 'PERMISSION_DENIED'}})
            return out(200, doc(path)) if path in self.docs else out(404, {'error': {'status': 'NOT_FOUND'}})
        if m == 'GET':
            if not self.allowed('list', parts, uid, None): return out(403, {'error': {'status': 'PERMISSION_DENIED'}})
            return out(200, {'documents': [doc(p) for p in sorted(self.docs) if p.startswith(path + '/') and p.count('/') == path.count('/') + 1]})
        fields = (json.loads(req.post_data or '{}')).get('fields', {}); data = {k: dec(v) for k, v in fields.items()}
        if m == 'POST':
            self.auto += 1; did = qs.get('documentId', ['auto%d' % self.auto])[0]; full = path + '/' + did
            if full in self.docs: return out(409, {'error': {'status': 'ALREADY_EXISTS'}})
            if not self.allowed('create', parts + [did], uid, data): return out(403, {'error': {'status': 'PERMISSION_DENIED'}})
            self.docs[full] = fields; return out(200, doc(full))
        if m == 'PATCH':
            if not self.allowed('update' if path in self.docs else 'create', parts, uid, data): return out(403, {'error': {'status': 'PERMISSION_DENIED'}})
            self.docs[path] = fields; return out(200, doc(path))
        if m == 'DELETE':
            if not self.allowed('delete', parts, uid, None): return out(403, {'error': {'status': 'PERMISSION_DENIED'}})
            self.docs.pop(path, None); return out(200, {})
        return out(400)

BASE = dict(v=7, fixedInc=INC3, fixed=[{'id': 'f1', 'name': '월세', 'amt': 1000000}], stocks=[{'id': 'st-default', 'name': '주식', 'start': '2026-12', 'base': 0, 'value': None}],
            savings=[{'id': 'sv-default', 'name': '저금', 'start': '2026-12', 'base': 0, 'value': None}])
MONTH = {'tx': [{'id': 't1', 'd': 1, 'cat': '카페', 'type': 'cafe', 'amt': 777700, 'memo': '비밀메모', 'at': 1}], 'inc': [], 'sav': [{'id': 's1', 'd': 1, 'acct': 'sv-default', 'cat': '저금', 'amt': 654300, 'memo': '', 'at': 1}]}
NETON = 'window.ROOM_NET = true;'

def person(b, fb, g, st=None, month=MONTH):
    s = P(b, g, storage=store(st or settings(**BASE), {'2026-12': month}), init=NETON)
    fb.attach(s.ctx); s.p.reload(); s.p.wait_for_timeout(400)  # 가로채기를 붙인 뒤 다시 열기
    return s
def open_invite(s):
    s.p.click('#tab-friends'); s.p.click('#inviteBtn'); s.p.wait_for_timeout(500)
def toast(s): return s.t('#toast')
def net(s): return s.ls()['net']

def run(pw):
    b = pw.chromium.launch(executable_path=CHROME)
    fb = FakeFirebase()
    G = 'N 진짜 친구'
    # ---- 처음: 친구 탭은 빈 잔디, 초대 시트를 열면 계정과 코드가 생김 ----
    A = person(b, fb, G)
    A.p.click('#tab-friends')
    A.ok('처음에는 서버에 아무것도 보내지 않음 (초대 시트를 열기 전)', fb.n == 0 and not fb.docs and A.t('#friendCount') == '친구 0명')
    A.p.click('#inviteBtn'); A.p.wait_for_timeout(600)
    codeA = A.t('#myCode')
    A.ok('초대 시트: 내 초대 코드가 서버에서 만들어짐', re.fullmatch(r'BANG-[A-Z2-9]{4}', codeA) is not None and fb.get('codes/' + codeA) == {'uid': 'user1'} and net(A)['code'] == codeA, codeA)
    A.ok('시트에 "친구에게 보일 내 이름" 칸, "같은 방 쓰기"는 없음', A.visible('#netName') and not A.has('#invite-shared') and not A.has('#invite-friend'))
    A.p.fill('#codeIn', 'BANG-AB12'); A.p.click('#codeJoin'); A.p.wait_for_timeout(100)
    A.ok('이름 없이 들어가기 → 이름부터', '이름을 먼저' in toast(A) and A.visible('#sheet'))
    A.p.fill('#netName', '에이'); A.p.press('#netName', 'Tab'); A.p.wait_for_timeout(500)
    ua = fb.get('users/user1')
    A.ok('이름을 적으면 내 방 모습이 올라감', ua is not None and ua['name'] == '에이' and ua['code'] == codeA and ua['seen'] == '2026-12-03', ua)
    A.ok('올린 것은 방 모습뿐: 정해진 칸만', set(ua) == {'v', 'name', 'code', 'seen', 'room'} and set(ua['room']) == {'lv', 'top', 'n', 'plant', 'since', 'ym', 'place'} and isinstance(ua['room']['lv'], int), ua)
    A.p.fill('#codeIn', 'BANG-ZZ99'); A.p.click('#codeJoin'); A.p.wait_for_timeout(300)
    A.ok('없는 코드 → 안내, 친구 안 생김', '없는 코드' in toast(A) and net(A)['friends'] == [])
    A.p.fill('#codeIn', codeA.lower()); A.p.click('#codeJoin'); A.p.wait_for_timeout(300)
    A.ok('내 코드 → 안내', '내 코드' in toast(A))
    A.p.fill('#codeIn', 'hello'); A.p.click('#codeJoin'); A.p.wait_for_timeout(200)
    A.ok('모양이 다른 코드 → 안내', 'BANG-AB12' in toast(A))
    A.close_sheet = lambda: (A.p.keyboard.press('Escape'), A.p.wait_for_timeout(80))
    A.close_sheet()

    # ---- 두 번째 사람이 코드를 넣으면 한 번에 서로 친구 ----
    Bst = settings(**dict(BASE, fixedInc=[{'id': 'i1', 'name': '월급', 'amt': 2000000}]))
    Bp = person(b, fb, G, Bst, {'tx': [], 'inc': [], 'sav': []})
    open_invite(Bp); codeB = Bp.t('#myCode')
    Bp.ok('두 번째 사람도 다른 코드를 받음', re.fullmatch(r'BANG-[A-Z2-9]{4}', codeB) is not None and codeB != codeA, codeB)
    Bp.p.fill('#netName', '비비'); Bp.p.fill('#codeIn', ' ' + codeA.lower() + ' '); Bp.p.press('#codeIn', 'Enter'); Bp.p.wait_for_timeout(900)
    Bp.ok('받은 코드로 들어가기 → 바로 친구 (소문자 · 빈칸도 받아 줌)', '에이님과 친구가 됐어요' in toast(Bp) and not Bp.visible('#sheet') and [f['name'] for f in net(Bp)['friends']] == ['에이'], toast(Bp))
    Bp.ok('서버: 서로의 목록에 한 줄씩', 'users/user1/friends/user2' in fb.docs and 'users/user2/friends/user1' in fb.docs)
    Bp.p.wait_for_timeout(300)
    Bp.ok('친구 탭: 친구 1명, 아파트에 이름표 "에이"', Bp.t('#friendCount') == '친구 1명' and Bp.p.locator('.apt-tag').count() == 1 and '에이' in Bp.t('.apt-tag'))
    A.p.reload(); A.p.wait_for_timeout(900); A.p.click('#tab-friends'); A.p.wait_for_timeout(200)
    A.ok('코드를 준 쪽도 수락 없이 친구가 됨 (다시 켜면 보임)', A.t('#friendCount') == '친구 1명' and '비비' in A.t('.apt-tag'), net(A)['friends'])
    open_invite(Bp); Bp.p.fill('#codeIn', codeA); Bp.p.click('#codeJoin'); Bp.p.wait_for_timeout(400)
    Bp.ok('이미 친구인 코드 → 안내', '이미 친구' in toast(Bp) and len(net(Bp)['friends']) == 1)
    Bp.p.keyboard.press('Escape'); Bp.p.wait_for_timeout(80)

    # ---- 친구 방 구경 · 스티커 ----
    Bp.p.click('.apt-room'); Bp.p.wait_for_timeout(200)
    lvA = fb.get('users/user1')['room']['lv']
    Bp.ok('친구 방: 이름 · 오늘 방문 · 유지 일수', Bp.t('#friendTitle') == '에이의 방' and Bp.t('#friendSeen') == '오늘 방문' and '12월 · 1일째 유지 중' == Bp.t('#friendKept') and Bp.has('#friendRoom'), [Bp.t('#friendTitle'), Bp.t('#friendKept')])
    Bp.ok('친구 방: 스티커 버튼만 (선물하기는 아직)', Bp.visible('#sendSticker') and not Bp.has('#sendGift') and '편지함' in Bp.t('#giftRule'))
    Bp.p.click('#sendSticker'); Bp.p.wait_for_timeout(100); Bp.p.click('.emoji-btn >> nth=0'); Bp.p.wait_for_timeout(500)
    box = [fb.get(k) for k in fb.docs if k.startswith('users/user1/inbox/')]
    Bp.ok('스티커 보내기 → 친구의 받은 편지함(서버)에 이모지 하나', len(box) == 1 and box[0]['from'] == 'user2' and box[0]['emoji'] == '😊' and set(box[0]) == {'from', 'kind', 'emoji', 'at'} and '에이님에게 😊 스티커를 보냈어요' == toast(Bp), box)
    Bp.ok('보낸 쪽 "주고받은 것"에 남음', '스티커를 보냈어요' in Bp.t('#p-friends'))
    A.p.reload(); A.p.wait_for_timeout(1000)
    la = [l for l in A.ls()['letters'] if l['kind'] == 'sticker']
    A.ok('받는 쪽: 다시 켜면 스티커 편지가 편지함에 옴', len(la) == 1 and la[0]['title'] == '비비님의 스티커 편지' and la[0]['data']['emoji'] == '😊' and la[0]['read'] is False, la)
    A.ok('받은 뒤 서버에서는 지움', not [k for k in fb.docs if '/inbox/' in k])
    A.p.reload(); A.p.wait_for_timeout(900)
    A.ok('또 켜도 같은 편지가 두 번 오지 않음', len([l for l in A.ls()['letters'] if l['kind'] == 'sticker']) == 1)
    A.p.click('#tab-friends'); A.p.click('.apt-room'); A.p.wait_for_timeout(200)
    A.ok('받은 쪽 친구 방 "주고받은 것"에 남음', A.t('#friendTitle') == '비비의 방' and '스티커를 받았어요' in A.t('#p-friends'))
    use = list(A.ls('usage')['days'].values())[-1]
    A.ok('사용 기록: 친구 수와 구경 횟수 (이름 없음)', use['fr'] == 1 and use['f_visit'] == 1 and '비비' not in json.dumps(A.ls('usage'), ensure_ascii=False), use)

    # ---- 서버로 나간 것 전부를 뒤져도 금액 · 메모 · 통장 이름은 없음 ----
    sent = ' '.join(fb.bodies); stored = json.dumps(fb.docs, ensure_ascii=False)
    A.ok('서버로 보낸 내용에 금액 · 메모 · 수입 · 고정비 이름이 없음', all(x not in sent and x not in stored for x in ['777700', '654300', '3000000', '2000000', '1000000', '비밀메모', '월세', '월급']), sent[:200])
    A.ok('서버에 있는 것은 코드 · 방 모습 · 친구 줄뿐', all(re.fullmatch(r'codes/BANG-[A-Z2-9]{4}|users/user\d(/friends/user\d)?', k) for k in fb.docs), sorted(fb.docs))

    # ---- 커튼: 방 모습은 보내지 않고, 친구 화면에는 글로만 ----
    A.p.click('#friendBack'); A.p.click('#gearBtn') if A.has('#gearBtn') and A.visible('#gearBtn') else None
    st = A.ls(); st['prefs'] = dict(st.get('prefs') or {}, curtain=True); A.p.evaluate("v => localStorage.setItem('room-ledger:settings', v)", json.dumps(st)); A.p.evaluate("sessionStorage.setItem('seeded', 1)")
    A.p.reload(); A.p.wait_for_timeout(1000)
    A.ok('커튼을 치면 방 모습을 올리지 않음 (커튼 쳤음만)', fb.get('users/user1')['room'] == {'curtain': True}, fb.get('users/user1'))
    Bp.p.reload(); Bp.p.wait_for_timeout(900); Bp.p.click('#tab-friends'); Bp.p.click('.apt-room'); Bp.p.wait_for_timeout(200)
    Bp.ok('친구 화면: "커튼을 쳐 두었어요", 스티커는 그대로 보낼 수 있음', Bp.t('#friendRoomName') == '커튼을 쳐 두었어요' and Bp.t('#friendKept') == '지금은 방을 볼 수 없어요' and Bp.visible('#sendSticker'))

    # ---- 인터넷이 끊겨도 마지막 모습은 보임 ----
    fb.down = True
    Bp.p.reload(); Bp.p.wait_for_timeout(900); Bp.p.click('#tab-friends'); Bp.p.wait_for_timeout(200)
    Bp.ok('인터넷이 없어도 마지막으로 받은 친구가 보임', Bp.t('#friendCount') == '친구 1명' and '에이' in Bp.t('.apt-tag'))
    Bp.p.click('.apt-room'); Bp.p.click('#sendSticker'); Bp.p.click('.emoji-btn >> nth=1'); Bp.p.wait_for_timeout(400)
    Bp.ok('인터넷이 없을 때 스티커 → 안내하고 시트는 그대로', '인터넷' in toast(Bp) and Bp.visible('#sheet'))
    fb.down = False
    Bp.p.keyboard.press('Escape')

    # ---- 모든 기록 지우기: 로그인은 남아서 친구가 돌아옴 ----
    before = Bp.p.evaluate("localStorage.getItem('room-ledger:net')")
    Bp.p.wait_for_timeout(100); Bp.p.click('#friendBack'); Bp.p.click('#tab-home'); Bp.p.click('#gearBtn'); Bp.p.locator('button.setrow[aria-label="모든 기록 지우기"]').click(); Bp.p.click('#askOk'); Bp.p.wait_for_timeout(1200)
    Bp.ok('모든 기록 지우기 뒤에도 친구 서버 로그인은 남음', Bp.p.evaluate("localStorage.getItem('room-ledger:net')") == before and before is not None)
    Bp.p.click('#tab-friends'); Bp.p.wait_for_timeout(300)
    Bp.ok('지운 뒤 다시 켜면 친구 · 내 이름이 서버에서 돌아옴', Bp.t('#friendCount') == '친구 1명' and net(Bp)['code'] == codeB and net(Bp)['name'] == '비비' and fb.get('users/user2')['name'] == '비비', net(Bp))
    A.close(); Bp.close()

    # ---- 받은 값이 이상해도 화면이 깨지지 않음 ----
    C = person(b, fb, G); open_invite(C); C.p.fill('#netName', '씨'); C.p.fill('#codeIn', codeB); C.p.click('#codeJoin'); C.p.wait_for_timeout(900)
    fb.docs['users/user2']['room'] = {'mapValue': {'fields': {'lv': {'integerValue': '99'}, 'top': {'stringValue': '<b>x</b>'}, 'n': {'integerValue': '-5'}, 'place': {'mapValue': {'fields': {'f1': {'stringValue': 'nope'}, 'zz': {'stringValue': 'base_heart_cushion'}}}}}}}
    fb.docs['users/user2']['name'] = {'stringValue': '<img src=x onerror=alert(1)>'}
    C.p.reload(); C.p.wait_for_timeout(900); C.p.click('#tab-friends'); C.p.click('.apt-room'); C.p.wait_for_timeout(200)
    f = net(C)['friends'][0]
    C.ok('이상한 값은 걸러서 씀 (단계 · 물건 · 가구 · 이름 길이)', 0 <= f['lv'] <= 7 and f['top'] is None and f['n'] == 0 and f['place'] == {} and len(f['name']) <= 12 and C.p.locator('#p-friends img').count() == 0, f)
    C.close()

    # ---- 테스트 버전 · 일반 링크는 서버를 쓰지 않음 ----
    n0 = len(fb.bodies)
    D = P(b, G, storage=store(settings(**BASE), {'2026-12': MONTH})); fb.attach(D.ctx); D.p.reload(); D.p.wait_for_timeout(300)
    D.p.click('#tab-friends'); D.p.click('#inviteBtn'); D.p.wait_for_timeout(300)
    D.ok('일반 링크(claude.ai)에서는 친구 서버를 쓰지 않음', len(fb.bodies) == n0 and not D.has('#codeIn') and D.ls()['net']['on'] is False)
    D.close()
    b.close()

with sync_playwright() as pw:
    try: run(pw)
    except Exception as e: results.append(('N 진짜 친구', '테스트가 끝까지 돌았음', False, str(e)[:300]))

fails = [r for r in results if not r[2]]
for g, n, o, d in fails: print('   실패:', g, n, '|', d)
print('친구 서버 테스트: %d개 통과, %d개 실패' % (len(results) - len(fails), len(fails)))
sys.exit(1 if fails else 0)
