(() => {
  'use strict';
  /* 빌드 종류 (tools/build.js)
     - 배포판(window.ROOM_RELEASE): 데스크톱 설치 파일. 테스트·예시 기능은 @test ~ @end 표시 구간째 빠지고 주소 옵션도 무시
     - 테스트용 빌드(window.ROOM_TEST) 또는 주소 ?test → 테스트 모드. 저장 공간을 따로 쓰고(room-ledger-test:), 계정 저장소는 쓰지 않으며, 시간을 앞으로 넘길 수 있음 */
  const DEV = !window.ROOM_RELEASE;
  // 판 번호. 테스터별 설치 파일(desktop/scripts/dist-testers.js)은 뒤에 테스터 표시가 붙음: 0.4.0-T01 (사용 기록의 "버전" 칸에도 그대로 → 퍼진 판을 알아볼 수 있음)
  const BUILD = /^[A-Z0-9]{1,6}$/.test(window.ROOM_BUILD || '') ? window.ROOM_BUILD : '';
  const VERSION = (window.ROOM_VERSION || '0.4') + (BUILD ? '-' + BUILD : '');
  /* 테스트판 사용 기한 (2026-12-23 사용자 결정: 2027년 1월까지). 배포판을 만들 때 desktop/release.json 의 expires 가 들어감.
     기한이 지나면 "새 버전을 받아 주세요" 창만 보이고 기록은 그대로 남음 (새 버전을 덮어 설치하면 이어서 씀).
     컴퓨터 날짜를 되돌려도 다시 열리지 않게, 지금까지 본 가장 늦은 날짜를 기억함 */
  const EXPIRES = /^\d{4}-\d{2}-\d{2}$/.test(window.ROOM_EXPIRES || '') ? window.ROOM_EXPIRES : null;
  const params = new URLSearchParams(DEV ? location.search : '');
  const TEST = DEV && (!!window.ROOM_TEST || params.has('test'));
  const DEMO = DEV && params.has('demo'), DESK = !!window.ROOM_DESKTOP || params.has('desktop');
  const APP = window.desktopApp || null; // Electron 껍데기(desktop/preload.js)가 주는 기능. 브라우저에서는 없음
  /*@test*/
  const TEST_CLOCK = 'room-ledger-test:clock';
  if (TEST) {
    const RD = Date; let off = 0; try { off = +localStorage.getItem(TEST_CLOCK) || 0; } catch (e) { }
    const FD = function (...a) { if (!new.target) return new RD(RD.now() + off).toString(); return a.length ? new RD(...a) : new RD(RD.now() + off); };
    FD.prototype = RD.prototype; FD.now = () => RD.now() + off; FD.UTC = RD.UTC; FD.parse = RD.parse;
    FD.__jump = ms => { off += ms; try { localStorage.setItem(TEST_CLOCK, String(off)); } catch (e) { } };
    FD.__reset = () => { off = 0; try { localStorage.removeItem(TEST_CLOCK); } catch (e) { } };
    window.Date = FD;
  }
  /*@end*/
  /* 화면 좌표는 docs/ui/UI_SPEC.md (390×844 기준)를 그대로 씀 */
  const $ = s => document.querySelector(s);
  const el = (tag, props, ...kids) => {
    const e = document.createElement(tag);
    for (const k in (props || {})) {
      const v = props[k];
      if (k === 'inputmode' && APP) continue; // 데스크톱 앱: 숫자 칸 표시를 빼 둠 — 윈도우 한글 입력기가 숫자 칸에 들어가면 영문으로 바뀌어 다음 메모 칸까지 영문으로 남음. 숫자 자판은 휴대폰에서만 필요
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(String(c))); }
    return e;
  };
  const won = n => Math.round(n).toLocaleString('ko-KR') + '원';
  const num = s => { const n = parseInt(String(s).replace(/[^\d]/g, ''), 10); return isFinite(n) ? n : 0; };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const pad = n => String(n).padStart(2, '0');
  const ymOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1);
  let TODAY = new Date().getDate(), NOW_YM = ymOf(new Date());
  const ymIdx = s => { const [y, m] = s.split('-').map(Number); return y * 12 + m - 1; };
  const idxYm = i => Math.floor(i / 12) + '-' + pad(i % 12 + 1);
  const moOf = m => +m.slice(5);
  const label = m => { const [y, mo] = m.split('-'); return y + '년 ' + (+mo) + '월'; };
  /* 받침에 따라 조사 고르기 (2026-12-23 정리: 흩어져 있던 다섯 개를 하나로). ro = '로/으로'처럼 ㄹ 받침은 받침 없는 쪽 */
  const josa = (w, withB, noB, ro) => { const ch = w.charCodeAt(w.length - 1), c = (ch - 0xAC00) % 28; return ch < 0xAC00 || ch > 0xD7A3 || c === 0 || (ro && c === 8) ? noB : withB; };
  const josaYe = w => josa(w, '이에요', '예요'), josaRo = w => josa(w, '으로', '로', true), josaUl = w => josa(w, '을', '를'), josaGa = w => josa(w, '이', '가'), josaEun = w => josa(w, '은', '는');
  const keyShort = k => k.slice(5).replace('-', '/'); // '2026-12-03' → '12/03' (가구 히스토리 날짜)
  const shortToday = () => { const d = new Date(); return (d.getMonth() + 1) + '/' + d.getDate(); }; // 친구 방 '주고받은 것' 날짜
  // Enter 키로 실행 (한글 조합 중에는 무시). 입력 칸 여러 개에 한 번에
  const onEnter = (inputs, fn) => inputs.forEach(x => x && x.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); fn(); } }));
  const E = window.Engine, R = window.PixelRoom, UI = window.UIIcons, C = E.CONFIG, NAME = E.stageName;

  /* ---------- 상태 ---------- */
  const TYPES = { food: '식비', cafe: '카페', shop: '쇼핑', move: '교통', med: '병원비', pet: '반려동물', hobby: '취미', etc: '기타' };
  const GUESS = [
    ['pet', /반려|펫|강아지|고양이|댕댕|냥|사료|간식캔|츄르|동물병원|애견|애묘|산책|배변|모래|미용실.*(강아지|고양이)/],
    ['med', /병원|약|의료|치과|한의원|진료|검진|안과|피부과/],
    ['food', /식|밥|배달|간식|마트|장보기|편의점|과자|외식|급식|점심|저녁|아침|야식/],
    ['cafe', /카페|커피|술|맥주|음료|디저트|빵/],
    ['shop', /쇼핑|옷|택배|신발|화장품|생활용품|다이소/],
    ['move', /교통|택시|주유|버스|지하철|기차|주차|톨게이트|ktx/i],
    ['hobby', /취미|게임|책|영화|공연|운동|헬스|구독|음악/]];
  const guess = n => { for (const [k, re] of GUESS) if (re.test(n)) return k; return 'etc'; };
  // 기록 시트 항목 순서 (UI_SPEC 2번): 식비 · 카페 · 쇼핑 · 교통 · 병원비 · 반려동물 · 취미 · 기타
  const DEFAULT_CATS = () => Object.keys(TYPES).map(k => ({ name: TYPES[k], type: k }));
  const OLD_DEFAULT = '병원비,반려동물 식비,식비,쇼핑';
  const DEFAULT_INC_CATS = () => ['월급', '부수입', '외주', '용돈', '이자·배당', '기타'];
  const blank = () => ({ v: 7, net: { on: false, name: '', code: null, friends: [], logs: {}, pushed: '' }, cats: DEFAULT_CATS(), incCats: DEFAULT_INC_CATS(), fixed: [], fixedInc: [], stocks: [{ id: 'st-default', name: '주식', start: NOW_YM, base: 0, value: null }], savings: [{ id: 'sv-default', name: '저금', start: NOW_YM, base: 0, value: null }], rate: 5, srate: 3, goal: 0, plantSeen: null, start: NOW_YM, hist: {}, letters: [], daily: null, prefs: { notify: true, reduce: false, hour: 8, size: 'big', usage: true } });
  const isYm = k => /^\d{4}-\d{2}$/.test(k);
  const clampLv = lv => Math.max(-1, Math.min(7, lv | 0)); // 방 단계 −1(감옥) ~ 7(우주)
  const HOURS = [6, 7, 8, 9, 10]; // 배달·방 바뀌는 시각으로 고를 수 있는 값
  function normalize(d) {
    const s = blank(); if (!d || typeof d !== 'object') return s;
    if (Array.isArray(d.cats)) {
      const cats = d.cats.map(c => typeof c === 'string' ? { name: c, type: guess(c) } : (c && c.name ? { name: String(c.name), type: TYPES[c.type] ? c.type : (c.type === 'cafe' ? 'cafe' : 'etc') } : null)).filter(Boolean).slice(0, 40);
      // 버전 4까지의 기본 항목 4개를 그대로 쓰던 사람은 새 기본 8개로 바꿈. 직접 고친 목록은 그대로 둠
      s.cats = !(d.v >= 5) && cats.map(c => c.name).join(',') === OLD_DEFAULT ? DEFAULT_CATS() : cats;
    }
    const items = a => (Array.isArray(a) ? a : []).filter(f => f && f.id).map(f => ({ id: String(f.id), name: String(f.name || ''), amt: +f.amt || 0 }));
    const accts = a => (Array.isArray(a) ? a : []).filter(x => x && x.id).map(x => Object.assign({ id: String(x.id), name: String(x.name || ''), start: isYm(x.start) ? x.start : NOW_YM, base: +x.base || 0, value: x.value == null ? null : +x.value || 0, valueAt: x.value == null ? 0 : +x.valueAt || Date.now(), rate: x.rate != null && isFinite(+x.rate) ? Math.max(0, Math.min(30, +x.rate)) : null }, !(d.v >= 6) && +x.monthly > 0 ? { _mo: +x.monthly } : {}));
    s.fixed = items(d.fixed); s.fixedInc = items(d.fixedInc);
    if (Array.isArray(d.incCats)) s.incCats = d.incCats.filter(c => typeof c === 'string' && c).slice(0, 30);
    const oldInc = d.income && typeof d.income === 'object' ? Object.keys(d.income).filter(isYm).sort() : [];
    if (oldInc.length && !s.fixedInc.length && +d.income[oldInc[oldInc.length - 1]] > 0) s.fixedInc.push({ id: 'inc-legacy', name: '월급', amt: +d.income[oldInc[oldInc.length - 1]] });
    s.stocks = accts(d.stocks); s.savings = accts(d.savings);
    // 버전 6까지 통장·종목을 하나도 안 만든 사람에게는 기본 "주식"·"저금"을 넣어 줌 (저금 칸이 비어 보이지 않게)
    if (!(d.v >= 7) && !s.stocks.length && !s.savings.length) { s.stocks = blank().stocks; s.savings = blank().savings; }
    if (isFinite(+d.rate)) s.rate = Math.max(0, Math.min(30, +d.rate));
    if (d.srate != null && isFinite(+d.srate)) s.srate = Math.max(0, Math.min(20, +d.srate));
    s.goal = +d.goal || 0;
    s.aptName = typeof d.aptName === 'string' && d.aptName.trim() ? d.aptName.trim().slice(0, 10) : null; // 우리 아파트 이름 (나에게만 보임)
    // 진짜 친구 (친구 서버): 켰는지 · 친구에게 보일 내 이름 · 내 초대 코드 · 마지막으로 받은 친구 목록(인터넷이 없을 때 보여 줌) · 친구마다 주고받은 것 · 마지막으로 올린 내 방 모습
    { const n = d.net && typeof d.net === 'object' ? d.net : {};
      s.net = { on: !!n.on, name: typeof n.name === 'string' ? n.name.trim().slice(0, 8) : '', code: /^BANG-[A-Z0-9]{4}$/.test(n.code) ? n.code : null,
        friends: Array.isArray(n.friends) ? n.friends.filter(f => f && typeof f.id === 'string' && f.id).slice(0, 30) : [], logs: n.logs && typeof n.logs === 'object' && !Array.isArray(n.logs) ? n.logs : {}, pushed: typeof n.pushed === 'string' ? n.pushed : '' }; }
    s.plantSeen = d.plantSeen == null ? null : Math.max(0, Math.min(11, d.plantSeen | 0));
    if (isYm(d.start)) s.start = d.start; else if (oldInc.length && oldInc[0] < NOW_YM) s.start = oldInc[0];
    const OLD = [1, 1, 2, 3, 4], old = !(d.v >= 3);
    if (d.hist && typeof d.hist === 'object') for (const k in d.hist) if (isYm(k) && d.hist[k]) {
      const h = d.hist[k], lv = h.lv | 0;
      // 버전 4까지의 월별 방은 옛 규칙(저축률 0·8·20·30·50%)으로 저장됨 → 그대로 둠 (rule 'old')
      s.hist[k] = { lv: old ? OLD[Math.max(0, Math.min(4, lv))] : clampLv(lv), rate: isFinite(h.rate) && h.rate !== null ? +h.rate : null, top: TYPES[h.top] ? h.top : null, n: h.n | 0, spent: +h.spent || 0, rule: h.rule === 'avg' ? 'avg' : 'old', empty: !!h.empty };
    }
    if (Array.isArray(d.letters)) s.letters = d.letters.filter(l => l && l.id && ['report', 'news', 'gift', 'sticker'].includes(l.kind) && isFinite(l.at)).map(l => ({ id: String(l.id), kind: l.kind, key: String(l.key || ''), title: String(l.title || ''), at: +l.at, read: !!l.read, posted: !!l.posted, data: l.data && typeof l.data === 'object' ? l.data : {} })).slice(-200);
    if (d.daily && typeof d.daily === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(d.daily.key)) {
      const y = d.daily; s.daily = { key: y.key, ym: isYm(y.ym) ? y.ym : y.key.slice(0, 7), d: Math.max(1, Math.min(31, y.d | 0 || 1)), cut: +y.cut || 0, lv: clampLv(y.lv), prev: y.prev == null ? null : clampLv(y.prev), since: /^\d{4}-\d{2}-\d{2}$/.test(y.since) ? y.since : y.key, newMonth: !!y.newMonth, noInc: !!y.noInc,
        jail: y.jail != null ? !!y.jail : clampLv(y.lv) === -1 }; // 감옥에 있는지 (2026-12-23: 저장할 때 빠져서 앱을 다시 열면 감옥 방이 풀려 보이던 오류)
    }
    if (d.test && typeof d.test === 'object') s.test = { friends: Array.isArray(d.test.friends) ? d.test.friends.slice(0, 20) : [], shared: d.test.shared ? String(d.test.shared) : null, layout: d.test.layout && typeof d.test.layout === 'object' ? d.test.layout : null, deliver: d.test.deliver && isFinite(d.test.deliver.h) ? { h: d.test.deliver.h | 0, m: d.test.deliver.m | 0 } : undefined };
    if (d.furn && typeof d.furn === 'object') s.furn = d.furn; // 가구 보상 기록 (아래 normFurn 에서 다듬음)
    if (d.prefs && typeof d.prefs === 'object') {
      s.prefs.curtain = !!d.prefs.curtain;
      s.prefs.notify = d.prefs.notify !== false; s.prefs.reduce = !!d.prefs.reduce; s.prefs.usage = d.prefs.usage !== false;
      if (HOURS.includes(+d.prefs.hour)) s.prefs.hour = +d.prefs.hour;
      if (d.prefs.size === 'small') s.prefs.size = 'small';
    }
    return s;
  }
  const normMonth = d => ({
    tx: (d && Array.isArray(d.tx) ? d.tx : []).filter(t => t && t.id).map(t => ({ id: String(t.id), d: Math.max(1, Math.min(31, +t.d || 1)), cat: String(t.cat || ''), type: TYPES[t.type] ? t.type : guess(String(t.cat || '')), amt: +t.amt || 0, memo: String(t.memo || ''), at: +t.at || 0 })),
    inc: (d && Array.isArray(d.inc) ? d.inc : []).filter(t => t && t.id).map(t => ({ id: String(t.id), d: Math.max(1, Math.min(31, +t.d || 1)), cat: String(t.cat || ''), amt: +t.amt || 0, memo: String(t.memo || ''), at: +t.at || 0 })),
    // 저금·투자로 옮긴 돈 (사용자가 직접 기록). acct = 주식·저금 통장 id, out = 꺼낸 돈 (2026-12-06: 모은 돈에서 뺌)
    sav: (d && Array.isArray(d.sav) ? d.sav : []).filter(t => t && t.id && t.acct).map(t => Object.assign({ id: String(t.id), d: Math.max(1, Math.min(31, +t.d || 1)), acct: String(t.acct), cat: String(t.cat || ''), amt: +t.amt || 0, memo: String(t.memo || ''), at: +t.at || 0 }, t.out ? { out: true } : {})) });
  const strip = a => a.map(t => { const o = Object.assign({}, t); delete o.fresh; return o; });
  const monthBody = m => ({ tx: strip(M[m].tx), inc: strip(M[m].inc || []), sav: strip(M[m].sav || []) });

  const LS = TEST ? 'room-ledger-test:' : 'room-ledger:';
  const MKEY = TEST ? /^room-ledger-test:m-(\d{4}-\d{2})$/ : /^room-ledger:m-(\d{4}-\d{2})$/;
  const lsGet = k => { try { const r = localStorage.getItem(LS + k); return r ? JSON.parse(r) : null; } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch (e) { } };
  // 사용 기한: 오늘(또는 지금까지 본 가장 늦은 날)이 기한을 넘었는지. 남은 날 수도 돌려줌
  function expiry() {
    if (!EXPIRES) return null;
    const n = new Date(), today = n.getFullYear() + '-' + pad(n.getMonth() + 1) + '-' + pad(n.getDate()), seen = lsGet('seenDay');
    const latest = typeof seen === 'string' && seen > today ? seen : today;
    if (latest !== seen) lsSet('seenDay', latest);
    const [y, m, d] = EXPIRES.split('-').map(Number), [y2, m2, d2] = latest.split('-').map(Number);
    return { over: latest > EXPIRES, left: Math.round((new Date(y, m - 1, d) - new Date(y2, m2 - 1, d2)) / 864e5), today };
  }

  // 테스트 모드를 처음 열면 몇 달 쓴 것 같은 예시 데이터로 시작
  let seedS = null, seedM = null;
  /*@test*/
  if (TEST && !lsGet('settings') && !lsGet('noseed')) { // '모두 지우고 처음부터'를 누른 뒤(noseed)에는 예시 데이터를 넣지 않음 = 정말 빈 상태
    const now = ymIdx(NOW_YM), ago = n => idxYm(now - n), at = () => 1;
    const hist = {}; [[5, 1, 0.03, 'food', 3], [4, 2, 0.06, 'shop', 2], [3, 3, 0.1, 'cafe', 1], [2, 0, -0.05, 'shop', 3], [1, 3, 0.11, 'pet', 1]].forEach(([n, lv, r, top, k]) => { hist[ago(n)] = { lv, rate: r, top, n: k, spent: 0, rule: 'avg' }; });
    seedS = { v: 7, start: ago(5), fixedInc: [{ id: 'ti1', name: '월급', amt: 3000000 }],
      fixed: [{ id: 'tf1', name: '월세', amt: 700000 }, { id: 'tf2', name: '통신비', amt: 100000 }, { id: 'tf3', name: '보험', amt: 200000 }],
      stocks: [{ id: 'st-default', name: '주식', start: ago(5), base: 18000000, value: null }], savings: [{ id: 'sv-default', name: '저금', start: ago(5), base: 6000000, value: null }],
      goal: 300000000, hist, letters: [], test: { friends: [], shared: null } };
    seedM = { tx: [{ id: 'tt1', d: 1, cat: '식비', type: 'food', amt: 42000, memo: '장보기', at: at() }, { id: 'tt2', d: 1, cat: '카페', type: 'cafe', amt: 5500, memo: '', at: at() }],
      inc: [], sav: [{ id: 'ts1', d: 1, acct: 'sv-default', cat: '저금', amt: 200000, memo: '', at: at() }, { id: 'ts2', d: 1, acct: 'st-default', cat: '주식', amt: 100000, memo: '', at: at() }] };
    lsSet('settings', seedS); lsSet('m-' + NOW_YM, seedM);
  }
  /*@end*/
  // 브라우저 저장소가 막힌 곳에서도 테스트 예시 데이터는 보이게
  const stored = lsGet('settings') || seedS;
  let S = normalize(stored);
  if (!stored) {
    try { for (let i = 0; i < localStorage.length; i++) { const m = (localStorage.key(i) || '').match(MKEY); if (m && m[1] < S.start) S.start = m[1]; } } catch (e) { }
    lsSet('settings', S);
  } else if (!(stored.v >= 7)) lsSet('settings', S);
  const M = {};
  if (seedM && !lsGet('m-' + NOW_YM)) M[NOW_YM] = normMonth(seedM);
  /* 버전 5까지: 주식·저금의 "매달" 금액이 자동으로 저축으로 잡혔음 → 버전 6부터 직접 기록.
     지난달까지 넣은 돈은 처음 금액(base)에 합치고, 이번 달 몫은 1일 저금 기록으로 옮겨서 방이 갑자기 바뀌지 않게 함 */
  function migrateV6() {
    let any = false;
    S.stocks.concat(S.savings).forEach(st => {
      if (!st._mo) return;
      // 이미 마감한 달(월별 방 저장됨)은 처음 금액으로, 아직 마감 안 한 달(이번 달 포함)은 그달 1일 저금 기록으로
      for (let i = ymIdx(st.start); i <= ymIdx(NOW_YM); i++) {
        const m = idxYm(i), mo = loadLocal(m);
        if (S.hist[m] && m !== NOW_YM) { st.base += st._mo; continue; }
        if (!mo.sav.some(t => t.acct === st.id)) { mo.sav.push({ id: uid(), d: 1, acct: st.id, cat: st.name, amt: st._mo, memo: '예전 매달 자동 금액', at: 0 }); save('m-' + m); }
      }
      delete st._mo; any = true;
    });
    if (any) save('settings');
  }
  function loadAllLocal() { try { for (let i = 0; i < localStorage.length; i++) { const m = (localStorage.key(i) || '').match(MKEY); if (m) loadLocal(m[1]); } } catch (e) { } }
  /* ===== 사용 기록 (⑱, docs/기획_사용자테스트_지표.md) =====
     횟수와 시간만 모아 하루 한 번 구글 시트(Apps Script 웹 앱)로 보냄. 금액·메모·통장 이름·항목 이름은 어디에도 넣지 않음.
     받는 주소(USAGE_URL)가 비어 있으면 모으기만 하고 보내지 않음. 테스트 버전(index-test)과 ?demo 도 보내지 않음.
     받는 쪽 코드와 시트 준비는 docs/지표_받는코드.md */
  // 받는 주소 (2026-12-12 사용자가 만든 Apps Script 웹 앱). 자동 테스트(브라우저를 프로그램이 조종할 때)에서는 비워서 시트에 가짜 줄이 들어가지 않게 함
  const USAGE_URL = window.ROOM_USAGE_URL != null ? window.ROOM_USAGE_URL : (navigator.webdriver ? '' : 'https://script.google.com/macros/s/AKfycbyzkQUMomWu1t5omr-0msKhSnbrKMzKt0MYR8kGi4An5hE5eGUfMzKRiK1RxGlWA4TXFA/exec');
  const U = (() => {
    const KEEP = 60; // 못 보낸 날은 60일치까지만 들고 있음
    const TABS = ['home', 'assets', 'record', 'mail', 'friends', 'settings'], FDEEDS = ['visit', 'sticker', 'gift', 'mission'];
    const blankDay = () => ({ opens: 0, sec: 0, tx: 0, inc: 0, sav: 0, out: 0, lv: null, jailIn: 0, jailOut: 0, tabs: {}, mail: 0, card: 0, backup: 0, err: 0, errMsg: [], fr: d ? d.fr | 0 : 0, f_visit: 0, f_sticker: 0, f_gift: 0, f_mission: 0 }); // fr = 친구 수(숫자만), f_ = 친구 기능을 쓴 횟수
    const keyOf = n => n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0');
    const today = () => keyOf(new Date());
    let d = lsGet('usage');
    if (!d || typeof d !== 'object' || !d.id) d = { id: 'T' + Math.random().toString(36).slice(2, 8).toUpperCase(), since: today(), days: {}, sent: null, told: false };
    if (!d.days || typeof d.days !== 'object') d.days = {};
    let openAt = 0, lastTry = 0, busy = false;
    const store = () => lsSet('usage', d);
    const day = () => { const k = today(); if (!d.days[k]) { d.days[k] = blankDay(); const ks = Object.keys(d.days).sort(); while (ks.length > KEEP) delete d.days[ks.shift()]; } return d.days[k]; };
    const beat = () => { if (!openAt) return; const now = Date.now(), s = Math.round((now - openAt) / 1000); if (s > 0 && s < 86400) { day().sec += s; store(); } openAt = now; };
    const rowOf = (k, x) => { const r = { date: k, id: d.id, since: d.since, ver: VERSION, kind: APP ? 'desktop' : 'web', opens: x.opens | 0, sec: x.sec | 0, tx: x.tx | 0, inc: x.inc | 0, sav: x.sav | 0, out: x.out | 0, lv: x.lv == null ? '' : x.lv, jailIn: x.jailIn | 0, jailOut: x.jailOut | 0 };
      TABS.forEach(t => { r['tab_' + t] = (x.tabs && x.tabs[t]) | 0; }); r.mail = x.mail | 0; r.card = x.card | 0; r.backup = x.backup | 0; r.err = x.err | 0; r.errMsg = (x.errMsg || []).join(' | ');
      r.fr = x.fr | 0; FDEEDS.forEach(k => { r['f_' + k] = x['f_' + k] | 0; }); return r; };
    const pending = () => { const t = today(); return Object.keys(d.days).filter(k => k < t && (!d.sent || k > d.sent)).sort(); };
    const can = () => !!USAGE_URL && !TEST && !DEMO;
    return {
      get id() { return d.id; }, get since() { return d.since; }, get sent() { return d.sent; }, can,
      today: () => rowOf(today(), d.days[today()] || blankDay()), pending,
      hit(name, n) { const x = day(); x[name] = (x[name] | 0) + (n || 1); store(); },
      tab(k) { const x = day(); x.tabs[k] = (x.tabs[k] | 0) + 1; store(); },
      // 친구 기능: 지금 친구 수(이름은 넣지 않음)와 구경 · 스티커 · 선물 · 미션 성공 횟수
      friends(n) { n = Math.max(0, n | 0); const x = day(); if (d.fr === n && x.fr === n) return; d.fr = x.fr = n; store(); },
      deed(k) { if (FDEEDS.includes(k)) this.hit('f_' + k); },
      room(lv, wasJail, jail) { const x = day(); let ch = x.lv !== lv; x.lv = lv; if (jail && wasJail === false) { x.jailIn++; ch = true; } if (!jail && wasJail) { x.jailOut++; ch = true; } if (ch) store(); },
      open() { if (openAt) return; openAt = Date.now(); day().opens++; store(); },
      close() { beat(); openAt = 0; },
      beat,
      error(msg) { try { const x = day(); x.err++; const m = String(msg || '').replace(/\d{4,}/g, '#').replace(/\s+/g, ' ').slice(0, 120); if (m && x.errMsg.length < 5 && !x.errMsg.includes(m)) x.errMsg.push(m); store(); } catch (e) { } },
      // 처음 켤 때 한 번 알림 (보낼 수 있는 판에서만)
      tell() { if (!can() || d.told) return false; d.told = true; store(); return true; },
      // 아침 배달 시간 뒤에 전날까지의 줄을 한꺼번에 보냄. 끊겨 있으면 그대로 두었다가 다음에 다시 (한 시간에 한 번까지만 시도)
      async send() {
        if (!can() || busy || S.prefs.usage === false || navigator.onLine === false) return false;
        if (new Date().getHours() < (S.prefs.hour || 8)) return false; // 아침 배달 시간 뒤에
        const ks = pending(); if (!ks.length || Date.now() - lastTry < 3600e3) return false;
        busy = true; lastTry = Date.now();
        try {
          // Apps Script 웹 앱은 다른 주소로 넘겨서(redirect) 답하므로 no-cors + text/plain 으로 보냄 (답은 읽지 못함)
          await fetch(USAGE_URL, { method: 'POST', mode: 'no-cors', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ v: 1, rows: ks.map(k => rowOf(k, d.days[k])) }) });
          d.sent = ks[ks.length - 1]; ks.forEach(k => { delete d.days[k]; }); store(); busy = false; return true;
        } catch (e) { busy = false; return false; }
      },
    };
  })();
  window.addEventListener('error', e => U.error(e && e.message));
  window.addEventListener('unhandledrejection', e => U.error('promise: ' + (e && e.reason && (e.reason.message || e.reason))));
  const sysStill = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let still = sysStill || S.prefs.reduce;
  C.updateHour = S.prefs.hour; // 배달 시간 = 방이 바뀌는 시각

  /* ---------- 저장 (Claude 안에서는 계정 저장소, 밖에서는 이 기기) ---------- */
  let base = null, dirty = new Set(), timer = null, writing = false;
  let frozen = false; // 가져오기·지우기 직후 다시 불러올 때까지 저장 막음 (예전 값이 덮어쓰지 않게)
  function save(key) {
    if (frozen) return;
    if (key === 'settings') lsSet('settings', S); else lsSet(key, monthBody(key.slice(2)));
    if (!base) return;
    dirty.add(key); clearTimeout(timer); timer = setTimeout(flush, 700);
  }
  async function flush() {
    if (writing || !base) return;
    writing = true;
    try { while (dirty.size) { const key = dirty.values().next().value; dirty.delete(key); await base.doc(key).set(JSON.parse(JSON.stringify(key === 'settings' ? S : monthBody(key.slice(2))))); } } catch (e) { }
    writing = false;
    if (dirty.size && base) { clearTimeout(timer); timer = setTimeout(flush, 700); }
  }
  const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  function loadLocal(m) { if (!M[m]) M[m] = normMonth(lsGet('m-' + m)); return M[m]; }
  async function loadMonth(m) {
    loadLocal(m);
    if (!base || M[m].synced) return;
    try {
      const snap = await timeout(base.doc('m-' + m).get(), 10000), have = M[m];
      if (snap.exists) {
        const cloud = normMonth(snap.data()), merge = k => { const ids = new Set(cloud[k].map(t => t.id)), extra = (have[k] || []).filter(t => !ids.has(t.id) && t.fresh); return [cloud[k].concat(extra), extra.length]; };
        const [tx, a] = merge('tx'), [inc, b2] = merge('inc'), [sav, b3] = merge('sav');
        M[m] = { tx, inc, sav, synced: true }; lsSet('m-' + m, monthBody(m)); if (a || b2 || b3) save('m-' + m);
      } else { M[m].synced = true; if (have.tx.length || have.inc.length || have.sav.length) save('m-' + m); }
    } catch (e) { }
  }
  async function initCloud() {
    if (TEST) return;
    try {
      if (!window.claude || !window.claude.use) return;
      const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
      if (!db || !user) return;
      const id = await user.id(); if (!id) return;
      const col = db.collection('data/users/' + id), snap = await timeout(col.doc('settings').get(), 10000);
      base = col;
      if (snap.exists) { const d = snap.data(); S = normalize(d); S.furn = loadFurn(S.furn); still = sysStill || S.prefs.reduce; C.updateHour = S.prefs.hour; lsSet('settings', S); if (!(d && d.v >= 7)) save('settings'); migrateV6(); }
      else save('settings');
      await loadMonth(NOW_YM);
    } catch (e) { }
  }

  /* ---------- 계산 (규칙은 engine.js) ---------- */
  const sum = (a, f) => a.reduce((x, y) => x + f(y), 0);
  const fixedIncome = () => sum(S.fixedInc, f => f.amt);
  const fixedSum = () => sum(S.fixed, f => f.amt);
  // 지금까지 넣은 돈 = 처음에 적은 금액 + 저금 기록 합계 (불러온 모든 달)
  const net = t => t.out ? -t.amt : t.amt; // 꺼낸 돈은 마이너스
  const deposits = id => { let n = 0; for (const m in M) (M[m].sav || []).forEach(t => { if (t.acct === id) n += net(t); }); return n; };
  const invested = st => st.base + deposits(st.id);
  // 10·20년 예상에 쓸 "한 달에 넣는 돈" = 최근 3달(이번 달 포함) 평균
  const avgMonthly = st => { const now = ymIdx(NOW_YM), from = Math.max(ymIdx(S.start), now - 2); let n = 0; for (let i = from; i <= now; i++) n += sum(loadLocal(idxYm(i)).sav.filter(t => t.acct === st.id), net); return n / (now - from + 1); };
  /* 지금 금액: 평가금·잔액을 직접 적었으면 그 값 + 적은 뒤에 넣고 꺼낸 돈. 안 적었으면 넣은 돈 합계.
     (12-06: 꺼낸 돈이 잔액·화분에도 바로 반영되게. valueAt = 평가금을 적은 시각) */
  const sinceValue = st => { let n = 0; for (const m in M) (M[m].sav || []).forEach(t => { if (t.acct === st.id && (t.at || 0) > (st.valueAt || 0)) n += net(t); }); return n; };
  const valueOf = st => Math.max(0, st.value == null ? invested(st) : st.value + sinceValue(st));
  // 이번 달 모은 돈 = 저금 기록(넣은 돈) − 꺼낸 돈. 사용자가 기록 시트 "저금"에 직접 적은 것만 셈 (2026-12-04 · 12-06 결정)
  const savedOf = (m, ok) => sum(loadLocal(m).sav.filter(ok || (() => true)), net);
  /* 그달 평가. upTo = { d, cut } 이면 그날까지·그 시각까지 적은 기록만 셈 (아침 8시 갱신) */
  function evalMonth(m, upTo, jail) {
    const mo = loadLocal(m), ok = t => !upTo || (t.d <= upTo.d && (!t.at || t.at <= upTo.cut));
    const tx = mo.tx.filter(ok), inc = (mo.inc || []).filter(ok);
    const income = fixedIncome() + sum(inc, t => t.amt), fixed = fixedSum(), saved = savedOf(m, ok), spent = sum(tx, t => t.amt);
    const ev = E.evaluate({ income, fixed, spent, saved }), tp = E.topOf(tx, income - fixed - saved), sp = E.special(ev, pastOf(m), !!jail);
    return Object.assign(ev, { m, top: tp.top, n: tp.n, topAmt: tp.amt, lv: sp.lv, base: sp.base, J: sp.J, K: sp.K });
  }
  /* 특별 단계용: 지난달부터 거꾸로 그달 월별 방 단계. 기록이 없는 달·예전 기준 달·월별 방이 없는 달은 null (연속이 끊김) */
  function pastOf(m) {
    const out = [];
    for (let i = ymIdx(m) - 1, k = 0; k < C.spaceMonths && i >= ymIdx(S.start); i--, k++) { const h = S.hist[idxYm(i)]; out.push(h && h.rule === 'avg' && !h.empty ? h.lv : null); if (out[k] == null) break; }
    return out;
  }
  const isEmpty = mo => !mo.tx.length && !(mo.inc || []).length && !(mo.sav || []).length;
  const dateKeyOf = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);
  const dayNum = k => { const [y, m, d] = k.split('-').map(Number); return Math.round(new Date(y, m - 1, d).getTime() / 864e5); };
  /* 감옥 방 (docs/규칙_방단계.md "적자·감옥 판정", 2026-12-10·11): 달이 적자로 끝나면 다음 달 1일 배달 시간부터 감옥 방.
     이번 달 수입이 이번 달 나간 돈보다 많아진 다음 배달 시간에 나옴. 나온 뒤에는 그달 안에 다시 들어가지 않음 (S.daily.jail 에 기억) */
  function endedDeficit(m) {
    if (ymIdx(m) < ymIdx(S.start)) return false;
    const h = S.hist[m];
    if (h) return h.rule === 'avg' && !h.empty && h.lv <= 0;
    return evalMonth(m, null).deficit; // 아직 마감 전(앱을 막 켠 직후)이면 그달 기록으로 바로 봄
  }
  /* 매일 아침 8시 스냅샷. 8시에 꺼져 있었으면 그 뒤 처음 켤 때 반영 */
  let bubbleFor = null;
  function daily() {
    const now = new Date(), a = E.asOf(now), key = dateKeyOf(a.y, a.m, a.d), ym = a.y + '-' + pad(a.m);
    const at8 = new Date(a.y, a.m - 1, a.d, C.updateHour, C.updateMinute, 0).getTime();
    const prev = S.daily;
    if (!prev || prev.key !== key) {
      const cut = prev ? at8 : now.getTime(); // 처음 켠 날은 지금까지 적은 것 모두
      const base = evalMonth(ym, { d: a.d, cut });
      // 새 달 첫 갱신: 지난달이 적자로 끝났으면 감옥 방 (1일 아침은 조건과 상관없이 감옥). 같은 달: 감옥에 있었고 아직 수입이 나간 돈보다 많지 않으면 그대로
      const newM = !prev || prev.ym !== ym, wasJail = prev && (prev.jail != null ? prev.jail : prev.lv === -1);
      const jail = newM ? endedDeficit(idxYm(ymIdx(ym) - 1)) && (a.d === 1 || !E.canLeaveJail(base)) : !!wasJail && !E.canLeaveJail(base);
      const lv = jail ? -1 : base.lv;
      const changed = !prev || prev.lv !== lv;
      S.daily = { key, ym, d: a.d, cut, lv, jail, prev: prev ? prev.lv : null, since: changed ? key : prev.since, newMonth: !!prev && prev.ym !== ym, noInc: base.noIncome };
      U.room(lv, prev ? !!wasJail : null, jail);
      save('settings'); bubbleFor = key; return true;
    }
    // 수입이 없던 날 첫 수입을 적으면 바로 바뀌던 예외는 없앰 (2026-12-10 결정): 방은 언제나 다음 배달 시간에만 바뀜
    return false;
  }
  const snapEval = () => evalMonth(S.daily.ym, { d: S.daily.d, cut: S.daily.cut }, S.daily.jail);
  const streakOf = () => dayNum(S.daily.key) - dayNum(S.daily.since) + 1;
  const streakTxt = () => E.streakText(S.daily.since, S.daily.key);

  // 지난달들을 마감해서 월별 방으로 저장하고 성적표 편지를 만듦
  async function finalize() {
    const to = ymIdx(NOW_YM) - 1; let changed = false;
    for (let i = Math.max(ymIdx(S.start), to - 23); i <= to; i++) {
      const m = idxYm(i); if (S.hist[m]) continue;
      await loadMonth(m);
      const ev = evalMonth(m, null);
      S.hist[m] = Object.assign({ lv: ev.lv, rate: ev.R, top: ev.top, n: ev.n, spent: ev.spent, rule: 'avg' }, isEmpty(M[m]) ? { empty: true } : {}); changed = true;
      if ((ev.income > 0 || M[m].tx.length) && !S.letters.some(l => l.kind === 'report' && l.key === m)) {
        const [y, mo] = m.split('-').map(Number);
        S.letters.push({ id: uid(), kind: 'report', key: m, title: mo + '월 방 성적표', at: new Date(y, mo, 1, C.updateHour, 0, 0).getTime(), read: false, posted: false,
          data: { ym: m, rate: ev.R, lv: ev.lv, J: ev.J, K: ev.K, income: ev.income, fixed: ev.fixed, spent: ev.spent, saved: ev.saved, top: ev.top, topAmt: ev.topAmt, rule: 'avg' } });
      }
    }
    if (changed) save('settings');
  }
  function future(years) {
    const n = years * 12, grow = (st, pct) => { // 통장마다 예상 연 수익률·이율 (안 적은 통장은 공통 값)
      const V0 = valueOf(st), Mo = avgMonthly(st), r = pct / 100, rm = Math.pow(1 + r, 1 / 12) - 1;
      return V0 * Math.pow(1 + r, years) + (rm > 0 ? Mo * (Math.pow(1 + rm, n) - 1) / rm : Mo * n);
    };
    return sum(S.stocks, s => grow(s, s.rate != null ? s.rate : S.rate)) + sum(S.savings, s => grow(s, s.rate != null ? s.rate : S.srate));
  }
  const used = st => st.base > 0 || Object.keys(M).some(m => (M[m].sav || []).some(t => t.acct === st.id));
  const savedTotal = () => sum(S.stocks.concat(S.savings), valueOf);
  const plantStage = () => S.goal > 0 ? E.plantOf(savedTotal() / S.goal) : 1;
  /*@test*/
  const DEMO_MONTHS = [[0, 'food', 3], [1, null, 0], [2, 'cafe', 1], [3, 'pet', 1], [4, 'hobby', 1]];
  /*@end*/
  function months() {
    const out = [], now = ymIdx(NOW_YM);
    if (DEMO) DEMO_MONTHS.forEach((d, i) => out.push({ m: idxYm(now - DEMO_MONTHS.length + i), lv: d[0], top: d[1], n: d[2] }));
    // 지금 방 = 아침 8시 스냅샷의 달 (1일 8시 전에는 아직 지난달 방)
    const curM = S.daily ? S.daily.ym : NOW_YM, ci = ymIdx(curM);
    if (!DEMO) for (let i = Math.max(ymIdx(S.start), now - 23); i < ci; i++) { const m = idxYm(i), h = S.hist[m]; if (h) out.push({ m, lv: h.lv, top: h.top, n: h.n, rate: h.rate }); }
    const c = snapEval(); out.push({ m: curM, lv: c.lv, top: c.top, n: c.n, cur: true });
    return out;
  }
  const roomOpts = x => ({ lv: x.lv, top: x.top, n: x.lv >= 4 ? Math.min(1, x.n) : x.n, plant: plantStage() });
  // 큰 금액: 5억 원, 1억 2,400만, 52만
  const manTxt = n => { n = Math.round(n / 1e4); const ok = Math.floor(n / 1e4), r = n % 1e4; return (ok ? ok + '억' + (r ? ' ' : '') : '') + (r || !ok ? r.toLocaleString('ko-KR') + '만' : ''); };

  /* ---------- 편지 · 우체통 · 집배원 ---------- */
  const DAY = 864e5;
  const at8 = d => new Date(d.getFullYear(), d.getMonth(), d.getDate(), C.updateHour, C.updateMinute, 0).getTime();
  const hourTxt = () => C.updateHour + '시' + (C.updateMinute ? ' ' + C.updateMinute + '분' : '');
  /*@test*/
  const DEMO_LETTERS = () => {
    const t = new Date(), d = n => { const x = new Date(t); x.setDate(t.getDate() - n); return at8(x); }, prevYm = idxYm(ymIdx(NOW_YM) - 1);
    const art = n => Array.from({ length: n }, (_, i) => ({ title: '(예시) 경제 기사 ' + (i + 1), summary: '경제지 RSS를 연결하면 여기에 제목과 한 줄 요약이 와요.', url: '' }));
    return [
      { id: 'd1', kind: 'news', key: 'demo', title: '오늘의 경제 뉴스', at: d(0), read: false, posted: true, data: { items: art(5) } },
      { id: 'd2', kind: 'gift', key: 'demo', title: '수민님의 선물 소포', at: d(0) - 1, read: false, posted: true, data: { item: '노란 안락의자' } },
      { id: 'd3', kind: 'sticker', key: 'demo', title: '하은님의 스티커 편지', at: d(1) + 1, read: true, posted: true, data: {} },
      { id: 'd4', kind: 'report', key: prevYm, title: moOf(prevYm) + '월 방 성적표', at: new Date(+prevYm.slice(0, 4), moOf(prevYm), 1, 8).getTime() + 2, read: true, posted: true,
        data: { ym: prevYm, rate: 0.27, lv: 3, income: 3000000, fixed: 1200000, spent: 990000, saved: 810000, top: 'food', topAmt: 420000, rule: 'avg' } },
      { id: 'd5', kind: 'news', key: 'demo2', title: '오늘의 경제 뉴스', at: d(1), read: true, posted: true, data: { items: art(5) } }];
  };
  let demoLetters = DEMO ? DEMO_LETTERS() : [];
  /*@end*/
  const letters = () => DEMO ? demoLetters : S.letters; // 배포판에서는 DEMO 가 늘 false
  const delivered = () => letters().filter(l => l.posted && l.at <= Date.now()).sort((a, b) => b.at - a.at);
  const unread = () => delivered().filter(l => !l.read).length;
  const mailState = () => { const n = unread(); return n >= 3 ? 2 : n >= 1 ? 1 : 0; };
  let newsBusy = false;
  async function checkNews() {
    const now = new Date(), key = dateKeyOf(now.getFullYear(), now.getMonth() + 1, now.getDate());
    S.letters = S.letters.filter(l => l.kind !== 'news' || l.at > now.getTime() - 7 * DAY);
    if (newsBusy || typeof window.ROOM_NEWS !== 'function' || now.getTime() < at8(now) || S.letters.some(l => l.kind === 'news' && l.key === key)) return;
    newsBusy = true;
    try {
      const items = (await window.ROOM_NEWS() || []).filter(a => a && a.title).slice(0, 5).map(a => ({ title: String(a.title), summary: String(a.summary || ''), url: /^https?:\/\//.test(a.url || '') ? String(a.url) : '' }));
      if (items.length) { S.letters.push({ id: uid(), kind: 'news', key, title: '오늘의 경제 뉴스', at: at8(now), read: false, posted: false, data: { items } }); save('settings'); autoRender(); }
    } catch (e) { }
    newsBusy = false;
  }
  let post = null;
  function checkPost() {
    if (post || DEMO) return;
    const pending = S.letters.filter(l => !l.posted && l.at <= Date.now());
    if (!pending.length) return;
    if (still) { pending.forEach(l => { l.posted = true; }); save('settings'); autoRender(); return; }
    post = { t0: performance.now() / 1000, pending, done: false };
  }
  const POST_T = { in: 2, deliver: 1, wave: 1.5, out: 2 };
  function postFrame(t) {
    if (!post) return null;
    let e = t - post.t0;
    if (!post.done && e >= POST_T.in + POST_T.deliver * 0.6) { post.done = true; post.pending.forEach(l => { l.posted = true; }); save('settings'); setTimeout(autoRender, 0); }
    for (const ph of ['in', 'deliver', 'wave', 'out']) { if (e < POST_T[ph]) return { phase: ph, k: e / POST_T[ph] }; e -= POST_T[ph]; }
    post = null; return null;
  }

  /* ---------- 리소스: assets 폴더에 정해진 이름의 PNG가 있으면 그 그림을 씀 ---------- */
  const FRAMES = { mailbox_1: 2, mailbox_2: 2, mailbox_alert: 2, postman_walk_in: 4, postman_deliver: 4, postman_wave: 2, postman_walk_out: 4, obj_fly: 2, obj_dog: 2, obj_dog_gold: 2,
    obj_dog_jail: 2, obj_dog_diamond: 2, obj_dog_space: 2, obj_ufo: 2, fx_room_6: 16, fx_room_7: 24, fx_jail_out: 24 };
  const framesOf = k => FRAMES[k] || (/^char_.*_(idle|walk|happy|sad)_/.test(k) ? 4 : /^char_.*_(sit|sleep)_/.test(k) ? 2 : 1);
  async function loadAssets() {
    // 배포판: assets/ 그림을 파일로 두지 않고 코드 안에 넣음 (2026-12-23 사용자 결정 — 설치 폴더에서 그림을 쉽게 꺼내 쓰지 못하게)
    if (window.ROOM_ASSETS && typeof window.ROOM_ASSETS === 'object') {
      const pk = window.ROOM_ASSETS, map = await decodeAll(Object.keys(pk).map(k => [k, pk[k]]));
      if (Object.keys(map).length) { ASSET_MAP = map; R.setAssets(map); autoRender(); }
      return;
    }
    if (!/^(https?|app):$/.test(location.protocol) || location.hostname.endsWith('claude.ai')) return;
    let base2 = null, list = null;
    for (const b of ['assets/', '../assets/']) {
      try { const r = await fetch(b + 'manifest.json', { cache: 'no-store' }); if (r.ok) { list = await r.json(); base2 = b; break; } } catch (e) { }
    }
    if (!Array.isArray(list) || !list.length) return;
    const map = await decodeAll(list.filter(f => /\.png$/i.test(f)).map(f => [f.split('/').pop().replace(/\.png$/i, ''), base2 + f]));
    if (Object.keys(map).length) { ASSET_MAP = map; R.setAssets(map); autoRender(); }
  }
  // PNG → { w, h, frames, fw, data(RGBA) }. 가로 한 줄 스프라이트시트는 이름으로 프레임 수를 앎
  function decodeAll(pairs) {
    const map = {};
    return Promise.all(pairs.map(([key, url]) => new Promise(res => {
      const im = new Image();
      im.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
          const x = c.getContext('2d'); x.drawImage(im, 0, 0);
          const fr = framesOf(key);
          map[key] = { w: im.width, h: im.height, frames: fr, fw: Math.floor(im.width / fr), data: x.getImageData(0, 0, im.width, im.height).data };
        } catch (e) { }
        res();
      };
      im.onerror = () => res(); im.src = url;
    }))).then(() => map);
  }
  // 앱에 들어 있는 특별 단계 방 그림 (src/art → 빌드할 때 window.ROOM_ART 로 들어감)
  let ART_MAP = {}, ASSET_MAP = {}; // 우리 아파트 조각(apt_*)은 app.js 에서 직접 그려서 따로 들고 있음
  async function loadArt() {
    const art = window.ROOM_ART; if (!art) return;
    const map = await decodeAll(Object.keys(art).map(k => [k, art[k]]));
    ART_MAP = map; R.setArt(map); paint(still ? 0 : performance.now() / 1000); autoRender();
  }

  /* ---------- 그리기 도구 ---------- */
  const dpr = () => window.devicePixelRatio || 1;
  // 절대 위치 글자. o: {x,y,fs,b,c, r:오른쪽 x, cy:가운데 y, cx:가운데 x}
  function T(text, o) {
    const s = { fontSize: o.fs + 'px' };
    if (o.b) s.fontWeight = 700;
    if (o.c) s.color = o.c;
    let cls = 't';
    if (o.r != null) { s.right = (390 - o.r) + 'px'; cls += ' r'; } else if (o.cx != null) s.left = o.cx + 'px'; else s.left = o.x + 'px';
    if (o.cy != null) s.top = o.cy + 'px'; else s.top = o.y + 'px';
    if (o.cx != null && o.cy != null) cls += ' cxy'; else if (o.cx != null) cls += ' cx'; else if (o.cy != null) cls += ' cy';
    return el('span', { class: cls + (o.cls ? ' ' + o.cls : ''), style: s, id: o.id || null }, text);
  }
  function B(x, y, w, h, bg, r, extra) {
    const e = el('div', { class: 'box', style: { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', background: bg, borderRadius: (r || 0) + 'px' } });
    if (extra) { if (extra.id) e.id = extra.id; if (extra.class) e.className = extra.class; }
    return e;
  }
  // 도트 아이콘: 실제 칠한 칸만큼만 크기를 잡아 가운데 맞추기 쉽게
  function bounds(name) {
    // ui-icons.js 의 makeIconCanvas 와 같은 틀(가장 긴 줄 × 줄 수)로 가운데를 맞춤 — 목업이 이 기준
    const rows = UI.ICONS[name];
    return { x0: 0, y0: 0, w: Math.max(...rows.map(r => r.length)), h: rows.length };
  }
  function icon(name, s, tint) {
    const b = bounds(name), k = dpr(), cv = el('canvas', { class: 'pixel', 'aria-hidden': 'true' });
    cv.width = Math.round(b.w * s * k); cv.height = Math.round(b.h * s * k);
    cv.style.width = b.w * s + 'px'; cv.style.height = b.h * s + 'px'; cv.style.position = 'absolute';
    const c = cv.getContext('2d'), u = s * k;
    UI.ICONS[name].forEach((r, j) => [...r].forEach((ch, i) => { if (ch === '.') return; c.fillStyle = tint || UI.ICON_COLORS[ch]; c.fillRect(Math.round((i - b.x0) * u), Math.round((j - b.y0) * u), Math.ceil(u), Math.ceil(u)); }));
    cv._w = b.w * s; cv._h = b.h * s;
    return cv;
  }
  const iconAt = (name, s, cx, cy, tint) => { const c = icon(name, s, tint); c.style.left = (cx - c._w / 2) + 'px'; c.style.top = (cy - c._h / 2) + 'px'; return c; };
  const card = (y, h, bg) => B(16, y, 358, h, bg || 'var(--card)', 18);

  /* ---------- 방 캔버스 ---------- */
  const cv = $('#room'), ctx = cv.getContext('2d');
  const src = document.createElement('canvas'); src.width = R.W; src.height = R.H;
  const sctx = src.getContext('2d'), img = sctx.createImageData(R.W, R.H);
  let opts = { lv: 1 }, K = 2, mailCv = null;
  let preview = null; // 테스트 버전 가구 위치 조정에서 미리 볼 방 단계·시간 { lv, tod }
  // 방 크기 설정: 크게 = 2배(목업), 작게 = 1배. 도트가 뭉개지지 않게 정수 배율만
  const ZS = () => S.prefs.size === 'small' ? 1 : 2;
  /* 방 세로 위치 (2026-12-05 UI 결정): 윗줄 아래 y 58 ~ 방 이름 위 y 316 사이에서, 방 그림이 실제로 그려진 부분
     (캔버스 1배 기준 위 3 ~ 아래 113.75)의 위아래 여백이 같게. 2배면 y 70, 작게(1배)면 내용이 128 올라가 y 65 */
  const HEAD_Y = 58, NAME_TOP = 316, VIS_TOP = 3, VIS_H = 110.75;
  const roomTop = () => { const z = ZS(), bottom = NAME_TOP + (z - 2) * R.H; return Math.round(HEAD_Y + (bottom - HEAD_Y - VIS_H * z) / 2 - VIS_TOP * z); };
  const BUBBLE_TOP = HEAD_Y; // 말풍선은 가운데 위, 윗줄 선(y 58)보다 위로 넘지 않음. 방과 겹쳐도 됨 (몇 초 뒤 사라짐)
  function fit() {
    /* 도트가 흐려지지 않게 실제 화면 픽셀 기준 정수 배율로 (Windows 배율 125%·150%): 2배 × 1.25 = 2.5 → 2픽셀 → 화면에서는 1.6배.
       배율이 100%·200%면 그대로 2배. 자리는 원래 2배 자리의 가운데 */
    const z = ZS(), k = dpr(); K = Math.max(1, Math.floor(z * k + 1e-6)); const ze = K / k;
    cv.width = R.W * K; cv.height = R.H * K;
    Object.assign(cv.style, { width: R.W * ze + 'px', height: R.H * ze + 'px' });
    Object.assign($('#roomWrap').style, { left: (195 - R.W * ze / 2) + 'px', top: (roomTop() + R.H * (z - ze) / 2) + 'px', width: R.W * ze + 'px', height: R.H * ze + 'px' });
    const mb = R.MAILBOX, bt = $('#mailBtn');
    Object.assign(bt.style, { left: mb.x * ze + 'px', top: mb.y * ze + 'px', width: mb.w * ze + 'px', height: mb.h * ze + 'px' });
  }
  const ZONE = { u0: 13, u1: 28.5, v0: 9, v1: 23 }, rnd = (a, b) => a + Math.random() * (b - a);
  const me = { me: true, hair: '#6b4a2f', shirt: '#3f7fd9', pants: '#2b3a55', seed: 0, u: 20, v: 12, act: 'idle', until: 0 };
  let guest = null;
  function pick(c, now, arrived) {
    if (!arrived && Math.random() < 0.5) { c.act = 'walk'; c.tu = rnd(ZONE.u0, ZONE.u1); c.tv = rnd(ZONE.v0, ZONE.v1); return; }
    c.act = ['idle', 'idle', 'sit', 'nap', 'wave', 'jump'][Math.floor(Math.random() * 6)];
    c.until = now + (c.act === 'jump' ? 1.5 : c.act === 'nap' ? rnd(4, 7) : rnd(2, 4.5));
  }
  function step(c, now) {
    if (c.act === 'walk') {
      const du = c.tu - c.u, dv = c.tv - c.v, d = Math.hypot(du, dv);
      if (d < 0.5) { if (c.greet) { c.greet = false; c.act = 'wave'; c.until = now + 2.5; } else pick(c, now, true); }
      else { c.u += du / d * 0.35; c.v += dv / d * 0.35; }
    } else if (now > c.until) pick(c, now);
  }
  const actors = () => guest ? [me, guest] : [me];
  const todOf = hr => hr >= 5 && hr < 7 ? 'dawn' : hr >= 7 && hr < 17 ? 'day' : hr >= 17 && hr < 19 ? 'dusk' : 'night';
  let envPick = { tod: 'auto', wx: 'auto' }; // 창밖 미리보기 시트에서만 바뀜. 'auto' = 지금 (날씨는 아직 맑음)
  const envNow = () => ({ tod: envPick.tod === 'auto' ? todOf(new Date().getHours()) : envPick.tod, wx: envPick.wx === 'auto' ? 'clear' : envPick.wx });
  /* 감옥 탈출 축하 효과 (UI_SPEC 12-1): fx_jail_out 24프레임 × 120ms 를 방 위에 한 번만. "움직임 줄이기"면 생략 */
  const PARTY = { key: 'fx_jail_out', frames: 24, ms: 120 };
  let partyAt = null;
  function party() { if (!still) partyAt = performance.now() / 1000 + 0.3; } // 앱을 막 켰을 때도 그림이 준비된 뒤 처음부터 보이게 조금 뒤에 시작
  function partyFrame(t) {
    if (partyAt == null) return null;
    const f = Math.floor((t - partyAt) * 1000 / PARTY.ms);
    if (f >= PARTY.frames || still) { partyAt = null; return null; }
    if (f < 0 || !R.hasArt(PARTY.key)) return null;
    return { key: PARTY.key, frame: f };
  }
  function paint(t) {
    if ((envPick.tod !== 'auto' || envPick.wx !== 'auto') && !(sheet && sheet.kind === 'env')) envPick = { tod: 'auto', wx: 'auto' }; // 미리보기 시트를 닫으면 지금 시간·날씨로
    if (!still) actors().forEach(c => step(c, t));
    img.data.set(R.render(Object.assign({}, opts, preview ? { lv: preview.lv } : {}, { over: preview ? null : partyFrame(t), furn: preview || sel ? null : placedList(), chars: actors(), env: preview ? { tod: preview.tod, wx: 'clear' } : envNow(), mail: mailState(), postman: postFrame(t), plantGlow: glowAt == null ? null : t - glowAt }), t)); sctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(src, 0, 0, R.W, R.H, 0, 0, cv.width, cv.height);
    if (envCv && envCv.isConnected) { const c = envCv.getContext('2d'); c.imageSmoothingEnabled = false; c.clearRect(0, 0, envCv.width, envCv.height); c.drawImage(src, 0, 0, R.W, R.H, 0, 0, envCv.width, envCv.height); }
    if (mailCv && mailCv.isConnected) { const c = mailCv.getContext('2d'); c.imageSmoothingEnabled = false; c.clearRect(0, 0, mailCv.width, mailCv.height); const u = mailCv.width / 60; c.drawImage(src, 0, 65, 56, 34, 4 * u, 0, 56 * u, 34 * u); }
  }
  setInterval(() => { if (!still) { const t = performance.now() / 1000; paint(t); aptPaint(t); } }, 125);
  // 한 달 방 그림 (1배, 마당 없이)
  /* 방 그림 한 장 = 새 캔버스 한 장 (2026-12-16). 예전에는 캔버스 하나에 방을 차례로 그려 가며 옮겨 그렸는데,
     아이폰(사파리)에서는 옮겨 그리기가 뒤늦게 처리되어 다음 방의 색이 섞여 보였음. 한 번 그린 캔버스는 다시 고치지 않음 */
  function freshRoom(data) {
    const c = document.createElement('canvas'); c.width = R.W; c.height = R.H;
    const g = c.getContext('2d'), im = g.createImageData(R.W, R.H); im.data.set(data); g.putImageData(im, 0, 0); return c;
  }
  const roomPixels = (o, yard) => R.render(Object.assign({}, o, { env: { tod: 'day', wx: 'clear' }, yard: !!yard }), 0);
  function roomImage(o, yard) { return freshRoom(roomPixels(o, yard)); }

  /* ---------- 말풍선 (매일 아침 8시 방이 바뀔 때 몇 초간) ---------- */
  let bubbleTimer = null;
  function showBubble(text) {
    const old = $('#bubble'), b = UI.makeBubble(text, 13, dpr());
    b.id = 'bubble'; b.style.position = 'absolute'; b.style.pointerEvents = 'none'; b.setAttribute('role', 'status'); b.setAttribute('aria-label', text);
    const w = parseFloat(b.style.width);
    b.style.left = Math.round(192 - w / 2) + 'px'; b.style.top = BUBBLE_TOP + 'px';
    old.replaceWith(b);
    clearTimeout(bubbleTimer);
    if (!(DEV && params.has('bubble'))) bubbleTimer = setTimeout(() => { b.hidden = true; }, 6000);
  }

  /* ---------- 화분이 자라면 축하 ---------- */
  let glowAt = null, toastTimer = null;
  /* 확인 창 (confirm/prompt 대신). claude.ai 아티팩트 안에서는 브라우저 확인 창이 막혀 있어 앱 안에 띄움.
     copyText 가 있으면 복사할 글을 보여 주고 버튼 하나만 */
  /* 화면 위에 띄우는 창 공통 (확인 창 · 아파트 이름 · 가구 팝업): Esc 나 바깥을 누르면 닫힘. 닫는 함수를 돌려줌 (2026-12-23: 세 곳에 따로 있던 것을 하나로) */
  const DIALOGS = '#ask,#aptAsk,.pop';
  const dialogOpen = () => !!document.querySelector(DIALOGS); // 창이 떠 있으면 Esc 는 창만 닫음 (뒤의 시트·데스크톱 화면은 그대로)
  function modal(box, onClose) {
    let shut = false;
    const key = e => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
    const done = v => { if (shut) return; shut = true; box.remove(); document.removeEventListener('keydown', key, true); if (onClose) onClose(v); };
    box.addEventListener('click', e => { if (e.target === box) done(false); });
    document.addEventListener('keydown', key, true);
    $('#screen').append(box); return done;
  }
  function ask(text, okLabel, copyText) {
    return new Promise(res => {
      const old = $('#ask'); if (old) old.remove();
      let close = res;
      const box = el('div', { id: 'ask', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': text },
        el('div', { class: 'ask-card' }, el('p', null, text),
          copyText != null ? el('textarea', { id: 'askCopy', readonly: true, rows: 4 }, copyText) : '',
          el('div', { class: 'pair' },
            copyText == null ? el('button', { type: 'button', class: 'btn', id: 'askNo', onclick: () => close(false) }, '취소') : '',
            el('button', { type: 'button', class: 'btn primary', id: 'askOk', onclick: () => close(true) }, okLabel))));
      close = modal(box, res); $('#askOk').focus();
    });
  }
  function toast(text) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3500); }
  function checkPlant() {
    const g = plantStage();
    if (S.plantSeen == null || !(S.goal > 0)) { if (S.plantSeen !== g) { S.plantSeen = g; save('settings'); } return; }
    if (g > S.plantSeen) {
      toast('화분이 자랐어요: ' + C.plantNames[g] + ' · 노후 목표의 ' + Math.floor(savedTotal() / S.goal * 100) + '%');
      glowAt = performance.now() / 1000; setTimeout(() => { glowAt = null; }, 4200);
    }
    if (g !== S.plantSeen) { S.plantSeen = g; save('settings'); }
  }

  /* ---------- 화면 상태 ---------- */
  let tab = 'home', settingsOpen = false, sel = null, sheet = null;
  let friendView = null; // 테스트 버전: 구경 중인 친구 방
  const pctFloor = r => Math.floor(r * 100 + 1e-6);

  /* ===== 하단 탭 바 ===== */
  const TABS = [['home', 'house', '방', 39], ['assets', 'coin', '자산', 117], ['record', null, '기록', 195], ['mail', 'letter', '편지함', 273], ['friends', 'people', '친구', 351]];
  function renderTabbar() {
    const nav = $('#tabbar'); nav.replaceChildren(); nav.hidden = settingsOpen;
    TABS.forEach(([k, ic, name, cx]) => {
      const on = tab === k, b = el('button', { class: 'tab' + (k === 'record' ? ' record' : ''), id: 'tab-' + k, 'aria-label': name, 'aria-current': on ? 'page' : null, style: { padding: 0, border: 0 } });
      if (ic) { const c = iconAt(ic, 3, 39, 22, on ? '#3A2A2A' : '#BEB2A5'); c.classList.add('ico'); b.append(c); }
      else b.append(el('i', { class: 'tab-fab', 'aria-hidden': 'true' }));
      b.append(el('span', { class: 'lbl' }, name));
      if (k === 'mail') { const n = unread(); if (n) b.append(el('i', { class: 'dot', style: { top: '10px', left: '49px' } }, n > 9 ? '9+' : String(n))); }
      b.addEventListener('click', () => {
        U.tab(k);
        if (k === 'record') return openRecord('tx');
        tab = k; settingsOpen = false; dexOpen = false; placing = null; sel = null; $('#scroller').scrollTop = 0; render();
      });
      nav.append(b);
    });
  }

  /* ===== 방 (홈) — UI_SPEC 11번 r1 (가독성 개선안, 2026-12-09) ===== */
  const TONE = { '-1': 'red', 6: 'blue', 7: 'purple' }; // 특별 단계 색 (UI_SPEC 10번)
  const INK = { gold: 'var(--gold-ink)', red: 'var(--red)', blue: 'var(--blue)', purple: 'var(--purple)' };
  const LINE = '#EFE7D8'; // 묶음 안 구분선
  const card2 = (y, h, bg) => B(16, y, 358, h, bg || 'var(--card)', 20); // 개선안 카드: 모서리 20
  const groupTitle = (text, cy, id) => T(text, { x: 20, cy, fs: 13, b: true, c: 'var(--sub)', id });
  // 큰 금액: 숫자는 크게, "원"은 작게. o: {x, cy, fs, unit, c, id}
  function bigWon(n, o) {
    n = Math.round(n);
    return el('span', { class: 't cy big', id: o.id || null, style: { left: o.x + 'px', top: o.cy + 'px', fontSize: o.fs + 'px', fontWeight: 700, color: o.c || null } },
      (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('ko-KR'), el('small', { style: { fontSize: o.unit + 'px' } }, '원'));
  }
  function renderHome() {
    renderHomeAt();
    // 작게(1배)면 방 아래 내용을 방이 줄어든 만큼 위로
    const shift = (ZS() - 2) * R.H, hb = $('#homeBody'), ph = $('#p-home');
    hb.style.transform = shift ? 'translateY(' + shift + 'px)' : '';
    if (shift) ph.style.height = (parseFloat(ph.style.height) + shift) + 'px';
  }
  function renderHomeAt() {
    const list = months(), cur = list[list.length - 1];
    let view = sel ? list.find(x => x.m === sel) : null; if (!view) { sel = null; view = cur; }
    opts = roomOpts(view); paint(still ? 0 : performance.now() / 1000);
    $('#hTitle').textContent = moOf(view.m) + '월';
    // ▾ 위치: 제목 글자 끝에서 8px
    requestAnimationFrame(() => { const w = $('#hTitle').getBoundingClientRect().width; $('#hTri').style.left = Math.round(20 + w + 8) + 'px'; });
    const ms = $('#monthSel'); ms.replaceChildren(...list.slice().reverse().map(x => el('option', { value: x.m, selected: x.m === view.m ? true : null }, label(x.m))));
    const un = unread(); $('#mailBtn').setAttribute('aria-label', '편지함 열기' + (un ? ', 안 읽은 편지 ' + un + '통' : ''));
    const h = $('#homeBody'); h.replaceChildren();
    homeExtras(h, view); roomMarks(view.cur);
    if (placing) { placingBody(h); $('#p-home').style.height = '760px'; return; } // 놓을 자리 고르기 (r45): 방 이름 · 카드 대신 가구 카드와 [취소]
    const ev = view.cur ? snapEval() : null;
    // 방 이름 + 칩 한 줄 (방 그림 바로 아래, 왼쪽 20). 칩은 이름 끝에서 8px
    const nameRow = el('div', { class: 'name-row', style: { left: '20px', top: '325.5px' } }, el('span', { id: 'roomName', style: { fontSize: '24px', fontWeight: 700 } }, NAME(view.lv)));
    h.append(nameRow);
    const tone = TONE[view.lv] || 'gold';
    if (!view.cur) {
      // 지난달 방: 모은 돈 카드가 없어서 그달 저축률을 칩으로 (목업 없음, "개발 중 확인할 것" 9번)
      const rate = DEMO ? null : view.rate;
      if (rate != null) nameRow.append(el('span', { class: 'badge chipx ' + tone, id: 'rateBadge' }, '저축률 ' + pctFloor(rate) + '%'));
      h.append(T(moOf(view.m) + '월 마지막 날의 방이에요', { x: 20, cy: 352.5, fs: 14, c: 'var(--sub)', id: 'hint' }));
      hiveCard(h, list, view, reportCard(h, view) + 12);
      return;
    }
    // 유지 일수 칩. 특별 단계는 글자와 색만 바뀜 (UI_SPEC 10번): 감옥 빨강 "적자 N달째" · 황금 연속 "황금 방 N달째" (다이아몬드 파랑 · 우주 보라)
    const jail = ev.lv === -1, goldRun = !jail && ev.K >= 1;
    nameRow.append(el('span', { class: 'badge chipx ' + tone, id: 'streak' }, jail ? '적자 ' + Math.max(1, ev.J) + '달째' : goldRun ? '황금 방 ' + ev.K + '달째' : streakTxt()));
    /* 안내 한 줄 (카드 밖, 방 이름 아래). 문구·색 규칙은 예전 카드 안 안내 칸 그대로. 지금 기록 기준이라 기록하는 즉시 바뀜 */
    const lv = liveEval(), nx = nextPreview(lv);
    const lj = lv.lv === -1, lrun = !lj && lv.lv >= 5 && lv.K >= 2;
    let note = null, nt = 'gold';
    if (lj) { // 감옥 방: 이번 달 수입을 적었는데 아직 모자라면 얼마가 더 들어와야 하는지
      const short = lv.fixed + lv.spent + lv.saved - lv.income;
      note = lv.income > 0 ? E.manOf(short) + '만 원 더 들어오면 감옥에서 나가요' : '이번 달 수입이 나간 돈보다 많아지면 감옥에서 나가요'; nt = 'red';
    }
    else if (lv.noIncome) note = '수입을 기록하면 방이 바뀌어요';
    else if (lv.deficit) { note = '수입보다 ' + E.manOf(-lv.margin) + '만 원 더 나갔어요'; nt = 'red'; }
    else if (lv.lv === 7) { note = '최고 단계예요! 황금 방을 이어 가면 그대로예요'; nt = 'purple'; }
    else if (lv.lv === 6) { note = '황금 방을 ' + (C.spaceMonths - lv.K) + '달 더 유지하면 우주 방이 돼요'; nt = 'blue'; }
    else if (lrun) note = '황금 방을 ' + (C.diamondMonths - lv.K) + '달 더 유지하면 다이아몬드 방이 돼요';
    else if (lv.need != null) note = E.manOf(lv.need) + '만 원 더 모으면 ' + NAME(lv.next) + '으로 올라가요';
    else note = '평균보다 ' + E.manOf(Math.max(0, lv.saved - lv.avgAmt)) + '만 원 더 모았어요';
    h.append(T(note, { x: 20, cy: 352.5, fs: 14, b: true, c: INK[nt], id: 'hint', cls: 'tone-' + nt }));
    /* 모은 돈 카드: 금액을 가장 크게, 아래에 내 저축률 · 평균 두 칸. 숫자는 기록하는 즉시 바뀜(live). 방 그림·이름·칩은 아침 배달 때 스냅샷 그대로 */
    const cardEl = card2(375, 190); cardEl.id = 'savedCard'; h.append(cardEl);
    h.append(T('이번 달 모은 돈', { x: 36, cy: 400, fs: 13, c: 'var(--sub)' }), bigWon(lv.saved, { x: 36, cy: 429, fs: 34, unit: 20, c: jail ? 'var(--red)' : null, id: 'savedAmt' }));
    h.append(B(36, 463, 318, 1, LINE));
    h.append(T('내 저축률', { x: 36, cy: 484, fs: 12, c: 'var(--sub)' }),
      T(lv.noIncome ? '—' : pctFloor(lv.R) + '%', { x: 36, cy: 508, fs: 22, b: true, c: jail ? 'var(--red)' : 'var(--gold-ink)', id: 'myRate' }));
    h.append(B(161, 476, 1, 48, LINE), T('비슷하게 버는 사람 평균', { x: 179, cy: 484, fs: 12, c: 'var(--sub)' }));
    if (lv.noIncome || lv.zeroIncome) h.append(T('수입을 적으면 계산돼요', { x: 179, cy: 509.5, fs: 13, c: 'var(--sub)', id: 'avgLine' }));
    else h.append(el('span', { class: 't cy', id: 'avgLine', style: { left: '179px', top: '508px', fontSize: '22px', fontWeight: 700 } }, Math.round(lv.E * 100) + '%',
      el('small', { style: { fontSize: '12px', fontWeight: 400, color: 'var(--sub)', marginLeft: '2px' } }, ' 약 ' + manTxt(lv.avgAmt) + ' 원')));
    let y = 524;
    if (nx) { // "내일 아침" 예고 줄: 다음 배달 때 방이 바뀔 때만
      y += 8;
      const row = B(36, y, 318, 34, 'var(--row)', 12, { id: 'tomorrow' });
      const tx = el('span', { class: 't cy', style: { left: '30px', top: '17px', fontSize: '12px', color: 'var(--sub)' }, id: 'tomorrowTxt' }, nx.pre, nx.name ? el('b', { style: { color: 'var(--ink)' } }, nx.name) : '', nx.post);
      row.append(iconAt('sun', 2, 18, 17, '#D9A400'), tx);
      h.append(row); y += 34;
    }
    h.append(T((lv.noIncome || lv.zeroIncome ? '' : '월 수입 ' + manTxt(lv.income) + ' 원 기준 · ') + '국가데이터처 가계동향조사(2025)', { x: 36, cy: y + 17.5, fs: 11, c: 'var(--sub)', id: 'srcLine' }));
    const cardEnd = y + 41;
    cardEl.style.height = (cardEnd - 375) + 'px';
    hiveCard(h, list, view, cardEnd + 12);
  }
  /* 지금까지 적은 기록 전부로 계산 (홈 카드 숫자·예고용). 다음 배달 때 계산될 값과 같음 */
  function nextDelivery() {
    const now = new Date(), t = new Date(now.getTime());
    if (t.getHours() * 60 + t.getMinutes() >= C.updateHour * 60 + (C.updateMinute || 0)) t.setDate(t.getDate() + 1);
    return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() };
  }
  function liveEval() {
    const n = nextDelivery(), ym = S.daily.ym, same = n.y + '-' + pad(n.m) === ym;
    const up = { d: same ? n.d : 31, cut: Date.now() }, base = evalMonth(ym, up);
    // 감옥 방에 있으면: 이번 달 수입이 나간 돈보다 많아질 때까지 감옥 그대로
    return S.daily.jail && !E.canLeaveJail(base) ? evalMonth(ym, up, true) : base;
  }
  /* 예고 문구 (HANDOFF "내일 아침" 예고 줄 규칙). 없으면 null */
  function nextPreview(lv) {
    const n = nextDelivery();
    const now = S.daily.lv, to = lv.lv;
    // 다음 배달이 새 달 1일: 이번 달이 적자로 끝나면 내일 아침부터 감옥 방 (2026-12-11, 49번). 그 밖에는 새 달이라 띄우지 않음
    if (n.y + '-' + pad(n.m) !== S.daily.ym) return lv.deficit && now !== -1 ? { pre: '이대로면 내일 아침 ', name: NAME(-1), post: '이 돼요' } : null;
    if (lv.noIncome) return null;
    if (to === now) return null;
    if (now === -1) return { pre: '내일 아침 감옥에서 나가요', name: '', post: '' };
    if (to <= 0) return { pre: '이대로면 내일 아침 ', name: NAME(to), post: '이 돼요' };
    return { pre: '내일 아침 ', name: NAME(to), post: '이 돼요' };
  }
  /* 월별 방 카드 (UI_SPEC 12-7, r19): 홈 카드 안에 벌집 모양으로 한 번에 모아 보기. 옆으로 넘기는 줄과 "전체 보기"는 없앰 (2026-12-11).
     칸 130×126(방만, 1배). 한 줄 2칸: 짝수 줄 x 0·126, 홀수 줄 x 63·189. 줄 간격 92(아래 줄이 위 줄을 조금 덮음). 최근 달이 위.
     이번 달 방은 위에 크게 있으므로 지난달만. 지난달을 보는 중에는 맨 앞에 이번 달 칸(빨간 라벨)을 넣어 돌아갈 수 있게 */
  const monthLbl = (x, first) => x.m.endsWith('-01') && !first ? label(x.m).slice(2) : moOf(x.m) + '월';
  function thumb(o, w, h) {
    const k = Math.max(1, Math.round(dpr())), c = el('canvas', { class: 'pixel', style: { width: w + 'px', height: h + 'px' } });
    c.width = w * k; c.height = h * k; const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    // 방만(마당 없이) 그린 그림은 x 22~149, y 3~113 → 칸 가운데에 오게
    const sx = Math.round(85.5 - w / 2), sy = Math.round(58 - h / 2);
    // 옮겨 그리지 않고 점을 바로 찍음 (아이폰에서 색이 섞이던 문제, 2026-12-16)
    const src = roomPixels(o, false), W = w * k, out = x.createImageData(W, h * k), d = new Uint32Array(out.data.buffer), s32 = new Uint32Array(src.buffer, src.byteOffset, R.W * R.H);
    for (let j = 0; j < h; j++) { const yy = sy + j; if (yy < 0 || yy >= R.H) continue;
      for (let i = 0; i < w; i++) { const xx = sx + i; if (xx < 0 || xx >= R.W) continue; const v = s32[yy * R.W + xx]; if (!v) continue;
        for (let b = 0; b < k; b++) { const row = (j * k + b) * W + i * k; for (let a = 0; a < k; a++) d[row + a] = v; } } }
    x.putImageData(out, 0, 0);
    return c;
  }
  function hiveCard(h, list, view, cardY) {
    const cells = list.filter(x => !x.cur).reverse();           // 지난달, 최근 달부터
    const cur = list.find(x => x.cur); if (!view.cur && cur) cells.unshift(cur); // 지난달을 보는 중: 맨 앞에 이번 달
    const rows = Math.ceil(cells.length / 2), hiveH = cells.length ? 126 + 92 * (rows - 1) + 12 : 40, cardH = 67 + hiveH + 18;
    h.append(card2(cardY, cardH), T('월별 방', { x: 32, cy: cardY + 25.5, fs: 16, b: true }), T('방을 누르면 그달의 방을 볼 수 있어요', { x: 32, cy: cardY + 46.5, fs: 12, c: 'var(--sub)', id: 'hiveSub' }));
    if (!cells.length) h.append(T('달이 지나면 그달의 방이 여기에 모여요', { x: 32, cy: cardY + 87, fs: 13, c: 'var(--sub)', id: 'stripEmpty' }));
    const hive = el('div', { class: 'mhive', id: 'mhive', style: { left: '36px', top: (cardY + 67) + 'px', width: '319px', height: hiveH + 'px' } });
    const lbls = [];
    cells.forEach((x, i) => {
      const row = Math.floor(i / 2), cx = (i % 2) * 126 + (row % 2) * 63, cy = row * 92;
      const b = el('button', { class: 'mcell', 'aria-pressed': String(x.m === view.m), 'aria-label': label(x.m) + ' 방 보기', style: { left: cx + 'px', top: cy + 'px' }, onclick: () => pickMonth(x) });
      b.append(thumb(roomOpts(x), 130, 126)); hive.append(b);
      lbls.push(el('span', { class: 'mchip' + (x.cur ? ' cur' : ''), style: { left: (cx + 65) + 'px', top: (cy + 116) + 'px' } }, monthLbl(x, i === cells.length - 1)));
    });
    hive.append(...lbls); // 라벨은 방 그림들보다 위에
    h.append(hive);
    $('#p-home').style.height = (cardY + cardH + 76 + 24) + 'px';
  }
  /* 지난달 방을 볼 때의 성적표 카드 (UI_SPEC 12-4, r15): 모은 돈 카드 자리에. 내용은 그달 성적표 편지와 같음 */
  function reportCard(h, view) {
    const l = S.letters.find(x => x.kind === 'report' && x.key === view.m), Y = 375; let d = l && l.data;
    /*@test*/
    if (!d && (DEMO || (TEST && S.hist[view.m] && !S.hist[view.m].empty))) { // 예시 달(성적표 편지가 없는 달): 카드 모양을 볼 수 있게 예시 숫자로
      const def = view.lv <= 0, sv = def ? 0 : view.rate != null ? Math.round(view.rate * 3000000) : [0, 60000, 210000, 330000, 450000, 600000][Math.max(0, Math.min(5, view.lv))];
      d = { ym: view.m, lv: view.lv, income: 3000000, fixed: 1800000, spent: def ? 1620000 : 700000, saved: sv, rate: sv / 3000000, top: view.top || 'food', J: def ? 1 : 0, K: view.lv >= 5 ? 1 : 0 };
    }
    /*@end*/
    const has = d && d.rate != null && d.income > 0;
    const fw = has ? E.fixedWarn(d.fixed, d.income) : { level: 0 }, run = has && (d.K ? '황금 방 ' + d.K + '달째' : d.lv <= 0 && d.J >= 2 ? '적자 ' + d.J + '달째' : null);
    const rowsN = has ? 3 + (run ? 1 : 0) : 0, H = has ? 108 + 53 * rowsN + 3 : 96;
    const card = card2(Y, H); card.id = 'reportCard'; h.append(card, T(moOf(view.m) + '월 성적표', { x: 36, cy: Y + 26, fs: 16, b: true, id: 'reportTitle' }));
    if (l) h.append(T('편지로 보기 ›', { r: 354, cy: Y + 26.5, fs: 13, c: 'var(--sub)' }),
      el('button', { class: 'hit', id: 'reportOpen', 'aria-label': moOf(view.m) + '월 성적표 편지 보기', style: { left: '262px', top: (Y + 8) + 'px', width: '108px', height: '36px' }, onclick: () => { if (!l.read) U.hit('mail'); l.read = true; if (!DEMO) save('settings'); openSheet('letter', l); render(); } }));
    if (!has) { h.append(T(d ? '그달 수입을 적지 않아서 저축률을 계산하지 못했어요' : '이 달은 기록이 없어요', { x: 36, cy: Y + 66, fs: 13, c: 'var(--sub)', id: 'reportEmpty' })); return Y + H; }
    const Ex = E.expectedRate(d.income), saved = d.saved != null ? d.saved : d.rate * d.income;
    h.append(T('내 저축률', { x: 36, cy: Y + 56, fs: 12, c: 'var(--sub)' }), T(pctFloor(d.rate) + '%', { x: 36, cy: Y + 82, fs: 22, b: true, c: d.lv <= 0 ? 'var(--red)' : 'var(--gold-ink)', id: 'repRate' }));
    h.append(B(161, Y + 48, 1, 48, LINE), T('비슷하게 버는 사람 평균', { x: 179, cy: Y + 56, fs: 12, c: 'var(--sub)' }),
      el('span', { class: 't cy', id: 'repAvg', style: { left: '179px', top: (Y + 82) + 'px', fontSize: '22px', fontWeight: 700 } }, Math.round(Ex * 100) + '%',
        el('small', { style: { fontSize: '12px', fontWeight: 400, color: 'var(--sub)', marginLeft: '2px' } }, ' 약 ' + manTxt(Ex * d.income) + ' 원')));
    const wc = fw.level === 2 ? 'var(--red)' : fw.level === 1 ? 'var(--orange)' : null;
    const rows = [['모은 돈', el('b', { id: 'repSaved' }, (saved < 0 ? '−' : '') + won(Math.abs(saved)))],
      ['고정비', el('b', { id: 'repFixed', style: { color: wc } }, won(d.fixed || 0)), fw.level ? '수입의 ' + Math.round(fw.ratio * 100) + '% · ' + (fw.level === 2 ? '줄일 수 있는 항목을 살펴봐요' : '보통 50% 이하가 좋아요') : null],
      ['가장 많이 쓴 곳', d.top ? el('span', { id: 'repTop', style: { display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 700 } }, (() => { const i = icon(d.top, 3); i.style.position = 'static'; return i; })(), TYPES[d.top]) : el('b', { id: 'repTop' }, '없음')]];
    if (run) rows.push(['연속 기록', el('b', { id: 'repRun', style: { color: INK[TONE[d.lv] || (d.K ? 'gold' : 'red')] } }, run)]);
    rows.forEach((r, i) => {
      const top = Y + 108 + 53 * i, cy = top + 27;
      h.append(B(36, top, 318, 1, LINE), T(r[0], { x: 36, cy, fs: 14, c: 'var(--sub)' }));
      const v = el('span', { class: 't cy r', style: { right: '36px', top: (r[2] ? cy - 8 : cy) + 'px', fontSize: '15px' } }, r[1]); h.append(v);
      if (r[2]) h.append(T(r[2], { r: 354, cy: cy + 11, fs: 12, c: 'var(--sub)', id: 'repFixedNote' }));
    });
    return Y + H;
  }
  /* ===== 방 카드 공유 (UI_SPEC 12-8, r27~r29 · docs/규칙_편지_소셜.md "방 카드 공유") =====
     방 그림 · 방 이름 · 몇 월 방인지 · 앱 이름만. 금액·저축률·수입·유지 일수는 넣지 않음. 1배 340×425 (4:5), 내보낼 때는 3배 1020×1275 PNG */
  const CARD = { w: 340, h: 425, out: 3 };
  // 어느 달 방인지: 이번 달이면 지금 방(아침 스냅샷), 지난달이면 그달 마지막 날의 방
  function cardOf(m) {
    const list = months(), x = (m && list.find(q => q.m === m)) || list[list.length - 1];
    return { m: x.m, lv: x.lv, o: roomOpts(x) };
  }
  function drawCard(c, k, info) {
    c.width = CARD.w * k; c.height = CARD.h * k;
    const x = c.getContext('2d'), fam = getComputedStyle(document.body).fontFamily, [y, mo] = info.m.split('-').map(Number);
    x.imageSmoothingEnabled = false; x.fillStyle = '#F3EDE0'; x.fillRect(0, 0, c.width, c.height);
    // 방: 홈과 같은 2배(308×256, 마당·우체통 포함), 가로 가운데, 위에서 28. 낮·맑음, 움직이는 방은 멈춘 첫 프레임
    const cardRoom = freshRoom(R.render(Object.assign({}, info.o, { chars: [Object.assign({}, me, { act: 'idle', u: 20, v: 12 })], env: { tod: 'day', wx: 'clear' }, yard: true, mail: 0 }), 0));
    x.drawImage(cardRoom, 0, 0, R.W, R.H, 16 * k, 28 * k, R.W * 2 * k, R.H * 2 * k);
    x.textAlign = 'center'; x.textBaseline = 'top'; x.fillStyle = '#3A2A2A'; x.font = '700 ' + 26 * k + 'px ' + fam; x.fillText(NAME(info.lv), 170 * k, 300 * k);
    x.fillStyle = '#827369'; x.font = '400 ' + 14 * k + 'px ' + fam; x.fillText(y + '년 ' + mo + '월의 방', 170 * k, 338 * k);
    // 아래 띠: 선 + 집 아이콘 + 앱 이름 / 한 줄 소개
    x.fillStyle = '#E3D9C6'; x.fillRect(20 * k, 373 * k, 300 * k, 1 * k);
    UI.drawIcon(x, 'house', 20 * k, 389 * k, 3 * k, '#3A2A2A');
    x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillStyle = '#3A2A2A'; x.font = '700 ' + 14 * k + 'px ' + fam; x.fillText('방구석 가계부', 50 * k, 400 * k);
    x.textAlign = 'right'; x.fillStyle = '#827369'; x.font = '400 ' + 11 * k + 'px ' + fam; x.fillText('저축하면 방이 바뀌는 가계부', 320 * k, 400 * k);
    return c;
  }
  const cardBlob = info => new Promise(res => drawCard(document.createElement('canvas'), CARD.out, info).toBlob(res, 'image/png'));
  async function cardCopy(info) {
    U.hit('card');
    try { const b = await cardBlob(info); await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); toast('복사했어요'); }
    catch (e) { toast('여기서는 복사할 수 없어요. 이미지로 저장해 주세요'); }
  }
  async function cardSave(info) {
    U.hit('card');
    try {
      const b = await cardBlob(info), a = el('a', { href: URL.createObjectURL(b), download: '방구석가계부_' + info.m + '.png' });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); toast('저장했어요');
    } catch (e) { toast('저장하지 못했어요'); }
  }
  function cardSheet(inner, m) {
    const info = cardOf(m);
    inner.style.height = '660px';
    const f = el('div', { style: { position: 'absolute', left: '20px', right: '20px', top: '25px' } });
    f.append(el('div', { class: 'sheet-head' }, el('h2', { id: 'cardTitle' }, '방 카드'), el('button', { type: 'button', class: 'x', id: 'cardClose', onclick: closeSheet }, '닫기')));
    const pv = drawCard(el('canvas', { id: 'cardPrev', role: 'img', 'aria-label': NAME(info.lv) + ', ' + label(info.m) + '의 방 카드' }), Math.max(1, Math.round(dpr())), info);
    pv.style.marginLeft = '5px';
    f.append(pv, el('p', { id: 'cardNote', style: { margin: '10px 0 0', textAlign: 'center', fontSize: '12px', color: 'var(--sub)' } }, '금액과 저축률은 카드에 들어가지 않아요'));
    inner.append(f, el('div', { class: 'sheet-foot' },
      el('button', { type: 'button', class: 'btn', id: 'cardCopy', onclick: () => cardCopy(info) }, '이미지 복사'),
      el('button', { type: 'button', class: 'btn primary', id: 'cardSave', onclick: () => cardSave(info) }, '이미지로 저장')));
  }
  function pickMonth(x) { sel = x.cur ? null : x.m; render(); $('#scroller').scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }); }

  /* ===== 자산 — UI_SPEC 11번 r3 (가독성 개선안, 2026-12-09) ===== */
  const SPLIT = { fixed: '#E8973A', spent: '#B9AC9C', saved: '#4FB866', left: '#F2C230', over: '#E2483D' };
  function renderAssets() {
    const p = $('#p-assets'); p.replaceChildren();
    const mo = loadLocal(NOW_YM), income = fixedIncome() + sum(mo.inc, t => t.amt), fixed = fixedSum(), spent = sum(mo.tx, t => t.amt), saved = savedOf(NOW_YM);
    const ev = E.evaluate({ income, fixed, spent, saved }), fw = E.fixedWarn(fixed, income), wc = fw.level === 2 ? 'var(--red)' : fw.level === 1 ? 'var(--orange)' : null, wt = fw.level === 2 ? 'var(--red-t)' : 'var(--orange-t)';
    p.append(T('자산', { x: 20, y: 22, fs: 22, b: true }), T(moOf(NOW_YM) + '월', { r: 370, y: 30, fs: 13, c: 'var(--sub)' }));
    /* 이번 달 요약 (UI_SPEC 12-5, r16·r17): 남은 돈을 크게 + 나눔 막대. 막대 전체 = 수입(100%).
       적자면 수입 100% 자리(기준선)를 왼쪽으로 당기고, 기준선을 넘친 만큼을 빨강으로 */
    const left = income - fixed - spent - saved, over = ev.deficit ? -left : 0;
    const h1 = ev.noIncome ? 225 : ev.deficit ? 313 : 287;
    p.append(card2(72, h1), T('이번 달 남은 돈', { x: 36, cy: 96.5, fs: 13, c: 'var(--sub)' }));
    p.append(ev.noIncome ? T('수입을 적어 주세요', { x: 36, cy: 131.5, fs: 22, b: true, id: 'leftAmt' }) : bigWon(left, { x: 36, cy: 126, fs: 34, unit: 20, c: left < 0 ? 'var(--red)' : null, id: 'leftAmt' }));
    if (!ev.noIncome) {
      const bar = el('div', { class: 'splitbar', id: 'splitBar', style: { left: '36px', top: '161px', width: '318px' }, role: 'img', 'aria-label': ev.deficit ? '수입보다 나간 돈이 더 많아요. 넘친 만큼이 빨강이에요' : '수입이 고정비·지출·저금·투자·남은 돈으로 나뉜 비율' });
      let parts;
      if (!ev.deficit) parts = [['fixed', fixed], ['spent', spent], ['saved', Math.max(0, saved)], ['left', Math.max(0, left)]];
      else { // 수입 한도까지 고정비 → 지출 → 저금·투자 순서로 채우고, 나머지는 넘친 돈
        let room = income; parts = [['fixed', fixed], ['spent', spent], ['saved', Math.max(0, saved)]].map(([k, v]) => { const w = Math.min(v, room); room -= w; return [k, w]; });
        parts.push(['over', over]);
      }
      parts = parts.filter(x => x[1] > 0);
      parts.forEach(([k, v]) => bar.append(el('i', { 'data-k': k, style: { flexGrow: v, background: SPLIT[k] } })));
      p.append(bar, T('0', { x: 36, cy: 184, fs: 11, c: 'var(--sub)' }));
      const cap = income > 0 ? '수입 ' + manTxt(income) + ' 원 = 100%' : '수입 0원';
      if (ev.deficit && income > 0) {
        const gaps = 2 * (parts.length - 1), mx = Math.round(36 + (318 - gaps) * income / (income + over) + gaps - 1); // 수입 100% 기준선 = 넘친 조각 바로 앞 틈
        p.append(B(mx - 1, 157, 2, 20, 'var(--ink)', 0, { id: 'splitMark' }), T(cap, { r: mx - 5, cy: 184, fs: 11, c: 'var(--sub)', id: 'splitCap' }),
          T('−' + Math.round(over / income * 100) + '%', { r: 354, cy: 184, fs: 11, b: true, c: 'var(--red)', id: 'splitOver' }));
      } else p.append(T(cap, { r: 354, cy: 184, fs: 11, c: ev.deficit ? 'var(--red)' : 'var(--sub)', b: ev.deficit, id: 'splitCap' }));
    }
    const pct = v => income > 0 ? Math.round(v / income * 100) + '%' : '';
    const ry = ev.noIncome ? 195 : 211;
    p.append(T('수입', { x: 36, cy: ry, fs: 14, c: 'var(--sub)' }), T(won(income), { r: 354, cy: ry, fs: 14, b: true, id: 'sum0' }));
    [['고정비', fixed, SPLIT.fixed, '−'], ['지출', spent, SPLIT.spent, '−'], ['저금·투자', saved, SPLIT.saved, '']].forEach((r, i) => {
      const cy = ry + 25.5 * (i + 1), row = el('span', { class: 't cy', style: { left: '52px', top: cy + 'px', fontSize: '14px', color: 'var(--sub)' } }, r[0],
        el('small', { id: 'pct' + (i + 1), style: { fontSize: '12px', marginLeft: '8px' } }, pct(Math.max(0, r[1]))));
      p.append(B(36, cy - 4, 8, 8, r[2], 2), row, T((r[1] < 0 ? '−' : r[1] > 0 ? r[3] : '') + won(Math.abs(r[1])), { r: 354, cy, fs: 14, b: true, id: 'sum' + (i + 1) }));
    });
    if (ev.deficit) { // 적자일 때만: 수입보다 더 나간 돈 (빨강, 부호 없음)
      const cy = ry + 25.5 * 4;
      p.append(B(36, cy - 4, 8, 8, 'var(--red)', 2), el('span', { class: 't cy', id: 'overRow', style: { left: '52px', top: cy + 'px', fontSize: '14px', fontWeight: 700, color: 'var(--red)' } }, '수입보다 더 나간 돈',
        el('small', { id: 'pctOver', style: { fontSize: '12px', fontWeight: 400, marginLeft: '8px' } }, pct(over))), T(won(over), { r: 354, cy, fs: 14, b: true, c: 'var(--red)', id: 'sumOver' }));
      p.append(B(36, 335, 318, 34, 'var(--red-t)', 12), T('저축률 0% · 이번 달은 적자예요', { x: 48, cy: 352, fs: 13, b: true, c: 'var(--red)', id: 'rateLine' }));
    } else if (!ev.noIncome) p.append(B(36, 309, 318, 34, 'var(--gold-t)', 12), T('저축률 ' + pctFloor(ev.R) + '% · 같은 소득대 평균의 ' + pctFloor(ev.C) + '%', { x: 48, cy: 326, fs: 13, b: true, c: 'var(--gold-ink)', id: 'rateLine' }));
    // 매달 자동
    const y2 = 72 + h1 + 12, h2 = fw.level ? 189 : 122;
    p.append(card2(y2, h2), T('매달 자동', { x: 36, cy: y2 + 27.5, fs: 16, b: true }));
    p.append(el('button', { class: 'hit', id: 'autoEdit', style: { left: '306px', top: (y2 + 10) + 'px', width: '60px', height: '36px' }, onclick: () => openSheet('auto') }), T('편집 ›', { r: 354, cy: y2 + 28, fs: 13, c: 'var(--sub)' }));
    p.append(B(36, y2 + 49, 155, 57, 'var(--green-t)', 12), T(S.fixedInc.length > 1 ? '들어오는 돈 · ' + S.fixedInc.length + '개' : '들어오는 돈', { x: 48, cy: y2 + 67, fs: 12, b: true, c: 'var(--green-ink)' }),
      T(won(fixedIncome()), { x: 48, cy: y2 + 86.5, fs: 16, b: true, id: 'autoIn', cls: 'clip131' })); // 항목 이름("월급") 대신 항상 "들어오는 돈" + 합계 (2026-12-10 결정 ⑦)
    p.append(B(199, y2 + 49, 155, 57, fw.level ? wt : 'var(--row)', 12), T('나가는 돈 · ' + S.fixed.length + '개', { x: 211, cy: y2 + 67, fs: 12, b: true, c: wc || 'var(--sub)' }),
      T(won(fixed), { x: 211, cy: y2 + 86.5, fs: 16, b: true, id: 'autoOut' }));
    if (fw.level) {
      // 고정비 경고: 흰 바탕 + 테두리 1px. 50% 초과 주황, 70% 초과 빨강
      const big = S.fixed.slice().sort((a, b) => b.amt - a.amt)[0], wy = y2 + 114;
      const box = B(36, wy, 318, 59, fw.level === 2 ? '#FFF4F2' : '#FFF8EE', 12, { id: 'warnBox' }); box.style.border = '1px solid ' + (fw.level === 2 ? '#F3B3AD' : '#F3C89A');
      p.append(box, B(49, wy + 10.5, 22, 22, wc, 11), T('!', { cx: 60, cy: wy + 21.5, fs: 14, b: true, c: '#fff' }),
        T('고정비가 수입의 ' + Math.round(fw.ratio * 100) + '%예요', { x: 79, cy: wy + 20.5, fs: 14, b: true, c: wc, id: 'warnTitle' }));
      p.append(T(fw.level === 1 ? '보통 50% 이하가 좋아요.' + (big ? ' ' + big.name + ' ' + manTxt(big.amt) + ' 원이 가장 커요.' : '') : '줄일 수 있는 항목을 살펴봐요.', { x: 79, cy: wy + 39, fs: 12, id: 'warnDesc', cls: 'clip263' }));
    }
    // 노후 목표: 한 줄 요약 카드
    const y3 = y2 + h2 + 12, tot = savedTotal(), g = plantStage(), ratio = S.goal > 0 ? tot / S.goal : 0;
    p.append(card2(y3, 85), B(36, y3 + 16, 52, 52, 'var(--green-t)', 14), iconAt('plant', 4, 62, y3 + 42), T('노후 목표', { x: 100, cy: y3 + 25.5, fs: 16, b: true }));
    p.append(S.goal > 0 ? el('span', { class: 't cy r', id: 'goalTxt', style: { right: '36px', top: (y3 + 25.5) + 'px', fontSize: '13px', color: 'var(--sub)' } }, manTxt(S.goal) + ' 원 중 ', el('b', { style: { color: 'var(--ink)' } }, Math.floor(ratio * 100) + '%'))
      : T('정하기', { r: 354, cy: y3 + 25.5, fs: 13, c: 'var(--sub)', id: 'goalTxt' }));
    p.append(B(100, y3 + 42, 254, 8, LINE, 4), B(100, y3 + 42, Math.round(254 * Math.min(1, ratio)), 8, 'var(--green)', 4));
    p.append(T(S.goal > 0 ? '지금은 ' + C.plantNames[g] + josaYe(C.plantNames[g]) : '목표 금액을 적어 주세요', { x: 100, cy: y3 + 62, fs: 12, c: 'var(--sub)', id: 'goalName' }));
    p.append(el('button', { class: 'hit', id: 'goalEdit', 'aria-label': '노후 목표 고치기', style: { left: '16px', top: y3 + 'px', width: '358px', height: '85px' }, onclick: () => openSheet('goal') }));
    // 투자와 저금
    const y4 = y3 + 85 + 12, accts = S.stocks.map(s => ['s', s]).concat(S.savings.map(s => ['v', s]));
    const h4 = accts.length ? 54 + 45 * accts.length : 110;
    let ti = 0, tv = 0; S.stocks.forEach(s => { ti += invested(s); tv += valueOf(s); });
    p.append(card2(y4, h4), T('투자와 저금', { x: 36, cy: y4 + 27.5, fs: 16, b: true }));
    if (S.stocks.length) { const r = ti > 0 ? tv / ti - 1 : 0; p.append(T('평균 ' + (r >= 0 ? '+' : '') + (r * 100).toFixed(1) + '%', { r: 354, cy: y4 + 28, fs: 13, b: true, c: r >= 0 ? '#2F9E4F' : 'var(--red)', id: 'avgRet' })); }
    accts.forEach(([k, s], i) => {
      const y = y4 + 58 + 45 * i, iv = invested(s), v = valueOf(s), r = iv > 0 ? v / iv - 1 : 0;
      // (임시) 만기 등으로 다 꺼내 0원이 된 통장은 흐리게. 통장 수정 시트에서 지울 수 있음
      const cls = v <= 0 && used(s) ? 'dimmed' : null;
      p.append(T(s.name, { x: 36, cy: y, fs: 14, b: true, cls }), T('이번 달 ' + won(savedOf(NOW_YM, t => t.acct === s.id)), { x: 36, cy: y + 18.5, fs: 12, c: 'var(--sub)', cls }), T(won(v), { r: 354, cy: y, fs: 14, b: true, cls }));
      p.append(k === 's' ? T((r >= 0 ? '+' : '') + (r * 100).toFixed(1) + '%', { r: 354, cy: y + 18.5, fs: 12, c: r > 0 ? '#2F9E4F' : r < 0 ? 'var(--red)' : 'var(--sub)', cls }) : T('이율 ' + rateOf(s) + '%', { r: 354, cy: y + 18.5, fs: 12, c: 'var(--sub)', cls }));
    });
    if (!accts.length) p.append(T('주식·적금 통장을 만들어 두세요', { x: 36, cy: y4 + 66, fs: 13, c: 'var(--sub)' }));
    p.append(el('button', { class: 'hit', id: 'investEdit', 'aria-label': '투자와 저금 고치기', style: { left: '16px', top: y4 + 'px', width: '358px', height: h4 + 'px' }, onclick: () => openSheet('invest') }));
    // 10년 뒤 · 20년 뒤
    const y5 = y4 + h4 + 12;
    [[10, 16], [20, 199]].forEach(([yr, x]) => {
      p.append(B(x, y5, 175, 42, 'var(--gold-t)', 14), T(yr + '년 뒤', { x: x + 14, cy: y5 + 21, fs: 12, c: 'var(--gold-ink)' }), T(manTxt(future(yr)), { r: x + 175 - 14, cy: y5 + 21, fs: 14, b: true, id: 'fv' + yr }));
      p.append(el('button', { class: 'hit', 'aria-label': yr + '년 뒤 예상, 수익률 고치기', style: { left: x + 'px', top: y5 + 'px', width: '175px', height: '42px' }, onclick: () => openSheet('invest') }));
    });
    p.style.height = (y5 + 42 + 76 + 24) + 'px';
  }

  /* ===== 편지함 — UI_SPEC 11번 r4 (가독성 개선안, 2026-12-09) ===== */
  const LETTER_ICON = { news: 'news', report: 'report', gift: 'gift', sticker: 'smile' };
  // 줄 아래 보조 글자 (날짜는 오른쪽에 따로)
  function letterDesc(l) {
    if (l.kind === 'news') return '기사 ' + ((l.data.items || []).length) + '개';
    if (l.kind === 'report') return l.data.rate != null ? '저축률 ' + pctFloor(l.data.rate) + '% · ' + NAME(l.data.lv) : '지난달 성적표';
    if (l.kind === 'sticker') return '스티커 1개';
    return l.data && l.data.furn && furnOf(l.data.furn) ? (l.data.why || '새 가구') + ' · ' + furnOf(l.data.furn).name : l.data && l.data.item ? l.data.item : '선물';
  }
  function letterDay(l) {
    const d = new Date(l.at), n = new Date();
    return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate() ? '오늘' : (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }
  const letterTitle = l => l.kind === 'report' && isYm(l.key) ? moOf(l.key) + '월 방 성적표' : l.title;
  function renderMail() {
    const p = $('#p-mail'); p.replaceChildren();
    const list = delivered(), n = unread();
    p.append(T('편지함', { x: 20, y: 22, fs: 22, b: true }));
    if (n) p.append(el('span', { class: 'badge red', id: 'unreadBadge', style: { position: 'absolute', right: '20px', top: '28px' } }, '안 읽음 ' + n));
    // 집배원 카드 (낮게): 우체통 그림 120×68 (방 그림 2배에서 우체통 둘레만 잘라 보임)
    p.append(card2(72, 92, 'var(--gold-t)'));
    const k = Math.max(1, Math.round(2 * dpr())), pic = B(28, 84, 120, 68, 'var(--row)', 12); pic.style.overflow = 'hidden';
    mailCv = el('canvas', { class: 'pixel', id: 'postCv', style: { position: 'absolute', left: 0, top: 0, width: '120px', height: '68px' } }); mailCv.width = 60 * k; mailCv.height = 34 * k;
    pic.append(mailCv);
    const now = new Date();
    p.append(pic, T('다음 배달', { x: 162, cy: 98, fs: 12, c: 'var(--sub)' }), T((now.getTime() < at8(now) ? '오늘' : '내일') + ' 아침 ' + hourTxt(), { x: 162, cy: 118.5, fs: 16, b: true, id: 'nextPost' }), T('집배원이 또 와요', { x: 162, cy: 137, fs: 12, c: 'var(--sub)' }));
    if (!list.length) { p.append(T('아직 편지가 없어요. 매일 아침 ' + hourTxt() + '에 집배원이 와요.', { cx: 195, y: 200, fs: 13, c: 'var(--sub)' })); p.style.height = '400px'; paint(performance.now() / 1000); return; }
    // "새 편지 N" / "읽은 편지" 두 묶음. 묶음마다 흰 카드 하나, 줄 높이 64, 사이 구분선
    let end = 164;
    [['새 편지 ' + n, list.filter(l => !l.read), 'newTitle'], ['읽은 편지', list.filter(l => l.read), 'readTitle']].forEach(([title, rows, id]) => {
      if (!rows.length) return;
      const y0 = end + 42;
      p.append(groupTitle(title, end + 26.5, id), card2(y0, 64 * rows.length + rows.length - 1));
      rows.forEach((l, i) => {
        const y = y0 + 65 * i;
        p.append(el('button', { class: 'hit letter', 'aria-label': letterTitle(l) + (l.read ? '' : ', 안 읽음'), style: { left: '16px', top: y + 'px', width: '358px', height: '64px' }, onclick: () => { if (!l.read) U.hit('mail'); l.read = true; if (!DEMO) save('settings'); openSheet('letter', l); render(); } }));
        if (i) p.append(B(30, y - 1, 330, 1, LINE));
        if (!l.read) p.append(B(30, y + 28, 8, 8, 'var(--red)', 4, { class: 'box unread-dot' }));
        p.append(B(48, y + 12, 40, 40, 'var(--row)', 12), l.kind === 'sticker' && l.data && l.data.emoji ? T(l.data.emoji, { cx: 68, cy: y + 32, fs: 22, cls: 'emoji' }) : iconAt(LETTER_ICON[l.kind] || 'letter', 4, 68, y + 32));
        p.append(T(letterTitle(l), { x: 98, cy: y + 24, fs: 15, b: !l.read, c: l.read ? '#5E4F4A' : null, cls: 'ltitle' }), T(letterDesc(l), { x: 98, cy: y + 43, fs: 12, c: 'var(--sub)', cls: 'ldesc' }));
        p.append(T(letterDay(l), { r: 360, cy: y + 32, fs: 12, c: 'var(--sub)', cls: 'lday' }));
      });
      end = y0 + 65 * rows.length - 1;
    });
    p.style.height = (end + 76 + 24) + 'px';
    paint(performance.now() / 1000);
  }

  /* ===== 친구 — UI_SPEC 5번. 서버가 없어 지금은 예시(?demo)·테스트 버전에서만 목록이 보임 ===== */
  /*@test*/
  const DEMO_FRIENDS = [{ name: '수민', lv: 4, top: 'cafe', n: 1, visit: '오늘 방문', wall: 'mint' }, { name: '지호', lv: 5, top: null, n: 0, visit: '어제 방문' }, { name: '하은', lv: 2, top: 'pet', n: 1, visit: '3일 전 방문' }];
  // 테스트용 가짜 친구 후보 (차례대로 추가됨). 캐릭터 색은 함께 쓰는 방에 들어올 때 씀
  const FAKE = [{ name: '수민', lv: 4, top: 'cafe', n: 1, hair: '#2b2118', shirt: '#f08a3c', pants: '#5a4a6a' }, { name: '지호', lv: 5, top: null, n: 0, hair: '#8a5a2b', shirt: '#4caf7a', pants: '#3a3a4a' },
    { name: '하은', lv: 2, top: 'pet', n: 1, hair: '#1e1e28', shirt: '#e86a92', pants: '#46506a' }, { name: '도윤', lv: 3, top: 'hobby', n: 1, hair: '#5a3a22', shirt: '#6a7ae0', pants: '#2e2e3a' }, { name: '서연', lv: 1, top: 'shop', n: 2, hair: '#3a2a1e', shirt: '#f2c94c', pants: '#55465a' }];
  function addFakeFriend() {
    const have = new Set(S.test.friends.map(f => f.name)), f = FAKE.find(x => !have.has(x.name));
    if (!f) { toast('예시 친구를 모두 추가했어요'); return; }
    S.test.friends.push(Object.assign({ visit: '방금 친구가 됐어요', since: Date.now() }, f)); save('settings');
    toast('초대 코드를 보냈어요 → ' + f.name + '님이 수락했어요 (테스트)'); render();
  }
  // 함께 쓰는 방: 친구 캐릭터가 내 방에 같이 있음
  function setShared(name) {
    S.test.shared = name; save('settings'); guestFor(name); render(); paint(performance.now() / 1000);
    toast(name ? name + '님이 방에 들어왔어요 (함께 쓰는 방)' : '함께 쓰는 방을 껐어요');
  }
  function guestFor(name) {
    const f = name && FAKE.find(x => x.name === name);
    guest = f ? { hair: f.hair, shirt: f.shirt, pants: f.pants, seed: 3, u: 29, v: 23, act: 'walk', tu: 22, tv: 16, greet: true, until: 0 } : null;
    if (guest && still) { guest.u = 22; guest.v = 16; guest.act = 'wave'; }
  }
  /*@end*/
  /* ===== 진짜 친구 (친구 서버) — 2026-12-24. 데스크톱 앱에서만 켜짐 (claude.ai 링크는 밖의 서버로 나갈 수 없음)
     서버 연결은 src/net.js, 저장 구조와 보안 규칙은 docs/서버_친구.md. 계정(익명)은 친구 초대 시트를 처음 열 때 만듦 */
  const NET = !TEST && !DEMO && !!window.RoomNet && (!!APP || window.ROOM_NET === true);
  const srv = NET ? window.RoomNet.create({ get: () => lsGet('net'), set: v => lsSet('net', v) }, window.ROOM_NET_FETCH) : null;
  const fid = f => f.id || f.name; // 진짜 친구는 서버 번호, 테스트 친구는 이름으로 구분
  const friendBy = id => friendList().find(f => fid(f) === id);
  const FR_COLORS = [['#2b2118', '#f08a3c', '#5a4a6a'], ['#8a5a2b', '#4caf7a', '#3a3a4a'], ['#1e1e28', '#e86a92', '#46506a'], ['#5a3a22', '#6a7ae0', '#2e2e3a'], ['#3a2a1e', '#f2c94c', '#55465a']];
  // 서버에서 받은 친구 한 명 → 앱에서 쓰는 모양. 이상한 값은 여기서 걸러 냄
  function friendFromDoc(d) {
    const r = d.room && typeof d.room === 'object' ? d.room : {}, k = [...String(d.id)].reduce((a, c) => a + c.charCodeAt(0), 0) % FR_COLORS.length, place = {};
    if (r.place && typeof r.place === 'object') Object.keys(SLOTS).forEach(s => { if (furnOf(r.place[s])) place[s] = r.place[s]; });
    return { id: String(d.id), name: (typeof d.name === 'string' && d.name.trim() ? d.name.trim() : '친구').slice(0, 12), since: +d.since || 0, seen: /^\d{4}-\d{2}-\d{2}$/.test(d.seen) ? d.seen : '',
      curtain: !!r.curtain, lv: r.curtain || r.lv == null ? 1 : clampLv(r.lv), top: !r.curtain && TYPES[r.top] ? r.top : null, n: r.curtain ? 0 : Math.max(0, Math.min(3, r.n | 0)), plant: r.curtain ? 0 : Math.max(0, Math.min(12, r.plant | 0)),
      kept: !r.curtain && /^\d{4}-\d{2}-\d{2}$/.test(r.since) ? r.since : '', ym: !r.curtain && isYm(r.ym) ? r.ym : '', place: r.curtain ? {} : place, hair: FR_COLORS[k][0], shirt: FR_COLORS[k][1], pants: FR_COLORS[k][2] };
  }
  /* 내 방 모습 (서버에 올리는 것은 이것이 전부): 방 단계 · 쌓인 지출 물건의 종류와 정도 · 화분 · 유지 시작일 · 몇 월 · 놓인 가구 · 이름 · 마지막 접속일.
     금액 · 저축률 · 수입 · 기록 · 메모 · 통장은 넣지 않음. 커튼을 치면 방 모습은 아예 보내지 않음 */
  function netLook() {
    const c = snapEval(), o = roomOpts({ lv: c.lv, top: c.top, n: c.n });
    return { name: S.net.name, seen: S.daily.key, room: S.prefs.curtain ? { curtain: true } : { lv: o.lv, top: o.top || '', n: o.n | 0, plant: o.plant | 0, since: S.daily.since, ym: S.daily.ym, place: Object.assign({}, S.furn.place) } };
  }
  const netLog = (id, row) => { const a = S.net.logs[id] = (S.net.logs[id] || []).concat([row]).slice(-20); return a; };
  const NET_MSG = { offline: '인터넷에 연결되지 않았어요. 잠시 뒤에 다시 해 주세요', server: '서버에 연결하지 못했어요. 잠시 뒤에 다시 해 주세요', denied: '서버가 받아 주지 않았어요. 잠시 뒤에 다시 해 주세요',
    badcode: '코드는 BANG-AB12 처럼 생겼어요. 다시 확인해 주세요', nocode: '없는 코드예요. 다시 확인해 주세요', self: '내 코드예요. 친구에게 받은 코드를 넣어 주세요', already: '이미 친구예요' };
  const netMsg = e => NET_MSG[e && e.code] || NET_MSG.server;
  let netBusy = false, netAt = 0, netDay = '';
  // 서버와 맞추기: 내 방 모습이 바뀌었으면 올리고, 친구 목록 · 친구 방 모습 · 받은 스티커를 받아 옴. 10분에 한 번까지만 (force 면 바로)
  async function netSync(force) {
    if (!NET || !S.net.on || netBusy || frozen || !S.daily) return;
    if (!force && S.daily.key === netDay && Date.now() - netAt < 10 * 60000) return; // 아침에 방이 바뀐 날은 바로
    netBusy = true; netAt = Date.now(); netDay = S.daily.key;
    try {
      const m = await srv.me(); let ch = S.net.code !== m.code; S.net.code = m.code;
      if (!S.net.name) { const d = await srv.mine(); if (d && typeof d.name === 'string' && d.name.trim()) { S.net.name = d.name.trim().slice(0, 8); ch = true; } } // 기록을 지운 뒤: 서버에 남은 내 이름을 되찾음
      const look = netLook(), sig = JSON.stringify(look);
      if (sig !== S.net.pushed) { await srv.push(look); S.net.pushed = sig; ch = true; }
      const fr = (await srv.friends()).map(friendFromDoc);
      if (JSON.stringify(fr) !== JSON.stringify(S.net.friends)) { S.net.friends = fr; ch = true; }
      U.friends(fr.length);
      const box = await srv.inbox();
      if (box.length) {
        const have = new Set(S.letters.map(l => l.key));
        box.forEach(b => {
          const f = fr.find(x => x.id === b.from), e = b.kind === 'sticker' && oneEmoji(b.emoji);
          if (!f || !e || have.has('net-' + b.id)) return;
          S.letters.push({ id: uid(), kind: 'sticker', key: 'net-' + b.id, title: f.name + '님의 스티커 편지', at: Date.now(), read: false, posted: false, data: { emoji: e } });
          netLog(f.id, { emoji: e, text: '스티커를 받았어요', date: shortToday() });
        });
        save('settings'); await srv.ack(box.map(b => b.id)); ch = true; // 편지함에 넣고 저장한 뒤에 서버에서 지움
      }
      if (ch) { save('settings'); if (!sheet && !dialogOpen()) render(); else if (sheet && sheet.kind === 'invite') renderSheet(); }
    } catch (e) { /* 인터넷이 없으면 마지막으로 받은 모습 그대로 둠 */ } finally { netBusy = false; }
  }
  /* s7 친구 초대 (UI_SPEC 9번, 시트 y 236부터). 테스트 버전은 예시 친구, 데스크톱 앱은 진짜 친구 */
  let inviteMode = 'friend';
  function inviteSheet(inner) {
    const o = -236, myCode = NET ? S.net.code || '· · · ·' : TEST_CODE;
    if (NET && !S.net.code) { S.net.on = true; netSync(true); } // 처음 열 때: 계정과 초대 코드를 만듦
    inner.append(T('친구 초대', { x: 24, y: 262 + o, fs: 20, b: true }), T('코드를 주고받으면 서로의 방을 구경할 수 있어요', { x: 24, y: 294 + o, fs: 13, c: 'var(--sub)' }));
    inner.append(B(20, 326 + o, 350, 104, 'var(--row)', 16), T('내 초대 코드', { x: 36, y: 344 + o, fs: 12, c: 'var(--sub)' }), T(myCode, { x: 36, y: 366 + o, fs: 26, b: true, id: 'myCode' }));
    const copy = async (txt, done) => { if (NET && !S.net.code) return toast('초대 코드를 만드는 중이에요. 잠시 뒤에 다시 눌러 주세요'); try { await navigator.clipboard.writeText(txt); } catch (e) { } toast(done); };
    inner.append(el('button', { class: 'hit', id: 'codeCopy', style: { left: '242px', top: (384 + o) + 'px', width: '60px', height: '30px', background: '#fff', borderRadius: '12px' }, onclick: () => copy(myCode, '초대 코드를 복사했어요' + (TEST ? ' (테스트)' : '')) }, T('복사', { cx: 30, cy: 15, fs: 13, b: true })));
    inner.append(el('button', { class: 'hit', id: 'codeShare', style: { left: '310px', top: (384 + o) + 'px', width: '48px', height: '30px', background: 'var(--red)', borderRadius: '12px' }, onclick: () => NET ? copy('방구석 가계부에서 친구 해요! 내 초대 코드: ' + myCode, '초대 글을 복사했어요. 친구에게 붙여 넣어 보내 주세요') : toast('공유하기는 앱으로 나올 때 열려요 (테스트)') }, T('공유', { cx: 24, cy: 15, fs: 13, b: true, c: '#fff' })));
    let nameIn = null;
    if (NET) { // "초대 방식" 자리: 같은 방 쓰기는 다음 테스트로 미뤄서, 친구에게 보일 이름을 적는 칸을 둠 (HANDOFF 96번, 임시 모양)
      inner.append(T('친구에게 보일 내 이름', { x: 24, y: 456 + o, fs: 13, b: true }));
      nameIn = el('input', { class: 'code-in', id: 'netName', maxlength: 8, autocomplete: 'off', placeholder: '예: 임수 (8자까지)', 'aria-label': '친구에게 보일 내 이름', value: S.net.name, style: { top: (480 + o) + 'px', width: '350px' } });
      nameIn.addEventListener('change', () => { const v = nameIn.value.trim().slice(0, 8); if (v !== S.net.name) { S.net.name = v; save('settings'); netSync(true); } });
      inner.append(nameIn, T('친구의 우리 아파트 이름표에 이 이름이 보여요', { x: 24, y: 538 + o, fs: 12, c: 'var(--sub)' }));
    } else {
      inner.append(T('초대 방식', { x: 24, y: 456 + o, fs: 13, b: true }));
      [['friend', '친구로', '서로 방 구경, 스티커·선물', 24], ['shared', '같은 방 쓰기', '둘이 한 방에서 같이 살아요', 199]].forEach(([k, n, d, x]) => {
        const on = inviteMode === k;
        inner.append(el('button', { class: 'hit', id: 'invite-' + k, 'aria-pressed': String(on), style: { left: x + 'px', top: (480 + o) + 'px', width: '167px', height: '68px', background: on ? 'var(--red-t)' : 'var(--row)', borderRadius: '16px' }, onclick: () => { inviteMode = k; renderSheet(); } },
          T(n, { x: 14, y: 20, fs: 14, b: true, c: on ? 'var(--red)' : null }), T(d, { x: 14, y: 44, fs: 11, c: on ? 'var(--red)' : 'var(--sub)' })));
      });
    }
    inner.append(T('받은 코드 넣기', { x: 24, y: 580 + o, fs: 13, b: true }));
    const code = el('input', { class: 'code-in', id: 'codeIn', maxlength: 12, autocomplete: 'off', placeholder: '예: BANG-3MX8', 'aria-label': '받은 코드', style: { top: (604 + o) + 'px' } });
    let joining = false;
    const join = async () => {
      if (!code.value.trim()) { toast('받은 코드를 적어 주세요'); code.focus(); return; }
      if (NET) {
        const nm = nameIn.value.trim().slice(0, 8);
        if (!nm) { toast('친구에게 보일 내 이름을 먼저 적어 주세요'); nameIn.focus(); return; }
        if (joining) return; joining = true; S.net.on = true; S.net.name = nm; save('settings');
        try {
          await srv.push(netLook()); S.net.pushed = JSON.stringify(netLook()); // 내 방을 먼저 올려 두어야 친구가 바로 볼 수 있음
          const f = friendFromDoc(await srv.join(code.value, Date.now()));
          S.net.friends = S.net.friends.filter(x => x.id !== f.id).concat([f]); save('settings');
          cleared.add('codeIn'); closeSheet(); toast(f.name + '님과 친구가 됐어요'); render(); netSync(true);
        } catch (e) { toast(netMsg(e)); } finally { joining = false; }
        return;
      }
      /*@test*/
      cleared.add('codeIn'); closeSheet(); addFakeFriend();
      const f = S.test.friends[S.test.friends.length - 1]; if (inviteMode === 'shared' && f) { setShared(f.name); tab = 'home'; render(); }
      /*@end*/
    };
    inner.append(code, el('button', { class: 'hit', id: 'codeJoin', style: { left: '286px', top: (604 + o) + 'px', width: '84px', height: '48px', background: 'var(--track)', borderRadius: '14px' }, onclick: join }, T('들어가기', { cx: 42, cy: 24, fs: 14, b: true })));
    onEnter([code], join);
    inner.append(T('친구에게는 방 모습만 보여요. 금액은 보이지 않아요.', { x: 24, y: 680 + o, fs: 12, c: 'var(--sub)' }));
    inner.style.height = '640px';
  }
  const TEST_CODE = 'BANG-7K2Q';
  /* 스티커 = 이모지 하나 (2026-12-09 결정: 기기에 있는 이모지 전체, 횟수 제한 없음, 글은 못 씀).
     자주 쓰는 것은 바로 누르고, 나머지는 기기 이모지 키보드(Windows: 윈도우 키 + . / Mac: Ctrl + Cmd + Space)로 넣음 */
  const QUICK_EMOJI = ['😊', '😂', '🥰', '😎', '🥳', '😭', '😡', '🤔', '👍', '👏', '🙏', '💪', '❤️', '💔', '🔥', '✨', '🎉', '🎁', '💰', '🍀', '🐶', '☕', '🍕', '💤'];
  function oneEmoji(t) {
    t = (t || '').trim(); if (!t) return null;
    const parts = typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(t)].map(x => x.segment) : [t];
    if (parts.length !== 1) return null;
    const g = parts[0];
    if (/\u20E3/.test(g)) return g;                                   // 키캡 1️⃣ #️⃣
    if (!/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g)) return null;
    if (/[\p{L}\p{N}]/u.test(g.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, ''))) return null;  // 글자·숫자가 섞이면 안 됨
    return g;
  }
  function stickerSheet(f, id) {
    const fr = friendBy(id), name = fr ? fr.name : '';
    f.append(el('h2', { class: 'sheet-title', style: { padding: 0 } }, name + '님에게 스티커'), el('p', { class: 'sub' }, '이모지 하나를 골라 보내요. 글은 쓸 수 없어요.'));
    let sending = false;
    const send = async e => {
      if (!fr || sending) return;
      if (NET) { sending = true; try { await srv.sticker(fr.id, e, Date.now()); } catch (x) { sending = false; return toast(netMsg(x)); } netLog(fr.id, { emoji: e, text: '스티커를 보냈어요', date: shortToday() }); }
      else (fr.log = fr.log || []).push({ emoji: e, text: '스티커를 보냈어요', date: shortToday() });
      save('settings'); closeSheet(); toast(name + '님에게 ' + e + ' 스티커를 보냈어요' + (TEST ? ' (테스트)' : '')); friendDeed('sticker'); render();
    };
    const grid = el('div', { class: 'emoji-grid', id: 'emojiGrid' });
    QUICK_EMOJI.forEach(e => grid.append(el('button', { type: 'button', class: 'emoji-btn', 'aria-label': e + ' 보내기', onclick: () => send(e) }, e)));
    f.append(grid);
    const inp = el('input', { id: 'emojiIn', placeholder: '다른 이모지 (윈도우 키 + . · Mac: Ctrl + Cmd + Space)', 'aria-label': '다른 이모지', maxlength: 16 });
    f.append(formOf([inp], '보내기', () => { const e = oneEmoji(inp.value); if (!e) return '이모지 하나만 넣어 주세요'; send(e); }));
    f.append(el('p', { class: 'sub' }, '스티커는 몇 번이든 보낼 수 있어요. 받는 사람 기기에 따라 이모지 모양이 조금 달라 보여요.'));
  }
  // s8 친구 방 구경 (UI_SPEC 9번). 하단 탭은 그대로, 방은 홈과 같은 y 70
  function renderFriendRoom(p, f) {
    p.append(el('button', { class: 'hit', id: 'friendBack', 'aria-label': '뒤로', style: { left: '8px', top: '14px', width: '36px', height: '44px' }, onclick: () => { friendView = null; render(); } }), T('‹', { x: 20, y: 22, fs: 24 }), T(f.name + '의 방', { x: 44, y: 24, fs: 20, b: true, id: 'friendTitle' }));
    const days = Math.max(1, Math.round((Date.now() - (f.since || Date.now())) / DAY) + 1), real = !!f.id; // real = 서버에서 받은 진짜 친구
    p.append(el('span', { class: 'badge', style: { position: 'absolute', right: '20px', top: '26px', background: 'var(--row)', color: 'var(--sub)' } }, '친구 ' + days + '일째'));
    const k = Math.max(1, Math.floor(2 * dpr() + 1e-6)), c = el('canvas', { class: 'pixel', id: 'friendRoom', style: { position: 'absolute', left: (195 - R.W * k / dpr() / 2) + 'px', top: '70px', width: R.W * k / dpr() + 'px', height: R.H * k / dpr() + 'px' } });
    c.width = R.W * k; c.height = R.H * k; const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    const fc = { hair: f.hair, shirt: f.shirt, pants: f.pants, seed: 5, u: 20, v: 14, act: 'idle', until: 0 };
    const furn = real ? Object.keys(f.place || {}).map(s => ({ key: f.place[s], x: SLOTS[s][1], y: SLOTS[s][2], kind: SLOTS[s][0] })) : null;
    x.drawImage(freshRoom(R.render({ lv: f.lv, top: f.top, n: f.n, plant: real ? f.plant || 1 : 6, furn, chars: f.curtain ? [] : [fc], env: envNow(), yard: true }, 0)), 0, 0, R.W, R.H, 0, 0, c.width, c.height);
    // 커튼을 친 친구: 방 모습이 서버에 없어서 기본 방만 그리고 글로 알림 (커튼 그림 r41 은 아직 — HANDOFF 97번)
    p.append(c, T(f.curtain ? '커튼을 쳐 두었어요' : NAME(f.lv), { x: 20, y: 338, fs: 22, b: true, id: 'friendRoomName' }));
    const gap = real && f.seen ? dayNum(S.daily ? S.daily.key : f.seen) - dayNum(f.seen) : 0, seenTxt = !real || gap <= 0 ? '오늘 방문' : gap === 1 ? '어제 방문' : gap + '일 전 방문';
    if (!real || f.seen) p.append(el('span', { class: 'badge' + (gap <= 0 ? ' gold' : ''), id: 'friendSeen', style: Object.assign({ position: 'absolute', right: '20px', top: '344px' }, gap <= 0 ? {} : { background: 'var(--row)', color: 'var(--sub)' }) }, seenTxt));
    const kept = real ? (f.kept && f.seen ? Math.max(1, dayNum(f.seen) - dayNum(f.kept) + 1) : 0) : f.streak || 3;
    p.append(T(f.curtain ? '지금은 방을 볼 수 없어요' : real && !kept ? '아직 방 소식이 오지 않았어요' : moOf(real && f.ym ? f.ym : NOW_YM) + '월 · ' + kept + '일째 유지 중', { x: 20, y: 372, fs: 13, c: 'var(--sub)', id: 'friendKept' }));
    p.append(card(402, 118), T('주고받은 것', { x: 36, y: 420, fs: 15, b: true }));
    const log = (real ? S.net.logs[f.id] || [] : f.log || []).slice(-2).reverse(); if (!log.length) log.push({ icon: 'smile', text: '아직 주고받은 게 없어요', date: '' });
    log.forEach((r, i) => p.append(r.emoji ? T(r.emoji, { cx: 44, cy: 458 + 32 * i, fs: 18, cls: 'emoji' }) : iconAt(r.icon, 3, 44, 458 + 32 * i), T(r.text, { x: 64, cy: 458 + 32 * i, fs: 13 }), T(r.date, { r: 354, cy: 458 + 32 * i, fs: 12, c: 'var(--sub)' })));
    const btn2 = (id, x, bg, ic, label, tint, fn) => { const b = el('button', { class: 'hit', id, style: { left: x + 'px', top: '540px', width: '171px', height: '48px', background: bg, borderRadius: '14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', fontSize: '15px', fontWeight: 700, color: tint || 'var(--ink)' }, onclick: fn }); const i = icon(ic, 3, tint); i.style.position = 'static'; b.append(i, label); return b; };
    p.append(btn2('sendSticker', 20, 'var(--track)', 'smile', '스티커 보내기', null, () => openSheet('sticker', fid(f))));
    if (!real) { // 선물하기는 아직 테스트 버전에서만 (서버로 실제 보내기는 다음 단계)
      p.append(btn2('sendGift', 199, 'var(--red)', 'gift', '선물하기', '#fff', () => { giftSel = null; openSheet('gift', f.name); }));
      p.append(T('선물은 친구마다 하루에 1번 보낼 수 있어요', { cx: 195, cy: 612, fs: 12, c: 'var(--sub)', id: 'giftRule' }));
    } else p.append(T('스티커는 친구의 편지함으로 전해져요', { cx: 195, cy: 612, fs: 12, c: 'var(--sub)', id: 'giftRule' }));
    p.style.height = '700px';
  }
  const friendList = () => { /*@test*/ if (TEST) return S.test.friends; if (DEMO) return DEMO_FRIENDS; /*@end*/ return NET ? S.net.friends : []; };
  // 방 단계 칩 색 (UI_SPEC 11번 r5): [면, 글자]
  const LVCHIP = { '-1': ['#FCE8E5', '#E2483D'], 0: ['#FCE8E5', '#E2483D'], 1: ['#EFE9DD', '#827369'], 2: ['#E7ECF7', '#4A64A8'], 3: ['#FDECD6', '#C9650A'], 4: ['#E2F4E4', '#2F9E4F'], 5: ['#FAF0CD', '#966E00'], 6: ['var(--blue-t)', 'var(--blue)'], 7: ['var(--purple-t)', 'var(--purple)'] };
  /* ===== 친구 탭 "우리 아파트" — UI_SPEC 12-2 (r20~r26, 2026-12-10 확정) =====
     친구 방(1배, 방만)을 위 줄부터 2개씩 계단처럼 쌓고, 아래로 바깥 벽을 내려 한 채로 보이게. 큰 잔디 한 장 + 나무 3그루 + 친구 수만큼 걷는 사람.
     그리는 식은 docs/ui/ref/apt_scene.py 를 그대로 옮김 (잔디 점·사람 길의 난수만 다름).
     그림 파일(나무·사람·옥상·문·창문·빈 땅)은 src/art/apt_*.png. assets/ 에 같은 이름을 넣으면 그 그림을 씀 */
  const APT = { W: 386, BASE: 16, FL: 94, RISE: 62, DROP: 18, NF: 120, LOOP: 17 };
  const rgbOf = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const APT_WALL = { l: [rgbOf('#D2B48C'), rgbOf('#B9966E')], r: [rgbOf('#B8966C'), rgbOf('#9C7B55')] }; // [면, 어두운 줄]
  const APT_SHIRT = { 4: 0, 5: 1, 2: 2, 6: 3, '-1': 4, 3: 5, 7: 6 }; // apt_person_colors 의 줄 (방 단계별 옷 색). 0·1단계는 #BEB2A5 로 칠함
  const aptArt = k => ASSET_MAP[k] || ART_MAP[k];
  const rng = seed => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const roomTile = f => { // 친구 방 조각 130×126 (방만, 1배) — 월별 방 썸네일과 같은 자리
    const c = document.createElement('canvas'); c.width = 130; c.height = 126; const x = c.getContext('2d');
    x.drawImage(roomImage({ lv: f.lv, top: f.top, n: f.n, plant: 6 }, false), -Math.round(85.5 - 65), -Math.round(58 - 63));
    return x.getImageData(0, 0, 130, 126).data;
  };
  function buildApt(list, deco) {
    const { W, BASE, FL, RISE, DROP, NF } = APT;
    const rows = []; for (let i = 0; i < list.length; i += 2) rows.push(list.slice(i, i + 2));
    const nr = rows.length, units = [{ roof: true, x: 64, r: -1 }];
    rows.forEach((row, r) => { let xs = r % 2 === 0 ? [0, 128] : [64, 192]; if (row.length === 1) xs = r % 2 === 0 ? [128] : [64]; row.forEach((f, i) => units.push({ f, x: xs[i], r })); });
    const key = (a, b) => a + ',' + b, cells = {};
    units.forEach(u => { u.a = Math.floor((u.x / 64 + u.r) / 2); u.b = Math.floor((u.r - u.x / 64) / 2); cells[key(u.a, u.b)] = u; });
    const A = units.map(u => u.a), Bs = units.map(u => u.b), a0 = Math.min(...A), a1 = Math.max(...A) + 1, b0 = Math.min(...Bs), b1 = Math.max(...Bs) + 1;
    const m = Math.min(0.75, Math.max(0.4, (W / 64 - (a1 - a0) - (b1 - b0)) / 2 - 0.01));
    let ga0 = a0 - m, ga1 = a1 + m, gb0 = b0 - m, gb1 = b1 + m;
    const xs_ = units.filter(u => !u.roof).map(u => u.x), bc = (Math.min(...xs_) + Math.max(...xs_) + 130) / 2, OX = Math.round(W / 2 - bc);
    const df = Math.round((2 * (bc - 64.5) / 64 - ((ga0 + ga1) - (gb0 + gb1))) * 10) / 10; // 잔디도 건물 가운데에 맞춤
    if (df > 0) ga1 += df; else gb1 -= df;
    const G0 = 96 + BASE + RISE * (nr - 1), X0 = OX + 64.5, Y0 = G0 + 52, C = (a, b) => [X0 + 64 * (a - b), Y0 + 32 * (a + b)];
    const H = Math.floor(C(ga1, gb1)[1]) + 12, px = new Uint8ClampedArray(W * H * 4);
    const set = (X, Y, c) => { if (X < 0 || Y < 0 || X >= W || Y >= H) return; const i = (Y * W + X) * 4; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255; };
    // ---- 잔디: 큰 마름모 한 장 (앞쪽 두 변 아래로 어두운 풀 2 → 흙 5 → 어두운 흙 2) ----
    const dia = (X, Y, off, e) => { const u = (X - X0) / 64, v = (Y + 0.5 - off - Y0) / 32, a = (u + v) / 2, b = (v - u) / 2; return a >= ga0 + e && a < ga1 - e && b >= gb0 + e && b < gb1 - e; };
    const GR = [[9, rgbOf('#7E5C3A')], [7, rgbOf('#A07850')], [2, rgbOf('#6FAE52')], [0, rgbOf('#93CE6E')]], EDGE = rgbOf('#A6DB82');
    const topM = new Uint8Array(W * H); // 1 = 잔디 윗면, 2 = 가장자리 띠
    for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
      GR.forEach(([off, c]) => { if (dia(X, Y, off, 0)) set(X, Y, c); });
      if (dia(X, Y, 0, 0)) { const edge = !dia(X, Y, 0, 0.06); topM[Y * W + X] = edge ? 2 : 1; if (edge) set(X, Y, EDGE); }
    }
    let rnd = rng(3); const ri = n => Math.floor(rnd() * n), pick = arr => arr[ri(arr.length)];
    const DOTS = ['#7DB95C', '#7DB95C', '#A6DB82', '#86C463'].map(rgbOf), FLOWER = ['#FFFFFF', '#FFE27A', '#F7A8C8'].map(rgbOf), STEM = rgbOf('#5E9A45');
    for (let i = 0; i < 700; i++) { const X = ri(W), Y = ri(H); if (topM[Y * W + X] === 1) set(X, Y, pick(DOTS)); }
    for (let i = 0; i < 16; i++) {
      const X = 2 + ri(W - 4), Y = 2 + ri(H - 4);
      if (topM[Y * W + X] === 1 && topM[(Y + 1) * W + X] && topM[Y * W + X + 1]) { const c = pick(FLOWER); set(X, Y, c); set(X + 1, Y, c); set(X, Y + 1, STEM); }
    }
    // ---- 건물: 뒤 줄부터 (바깥 벽 먼저, 방 그림을 그 위에) ----
    const cand = units.filter(u => !u.roof && nr - 1 - u.r >= 1 && !cells[key(u.a + 1, u.b)]).sort((p, q) => (q.r - p.r) || (q.x - p.x)); // 가장 낮은 층, 같으면 가장 오른쪽
    const door = cand[0] || null, roofArt = aptArt('apt_roof'), winArt = aptArt('apt_window'), doorArt = aptArt('apt_door');
    const artPx = (a, x, y) => { if (!a || x < 0 || y < 0 || x >= a.w || y >= a.h) return null; const i = (y * a.w + x) * 4; return a.data[i + 3] < 128 ? null : [a.data[i], a.data[i + 1], a.data[i + 2]]; };
    const placed = [];
    units.slice().sort((p, q) => (p.r - q.r) || (p.x - q.x)).forEach(u => {
      const roof = !!u.roof, lv = nr - 1 - u.r, y0 = (u.r + 1) * FL + (roof ? DROP : 0), hh = BASE + lv * RISE - (roof ? DROP : 0), XX = OX + u.x;
      const tile = roof ? (roofArt && roofArt.data) : roomTile(u.f); if (!tile) return;
      const at = (x, y) => tile[(y * 130 + x) * 4 + 3] >= 128;
      for (let x = 0; x < 130; x++) {
        let last = -1; for (let y = 125; y >= 0; y--) if (at(x, y)) { last = y; break; }
        if (last < 0) continue;
        const left = x < 65, pal = left ? APT_WALL.l : APT_WALL.r, fx = left ? x : 129 - x;
        const gy = y0 + 86 + Math.floor(Math.min(Math.max(fx, 1), 64) / 2) + hh; // 땅에 닿는 줄: 방 그림 두께와 상관없이 같은 사선에
        for (let Y = y0 + last + 1; Y <= gy; Y++) {
          const up = gy - Y; let c = pal[0];
          const isDoor = u === door && !left && fx >= 36 && fx <= 52 && up <= 40;
          if (up <= 1 || up === BASE || up === BASE - 1) c = pal[1];                 // 땅 줄, 기초 줄
          else if (isDoor) c = artPx(doorArt, fx - 36, 40 - up) || c;                  // 문 (창문 하나 자리)
          else if (up > BASE) {
            const so = (up - BASE) % RISE, fl = Math.floor((up - BASE) / RISE);
            if (so <= 1 && fl > 0) c = pal[1];                                         // 층 구분 줄
            else if (so >= 16 && so <= 42) {
              const wins = u === door && !left && fl === 0 ? [12] : [12, 38];          // 문이 있는 면의 맨 아래층은 창문 1개
              wins.forEach(p => { if (fx >= p && fx <= p + 12) c = artPx(winArt, fx - p + ((u.x + p + lv) % 3 ? 0 : 15), 42 - so) || c; });
            }
          }
          set(XX + x, Y, c);
        }
      }
      for (let y = 0; y < 126; y++) for (let x = 0; x < 130; x++) if (at(x, y)) { const i = (y * 130 + x) * 4; set(XX + x, y0 + y, [tile[i], tile[i + 1], tile[i + 2]]); }
      if (!roof) placed.push({ f: u.f, x: XX, y: y0 });
    });
    // ---- 나무 3그루 (건물 뒤에는 두지 않음) + 사람 길 ----
    const cx = (a, b) => C(a, b)[0];
    const tl = [ga0 + m * 0.35, b1 + (gb1 - b1) * 0.4]; while (cx(tl[0], tl[1]) < 20) tl[0] += 0.05;
    const tr = [a1 + (ga1 - a1) * 0.5, gb0 + m * 0.35]; while (cx(tr[0], tr[1]) > W - 20) tr[1] += 0.05;
    const t2 = [tl[0] + 0.42, b1 + (gb1 - b1) * 0.72]; while (cx(t2[0], t2[1]) < 34) t2[0] += 0.05;
    const trees = [[tl, 1], [tr, 0], [t2, 0]].map(([p, k]) => { const [x, y] = C(p[0], p[1]); return { x: Math.floor(x) - 12, y: Math.floor(y) - 32, sy: y, k }; });
    rnd = rng(11); const uni = (lo, hi) => lo + (hi - lo) * rnd(), sign = () => rnd() < 0.5 ? -1 : 1;
    const walk = list.map((f, k) => {
      let p, q;
      if (k % 2 === 0) { const a = a1 + uni(0.14, ga1 - a1 - 0.12); p = [a, uni(b0, gb1 - 0.2)]; q = [a, Math.min(gb1 - 0.15, Math.max(b0 - 0.2, p[1] + sign() * uni(0.7, 1.4)))]; } // 오른쪽 앞 잔디 길
      else { const b = b1 + uni(0.14, gb1 - b1 - 0.12); p = [uni(a0 + 0.6, ga1 - 0.2), b]; q = [Math.min(ga1 - 0.15, Math.max(a0 - 0.2, p[0] + sign() * uni(0.7, 1.4))), b]; }           // 왼쪽 앞 잔디 길
      return { lv: f.lv, p, q, ph: ri(NF), kind: pick(['sit', 'hop', 'both']) };
    });
    // ---- 주변 장식 (UI_SPEC 13-10, r43): 받은 장식만. 꽃밭 · 분수 · 놀이터 = 왼쪽 앞 잔디, 가로등 · 벤치 = 오른쪽 앞 잔디, 지붕 깃발 = 옥상 위, 간판 = 문 옆 ----
    const decos = [], has = k => !!(deco && deco[k]), dput = (k, a, b) => { if (!has(k)) return; const [x, y] = C(a, b); decos.push({ key: k, x: Math.floor(x), y: Math.floor(y), sy: y }); };
    const la = q => a0 + (a1 - a0) * q, lb = b1 + (gb1 - b1) * 0.55, ra = a1 + (ga1 - a1) * 0.55, rb = q => b0 + (b1 - b0) * q;
    dput('apt_deco_flowerbed', la(0.82), lb); dput('apt_deco_fountain', la(0.55), lb); dput('apt_deco_playground', la(0.27), lb);
    dput('apt_deco_lamp', ra, rb(0.86)); dput('apt_deco_bench', ra, rb(0.58));
    if (has('apt_deco_roof_flag')) decos.push({ key: 'apt_deco_roof_flag', x: OX + 64 + 65, y: DROP + 30 + 42, sy: 1e9 });
    if (has('apt_deco_sign')) {
      if (door) { const lv = nr - 1 - door.r, gy = (door.r + 1) * FL + 86 + 14 + BASE + lv * RISE; decos.push({ key: 'apt_deco_sign', x: OX + door.x + 129 - 20, y: gy + 14, sy: gy + 14 }); }
      else dput('apt_deco_sign', ra, rb(1.05));
    }
    return { W, H, px, placed, trees, walk, C, decos };
  }
  /* 한 바퀴(NF 프레임) 안에서: 걸어감 → 멈춤 → (점프 두 번) → 돌아섬 → 걸어 돌아옴 → (앉아 쉼) → 일어섬. [프레임, 진행 0~1, 위로 뜬 px, 방향] */
  const HOP = [0, -2, -3, -3, -2, 0];
  function aptStep(t, kind) {
    const NF = APT.NF, u = t / NF;
    if (u < 0.30) return [Math.floor(t / 3) % 2, u / 0.30, 0, 1];
    if (u < 0.36) return [2, 1, 0, 1];
    if (u < 0.46) { const k = t - Math.floor(0.36 * NF); return [2, 1, (kind === 'hop' || kind === 'both') && k < 2 * HOP.length ? HOP[k % HOP.length] : 0, 1]; }
    if (u < 0.50) return [2, 1, 0, -1];
    if (u < 0.80) return [Math.floor(t / 3) % 2, 1 - (u - 0.50) / 0.30, 0, -1];
    if (u < 0.96) return [kind === 'sit' || kind === 'both' ? 3 : 2, 0, 0, -1];
    return [2, 0, 0, 1];
  }
  let apt = null; // { key, scene, cv(보이는 캔버스), buf, img }
  function aptPaint(t) {
    if (!apt || !apt.cv || !apt.cv.isConnected) return;
    const s = apt.scene, { W, H } = s, d = apt.img.data; d.set(s.px);
    const tree = aptArt('apt_tree'), ppl = aptArt('apt_person_colors'), f = still ? 0 : Math.floor(t / (APT.LOOP / APT.NF));
    const blitA = (a, sx, sy, w, h, X, Y, flip, tint) => { if (!a) return; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = ((sy + y) * a.w + sx + (flip ? w - 1 - x : x)) * 4; if (a.data[i + 3] < 128) continue;
      const DX = X + x, DY = Y + y; if (DX < 0 || DY < 0 || DX >= W || DY >= H) continue; const o = (DY * W + DX) * 4;
      let r = a.data[i], g = a.data[i + 1], b = a.data[i + 2]; if (tint && r === 79 && g === 184 && b === 102) { r = 190; g = 178; b = 165; }
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
    } };
    const items = s.trees.map(tr => ({ sy: tr.sy, draw: () => blitA(tree, tr.k * 24, 0, 24, 34, tr.x, tr.y) }));
    (s.decos || []).forEach(dc => { const a = aptArt(dc.key); if (a) items.push({ sy: dc.sy, draw: () => blitA(a, 0, 0, a.w, a.h, dc.x - Math.floor(a.w / 2), dc.y - a.h) }); });
    s.walk.forEach(w => {
      const st = still ? [2, 0, 0, 1] : aptStep((f + w.ph) % APT.NF, w.kind);
      const a = w.p[0] + (w.q[0] - w.p[0]) * st[1], b = w.p[1] + (w.q[1] - w.p[1]) * st[1]; let [x, y] = s.C(a, b); x = Math.min(W - 8, Math.max(8, x));
      const flip = (s.C(w.q[0], w.q[1])[0] - s.C(w.p[0], w.p[1])[0]) * st[3] < 0, row = APT_SHIRT[w.lv];
      items.push({ sy: y, draw: () => blitA(ppl, st[0] * 8, (row == null ? 0 : row) * 13, 8, 13, Math.floor(x) - 4, Math.floor(y) - 12 + st[2], flip, row == null) });
    });
    items.sort((p, q) => p.sy - q.sy).forEach(it => it.draw());
    apt.bctx.putImageData(apt.img, 0, 0);
    const c = apt.cv.getContext('2d'); c.imageSmoothingEnabled = false; c.clearRect(0, 0, apt.cv.width, apt.cv.height); c.drawImage(apt.buf, 0, 0, W, H, 0, 0, apt.cv.width, apt.cv.height);
  }
  function aptCanvas(list) {
    const key = JSON.stringify([list.map(f => [f.name, f.lv, f.top, f.n, f.id]), Object.keys(S.furn.deco).sort(), Object.keys(ART_MAP).length, Object.keys(ASSET_MAP).length, R.hasArt('room_jail_shell'), JSON.stringify(R.getLayout ? R.getLayout() : 0)]);
    if (!apt || apt.key !== key) {
      const scene = buildApt(list, S.furn.deco), buf = document.createElement('canvas'); buf.width = scene.W; buf.height = scene.H;
      const bctx = buf.getContext('2d'); apt = { key, scene, buf, bctx, img: bctx.createImageData(scene.W, scene.H) };
    }
    const k = Math.max(1, Math.round(dpr())), s = apt.scene;
    apt.cv = el('canvas', { class: 'pixel', id: 'aptCv', role: 'img', 'aria-label': '친구 ' + list.length + '명의 방을 모은 아파트', style: { position: 'absolute', left: '2px', width: s.W + 'px', height: s.H + 'px' } });
    apt.cv.width = s.W * k; apt.cv.height = s.H * k;
    return apt.cv;
  }
  // 아파트 이름 바꾸기 팝업 (r25). 이름은 나에게만 보임, 최대 10자
  function aptRename() {
    const old = $('#aptAsk'); if (old) old.remove();
    let done = () => { };
    const inp = el('input', { id: 'aptNameIn', maxlength: 10, value: aptName(), 'aria-label': '아파트 이름', autocomplete: 'off' }), cnt = el('span', { id: 'aptNameCnt' });
    const count = () => { cnt.textContent = [...inp.value].length + ' / 10'; };
    const saveIt = () => { const v = inp.value.trim().slice(0, 10); S.aptName = v || null; save('settings'); done(); toast('아파트 이름을 ' + (v ? '"' + v + '"' + josaRo(v) + ' 바꿨어요' : '처음 이름으로 돌렸어요')); render(); };
    inp.addEventListener('input', count); onEnter([inp], saveIt);
    const box = el('div', { id: 'aptAsk', role: 'dialog', 'aria-modal': 'true', 'aria-label': '아파트 이름' }, el('div', { class: 'apt-card' },
      el('b', { class: 'h' }, '아파트 이름'), el('p', null, '우리 아파트에 이름을 지어 주세요'), el('label', { class: 'apt-in' }, inp, cnt),
      el('div', { class: 'pair' }, el('button', { type: 'button', class: 'btn', id: 'aptNo', onclick: () => done() }, '취소'), el('button', { type: 'button', class: 'btn primary', id: 'aptOk', onclick: saveIt }, '저장'))));
    done = modal(box); count(); setTimeout(() => { inp.focus(); try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) { } }, 30);
  }
  const aptName = () => S.aptName || '우리 아파트';
  function renderFriends() {
    const p = $('#p-friends'); p.replaceChildren();
    const fv = (TEST || NET) && friendView && friendBy(friendView);
    if (fv) return renderFriendRoom(p, fv);
    friendView = null;
    p.append(T('친구', { x: 20, y: 22, fs: 22, b: true }));
    p.append(el('button', { class: 'btn-sm', id: 'inviteBtn', style: { position: 'absolute', right: '20px', top: '26px', height: '32px', borderRadius: '16px' }, onclick: () => {
      if (TEST || NET) return openSheet('invite');
      guest = guest ? null : { hair: '#2b2118', shirt: '#f08a3c', pants: '#5a4a6a', seed: 3, u: 29, v: 23, act: 'walk', tu: 22, tv: 16, greet: true, until: 0 };
      if (guest && still) { guest.u = 22; guest.v = 16; guest.act = 'wave'; }
      toast(guest ? '초대 예시: 방에 손님 캐릭터가 함께 보여요' : '초대 예시를 껐어요'); paint(performance.now() / 1000);
    } }, '+ 친구 초대'));
    const SOC = TEST || NET, list = friendList(), shared = TEST ? S.test.shared : DEMO ? '민지' : null; // SOC = 친구 방에 들어갈 수 있는 판
    if (NET) netSync();
    let ny = 80; // 아파트 이름 줄 가운데 y (함께 쓰는 방 카드가 있으면 그 아래 161)
    if (shared) {
      p.append(card2(72, 62, 'var(--gold-t)'), T('함께 쓰는 방', { x: 32, cy: 92, fs: 12, b: true, c: 'var(--gold-ink)' }), T(shared + '님과 같은 방을 쓰고 있어요', { x: 32, cy: 111, fs: 15, b: true, id: 'sharedTxt' }), T('›', { r: 358, cy: 102, fs: 20, c: 'var(--gold-ink)' }));
      p.append(el('button', { class: 'hit', 'aria-label': '함께 쓰는 방 보기', style: { left: '16px', top: '72px', width: '358px', height: '62px' }, onclick: () => { tab = 'home'; sel = null; render(); } }));
      ny = 161;
    }
    const nameRow = el('button', { type: 'button', id: 'aptNameBtn', 'aria-label': '아파트 이름 바꾸기 (지금: ' + aptName() + ')', onclick: aptRename, style: { position: 'absolute', left: '20px', top: (ny - 14) + 'px', height: '28px', display: 'flex', alignItems: 'center', gap: '6px', padding: 0 } },
      el('b', { id: 'aptName', style: { fontSize: '16px' } }, aptName()), el('span', { class: 'pencil', 'aria-hidden': 'true' }, '✎'));
    p.append(nameRow, T('친구 ' + list.length + '명', { r: 370, cy: ny, fs: 13, c: 'var(--sub)', id: 'friendCount' }));
    if (!list.length) { // 친구 0명 (r26): 잔디 빈 땅 + 나무 3그루 + 안내 한 줄. 서버 전 본 버전의 친구 탭도 이 화면
      const g = aptArt('apt_ground_empty'), c = el('canvas', { id: 'aptEmpty', class: 'pixel', role: 'img', 'aria-label': '아직 아파트가 없는 잔디밭', style: { position: 'absolute', left: '2px', top: '244px', width: '386px', height: '320px' } });
      c.width = g ? g.w : 386; c.height = g ? g.h : 320; if (g) c.getContext('2d').putImageData(new ImageData(g.data, g.w, g.h), 0, 0); // 그림이 준비되면(loadArt) 다시 그려짐
      p.append(c);
      p.append(T('친구를 초대하면 여기에 아파트가 생겨요', { cx: 195, y: 569, fs: 13, c: 'var(--sub)', id: 'friendsEmpty' }));
      apt = null; p.style.height = '700px'; return;
    }
    if (TEST) { friendCountSeen(list.length); if (!S.furn.mis) { S.furn.mis = { id: nextMission(), done: 0, ok: false, fresh: false, sign: false }; save('settings'); } } // 서버 전: 테스트 버전에서만 친구 · 미션이 있음
    const hasM = !!S.furn.mis, cyA = hasM ? 420 : 458; // 미션 카드가 있으면 아파트는 y 172 ~ 668 가운데 (13-10)
    const cv = aptCanvas(list), s = apt.scene, drawn = s.H - 3 - 70; // 그려진 범위: 옥상 꼭대기(70) ~ 맨 아래 흙
    const top = drawn > (hasM ? 496 : 572) ? 180 - 70 : Math.floor(cyA - (67 + s.H) / 2); // 묶음 가운데를 y 458 에. 너무 길면 옥상을 y 180 에 붙이고 화면을 밀어서 봄
    cv.style.top = top + 'px'; p.append(cv);
    s.placed.forEach(u => {
      const f = u.f, x = 2 + u.x, y = top + u.y;
      p.append(el(SOC ? 'button' : 'div', { class: 'apt-room', 'aria-label': SOC ? f.name + '의 방 구경' : null, style: { left: x + 'px', top: y + 'px' }, onclick: SOC ? () => { friendView = fid(f); friendDeed('visit'); $('#scroller').scrollTop = 0; render(); } : null }));
    });
    s.placed.forEach(u => { // 이름표는 방 그림들보다 위에: 방 단계 색 점 + 이름
      const f = u.f;
      p.append(el(SOC ? 'button' : 'div', { class: 'apt-tag', 'aria-hidden': SOC ? 'true' : null, tabindex: SOC ? -1 : null, style: { left: (2 + u.x + 65) + 'px', top: (top + u.y - 2) + 'px' }, onclick: SOC ? () => { friendView = fid(f); friendDeed('visit'); $('#scroller').scrollTop = 0; render(); } : null },
        el('i', { style: { background: (LVCHIP[f.lv] || LVCHIP[1])[1] } }), f.name));
    });
    const my = Math.max(668, top + s.H - 3 + 12);
    const mc = missionCard(p, my, list.length + 1); // 나를 포함한 사람 수
    p.style.height = Math.max(mc ? 844 : 700, (mc ? my + 64 : top + s.H - 3) + 24 + 76) + 'px';
    aptPaint(performance.now() / 1000);
  }

  /*@test*/
  /* ===== 가구 위치 조정 (테스트 버전 전용 · 개발용) =====
     실제 앱 기능이 아님. 방 그림 속 가구 위치를 눈으로 보며 1픽셀씩 옮기고, 나온 숫자를 room.js 의 LAYOUT_DEFAULT 에 적어 반영함 */
  const LAYOUT_NAMES = { lamp: '탁상 조명', desk: '책상', bed: '침대', rug: '러그', plant: '화분', window: '창문' };
  const SHOW_NAMES = { auto: '단계대로', on: '항상 보이기', off: '숨기기' };
  let layoutKey = 'lamp';
  /* 특별 방(감옥·다이아몬드·우주) 가구: 방 그림을 조각으로 그리므로 하나씩 1픽셀 단위로 옮기거나 숨길 수 있음 (room.js PARTS · LAYOUT.special) */
  const PART_NAMES = {
    jail: { floor_crack: '바닥 금', drain: '배수구', window: '쇠창살 창문', tally: '날짜 세는 표시', leak_right: '물 새는 자국 (오른쪽 벽)', leak_left: '물 새는 자국 (왼쪽 벽)', puddle_1: '물웅덩이 1', puddle_2: '물웅덩이 2', cobweb_corner: '거미줄 (가운데 모서리)', cobweb_left: '거미줄 (왼쪽 끝)', bulb: '알전구', bed: '쇠 침대', toilet: '변기', tray: '식판', ball: '쇠공', bars: '쇠창살', lock: '자물쇠' },
    diamond: { window: '창문', chandelier: '크리스털 샹들리에', bed: '크리스털 침대', pedestal: '벨벳 받침대', rainbow: '무지개 아치', big_diamond: '큰 다이아몬드', crystal_1: '크리스털 기둥 1', crystal_2: '크리스털 기둥 2', crystal_3: '크리스털 기둥 3', crystal_4: '크리스털 기둥 4', crystal_5: '크리스털 기둥 5', crystal_6: '크리스털 기둥 6', gem_1: '작은 다이아몬드 1', gem_2: '작은 다이아몬드 2', gem_3: '작은 다이아몬드 3', gem_4: '작은 다이아몬드 4', gem_5: '작은 다이아몬드 5', gem_6: '작은 다이아몬드 6', gem_7: '작은 다이아몬드 7', gem_8: '작은 다이아몬드 8', rug: '남색 러그' },
    space: { planet: '고리 행성', moon: '달', portal: '차원문', bed: '떠 있는 침대', asteroid_1: '떠 있는 돌 1', asteroid_2: '떠 있는 돌 2', asteroid_3: '떠 있는 돌 3', telescope: '망원경' },
  };
  const partKey = { jail: 'bed', diamond: 'bed', space: 'bed' }; // 방마다 지금 고른 가구
  const specialRoom = () => { const pt = R.PARTS[(preview || { lv: opts.lv }).lv]; return pt ? pt.key : null; };
  const partOf = (L, rk, n) => L.special[rk][n] || { x: 0, y: 0, show: 'on' };
  const layoutText = () => JSON.stringify(R.getLayout());
  function applyLayout(L) { R.setLayout(L); S.test.layout = R.getLayout(); save('settings'); paint(performance.now() / 1000); renderLayoutBar(); }
  function moveLayout(dx, dy) {
    const L = R.getLayout(), rk = specialRoom();
    if (rk) { // 특별 방 가구: 화면 그대로 ↑↓←→ 1픽셀씩
      const m = partOf(L, rk, partKey[rk]); L.special[rk][partKey[rk]] = { x: m.x + dx, y: m.y + dy, show: m.show };
    } else if (layoutKey === 'window') {
      // 창문은 벽을 따라: ←→ 한 칸(화면 2픽셀), ↑↓ 높이 1픽셀. 왼쪽 벽은 방향이 거울처럼 반대
      const w = L.window, side = w.wall === 'left' ? -1 : 1;
      w.a = Math.max(R.WIN_RANGE.a[0], Math.min(R.WIN_RANGE.a[1], w.a + dx * side));
      w.h = Math.max(R.WIN_RANGE.h[0], Math.min(R.WIN_RANGE.h[1], w.h - dy));
    } else {
      // 화면 기준: ↑↓ 1픽셀, ←→ 2픽셀 (아이소메트릭 한 칸의 반)
      const it = L[layoutKey];
      it.u = Math.round((it.u + dx * 0.5 + dy * 0.5) * 2) / 2; it.v = Math.round((it.v - dx * 0.5 + dy * 0.5) * 2) / 2;
    }
    applyLayout(L);
  }
  function openLayoutBar() { tab = 'home'; sel = null; settingsOpen = false; render(); $('#scroller').scrollTop = 0; renderLayoutBar(true); }
  // "이 배치 저장": claude.ai 안에서는 이 아티팩트의 저장소(layout/current)에 저장 → Claude가 읽어서 room.js 에 반영
  async function saveLayout() {
    const data = { layout: R.getLayout(), savedAt: new Date().toISOString() };
    let db = null; try { db = window.claude && window.claude.use ? await timeout(window.claude.use('db'), 10000) : null; } catch (e) { db = null; }
    if (db) {
      try { await timeout(db.doc('layout/current').set(data), 10000); toast('배치를 저장했어요. Claude에게 "배치 반영해줘"라고 말하면 실제 앱에 넣어요'); return; }
      catch (e) { toast('저장하지 못했어요. 숫자를 대신 복사할게요'); }
    }
    const txt = layoutText();
    try { await navigator.clipboard.writeText(txt); toast('여기서는 저장소를 못 써서 숫자를 복사했어요. Claude에게 붙여 주세요'); }
    catch (e) { ask('아래 숫자를 복사해 Claude에게 주세요', '닫기', txt); }
  }
  function renderLayoutBar(show) {
    let bar = $('#layoutBar');
    if (show === false) { if (bar) bar.remove(); preview = null; paint(performance.now() / 1000); return; }
    if (!bar) { bar = el('div', { id: 'layoutBar', role: 'dialog', 'aria-label': '가구 위치 조정 (테스트 전용)' }); $('#screen').append(bar); }
    const L = R.getLayout(), D = R.LAYOUT_DEFAULT, isWin = layoutKey === 'window', pv = preview || { lv: opts.lv, tod: envNow().tod === 'night' || envNow().tod === 'dusk' ? 'night' : 'day' };
    const sel2 = (id, label, items, cur, fn) => { const x = el('select', { id, 'aria-label': label }, ...items.map(([v, t]) => el('option', { value: v, selected: String(v) === String(cur) ? true : null }, t))); x.addEventListener('change', () => fn(x.value)); return x; };
    const arrow = (t, dx, dy, id) => el('button', { type: 'button', class: 'lb-arrow', id, 'aria-label': t, onclick: () => moveLayout(dx, dy) }, t);
    // 두 막대(평소 방 · 특별 방)가 같이 쓰는 머리줄 · 미리 볼 방 줄 · 화살표 묶음
    const top = () => [
      el('div', { class: 'lb-head' }, el('b', null, '가구 위치 조정'), el('span', { class: 'lb-tag' }, '테스트 전용 · 실제 앱에는 없음'), el('button', { type: 'button', class: 'lb-x', id: 'layoutClose', 'aria-label': '닫기', onclick: () => renderLayoutBar(false) }, '×')),
      // 미리 볼 방 단계와 시간 (실제 기록과 상관없이 그림만)
      el('div', { class: 'lb-row' },
        sel2('layoutLv', '미리 볼 방 단계', [-1, 0, 1, 2, 3, 4, 5, 6, 7].map(i => [i, NAME(i)]), pv.lv, v => { preview = { lv: +v, tod: pv.tod }; paint(performance.now() / 1000); renderLayoutBar(); }),
        sel2('layoutTod', '미리 볼 시간', [['day', '낮'], ['night', '밤']], pv.tod, v => { preview = { lv: pv.lv, tod: v }; paint(performance.now() / 1000); renderLayoutBar(); }))];
    const pad4 = () => el('div', { class: 'lb-pad' }, arrow('↑', 0, -1, 'lbUp'), el('div', null, arrow('←', -1, 0, 'lbLeft'), arrow('↓', 0, 1, 'lbDown'), arrow('→', 1, 0, 'lbRight')));
    const rk = R.PARTS[pv.lv] ? R.PARTS[pv.lv].key : null;
    if (rk) return renderPartBar(bar, L, rk, sel2, top, pad4);
    const it = isWin ? L.window : L[layoutKey], d = isWin ? D.window : D[layoutKey];
    const val = isWin ? (L.window.wall === 'left' ? '왼쪽 벽' : '오른쪽 벽') + ', 옆 ' + it.a + ', 높이 ' + it.h + (it.a !== d.a || it.h !== d.h || it.wall !== d.wall ? '' : '  (기본값)')
      : LAYOUT_NAMES[layoutKey] + ': u ' + it.u + ', v ' + it.v + (it.u !== d.u || it.v !== d.v ? '  (기본 u ' + d.u + ', v ' + d.v + ')' : '  (기본값)');
    const hidden = !isWin && (L.show[layoutKey] === 'off' || (L.show[layoutKey] === 'auto' && (layoutKey === 'lamp' || layoutKey === 'rug') && pv.lv < 3));
    bar.replaceChildren(...top(),
      el('div', { class: 'lb-row' },
        el('div', { class: 'lb-col' },
          sel2('layoutPick', '고를 가구', Object.keys(LAYOUT_NAMES).map(k => [k, LAYOUT_NAMES[k]]), layoutKey, v => { layoutKey = v; renderLayoutBar(); }),
          isWin ? el('button', { type: 'button', class: 'btn', id: 'layoutWall', onclick: () => { const L2 = R.getLayout(); L2.window.wall = L2.window.wall === 'left' ? 'right' : 'left'; applyLayout(L2); } }, L.window.wall === 'left' ? '오른쪽 벽으로' : '왼쪽 벽으로')
            : sel2('layoutShow', '보이기', Object.keys(SHOW_NAMES).map(k => [k, SHOW_NAMES[k]]), L.show[layoutKey], v => { const L2 = R.getLayout(); L2.show[layoutKey] = v; applyLayout(L2); })),
        pad4()),
      el('div', { class: 'lb-val', id: 'layoutVal' }, val + (hidden ? ' · 지금 단계에서는 안 보여요' : '')),
      el('div', { class: 'lb-row' },
        el('button', { type: 'button', class: 'btn', id: 'layoutReset', onclick: () => { const L2 = R.getLayout(); if (isWin) L2.window = Object.assign({}, D.window); else { L2[layoutKey] = Object.assign({}, D[layoutKey]); L2.show[layoutKey] = 'auto'; } applyLayout(L2); } }, '이것만 원래대로'),
        el('button', { type: 'button', class: 'btn primary', id: 'layoutSave', onclick: saveLayout }, '이 배치 저장')));
  }

  // 특별 방일 때의 막대: 고를 가구 = 그 방의 조각들, 보이기 = 보이기/숨기기, 값 = 원래 자리에서 옮긴 픽셀
  function renderPartBar(bar, L, rk, sel2, top, pad4) {
    const names = PART_NAMES[rk], key = partKey[rk], m = partOf(L, rk, key), sign = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
    const moved = Object.keys(L.special[rk]).length;
    bar.replaceChildren(...top(),
      el('div', { class: 'lb-row' },
        el('div', { class: 'lb-col' },
          sel2('layoutPick', '고를 가구', Object.keys(names).map(k => [k, names[k] + (L.special[rk][k] ? ' •' : '')]), key, v => { partKey[rk] = v; renderLayoutBar(); }),
          sel2('layoutShow', '보이기', [['on', '보이기'], ['off', '숨기기']], m.show, v => { const L2 = R.getLayout(), q = partOf(L2, rk, key); L2.special[rk][key] = { x: q.x, y: q.y, show: v }; applyLayout(L2); })),
        pad4()),
      el('div', { class: 'lb-val', id: 'layoutVal' }, names[key] + ': ' + (m.x || m.y ? '옆 ' + sign(m.x) + ', 아래 ' + sign(m.y) + ' 픽셀' : '원래 자리') + (m.show === 'off' ? ' · 숨김' : '') + (moved ? '  (이 방에서 바꾼 가구 ' + moved + '개)' : '')),
      el('div', { class: 'lb-row' },
        el('button', { type: 'button', class: 'btn', id: 'layoutReset', onclick: () => { const L2 = R.getLayout(); delete L2.special[rk][key]; applyLayout(L2); } }, '이것만 원래대로'),
        el('button', { type: 'button', class: 'btn', id: 'layoutResetRoom', onclick: () => { const L2 = R.getLayout(); L2.special[rk] = {}; applyLayout(L2); } }, '전부 원래대로'),
        el('button', { type: 'button', class: 'btn primary', id: 'layoutSave', onclick: saveLayout }, '이 배치 저장')));
  }

  /* ===== 테스트 패널 (테스트 모드에서만) ===== */
  function fakeLetter(kind) {
    const f = S.test.friends[0] || FAKE[0], now = Date.now();
    S.letters.push(kind === 'gift' ? { id: uid(), kind: 'gift', key: 'test', title: f.name + '님의 선물 소포', at: now, read: false, posted: false, data: { item: ['노란 안락의자', '작은 화분', '줄무늬 러그'][S.letters.length % 3] } }
      : kind === 'sticker' ? { id: uid(), kind: 'sticker', key: 'test', title: f.name + '님의 스티커 편지', at: now, read: false, posted: false, data: { emoji: QUICK_EMOJI[Math.floor(Math.random() * QUICK_EMOJI.length)] } }
      : { id: uid(), kind: 'news', key: 'test-' + now, title: '오늘의 경제 뉴스', at: now, read: false, posted: false, data: { items: Array.from({ length: 5 }, (_, i) => ({ title: '(테스트) 경제 기사 ' + (i + 1), summary: '실제 앱에서는 경제지 RSS에서 와요.', url: '' })) } });
    save('settings'); closeSheet(); tab = 'home'; settingsOpen = false; render();
    checkPost(); toast(still ? '편지가 우체통에 들어갔어요' : '집배원이 오고 있어요');
  }
  /* 특별 단계 확인용: 지난달들의 월별 방을 만들고 이번 달 기록을 더해 바로 그 방이 되게 함 (테스트 저장 공간에서만) */
  /* 방 단계 바꾸기 (테스트 패널): 고른 단계(−1 감옥 ~ 7 우주)가 실제로 나오도록 테스트 기록을 넣음.
     그림만 바꾸는 미리보기가 아니라 기록을 바꾸는 것이라, 홈 칩·안내·모은 돈 카드·자산·말풍선·"내일 아침" 예고까지 그 단계대로 확인할 수 있음 */
  function stageTest(lv) {
    /* 방은 "배달 시간 기준 오늘"(E.asOf)까지의 기록으로 계산하므로, 테스트 기록도 그 날짜에 넣음
       (자정~배달 시간 전에는 기준 날짜가 어제라서, 오늘 날짜로 넣으면 방에 반영되지 않았음) */
    const a = E.asOf(new Date()), ym = a.y + '-' + pad(a.m), d = a.d, now = ymIdx(ym), mo = loadLocal(ym);
    const up = { d, cut: Date.now() }, T_ = '(테스트) ', acct = (allAccts()[0] || {}).id || 'sv-default';
    // 앞서 누른 단계 버튼이 넣은 기록은 지우고 시작 (감옥 방의 큰 지출이 남아 있으면 적자라서 다른 방이 안 됐음)
    ['tx', 'inc', 'sav'].forEach(k => { mo[k] = (mo[k] || []).filter(t => !(t.memo || '').startsWith(T_)); });
    // 지난달들의 월별 방: 감옥 = 지난달 적자, 다이아몬드·우주 = 지난 5·11달 황금, 나머지 = 연속이 이어지지 않게
    const gold = lv === 7 ? C.spaceMonths - 1 : lv === 6 ? C.diamondMonths - 1 : 0, back = Math.max(1, gold);
    if ((gold || lv === -1) && ymIdx(S.start) > now - back) S.start = idxYm(now - back);
    for (let i = 1; i <= gold; i++) S.hist[idxYm(now - i)] = { lv: 5, rate: 0.2, top: null, n: 0, spent: 0, rule: 'avg' };
    const last = idxYm(now - 1), before = S.hist[idxYm(now - gold - 1)];
    if (lv === -1) S.hist[last] = { lv: 0, rate: -0.05, top: 'shop', n: 3, spent: 0, rule: 'avg' };
    else if (S.hist[last] && S.hist[last].lv <= 0) S.hist[last].lv = 2; // 지난달이 적자로 끝났으면 감옥이 되므로 끊음
    if (lv >= 5 && before && before.lv >= 5) before.lv = 4; // 황금 연속이 고른 단계보다 길어지지 않게
    if (!(evalMonth(ym, up).income > 0)) S.fixedInc.push({ id: uid(), name: '월급', amt: 3000000 });
    const income = amt => mo.inc.push({ id: uid(), d, cat: S.incCats[0] || '기타', amt: Math.max(500000, Math.ceil(amt / 500000) * 500000), memo: T_ + '수입', at: 1 });
    if (lv <= 0) {
      const ev = evalMonth(ym, up);
      if (!ev.deficit) mo.tx.push({ id: uid(), d, cat: '쇼핑', type: 'shop', amt: Math.max(0, ev.margin) + 420000, memo: T_ + '큰 지출', at: 1 });
    } else {
      // 평균 대비 모은 비율 C가 그 단계 한가운데에 오게 저금을 넣거나 꺼냄. 그러면 적자가 되는 기록 상태면 수입을 먼저 더함
      const C0 = { 1: 0.12, 2: 0.375, 3: 0.625, 4: 0.875 }[lv];
      for (let i = 0; i < 80; i++) {
        const ev = evalMonth(ym, up);
        if (ev.deficit) { income(-ev.margin + 100000); continue; }
        if (ev.base === Math.min(lv, 5)) break;
        const want = lv >= 5 ? Math.ceil(ev.E * ev.income) + 10000 : Math.round(C0 * ev.E * ev.income / 10000) * 10000, diff = want - ev.saved;
        if (diff > 0 && ev.margin < diff) { income(diff - ev.margin); continue; }
        if (diff) mo.sav.push({ id: uid(), d, acct, cat: '저금', amt: Math.abs(diff), memo: T_ + (diff > 0 ? '저금 넣기' : '저금 꺼내기'), at: 1, out: diff < 0 ? true : undefined });
        else break;
      }
    }
    // 어제 방을 기억해 둬서 말풍선·감옥 탈출 축하 효과도 그대로 확인할 수 있게 (감옥으로 갈 때는 새 달 첫 아침처럼 판정)
    const old = S.daily; S.daily = old ? Object.assign({}, old, { key: '', jail: false, ym: lv === -1 ? '' : old.ym }) : null;
    save('m-' + ym); save('settings'); closeSheet(); tab = 'home'; sel = null; settingsOpen = false; daily(); render(); bubbleIfDue();
  }
  /* 배달 시각 확인용: 배달 시간을 지금부터 1분 뒤로. 오늘 배달은 아직 안 온 것으로 되돌림 (방·뉴스) */
  function deliverSoon(on) {
    if (on) {
      const t = new Date(Date.now() + 60000), y = new Date(t); y.setDate(y.getDate() - 1);
      S.test.deliver = { h: t.getHours(), m: t.getMinutes() }; C.updateHour = t.getHours(); C.updateMinute = t.getMinutes();
      if (S.daily) { S.daily.key = dateKeyOf(y.getFullYear(), y.getMonth() + 1, y.getDate()); S.daily.since = S.daily.key; }
      const k = dateKeyOf(t.getFullYear(), t.getMonth() + 1, t.getDate()); S.letters = S.letters.filter(l => !(l.kind === 'news' && l.key === k));
      toast(t.getHours() + ':' + pad(t.getMinutes()) + '에 집배원이 와요. 앱을 켜 둔 채로 기다려 주세요');
    } else { delete S.test.deliver; C.updateHour = S.prefs.hour; C.updateMinute = 0; toast('배달 시간을 ' + S.prefs.hour + '시로 되돌렸어요'); }
    save('settings'); closeSheet(); render();
  }
  function jumpTo(target) { Date.__jump(target.getTime() - Date.now()); closeSheet(); tab = 'home'; sel = null; settingsOpen = false; tick().then(() => { render(); bubbleIfDue(); }); }
  function testSheet(f) {
    const d = new Date(), h = C.updateHour;
    f.append(el('h2', { class: 'sheet-title', style: { padding: 0 } }, '테스트 패널'));
    f.append(el('p', null, '여기서 만든 친구·기록은 테스트용 저장 공간에만 있어요. 실제 가계부와 섞이지 않아요.'));
    f.append(el('p', { class: 'muted', id: 'testNow' }, '지금 앱 시각: ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + d.getHours() + ':' + pad(d.getMinutes())));
    const btn = (label, fn, id) => el('button', { type: 'button', class: 'btn', id, onclick: fn }, label);
    f.append(el('h3', null, '친구'));
    f.append(btn('예시 친구 한 명 추가 (+ 초대)', () => { addFakeFriend(); closeSheet(); tab = 'friends'; render(); }, 'tAddFriend'));
    const first = (S.test.friends[0] || {}).name;
    f.append(btn(S.test.shared ? '함께 쓰는 방 끄기' : '함께 쓰는 방 켜기 (친구가 내 방에 들어옴)', () => {
      if (S.test.shared) return (setShared(null), closeSheet());
      if (!first) addFakeFriend();
      setShared(S.test.friends[0].name); closeSheet(); tab = 'home'; render();
    }, 'tShared'));
    f.append(el('h3', null, '방 그림'));
    f.append(btn('가구 위치 조정 (개발용)', () => { closeSheet(); openLayoutBar(); }, 'tLayout'));
    f.append(el('h3', null, '방 단계 바꾸기'));
    f.append(el('p', { class: 'muted' }, '누르면 이번 달 기록에 "(테스트)" 수입·저금·지출을 넣어 그 방으로 만들어요. 방 이름·칩·안내·모은 돈 카드·자산·말풍선까지 그 단계대로 바뀌어요. 다른 단계를 누르면 앞에 넣은 테스트 기록은 지워져요.'));
    const grid = el('div', { id: 'tStages', style: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px' } });
    const SID = { '-1': 'tJail', 6: 'tDiamond', 7: 'tSpace' }, curLv = S.daily ? S.daily.lv : null;
    [-1, 0, 1, 2, 3, 4, 5, 6, 7].forEach(lv => {
      const on = lv === curLv;
      grid.append(el('button', { type: 'button', class: 'btn', id: SID[lv] || 'tLv' + lv, 'aria-pressed': String(on), 'aria-label': NAME(lv) + '으로 바꾸기', style: { margin: 0, padding: '0 4px', fontSize: '13px', background: on ? 'var(--red-t)' : null, color: on ? 'var(--red)' : null, fontWeight: on ? 700 : null }, onclick: () => stageTest(lv) }, NAME(lv)));
    });
    f.append(grid);
    f.append(el('h3', null, '함께 하는 미션 · 아파트 장식 (서버 전 미리 보기)'));
    { const tot = S.test.friends.length + 1, mis = () => S.furn.mis || (S.furn.mis = { id: nextMission(), done: 0, ok: false, fresh: false, sign: false }), go = msg => { save('settings'); closeSheet(); tab = 'friends'; friendView = null; settingsOpen = false; dexOpen = false; toast(msg); render(); };
      f.append(btn('한 명 더 미션을 함', () => { const mi = mis(); if (mi.ok) return go('이번 주 미션은 이미 성공했어요 · 다음 주로 넘겨 보세요'); mi.done = Math.min(tot, mi.done + 1); if (mi.done >= tot) missionWin(tot); go(mi.ok ? '모두 해서 미션 성공!' : tot + '명 중 ' + mi.done + '명이 했어요'); }, 'tMisPlus'));
      f.append(btn('이번 주 미션 성공시키기', () => { const mi = mis(); if (mi.ok) return go('이번 주 미션은 이미 성공했어요 · 다음 주로 넘겨 보세요'); missionWin(tot); go('미션 성공!'); }, 'tMisWin'));
      f.append(btn('다음 주 미션으로 넘기기', () => { const cur = mis().id; S.furn.mis = { id: nextMission(cur), done: 0, ok: false, fresh: false, sign: false }; go('다음 미션: ' + missionOf(S.furn.mis.id).name); }, 'tMisNext'));
      f.append(btn('아파트 장식 모두 받기', () => { MISSIONS.forEach(m => { if (!S.furn.deco[m.deco]) S.furn.deco[m.deco] = { d: calKey(), n: tot }; }); go('아파트 장식 7개가 생겼어요'); }, 'tDecoAll'));
      f.append(btn('장식 · 미션 처음으로', () => { S.furn.deco = {}; S.furn.mis = null; go('장식을 모두 없앴어요'); }, 'tDecoNone'));
      f.append(btn('친구 가구 모두 열기', () => { POOL('friend').forEach(x => unlockFriend(x.id, '테스트')); save('settings'); closeSheet(); toast('친구 가구 14개가 열렸어요'); render(); }, 'tFriendFurn')); }
    f.append(el('h3', null, '우체통'));
    f.append(btn('스티커 편지 도착', () => fakeLetter('sticker'), 'tSticker'));
    f.append(btn('선물 소포 도착', () => fakeLetter('gift'), 'tGift'));
    f.append(btn('가구 소포 도착 (아직 없는 가구 하나)', () => { const pool = FURN.filter(x => x.sub !== 'friend' && !S.furn.own[x.id] && !pendingFurn(x.id)); if (!pool.length) return toast('받을 가구가 더 없어요'); giveFurn(pool[Math.floor(Math.random() * pool.length)].id, '테스트 소포'); save('settings'); closeSheet(); checkPost(); render(); }, 'tFurn'));
    f.append(btn('가구 모두 받기 (친구 가구 빼고)', () => { FURN.forEach(x => { if (x.sub !== 'friend' && !S.furn.own[x.id]) S.furn.own[x.id] = { d: calKey(), why: '테스트', new: true, hist: [] }; }); save('settings'); closeSheet(); toast('가구 도감이 채워졌어요'); render(); }, 'tFurnAll'));
    f.append(btn('경제 뉴스 도착', () => fakeLetter('news'), 'tNews'));
    f.append(el('h3', null, '배달 시간 확인'));
    f.append(el('p', { class: 'muted' }, '켜 둔 채로 기다리면 그 시각에 집배원이 와서 방을 바꾸고 뉴스 편지를 넣어요.' + (APP ? ' (데스크톱에서는 실제 경제 뉴스)' : '')));
    f.append(btn(S.test.deliver ? '배달 시간 원래대로 (' + S.prefs.hour + '시)' : '배달 시간을 지금부터 1분 뒤로', () => deliverSoon(!S.test.deliver), 'tDeliver'));
    f.append(el('h3', null, '시간 넘기기'));
    f.append(btn('내일 아침 ' + h + '시로', () => jumpTo(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, h, 0, 30)), 'tTomorrow'));
    f.append(btn('다음 달 1일 아침 ' + h + '시로 (성적표)', () => jumpTo(new Date(d.getFullYear(), d.getMonth() + 1, 1, h, 0, 30)), 'tNextMonth'));
    f.append(el('h3', null, '처음으로'));
    const wipeTest = seed => { Date.__reset(); frozen = true; try { Object.keys(localStorage).filter(k => k.startsWith(LS)).forEach(k => localStorage.removeItem(k)); if (!seed) localStorage.setItem(LS + 'noseed', '1'); } catch (e) { } location.reload(); };
    f.append(btn('데이터 모두 지우고 처음부터', async () => { if (await ask('테스트 데이터를 모두 지울까요? 예시 데이터도 없이, 처음 설치한 것처럼 빈 상태로 시작해요.', '모두 지우기')) wipeTest(false); }, 'tReset'));
    f.append(btn('예시 데이터로 다시 시작', async () => { if (await ask('테스트 데이터를 지우고 예시 데이터(몇 달 쓴 것처럼)로 다시 시작할까요?', '예시로 시작')) wipeTest(true); }, 'tSeed'));
  }

  /*@end*/

  /* ===== 설정 — UI_SPEC 6번 ===== */
  function renderSettings() {
    const p = $('#p-settings'); p.replaceChildren();
    p.append(el('button', { class: 'hit', id: 'backBtn', 'aria-label': '뒤로', style: { left: '8px', top: '14px', width: '36px', height: '44px' }, onclick: () => { settingsOpen = false; render(); } }), T('‹', { x: 20, y: 22, fs: 24 }), T('설정', { x: 44, y: 24, fs: 20, b: true }));
    const groups = [
      ['알림', [['아침 배달 시간', { sel: 'hour', opts: HOURS.map(h => [h, h + ':00']) }, null], ['편지 알림', { tog: 'notify' }, null]]],
      ['방 보기', [['방 크기', { sel: 'size', opts: [['big', '크게'], ['small', '작게']] }, null], ['창밖 미리보기', '', () => openSheet('env')], ['움직임 줄이기', { tog: 'reduce' }, null], ['커튼 치기', { tog: 'curtain', desc: '친구에게 내 방을 보여 주지 않아요' }, null]]],
      ['계산 기준', [['방 단계 기준', '평균의 25·50·75·100%', () => openSheet('calc')]]],
      ['데이터', [['백업하기', '', backup], ['가져오기', '', importBackup], ['내보내기', '', exportCsv], ['모든 기록 지우기', null, wipe]]]];
    // 사용 기록: 보낼 곳이 정해진 판(테스트 배포판)과 테스트 버전(내용 미리 보기)에서만 보임
    if (USAGE_URL || TEST) groups.push(['사용 기록', [['사용 기록 보내기', { tog: 'usage' }, null], ['보내는 내용 보기', '', () => openSheet('usage')]]]);
    let cy0 = 96; // 첫 카드. 그룹 이름은 카드 위 (글자 위쪽이 카드보다 21px 위), 카드 사이 44
    groups.forEach(([g, rows]) => {
      p.append(T(g, { x: 28, y: cy0 - 25, fs: 12, b: true, c: 'var(--sub)' }));
      p.append(card(cy0, rows.length * 52));
      rows.forEach(([name, val, fn], i) => {
        const ry = cy0 + i * 52, danger = val === null;
        if (i) p.append(B(36, ry - 1, 318, 2, 'var(--row)'));
        if (val && val.tog) {
          const on = !!S.prefs[val.tog], t = el('button', { class: 'toggle', id: 'tog-' + val.tog, role: 'switch', 'aria-checked': String(on), 'aria-label': name, style: { position: 'absolute', left: '310px', top: (ry + 13) + 'px' }, onclick: () => {
            S.prefs[val.tog] = !S.prefs[val.tog]; if (val.tog === 'reduce') still = sysStill || S.prefs.reduce; save('settings'); render();
          } });
          if (val.desc) p.append(T(name, { x: 36, cy: ry + 18, fs: 15 }), T(val.desc, { x: 36, cy: ry + 37, fs: 12, c: 'var(--sub)' }), t);
          else p.append(T(name, { x: 36, cy: ry + 26, fs: 15 }), t);
        } else if (val && val.sel) {
          // 고르는 줄: 화면에는 "8:00 ›"처럼 보이고, 누르면 기기 기본 선택창
          const cur = S.prefs[val.sel], txt = (val.opts.find(o => o[0] === cur) || val.opts[0])[1];
          p.append(T(name, { x: 36, cy: ry + 26, fs: 15 }), T('›', { r: 354, cy: ry + 26, fs: 14, c: 'var(--sub)' }), T(txt, { r: 343, cy: ry + 26, fs: 14, c: 'var(--sub)', id: 'val-' + val.sel }));
          const sel = el('select', { class: 'overlay-select', id: 'set-' + val.sel, 'aria-label': name, style: { left: '16px', top: ry + 'px', width: '358px', height: '52px' } }, ...val.opts.map(o => el('option', { value: o[0], selected: o[0] === cur ? true : null }, o[1])));
          sel.addEventListener('change', () => {
            S.prefs[val.sel] = val.sel === 'hour' ? +sel.value : sel.value;
            if (val.sel === 'hour') { C.updateHour = S.prefs.hour; toast('매일 아침 ' + S.prefs.hour + '시에 집배원이 오고 방이 바뀌어요'); }
            save('settings'); fit(); render();
          });
          p.append(sel);
        } else {
          p.append(el('button', { class: 'setrow', 'aria-label': name, style: { top: ry + 'px' }, onclick: fn || (() => { }) }));
          p.append(T(name, { x: 36, cy: ry + 26, fs: 15, c: danger ? 'var(--red)' : null }));
          if (!danger) { p.append(T('›', { r: 354, cy: ry + 26, fs: 14, c: 'var(--sub)' })); if (val) p.append(T(val, { r: 343, cy: ry + 26, fs: 14, c: 'var(--sub)' })); }
        }
      });
      cy0 += rows.length * 52 + 44;
    });
    const end = cy0 - 44;
    // 앱 정보: 버전 (테스터가 어떤 버전인지 알 수 있게), 데스크톱은 글꼴 라이선스, 저작권 표시
    const info = ['방구석 가계부 ' + VERSION + ' · ' + (base ? '기록은 내 Claude 계정에 저장돼요' : '기록은 이 기기에만 저장돼요')];
    if (APP) info.push('글꼴: Noto Sans KR (SIL OFL 1.1)');
    info.push('© 2026 임수. 무단 복제·수정·재배포 금지');
    info.forEach((t, i) => p.append(T(t, { cx: 195, cy: end + 30 + 18 * i, fs: 11, c: 'var(--sub)', id: i ? null : 'appInfo' })));
    p.style.height = (end + 62 + 18 * info.length) + 'px';
  }
  function download(name, text, type) { const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); document.body.append(a); a.click(); a.remove(); }
  function backup() {
    U.hit('backup');
    const all = {}; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(LS)) all[k] = JSON.parse(localStorage.getItem(k)); } } catch (e) { }
    download('방구석가계부-백업-' + NOW_YM + '.json', JSON.stringify(all, null, 1), 'application/json'); toast('백업 파일을 저장했어요');
  }
  /* 가져오기: 백업 파일(.json)로 기록을 되살림. 브라우저(claude.ai)에서 쓰던 기록을 데스크톱 앱으로 처음 옮길 때도 씀 */
  function importBackup() {
    const inp = el('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } });
    inp.addEventListener('change', async () => {
      const f = inp.files && inp.files[0]; inp.remove(); if (!f) return;
      let data = null; try { data = JSON.parse(await f.text()); } catch (e) { }
      const pick = data && typeof data === 'object' ? Object.keys(data).map(k => [k.replace(/^room-ledger(-test)?:/, ''), data[k]]).filter(([k, v]) => (k === 'settings' || /^m-\d{4}-\d{2}$/.test(k)) && v && typeof v === 'object') : [];
      if (!pick.some(([k]) => k === 'settings')) { toast('방구석 가계부 백업 파일이 아니에요'); return; }
      if (!await ask('백업 파일의 기록으로 바꿀까요? 지금 이 기기의 기록은 백업 파일 내용으로 덮어써요.', '바꾸기')) return;
      try { Object.keys(localStorage).filter(k => k.startsWith(LS)).forEach(k => localStorage.removeItem(k)); } catch (e) { }
      pick.forEach(([k, v]) => lsSet(k, v));
      if (base) { S = normalize(lsGet('settings')); S.furn = loadFurn(S.furn); dirty.add('settings'); pick.forEach(([k]) => { if (k !== 'settings') { M[k.slice(2)] = normMonth(lsGet(k)); dirty.add(k); } }); await flush(); }
      frozen = true; location.reload();
    });
    document.body.append(inp); inp.click();
  }
  function exportCsv() {
    U.hit('backup');
    const lines = ['날짜,구분,항목,금액,메모'], keys = [];
    try { for (let i = 0; i < localStorage.length; i++) { const m = (localStorage.key(i) || '').match(MKEY); if (m) keys.push(m[1]); } } catch (e) { }
    keys.sort().forEach(m => { const d = loadLocal(m), q = s => '"' + String(s).replace(/"/g, '""') + '"';
      d.inc.forEach(t => lines.push([m + '-' + pad(t.d), '수입', q(t.cat), t.amt, q(t.memo)].join(',')));
      d.tx.forEach(t => lines.push([m + '-' + pad(t.d), '지출', q(t.cat), t.amt, q(t.memo)].join(',')));
      d.sav.forEach(t => { const st = allAccts().find(a => a.id === t.acct); lines.push([m + '-' + pad(t.d), t.out ? '꺼냄' : '저금', q(st ? st.name : t.cat), t.amt, q(t.memo)].join(',')); }); });
    download('방구석가계부-기록.csv', '﻿' + lines.join('\n'), 'text/csv'); toast('기록을 CSV로 내보냈어요');
  }
  async function wipe() {
    if (!await ask('모든 기록을 지울까요? 되돌릴 수 없어요.', '모두 지우기')) return;
    // Claude 계정 저장소를 쓰는 중이면 거기도 비움 (안 비우면 다시 열 때 계정에서 되살아남)
    if (base) { S = blank(); S.furn = loadFurn(null); dirty.add('settings'); Object.keys(M).forEach(m => { M[m] = { tx: [], inc: [], sav: [] }; dirty.add('m-' + m); }); try { await flush(); } catch (e) { } }
    frozen = true;
    try { Object.keys(localStorage).filter(k => k.startsWith(LS) && k !== LS + 'usage' && k !== LS + 'net').forEach(k => localStorage.removeItem(k)); } catch (e) { } // 테스터 번호·사용 기록(usage)과 친구 서버 로그인(net)은 남김 — 다시 켜면 친구 목록이 서버에서 돌아옴
    location.reload();
  }

  /* ===== 시트 (기록 · 편지 읽기 · 편집) ===== */
  let recMode = 'tx', recPicked = null, recDay = null;
  function openRecord(mode) { recMode = mode || 'tx'; recPicked = recOutPicked = null; openSheet('record'); setTimeout(() => { const a = $('#amtIn'); if (a) a.focus(); }, 30); }
  function openSheet(kind, arg) {
    if (kind === 'letter' && arg && arg.kind === 'gift' && arg.data && arg.data.furn) return parcelPopup(arg); // 가구 소포는 시트 대신 팝업 (r36)
    sheet = { kind, arg }; renderSheet();
  }
  function closeSheet() { const env = sheet && sheet.kind === 'env'; sheet = null; renderSheet(); if (env) paint(performance.now() / 1000); }
  $('#dim').addEventListener('click', closeSheet);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet && !dialogOpen()) { closeSheet(); e.stopPropagation(); } }, true);
  function renderSheet() {
    const sh = $('#sheet'), dim = $('#dim');
    sh.hidden = dim.hidden = !sheet;
    if (!sheet) { sh.replaceChildren(); return; }
    const kb = sh.querySelector('.s2body'), keepB = kb ? kb.scrollTop : 0;
    const keep = sh.scrollTop, act = document.activeElement, focusId = act && sh.contains(act) ? act.id : null;
    const vals = {}; sh.querySelectorAll('input[id],select[id]').forEach(i => { if (i.type !== 'button') vals[i.id] = i.value; });
    let selr = null; try { if (act && act.id && act.selectionStart != null) selr = [act.selectionStart, act.selectionEnd]; } catch (e) { }
    const sameKind = sh.dataset.kind === sheet.kind + ':' + (sheet.kind === 'record' ? recMode : '');
    sh.dataset.kind = sheet.kind + ':' + (sheet.kind === 'record' ? recMode : '');
    sh.style.top = (S2_TOP[sheet.kind] || (sheet.kind === 'invite' ? 236 : sheet.kind === 'record' || sheet.kind === 'card' ? 184 : 196)) + 'px';
    const inner = el('div', { class: 'inner' });
    inner.append(B(175, 10, 40, 5, 'var(--track)', 3));
    sh.replaceChildren(inner);
    if (sheet.kind === 'record') recordSheet(inner);
    else if (sheet.kind === 'invite') inviteSheet(inner);
    else if (sheet.kind === 'card') cardSheet(inner, sheet.arg);
    else if (S2_TOP[sheet.kind]) { // 시트 9장 (UI_SPEC 12-3): 제목 줄 + 안쪽만 밀리는 내용 + 맨 아래 고정 버튼
      inner.className = 'inner s2';
      ({ letter: letterSheet, cats: catsSheet, auto: autoSheet, goal: goalSheet, invest: investSheet, acct: acctSheet, calc: calcSheet, env: envSheet, usage: usageSheet, furn: furnSheet, furnpick: furnPickSheet, gift: giftSheet })[sheet.kind](inner, sheet.arg);
    } else {
      const f = el('div', { class: 'form', style: { paddingTop: '30px' } });
      inner.style.height = 'auto'; inner.append(f);
      ({ /*@test*/ test: testSheet, /*@end*/ sticker: stickerSheet })[sheet.kind](f, sheet.arg);
    }
    sh.setAttribute('aria-label', { record: '기록', letter: '편지', cats: '항목 편집', auto: '매달 자동', goal: '노후 목표', invest: '투자와 저금', acct: '통장 수정', calc: '계산 기준', usage: '사용 기록', furn: '가구', furnpick: '가구 고르기', gift: '선물하기', env: '창밖 미리보기', card: '방 카드', test: '테스트 패널', invite: '친구 초대', sticker: '스티커 보내기' }[sheet.kind]);
    sh.scrollTop = keep;
    if (sameKind && keepB) { const nb = sh.querySelector('.s2body'); if (nb) nb.scrollTop = keepB; }
    // 같은 시트를 다시 그린 경우: 적던 값 되살리기 (기록한 직후 비운 금액·메모 칸은 제외)
    if (sameKind) Object.keys(vals).forEach(id => { const i = document.getElementById(id); if (i && !cleared.has(id) && i.value !== vals[id] && i.tagName === 'INPUT' && !i.disabled) { i.value = vals[id]; if (i._show) i._show(); } });
    cleared.clear();
    if (focusId) { const i = document.getElementById(focusId); if (i) { i.focus({ preventScroll: true }); try { if (selr) i.setSelectionRange(selr[0], selr[1]); } catch (e) { } } }
  }
  const cleared = new Set();
  // 기록 시트 — UI_SPEC 2번 · 11번 r2
  const MODES = [['tx', '지출', '얼마 썼나요?', '−'], ['inc', '수입', '얼마 들어왔나요?', '+'], ['sav', '저금', '얼마를 모았나요? (저금·투자로 옮긴 돈)', '→']];
  const acctIcon = st => S.stocks.includes(st) ? 'report' : 'coin';
  const allAccts = () => S.stocks.concat(S.savings);
  function recordSheet(inner) {
    /* UI_SPEC 11번 r2 (가독성 개선안, 2026-12-09). 좌표는 화면 기준이라 시트 안에서는 y − 184 (기록 시트는 목업대로 y 184부터) */
    const o = -184, mode = MODES.find(m => m[0] === recMode) || MODES[0], mo = loadLocal(NOW_YM);
    // 지출 | 수입 | 저금 (세 칸: 안쪽 24~366을 3등분)
    inner.append(B(20, 211 + o, 350, 44, 'var(--row)', 14));
    const SW = 112, sx = i => 24 + i * (SW + 3);
    MODES.forEach(([k, n], i) => {
      const on = recMode === k;
      if (on) inner.append(B(sx(i), 215 + o, SW, 36, '#fff', 11));
      inner.append(T(n, { cx: sx(i) + SW / 2, cy: 233 + o, fs: 15, b: on, c: on ? 'var(--red)' : 'var(--sub)' }));
      inner.append(el('button', { class: 'hit', role: 'tab', id: 'seg-' + k, 'aria-selected': String(on), style: { left: sx(i) + 'px', top: (215 + o) + 'px', width: SW + 'px', height: '36px' }, onclick: () => { keepTyped(); recMode = k; recPicked = null; renderSheet(); } }, ''));
    });
    inner.append(T(mode[2], { x: 20, cy: 281.5 + o, fs: 13, c: 'var(--sub)' }));
    const amt = amountInput('amtIn', '금액', 314 + o, recAmt);
    inner.append(amt, amt._mirror);
    // 날짜 칩
    if (recDay == null || recDay > TODAY) recDay = TODAY;
    const dayTxt = recDay === TODAY ? '오늘' : recDay + '일';
    inner.append(B(312, 300 + o, 58, 30, 'var(--row)', 15), T(dayTxt, { x: 324, cy: 315 + o, fs: 13, b: true, id: 'dayLbl' }), el('i', { class: 'tri', style: { left: '349px', top: (313 + o) + 'px', borderTopColor: 'var(--ink)' } }));
    const ds = el('select', { class: 'overlay-select', id: 'daySel', 'aria-label': '날짜', style: { left: '312px', top: (300 + o) + 'px', width: '58px', height: '30px' } });
    for (let d = TODAY; d >= 1; d--) ds.append(el('option', { value: d, selected: d === recDay ? true : null }, d === TODAY ? '오늘' : d === TODAY - 1 ? '어제 (' + d + '일)' : d + '일'));
    ds.addEventListener('change', () => { recDay = +ds.value; keepTyped(); renderSheet(); });
    inner.append(ds, B(20, 347 + o, 350, 2, 'var(--ink)'));
    // 메모 (선택): 어디에 어떻게 썼는지. 방에 쌓이는 물건은 메모와 상관없이 항목 종류로만 정함
    const memo = el('input', { class: 'memo-in', id: 'memoIn', maxlength: 40, autocomplete: 'off', placeholder: '메모 (선택) · 예: 점심, 친구 생일 선물', 'aria-label': '메모', style: { top: (361 + o) + 'px' } });
    if (recMemo) memo.value = recMemo;
    inner.append(memo);
    // 항목 제목 줄 + 격자 (4칸, 너비 81.5, 사이 8, 높이 72)
    const items = recMode === 'tx' ? S.cats.map(c => ({ name: c.name, icon: c.type, rec: () => addRec('tx', c.name, amt, memo, { type: c.type }) }))
      : recMode === 'inc' ? S.incCats.map(c => ({ name: c, icon: 'coin', rec: () => addRec('inc', c, amt, memo) }))
      : allAccts().map(st => ({ name: st.name, icon: acctIcon(st), rec: () => addRec('sav', st.name, amt, memo, { acct: st.id }) }));
    const Q = { tx: '어디에 썼나요?', inc: '어디서 들어왔나요?', sav: '어느 통장에 모았나요?' };
    if (items.length) inner.append(T(Q[recMode], { x: 20, cy: 426.5 + o, fs: 14, b: true, id: 'recQ' }), T('누르면 바로 기록돼요', { r: 370, cy: 427 + o, fs: 12, c: 'var(--sub)', id: 'recHint' }));
    else inner.append(T(recMode === 'sav' ? '아래 "통장·종목 편집"에서 먼저 만들어 주세요' : '아래 "항목 편집"에서 항목을 먼저 만들어 주세요', { x: 20, cy: 427 + o, fs: 12, c: 'var(--sub)', id: 'recHint' }));
    let gEnd = cellGrid(inner, items, 445 + o, ' 기록', recPicked);
    // 저금 칸 아래: "얼마나 꺼냈나요?" (2026-12-06 결정). 금액을 적고 통장을 누르면 기록, 꺼낸 돈은 모은 돈에서 뺌
    if (recMode === 'sav' && items.length) {
      const y0 = gEnd + 32;
      inner.append(T('얼마나 꺼냈나요?', { x: 20, cy: y0, fs: 13, c: 'var(--sub)', id: 'outLbl' }));
      const out = amountInput('outIn', '꺼낸 금액', y0 + 32.5, recOut);
      inner.append(out, out._mirror, B(20, y0 + 65.5, 350, 2, 'var(--ink)'));
      inner.append(T('어느 통장에서 꺼냈나요?', { x: 20, cy: y0 + 92, fs: 14, b: true, id: 'outQ' }), T('누르면 바로 기록돼요', { r: 370, cy: y0 + 92.5, fs: 12, c: 'var(--sub)' }));
      const outs = allAccts().map(st => ({ name: st.name, icon: acctIcon(st), rec: () => addRec('sav', st.name, out, memo, { acct: st.id, out: true }) }));
      gEnd = cellGrid(inner, outs, y0 + 110.5, ' 꺼냄 기록', recOutPicked);
      inner.append(T('다른 통장으로 옮길 때는 꺼낸 통장과 넣은 통장에 같은 금액을 적어요', { x: 20, cy: gEnd + 20, fs: 12, c: 'var(--sub)', id: 'moveHint' }));
      gEnd += 28;
    }
    // 기록 목록: 날짜별 묶음(머리줄에 그날 합계) + 한 면 안에 구분선. 줄을 왼쪽으로 밀면 삭제
    const list = mo[recMode].slice().sort((a, b) => b.d - a.d || (b.at || 0) - (a.at || 0) || (a.id < b.id ? 1 : -1));
    let y = gEnd + 27.5;
    if (!list.length) { inner.append(T('이번 달은 아직 기록이 없어요.', { x: 20, cy: y, fs: 13, c: 'var(--sub)' })); y += 28; }
    const days = []; list.forEach(t => { const g = days[days.length - 1]; if (g && g.d === t.d) g.rows.push(t); else days.push({ d: t.d, rows: [t] }); });
    days.forEach(g => {
      const total = sum(g.rows, t => t.out ? -t.amt : t.amt), sign = recMode === 'tx' ? '−' : recMode === 'inc' ? '+' : total < 0 ? '−' : '';
      inner.append(T(g.d === TODAY ? '오늘' : moOf(NOW_YM) + '월 ' + g.d + '일', { x: 20, cy: y, fs: 14, b: true, cls: 'dayhead' }), T('합계 ' + sign + won(Math.abs(total)), { r: 370, cy: y, fs: 13, c: 'var(--sub)', cls: 'daysum' }));
      const n = g.rows.length, box = el('div', { class: 'recgroup', style: { top: (y + 15.5) + 'px', height: (52 * n + n - 1) + 'px' } });
      g.rows.forEach((t, i) => {
        const row = el('div', { class: 'rec', style: { top: (53 * i) + 'px' } }), sl = el('div', { class: 'slide' });
        const st = recMode === 'sav' ? allAccts().find(a => a.id === t.acct) : null, name = (st ? st.name : t.cat) + (t.out ? ' · 꺼냄' : '');
        const del = el('button', { class: 'del', 'aria-label': name + ' ' + won(t.amt) + ' 삭제', onclick: () => { mo[recMode] = mo[recMode].filter(x => x.id !== t.id); save('m-' + NOW_YM); toast('기록을 지웠어요'); render(); } }, '삭제');
        const ic = recMode === 'tx' ? (S.cats.find(c => c.name === t.cat) || {}).type || t.type || 'etc' : recMode === 'inc' ? 'coin' : st ? acctIcon(st) : 'coin';
        sl.append(iconAt(ic, 4, 34, 26));
        sl.append(t.memo ? T(name, { x: 62, cy: 18.5, fs: 14, b: true }) : T(name, { x: 62, cy: 26, fs: 14, b: true }));
        if (t.memo) sl.append(T(t.memo, { x: 62, cy: 36, fs: 12, c: 'var(--sub)' }));
        sl.append(el('span', { class: 't cy r', style: { right: '12px', top: '26px', fontSize: '15px', fontWeight: 700, color: t.out ? 'var(--sub)' : recMode === 'sav' ? 'var(--gold-ink)' : null } }, (t.out ? '−' : mode[3]) + won(t.amt)));
        row.append(del, sl); swipe(row, sl); box.append(row);
        if (i) box.append(B(12, 53 * i - 1, 326, 1, LINE));
      });
      inner.append(box);
      y += 15.5 + 52 * n + n - 1 + 27.5;
    });
    const editY = Math.max(830 + o, y + 4), editTxt = recMode === 'sav' ? '통장·종목 편집' : '항목 편집';
    inner.append(el('button', { class: 'hit', id: 'catEdit', style: { left: '125px', top: (editY - 16) + 'px', width: '140px', height: '32px' }, onclick: () => openSheet(recMode === 'sav' ? 'invest' : 'cats', recMode) }), T(editTxt, { cx: 195, cy: editY, fs: 13, c: 'var(--sub)' }));
    inner.style.height = (editY + 30) + 'px';
  }
  let recMemo = '', recAmt = '', recOut = '', recOutPicked = null;
  // 칸을 바꾸거나 날짜를 고를 때 적던 금액·메모를 잃지 않게
  function keepTyped() { const v = id => { const i = $('#' + id); return i ? i.value : ''; }; recAmt = v('amtIn'); recMemo = v('memoIn'); recOut = v('outIn'); }
  /* 금액 칸: 숫자만, "12,000원"처럼 보이게. 지울 때 "원" 앞 숫자부터.
     숫자는 40px, "원"은 22px로 보여야 해서(UI_SPEC 11번 r2) 입력 칸 글자는 투명하게 두고 같은 자리에 겹친 글자(_mirror)로 그림. cy = 글자 세로 가운데 */
  function amountInput(id, label, cy, val) {
    const amt = el('input', { class: 'amt-in', id, inputmode: 'numeric', autocomplete: 'off', placeholder: '0원', 'aria-label': label, style: { top: (cy - 28) + 'px' } });
    const mir = el('span', { class: 'amt-mirror', 'aria-hidden': 'true', style: { top: (cy - 28) + 'px' } });
    const show = () => { const n = num(amt.value); mir.classList.toggle('zero', !n); mir.replaceChildren(n ? n.toLocaleString('ko-KR') : '0', el('small', null, '원')); };
    amt.addEventListener('input', () => { const n = num(amt.value); amt.value = n ? n.toLocaleString('ko-KR') + '원' : ''; const p = Math.max(0, amt.value.length - 1); amt.setSelectionRange(p, p); show(); });
    amt.addEventListener('keydown', e => { if (e.key === 'Backspace' && amt.selectionStart === amt.value.length && amt.value.endsWith('원')) { e.preventDefault(); const n = String(num(amt.value)).slice(0, -1); amt.value = n ? (+n).toLocaleString('ko-KR') + '원' : ''; show(); } });
    if (val) amt.value = val;
    show(); amt._mirror = mir; amt._show = show;
    return amt;
  }
  // 항목 격자: 4칸, 너비 81.5, 사이 8, 높이 72 (줄 간격 80). 고른 칸은 연한 빨강 면 + 빨강 테두리 2px. 마지막 줄 아래 끝 y를 돌려줌
  function cellGrid(inner, items, G, suffix, picked) {
    items.forEach((it, i) => {
      const x = 20 + (i % 4) * 89.5, y = G + Math.floor(i / 4) * 80, b = el('button', { class: 'cell', 'aria-pressed': String(picked === it.name), 'aria-label': it.name + suffix, style: { left: x + 'px', top: y + 'px', width: '81.5px', height: '72px' }, onclick: it.rec });
      b.append(iconAt(it.icon, 4, 40.75, 26), el('span', { class: 't cxy nm', style: { left: '40.75px', top: '52px', fontSize: '12px', maxWidth: '76px', overflow: 'hidden', textOverflow: 'ellipsis' } }, it.name));
      inner.append(b);
    });
    return G + (Math.max(1, Math.ceil(items.length / 4)) - 1) * 80 + 72;
  }
  function swipe(row, sl) {
    let x0 = null, dx = 0, open = false;
    row.addEventListener('pointerdown', e => { if (e.target.closest('.del')) return; x0 = e.clientX; dx = 0; });
    row.addEventListener('pointermove', e => { if (x0 == null) return; dx = Math.min(0, Math.max(-72, e.clientX - x0 + (open ? -72 : 0))); if (dx < 0) row.classList.add('sw'); sl.style.transition = 'none'; sl.style.transform = 'translateX(' + dx + 'px)'; });
    const end = () => { if (x0 == null) return; x0 = null; open = dx < -36; sl.style.transition = ''; sl.style.transform = open ? 'translateX(-72px)' : ''; if (!open) setTimeout(() => { if (!open && x0 == null) row.classList.remove('sw'); }, 160); };
    row.addEventListener('pointerup', end); row.addEventListener('pointercancel', end); row.addEventListener('pointerleave', end);
    // 키보드: 줄에 초점을 두고 Delete
    row.tabIndex = 0; row.addEventListener('keydown', e => { if (e.key === 'Delete' || e.key === 'Backspace') row.querySelector('.del').click(); });
  }
  function needAmt(amt) { const a = num(amt.value); if (!a) { toast('금액을 먼저 적어 주세요'); amt.focus(); } return a; }
  function addRec(kind, name, amt, memo, extra) {
    const a = needAmt(amt); if (!a) return;
    const rec = Object.assign({ id: uid(), d: recDay || TODAY, cat: name, amt: a, memo: memo.value.trim().slice(0, 40), at: Date.now(), fresh: true }, extra || {});
    loadLocal(NOW_YM)[kind].push(rec);
    const out = !!(extra && extra.out);
    U.hit(out ? 'out' : kind); // 종류만 셈 (금액·이름은 넣지 않음)
    markAct(calKey()); S.furn.recs++; if (kind === 'sav' && !out) S.furn.savN++; // 가구 보상: 기록한 날 · 횟수
    if (kind === 'tx') delete S.furn.ns[NOW_YM + '-' + pad(rec.d)];
    save('settings');
    if (out) { recOutPicked = name; recOut = ''; cleared.add('outIn'); recPicked = null; } else { recPicked = name; recOutPicked = null; recAmt = ''; cleared.add('amtIn'); }
    recMemo = ''; cleared.add('memoIn'); save('m-' + NOW_YM);
    toast(name + ' ' + won(a) + (out ? ' 꺼냈어요' : kind === 'sav' ? ' 모았어요' : ' 기록했어요')); render();
  }
  // 편집 시트들: 목업이 없어 공통 부품(시트·줄·입력·주 버튼)만으로 만듦
  // 이미 숫자가 들어 있는 칸은 누르면 전체 선택 → 바로 새 숫자를 칠 수 있게
  const selectOnFocus = i => { i.addEventListener('focus', () => setTimeout(() => { try { i.select(); } catch (e) { } }, 0)); return i; };
  const moneyIn = (id, ph, v) => { const i = selectOnFocus(el('input', { id, inputmode: 'numeric', placeholder: ph, autocomplete: 'off', value: v || '' })); i.addEventListener('input', () => { const n = num(i.value); i.value = n ? n.toLocaleString('ko-KR') : ''; }); return i; };
  /* 입력 칸 + 버튼 한 줄. <form> 제출은 claude.ai 아티팩트(sandbox iframe)에서 막혀 있어서 쓰지 않음 (2026-12-08 오류 수정)
     onsubmit 이 문자열을 돌려주면 빠진 칸 안내(알림)로 띄우고, 성공하면 칸을 비움 */
  const formOf = (fields, btn, onsubmit) => {
    const run = () => {
      const r = onsubmit();
      if (typeof r === 'string') { toast(r); const empty = fields.find(x => x.tagName === 'INPUT' && !x.value.trim()); if (empty) empty.focus(); return; }
      fields.forEach(x => { if (x.id && x.tagName === 'INPUT') cleared.add(x.id); });
      render();
    };
    onEnter(fields, run);
    return el('div', { class: 'pair' }, ...fields, el('button', { type: 'button', class: 'btn primary', style: { flex: 'none' }, onclick: run }, btn));
  };
  /* ===== 편집·읽기 시트 9장 — UI_SPEC 12-3 (r6~r14, 2026-12-11 확정) =====
     긴 시트는 화면 y 64, 짧은 시트는 y 184. 내용이 길면 시트 안쪽(.s2body)만 밀어 보고 맨 아래 버튼은 고정 */
  const S2_TOP = { cats: 64, auto: 64, invest: 64, letter: 64, calc: 64, usage: 64, goal: 184, acct: 184, env: 184, furn: 316, furnpick: 404, gift: 344 };
  const st = i => { i.style.position = 'static'; return i; };
  function frame(inner, title, o) {
    o = o || {};
    const head = el('div', { class: 'sheet-head' }, el('h2', { id: 'sheetTitle' }, title));
    if (o.close !== false) head.append(el('button', { type: 'button', class: 'x', id: 'sheetClose', onclick: typeof o.close === 'function' ? o.close : closeSheet }, '닫기'));
    const body = el('div', { class: 's2body' });
    inner.append(head, body);
    if (o.foot) inner.append(el('div', { class: 's2foot' }, ...o.foot));
    return body;
  }
  const gt = (l, r, ra) => el('div', { class: 'gt' }, el('b', null, l), r != null ? el('span', ra || null, r) : '');
  const segOf = (opts, cur, fn, idp) => el('div', { class: 'seg2', role: 'tablist' }, ...opts.map(([v, t]) => el('button', { type: 'button', role: 'tab', id: idp + v, 'aria-selected': String(v === cur), onclick: () => { if (v !== cur) fn(v); } }, t)));
  const xBtn2 = (name, fn) => el('button', { type: 'button', class: 'x2', 'aria-label': name + ' 삭제', onclick: fn }, '×');
  /* 입력 칸 + "추가" 한 줄. <form> 제출은 claude.ai 아티팩트 안에서 막혀 있어 쓰지 않음 (formOf 와 같은 규칙) */
  const addRow = (fields, onsubmit, id) => {
    const run = () => {
      const r = onsubmit();
      if (typeof r === 'string') { toast(r); const empty = fields.find(x => !x.value.trim()); if (empty) empty.focus(); return; }
      fields.forEach(x => { if (x.id) cleared.add(x.id); });
      render();
    };
    onEnter(fields, run);
    return el('div', { class: 'row2' }, ...fields, el('button', { type: 'button', class: 'add2', id, onclick: run }, '추가'));
  };
  const emptyRow = t => el('div', { class: 'gr', style: { height: '48px', color: 'var(--sub)', fontSize: '13px' } }, t);

  /* 항목 편집 (r6) */
  let catPick = null, newType = 'etc', newTypePicked = false; // catPick = 쌓일 물건을 고치는 중인 지출 항목 이름
  function catsSheet(inner, mode) {
    mode = mode === 'inc' ? 'inc' : 'tx';
    const isTx = mode === 'tx', arr = isTx ? S.cats : S.incCats, nm = c => isTx ? c.name : c;
    if (catPick && !(isTx && S.cats.some(c => c.name === catPick))) catPick = null;
    const body = frame(inner, '항목 편집', { close: () => { catPick = null; recMode = mode; openSheet('record'); } });
    body.append(segOf([['tx', '지출'], ['inc', '수입']], mode, v => { catPick = null; sheet.arg = v; renderSheet(); }, 'catMode-'));
    body.append(gt((isTx ? '지출' : '수입') + ' 항목 ' + arr.length + '개', arr.length > 1 ? '끌어서 순서 바꾸기' : null));
    const box = el('div', { class: 'gbox', id: 'catList' });
    const move = (i, j) => { j = Math.max(0, Math.min(arr.length - 1, j)); if (j === i) return false; arr.splice(j, 0, arr.splice(i, 1)[0]); save('settings'); render(); return true; };
    arr.forEach((c, i) => {
      const name = nm(c), row = el('div', { class: 'gr cat', style: { height: '47px' } });
      const grip = el('button', { type: 'button', class: 'grip', id: 'grip-' + i, 'aria-label': name + ' 순서 바꾸기 (끌거나 위아래 화살표 키)' }, el('i'), el('i'), el('i'));
      grip.addEventListener('keydown', e => {
        const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (!d) return;
        e.preventDefault(); if (move(i, i + d)) { const g2 = document.getElementById('grip-' + (i + d)); if (g2) g2.focus(); }
      });
      // 끌어서 순서 바꾸기: 손잡이를 잡고 위아래로. 다른 줄은 자리를 비켜 줌
      grip.addEventListener('pointerdown', e => {
        e.preventDefault(); const y0 = e.clientY, rows = [...box.children]; let to = i;
        try { grip.setPointerCapture(e.pointerId); } catch (er) { }
        row.classList.add('drag');
        const mv = ev => {
          const dy = Math.max(-47 * i, Math.min(47 * (arr.length - 1 - i), ev.clientY - y0));
          to = i + Math.round(dy / 47); row.style.transform = 'translateY(' + dy + 'px)';
          rows.forEach((r, j) => { if (j !== i) r.style.transform = j > i && j <= to ? 'translateY(-47px)' : j < i && j >= to ? 'translateY(47px)' : ''; });
        };
        const up = () => { grip.removeEventListener('pointermove', mv); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up); if (!move(i, to)) { rows.forEach(r => { r.style.transform = ''; }); row.classList.remove('drag'); } };
        grip.addEventListener('pointermove', mv); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
      });
      row.append(grip);
      if (isTx) row.append(el('button', { type: 'button', class: 'cicon', 'aria-label': name + '의 방에 쌓일 물건 바꾸기 (지금: ' + TYPES[c.type] + ')', 'aria-pressed': String(catPick === name), onclick: () => { catPick = catPick === name ? null : name; renderSheet(); } }, st(icon(c.type, 4))));
      row.append(el('b', { class: 'nm' }, name), xBtn2(name, () => { if (isTx) S.cats = S.cats.filter(x => x !== c); else S.incCats = S.incCats.filter(x => x !== c); save('settings'); render(); }));
      box.append(row);
    });
    if (!arr.length) box.append(emptyRow('항목이 없어요. 아래에서 만들어 주세요.'));
    body.append(box, gt('새 항목'));
    const n = el('input', { class: 'in2', id: isTx ? 'catName' : 'icName', placeholder: isTx ? '이름 (예: 간식)' : '이름 (예: 부수입)', 'aria-label': '새 항목 이름', maxlength: 20 });
    if (isTx) { n.addEventListener('input', () => { if (!newTypePicked && !catPick) { const g = guess(n.value); if (g !== newType) { newType = g; mark(); } } }); n.addEventListener('focus', () => { if (catPick) { catPick = null; renderSheet(); } }); }
    body.append(addRow([n], () => {
      const v = n.value.trim().slice(0, 20); if (!v) return '항목 이름을 적어 주세요';
      if (arr.some(c => nm(c) === v)) return '이미 있는 항목이에요';
      if (isTx) { S.cats.push({ name: v, type: newType }); newType = 'etc'; newTypePicked = false; } else S.incCats.push(v);
      save('settings');
    }, 'catAdd'));
    const cells = [];
    function mark() { const cur = catPick ? (S.cats.find(c => c.name === catPick) || {}).type : newType; cells.forEach(([k, b]) => b.setAttribute('aria-pressed', String(k === cur))); }
    if (isTx) {
      body.append(el('div', { id: 'typeLbl', style: { marginTop: '12px', fontSize: '12px', color: 'var(--sub)' } }, catPick ? '「' + catPick + '」 방에 쌓일 물건' : '방에 쌓일 물건'));
      const g = el('div', { class: 'tgrid', id: 'typeGrid', role: 'group', 'aria-label': '방에 쌓일 물건' });
      Object.keys(TYPES).forEach(k => {
        const b = el('button', { type: 'button', class: 'tcell', id: 'type-' + k, 'aria-label': TYPES[k], 'aria-pressed': 'false', onclick: () => {
          if (catPick) { const c = S.cats.find(x => x.name === catPick); if (c) { c.type = k; save('settings'); render(); } }
          else { newType = k; newTypePicked = true; mark(); }
        } }, st(icon(k, 4)));
        cells.push([k, b]); g.append(b);
      });
      body.append(g); mark();
    }
  }

  /* 매달 자동 (r7) */
  function autoSheet(inner) {
    const body = frame(inner, '매달 자동');
    const inc = fixedIncome() + sum(loadLocal(NOW_YM).inc, t => t.amt), fx = fixedSum(), fw = E.fixedWarn(fx, inc);
    const wc = fw.level === 2 ? 'var(--red)' : fw.level === 1 ? 'var(--orange)' : null;
    const list = (arr, del, idp, ph, lbl) => {
      const box = el('div', { class: 'gbox', id: idp + 'List' });
      arr.forEach(x => box.append(el('div', { class: 'gr', style: { height: '49px' } }, el('b', { class: 'nm' }, x.name), el('b', { class: 'amt' }, won(x.amt)), xBtn2(x.name, () => { del(x); save('settings'); render(); }))));
      if (!arr.length) box.append(emptyRow('아직 없어요'));
      const n = el('input', { class: 'in2', id: idp + 'Name', placeholder: ph, 'aria-label': lbl + ' 이름', maxlength: 30 }), a = moneyIn(idp + 'Amt', '금액');
      a.className = 'in2'; a.style.flex = 'none'; a.style.width = '104px'; a.setAttribute('aria-label', lbl + ' 금액');
      body.append(box, addRow([n, a], () => {
        const v = n.value.trim(), amt = num(a.value); if (!v) return '이름을 적어 주세요 (' + ph.replace(/^이름 \(|\)$/g, '') + ')'; if (!amt) return '금액을 적어 주세요';
        arr.push({ id: uid(), name: v, amt }); save('settings'); toast(v + ' ' + won(amt) + ' 추가했어요');
      }, idp + 'Add'));
    };
    body.append(gt('들어오는 돈', '합계 ' + won(fixedIncome()), { id: 'fiSum' }));
    list(S.fixedInc, x => { S.fixedInc.splice(S.fixedInc.indexOf(x), 1); }, 'fi', '이름 (예: 월급)', '들어오는 돈');
    body.append(gt('나가는 돈 (고정비)', '합계 ' + won(fx) + (inc > 0 && fx > 0 ? ' · 수입의 ' + Math.round(fw.ratio * 100) + '%' : ''), { id: 'fxSum', style: wc ? { color: wc, fontWeight: 700 } : null }));
    list(S.fixed, x => { S.fixed.splice(S.fixed.indexOf(x), 1); }, 'fx', '이름 (예: 월세)', '나가는 돈');
    if (fw.level) {
      const big = S.fixed.slice().sort((a, b) => b.amt - a.amt)[0];
      body.append(el('div', { class: 'warn2' + (fw.level === 2 ? ' red' : ''), id: 'fixWarn' }, el('span', { class: 'bang', style: { background: wc } }, '!'),
        el('div', null, el('b', { id: 'fixWarnTitle', style: { color: wc } }, '고정비가 수입의 ' + Math.round(fw.ratio * 100) + '%예요'),
          el('p', { id: 'fixWarnDesc' }, fw.level === 1 ? '보통 50% 이하가 좋아요.' + (big ? ' ' + big.name + ' ' + manTxt(big.amt) + ' 원이 가장 커요.' : '') : '줄일 수 있는 항목을 살펴봐요.'))));
    }
  }

  /* 노후 목표 (r8) */
  const GOAL_CHIPS = [[3e8, '3억'], [5e8, '5억'], [10e8, '10억']];
  function goalSheet(inner) {
    const tot = savedTotal();
    const g = moneyIn('goalIn', '0', S.goal ? S.goal.toLocaleString('ko-KR') : ''); g.setAttribute('aria-label', '목표 금액 (원)'); g.size = 1;
    const body = frame(inner, '노후 목표', { close: false, foot: [el('button', { type: 'button', class: 'btn primary', id: 'goalSave', onclick: () => {
      S.goal = num(g.value); save('settings'); toast('노후 목표를 ' + (S.goal ? manTxt(S.goal) + ' 원으로 정했어요' : '지웠어요')); closeSheet(); render();
    } }, '저장')] });
    const top = el('div', { id: 'goalTop' }), wrap = el('label', { class: 'autosz' }, g), right = el('span', { id: 'goalMan', class: 'sub', style: { fontSize: '13px' } });
    const chips = el('div', { class: 'chips2', style: { marginTop: '12px' } });
    const draw = () => {
      const gv = num(g.value), has = gv > 0, stg = has ? E.plantOf(tot / gv) : 0, next = C.plantSteps[stg], pct = has ? Math.floor(tot / gv * 100) : 0;
      wrap.dataset.v = g.value || '0'; right.textContent = has ? manTxt(gv) + ' 원' : '';
      const bars = el('div', { class: 'steps12', id: 'goalSteps', role: 'img', 'aria-label': has ? '12단계 중 ' + (stg + 1) + '단계' : '목표 없음' });
      for (let i = 0; i < 12; i++) bars.append(el('i', { class: has && i <= stg ? 'on' : '' }));
      top.replaceChildren(
        el('div', { class: 'plantcard' }, el('span', { class: 'pic' }, st(icon('plant', 4))),
          el('div', null, el('div', { class: 'k', id: 'goalStage' }, has ? '12단계 중 ' + (stg + 1) + '단계' : '화분 12단계'), el('div', { class: 'n', id: 'goalName2' }, has ? C.plantNames[stg] : '목표를 정해 주세요'),
            el('div', { class: 'd', id: 'goalNote' }, !has ? '목표를 적으면 모은 돈만큼 화분이 자라요' : next != null ? '다음 단계까지 ' + manTxt(Math.max(1e4, Math.ceil(next * gv - tot))) + ' 원' : '목표를 다 모았어요!'))),
        bars,
        el('div', { class: 'lbl2', style: { marginTop: '18px' } }, '지금까지 모은 돈 (주식 평가금 + 저금)'),
        el('div', { class: 'bigrow' }, el('span', { class: 'big30', id: 'goalTot' }, Math.round(tot).toLocaleString('ko-KR'), el('small', null, '원')), has ? el('b', { id: 'goalPct', style: { fontSize: '15px', color: '#2F9E4F' } }, pct + '%') : ''),
        el('div', { class: 'bar8' }, el('i', { style: { width: Math.min(100, has ? tot / gv * 100 : 0) + '%' } })));
      [...chips.children].forEach(b => { const v = +b.dataset.v; b.setAttribute('aria-pressed', String(v ? v === gv : !GOAL_CHIPS.some(c => c[0] === gv) && has)); });
    };
    GOAL_CHIPS.forEach(([v, t]) => chips.append(el('button', { type: 'button', class: 'chipg', id: 'goalChip-' + t, 'data-v': v, 'aria-pressed': 'false', onclick: () => { g.value = v.toLocaleString('ko-KR'); draw(); } }, t)));
    chips.append(el('button', { type: 'button', class: 'chipg', id: 'goalChip-직접', 'data-v': 0, 'aria-pressed': 'false', onclick: () => { g.focus(); } }, '직접 입력'));
    g.addEventListener('input', draw);
    onEnter([g], () => $('#goalSave').click());
    g._show = draw;
    body.append(top, el('div', { class: 'lbl2', style: { marginTop: '18px' } }, '목표 금액'), el('div', { class: 'bigrow line2' }, el('span', { class: 'big30' }, wrap, el('small', null, '원')), right), chips);
    draw();
  }

  /* 투자와 저금 (r9) · 통장 수정 (r10) */
  const rateOf = s => s.rate != null ? s.rate : S.stocks.includes(s) ? S.rate : S.srate; // 통장마다 예상 연 수익률·이율 (안 적었으면 예전 공통 값)
  const pctTxt = r => (r >= 0 ? '+' : '−') + Math.abs(r * 100).toFixed(1) + '%';
  function investSheet(inner, from) {
    const body = frame(inner, '투자와 저금', from === 'sav' ? { close: () => { recMode = 'sav'; openSheet('record'); } } : null);
    let ti = 0, tv = 0; S.stocks.forEach(s => { ti += invested(s); tv += valueOf(s); });
    const r0 = ti > 0 ? tv / ti - 1 : 0;
    body.append(el('div', { class: 'lbl2', style: { marginTop: '16px' } }, '모은 돈 (주식 평가금 + 저금)'),
      el('div', { class: 'bigrow' }, el('span', { class: 'big30', id: 'invTot', style: { fontSize: '34px' } }, Math.round(savedTotal()).toLocaleString('ko-KR'), el('small', { style: { fontSize: '20px' } }, '원')),
        S.stocks.length ? el('b', { id: 'invAvg', style: { fontSize: '14px', color: r0 >= 0 ? '#2F9E4F' : 'var(--red)' } }, '평균 ' + pctTxt(r0)) : ''));
    const group = (arr, isS) => {
      body.append(gt((isS ? '주식 ' : '저금 ') + arr.length + '개', won(sum(arr, valueOf)), { id: isS ? 'stSum' : 'svSum' }));
      const box = el('div', { class: 'gbox', id: isS ? 'stList' : 'svList' });
      arr.forEach(s => {
        const iv = invested(s), v = valueOf(s), r = iv > 0 ? v / iv - 1 : 0, gone = v <= 0 && used(s);
        box.append(el('button', { type: 'button', class: 'gr acct' + (gone ? ' gone' : ''), id: 'acct-' + s.id, 'aria-label': s.name + ' 통장 고치기', onclick: () => openSheet('acct', { id: s.id, from }) },
          el('span', { class: 'col' }, el('b', null, s.name), el('small', null, gone ? '다 꺼낸 통장' : '이번 달 넣은 돈 ' + won(savedOf(NOW_YM, t => t.acct === s.id)))),
          el('span', { class: 'col r' }, el('b', null, won(v)), isS ? el('small', { style: { color: gone ? null : r > 0 ? '#2F9E4F' : r < 0 ? 'var(--red)' : null } }, pctTxt(r)) : el('small', null, '이율 ' + rateOf(s) + '%')),
          el('span', { class: 'chev', 'aria-hidden': 'true' }, '›')));
      });
      if (!arr.length) box.append(emptyRow(isS ? '주식·펀드 통장이 없어요' : '적금·비상금 통장이 없어요'));
      body.append(box);
    };
    group(S.stocks, true); group(S.savings, false);
    body.append(el('button', { type: 'button', class: 'addacct', id: 'addAcct', onclick: () => openSheet('acct', { from }) }, '+ 통장 추가'),
      el('p', { class: 'note2', id: 'invNote' }, '넣은 돈과 꺼낸 돈은 기록(+)의 저금 칸에서 적어요.'));
  }
  const fld = (label2, input, unit) => el('label', { class: 'fld' }, el('span', { class: 'lbl2' }, label2), el('span', { class: 'fbox' }, input, unit ? el('span', { class: 'unit' }, unit) : ''));
  const pctIn = (id, v, lbl) => selectOnFocus(el('input', { class: 'in3', id, inputmode: 'decimal', autocomplete: 'off', value: v, 'aria-label': lbl }));
  function acctSheet(inner, a) {
    const s = a.id ? allAccts().find(x => x.id === a.id) : null, back = () => openSheet('invest', a.from);
    if (a.id && !s) { frame(inner, '통장 수정'); setTimeout(back, 0); return; }
    if (!a.kind) a.kind = s ? (S.stocks.includes(s) ? 's' : 'v') : 's';
    const isS = a.kind === 's', iv = s ? invested(s) : 0, v0 = s ? Math.round(valueOf(s)).toLocaleString('ko-KR') : '';
    const name = el('input', { class: 'in3', id: 'acName', maxlength: 30, value: s ? s.name : '', placeholder: isS ? '예: 미국 S&P500 ETF' : '예: 비상금 통장', 'aria-label': '통장 이름', autocomplete: 'off' });
    const val = moneyIn('acVal', '0', v0); val.className = 'in3';
    const valLbl = s ? (isS ? '지금 평가금' : '지금 잔액') : (isS ? '이미 넣은 돈' : '지금 있는 돈'); val.setAttribute('aria-label', valLbl + ' (원)');
    const rate = pctIn('acRate', String(s && s.rate != null ? s.rate : isS ? S.rate : S.srate), isS ? '예상 연 수익률 %' : '이율 %');
    const retOf = () => iv > 0 ? ((num(val.value) / iv - 1) * 100) : 0, retTxt = () => { const r = retOf(); return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(1); };
    const ret = s && isS && iv > 0 ? pctIn('acRet', retTxt(), '수익률 (지금까지) %') : null;
    if (ret) {
      val.addEventListener('input', () => { ret.value = retTxt(); });
      ret.addEventListener('input', () => { const r = parseFloat(ret.value.replace('−', '-').replace('+', '')); if (isFinite(r)) val.value = Math.max(0, Math.round(iv * (1 + r / 100))).toLocaleString('ko-KR'); });
    }
    const saveIt = () => {
      const nm = name.value.trim(); if (!nm) { toast('이름을 적어 주세요'); name.focus(); return; }
      const rv = parseFloat(rate.value), rr = isFinite(rv) ? Math.max(0, Math.min(isS ? 30 : 20, rv)) : null;
      if (s) {
        s.name = nm; s.rate = rr;
        if (val.value.trim() === '') { s.value = null; s.valueAt = 0; } else if (val.value !== v0) { s.value = num(val.value); s.valueAt = Date.now(); }
        const inS = S.stocks.includes(s);
        if (isS !== inS) { if (inS) { S.stocks = S.stocks.filter(x => x !== s); S.savings.push(s); } else { S.savings = S.savings.filter(x => x !== s); S.stocks.push(s); } }
        toast(nm + ' 통장을 고쳤어요');
      } else { (isS ? S.stocks : S.savings).push({ id: uid(), name: nm, start: NOW_YM, base: num(val.value), value: null, rate: rr }); toast(nm + ' 통장을 만들었어요'); }
      save('settings'); back(); render();
    };
    const foot = [s ? el('button', { type: 'button', class: 'btn text', id: 'acDel', onclick: () => ask('"' + s.name + '" 통장을 지울까요? 이 통장에 적은 저금 기록은 그대로 남아요.', '지우기').then(ok => {
      if (!ok) return; S.stocks = S.stocks.filter(x => x !== s); S.savings = S.savings.filter(x => x !== s); save('settings'); toast(s.name + ' 통장을 지웠어요'); back(); render();
    }) }, '통장 지우기') : el('button', { type: 'button', class: 'btn text', id: 'acCancel', onclick: back }, '취소'),
      el('button', { type: 'button', class: 'btn primary', id: 'acSave', onclick: saveIt }, '저장')];
    const body = frame(inner, s ? '통장 수정' : '통장 추가', { close: false, foot });
    onEnter([name, val, rate, ret], saveIt);
    body.append(fld('이름', name), el('div', { class: 'fld' }, el('span', { class: 'lbl2' }, '종류'), segOf([['s', '주식'], ['v', '저금']], a.kind, k => { a.kind = k; renderSheet(); }, 'acKind-')), fld(valLbl, val, '원'));
    body.append(ret ? el('div', { class: 'two' }, fld('수익률 (지금까지)', ret, '%'), fld('예상 연 수익률', rate, '%')) : fld(isS ? '예상 연 수익률' : '이율 (1년)', rate, '%'));
    body.append(el('p', { class: 'note2', id: 'acNote' }, s ? (isS ? '평가금' : '잔액') + '을 고쳐 적으면 그 뒤에 넣고 꺼낸 돈만 더하고 빼요.' : '만든 뒤에는 기록(+)의 저금 칸에서 이 통장에 넣은 돈을 적어요.'));
  }

  /* 사용 기록 — 무엇을 보내는지 그대로 보여 줌 (⑱. 그림 없음: 시트 9장과 같은 부품으로) */
  function usageSheet(inner) {
    const body = frame(inner, '사용 기록'), t = U.today(), on = S.prefs.usage !== false;
    const row = (k, v, id) => el('div', { class: 'gr', style: { minHeight: '44px' } }, el('span', { class: 'nm', style: { fontSize: '14px', color: 'var(--sub)' } }, k), el('b', { id, style: { fontSize: '14px', textAlign: 'right' } }, v));
    const box = (...rows) => el('div', { class: 'gbox' }, ...rows);
    body.append(el('p', { class: 'note2', id: 'usageWhy', style: { fontSize: '13px', color: 'var(--ink)' } }, '앱을 고치는 데 쓰려고 횟수와 시간만 모아요. 금액, 메모, 통장 이름, 항목 이름은 모으지도 보내지도 않아요.'));
    body.append(gt('나를 구분하는 것'), box(row('테스터 번호 (무작위)', U.id, 'usageId'), row('처음 켠 날', U.since, 'usageSince'), row('앱 버전', VERSION + (APP ? ' · 데스크톱' : ' · 웹'), 'usageVer')));
    body.append(gt('오늘 모인 기록', t.date), box(
      row('화면을 연 횟수 · 시간', t.opens + '번 · ' + Math.round(t.sec / 60) + '분', 'usageOpen'),
      row('기록한 횟수', '지출 ' + t.tx + ' · 수입 ' + t.inc + ' · 저금 ' + t.sav + ' · 꺼냄 ' + t.out, 'usageRec'),
      row('방 단계 (번호만)', t.lv === '' ? '—' : String(t.lv) + (t.jailIn ? ' · 감옥 들어감' : '') + (t.jailOut ? ' · 감옥 나옴' : ''), 'usageLv'),
      row('누른 탭 (방 · 자산 · 기록)', t.tab_home + ' · ' + t.tab_assets + ' · ' + t.tab_record, 'usageTabs'),
      row('누른 탭 (편지함 · 친구 · 설정)', t.tab_mail + ' · ' + t.tab_friends + ' · ' + t.tab_settings, 'usageTabs2'),
      row('편지 읽음 · 방 카드 · 백업', t.mail + ' · ' + t.card + ' · ' + t.backup, 'usageEtc'),
      row('친구 수 · 구경 · 스티커 · 선물 · 미션 성공', t.fr + '명 · ' + t.f_visit + ' · ' + t.f_sticker + ' · ' + t.f_gift + ' · ' + t.f_mission, 'usageFriend'),
      row('오류', t.err ? t.err + '번' : '없음', 'usageErr')));
    const n = U.pending().length;
    const state = TEST ? '테스트 버전에서는 보내지 않아요. 무엇을 모으는지만 미리 볼 수 있어요.' : !USAGE_URL ? '아직 받는 곳이 정해지지 않아서 보내지 않아요.' : !on ? '보내기를 꺼 두었어요. 켜기 전까지는 아무것도 보내지 않아요.'
      : (U.sent ? '마지막으로 보낸 기록: ' + U.sent + '.' : '아직 보낸 적이 없어요.') + (n ? ' 보낼 차례를 기다리는 날: ' + n + '일.' : '');
    body.append(gt('보내는 때'), el('p', { class: 'note2', id: 'usageWhen', style: { fontSize: '13px' } }, '하루에 한 번, 아침 배달 시간 뒤에 전날까지의 기록을 보내요. 인터넷이 끊겨 있으면 모아 두었다가 다음에 한꺼번에 보내요. 설정의 "사용 기록 보내기"에서 끌 수 있어요.'),
      el('p', { class: 'note2', id: 'usageState', style: { fontSize: '13px', color: 'var(--ink)' } }, state));
  }

  /* 방 단계 계산 기준 (r13) */
  function calcSheet(inner) {
    const body = frame(inner, '방 단계 계산 기준');
    const mine = fixedIncome() + sum(loadLocal(NOW_YM).inc, t => t.amt), inc = mine > 0 ? mine : 3e6, Ex = E.expectedRate(inc);
    const chip = lv => { const ch = LVCHIP[lv]; return el('span', { class: 'badge chipx', style: { background: ch[0], color: ch[1] } }, NAME(lv)); };
    [['내 저축률', '이번 달 모은 돈 ÷ 이번 달 수입. 예: 30만 ÷ 300만 = 10%'], ['비슷하게 버는 사람 평균', '통계로 구한 같은 소득대 평균 저축률. 월 ' + manTxt(inc) + ' 원이면 ' + Math.round(Ex * 100) + '%'], ['둘을 비교해서 방을 정해요', '평균의 몇 %를 모았는지로 5단계']]
      .forEach(([t, d], i) => body.append(el('div', { class: 'step3' }, el('span', { class: 'no' }, String(i + 1)), el('div', null, el('b', null, t), el('p', { id: 'calcStep' + (i + 1) }, d)))));
    body.append(gt('월 수입 ' + manTxt(inc) + ' 원일 때' + (mine > 0 ? '' : ' (예시)'), '모은 돈 기준', null));
    body.lastChild.id = 'calcInc';
    const b1 = el('div', { class: 'gbox', id: 'calcLevels' });
    [[5, '평균 이상', 1], [4, '평균의 75%', 0.75], [3, '평균의 50%', 0.5], [2, '평균의 25%', 0.25], [1, '그보다 적게', 0]].forEach(([lv, t, th]) =>
      b1.append(el('div', { class: 'gr', style: { height: '42px' } }, el('span', { class: 'chipcol', style: { width: '104px' } }, chip(lv)), el('span', { class: 'nm', style: { fontWeight: 400, fontSize: '14px' } }, t), el('b', { id: 'calcAmt' + lv, style: { fontSize: '14px' } }, th ? manTxt(Math.ceil(th * Ex * inc / 1e4) * 1e4) + ' 원부터' : '0원부터'))));
    body.append(b1, gt('특별한 방'));
    const b2 = el('div', { class: 'gbox', id: 'calcSpecial' });
    [[0, '나간 돈이 수입보다 많으면'], [-1, '그달이 적자로 끝나면, 다음 달 수입이 더 많아질 때까지'], [6, '황금 방을 ' + C.diamondMonths + '달 연속'], [7, '황금 방을 ' + C.spaceMonths + '달 연속']].forEach(([lv, t]) =>
      b2.append(el('div', { class: 'gr', style: { minHeight: '40px', padding: '3px 0' } }, el('span', { class: 'chipcol', style: { width: '120px' } }, chip(lv)), el('span', { class: 'nm', style: { fontWeight: 400, fontSize: '13px', lineHeight: 1.3, whiteSpace: 'normal' } }, t))));
    body.append(b2, el('p', { class: 'note2', id: 'calcSrc', style: { fontSize: '11px' } }, '국가데이터처 2025년 3분기 가계동향조사 기준 · 방은 매일 아침 배달 시간에 바뀌어요'));
  }

  /* 창밖 미리보기 (r14): 고르면 위 방의 창밖이 바로 바뀜. 닫으면 지금 시간·날씨로 돌아감 (paint 에서 되돌림) */
  let envCv = null;
  function envSheet(inner) {
    const body = frame(inner, '창밖 미리보기', { close: false, foot: [el('button', { type: 'button', class: 'btn', id: 'envClose', onclick: closeSheet }, '닫기')] });
    const k = Math.max(1, Math.round(2 * dpr()));
    envCv = el('canvas', { class: 'pixel', id: 'envPrev', role: 'img', 'aria-label': '방 미리보기', style: { width: R.W * 2 + 'px', height: R.H * 2 + 'px' } }); envCv.width = R.W * k; envCv.height = R.H * k;
    body.append(el('div', { class: 'envband' }, envCv));
    const row = (title, key, opts) => {
      body.append(gt(title));
      const r = el('div', { class: 'chips5', role: 'group', 'aria-label': title });
      opts.forEach(([v, t]) => r.append(el('button', { type: 'button', class: 'chip2', id: key + '-' + v, 'aria-pressed': String(envPick[key] === v), onclick: () => { envPick[key] = v; [...r.children].forEach(b => b.setAttribute('aria-pressed', String(b.id === key + '-' + v))); paint(performance.now() / 1000); } }, t)));
      body.append(r);
    };
    row('시간', 'tod', [['auto', '지금'], ['dawn', '아침'], ['day', '낮'], ['dusk', '저녁'], ['night', '밤']]);
    row('날씨', 'wx', [['auto', '지금'], ['clear', '맑음'], ['cloudy', '흐림'], ['rain', '비'], ['snow', '눈']]);
    body.append(el('p', { class: 'note2', id: 'envNote' }, '창밖 하늘만 미리 보는 거예요. 닫으면 지금 시간과 날씨로 돌아가요.'));
    paint(performance.now() / 1000);
  }

  /* 편지 읽기: 뉴스 편지 (r11) · 성적표 편지 (r12) · 스티커·선물 */
  function letterSheet(inner, l) {
    const d = l.data || {};
    if (l.kind === 'sticker' || l.kind === 'gift') {
      const body = frame(inner, letterTitle(l));
      if (l.kind === 'sticker' && d.emoji) body.append(el('div', { class: 'emoji-big', id: 'letterEmoji', style: { marginTop: '24px' } }, d.emoji), el('p', { class: 'note2', style: { fontSize: '13px', textAlign: 'center' } }, '스티커가 붙어 있어요.'));
      else body.append(el('div', { style: { marginTop: '24px', display: 'flex', justifyContent: 'center' } }, st(icon(LETTER_ICON[l.kind], 6))), el('p', { class: 'note2', style: { fontSize: '13px', textAlign: 'center' } }, l.kind === 'gift' ? (d.item || '가구') + '가 들어 있어요. (예시: 선물 기능은 친구 연결 뒤에 열려요)' : '스티커가 붙어 있어요. (예시)'));
      return;
    }
    if (l.kind === 'news') {
      const body = frame(inner, l.title || '오늘의 경제 뉴스'), items = d.items || [], at = new Date(l.at || Date.now());
      body.append(el('div', { class: 'newshead' }, el('span', { class: 'pic' }, st(icon('news', 3))), el('div', null,
        el('div', { id: 'newsWhen', style: { fontSize: '13px', color: 'var(--sub)' } }, (at.getMonth() + 1) + '월 ' + at.getDate() + '일 아침 배달 · 기사 ' + items.length + '개'), el('div', { style: { fontSize: '12px', color: 'var(--sub)' } }, '원문은 신문사 누리집에서 열려요'))));
      items.forEach((a, i) => body.append(el('div', { class: 'news' }, el('span', { class: 'no' }, String(i + 1)), el('div', null, el('b', null, a.title), a.summary ? el('p', null, a.summary) : null,
        a.url ? el('a', { href: a.url, target: '_blank', rel: 'noopener', 'aria-label': a.title + ' 원문 열기' }, '원문 열기 ›') : null))));
      if (!items.length) body.append(el('p', { class: 'note2', style: { fontSize: '13px' } }, '이 편지에는 기사가 없어요.'));
      return;
    }
    // 성적표: 지난달 방, 내 저축률과 평균, 모은 돈 · 고정비 · 연속 기록 · 가장 많이 쓴 곳
    const body = frame(inner, letterTitle(l), isYm(l.key) ? { foot: [el('button', { type: 'button', class: 'btn', id: 'letterCard', onclick: () => openSheet('card', l.key) }, '방 카드 만들기')] } : null);
    const has = d.rate != null && d.income > 0, mo = isYm(l.key) ? moOf(l.key) + '월 ' : '', tone = d.lv <= 0 ? 'red' : (TONE[d.lv] || 'gold');
    const tb = el('span', { class: 'tb' }, thumb({ lv: d.lv | 0, top: d.top, n: 1, plant: plantStage() }, 130, 126));
    body.append(el('div', { class: 'roomcard', id: 'repRoom' }, tb, el('div', null, el('div', { style: { fontSize: '12px', color: 'var(--sub)' } }, mo + '마지막 날의 방'), el('div', { id: 'letterRoom', style: { fontSize: '20px', fontWeight: 700, margin: '2px 0 8px' } }, NAME(d.lv | 0)),
      has ? el('span', { class: 'badge chipx ' + tone, id: 'letterRate' }, '저축률 ' + pctFloor(d.rate) + '%') : '')));
    if (!has) { body.append(el('p', { class: 'note2', id: 'letterNoRate', style: { fontSize: '13px' } }, '그달 수입을 적지 않아서 저축률을 계산하지 못했어요.')); return; }
    const Ex = E.expectedRate(d.income), saved = d.saved != null ? d.saved : d.rate * d.income, fw = E.fixedWarn(d.fixed, d.income), wc = fw.level === 2 ? 'var(--red)' : fw.level === 1 ? 'var(--orange)' : null;
    body.append(el('div', { class: 'twocol' }, el('div', null, el('div', { class: 'k' }, '내 저축률'), el('b', { id: 'letterMine', style: { color: d.lv <= 0 ? 'var(--red)' : 'var(--gold-ink)' } }, pctFloor(d.rate) + '%')),
      el('div', null, el('div', { class: 'k' }, '비슷하게 버는 사람 평균'), el('b', { id: 'letterAvg' }, Math.round(Ex * 100) + '%', el('small', null, ' 약 ' + manTxt(Ex * d.income) + ' 원')))));
    const run = d.K ? '황금 방 ' + d.K + '달째' : d.lv <= 0 && d.J && (d.J >= 2 || d.lv === -1) ? '적자 ' + d.J + '달째' : null;
    const rows = [['모은 돈', el('b', { id: 'letterSaved' }, (saved < 0 ? '−' : '') + won(Math.abs(saved)))],
      ['고정비', el('b', { id: 'letterFixed', style: { color: wc } }, won(d.fixed || 0)), fw.level ? '수입의 ' + Math.round(fw.ratio * 100) + '% · ' + (fw.level === 2 ? '줄일 수 있는 항목을 살펴봐요' : '보통 50% 이하가 좋아요') : null]];
    if (run) rows.push(['연속 기록', el('b', { id: 'runNote', style: { color: INK[TONE[d.lv] || (d.K ? 'gold' : 'red')] } }, run)]);
    rows.push(['가장 많이 쓴 곳', d.top ? el('span', { id: 'letterTop', style: { display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 700 } }, st(icon(d.top, 3)), TYPES[d.top]) : el('b', { id: 'letterTop' }, '없음')]);
    rows.forEach(r => body.append(el('div', { class: 'row52' }, el('span', { class: 'k' }, r[0]), el('span', { class: 'v' }, r[1], r[2] ? el('small', { id: 'letterFixedNote' }, r[2]) : ''))));
    body.append(el('p', { class: 'note2', id: 'letterSrc', style: { fontSize: '11px', marginTop: '12px' } }, '월 수입 ' + manTxt(d.income) + ' 원 기준 · 국가데이터처 가계동향조사(2025)'));
  }

  /* ---------- 전체 그리기 ---------- */
  /* ===== 가구 보상 (docs/기획_가구_보상.md, UI_SPEC 13번 · r30~r45) — 서버 없이 되는 부분 =====
     가구 그림: src/art/{base,season,friend}_*.png (= docs/dots/8_보상가구). assets/ 에 같은 이름을 넣으면 그 그림을 씀.
     기록: S.furn = { first 처음 쓴 날, own { id: { d 받은 날, why 받은 이유, new, hist[] } }, place { 자리: id }, act { 날짜: 1 } 기록한 날,
            ns { 날짜: 1 } 무지출 체크, recs 기록 횟수, savN 저금 기록 횟수, wk · mo · chk 마지막으로 확인한 주 · 달 · 날 } */
  const SLOTS = { w1: ['wall', 61, 47, '벽 1'], w2: ['wall', 76, 42, '벽 2'], f1: ['floor', 41, 75, '바닥 1'], f2: ['floor', 61, 104, '바닥 2'], f3: ['floor', 82, 112, '바닥 3'], d1: ['desk', 115, 62, '책상 위'] };
  const KIND = { wall: '벽', floor: '바닥', desk: '책상 위' };
  const SUB = { week: '주간 출석', month: '한 달 꾸준함', ns: '무지출 도전', sav: '저금', habit: '기록 습관', season: '계절', friend: '친구 가구' };
  // [id, 이름, 놓는 자리, 묶음, 받는 방법]
  const FURN = [
    ['base_heart_cushion', '하트 쿠션', 'floor', 'week'], ['base_wall_clock', '벽시계', 'wall', 'week'], ['base_small_bookshelf', '작은 책장', 'floor', 'week'], ['base_frame_landscape', '액자 (풍경)', 'wall', 'week'],
    ['base_round_stool', '동그란 스툴', 'floor', 'week'], ['base_mug_shelf', '머그컵 선반', 'wall', 'week'], ['base_yarn_basket', '털실 바구니', 'floor', 'week'], ['base_mini_cactus', '미니 선인장', 'desk', 'week'],
    ['base_gramophone', '축음기', 'floor', 'month'], ['base_fishbowl', '어항', 'floor', 'month'], ['base_rocking_chair', '흔들의자', 'floor', 'month'], ['base_monstera', '큰 몬스테라 화분', 'floor', 'month'],
    ['base_empty_wallet_frame', '빈 지갑 액자', 'wall', 'ns', '처음 무지출을 체크한 날'], ['base_lunch_bag', '도시락 가방', 'desk', 'ns', '무지출 3일 연속'], ['base_garden_box', '텃밭 상자', 'floor', 'ns', '한 달에 무지출 8일'],
    ['base_piggy_bank', '아기 돼지 저금통', 'desk', 'sav', '처음 저금 기록'], ['base_coin_tower', '동전 탑', 'floor', 'sav', '한 달에 저금 4번 기록'], ['base_gold_trophy', '황금 트로피', 'desk', 'sav', '처음 황금 방 도착'],
    ['base_thick_ledger', '두꺼운 장부', 'desk', 'habit', '기록 100번'], ['base_flag', '기념 깃발', 'wall', 'habit', '앱을 쓴 지 100일'],
    ['season_newyear_calendar', '새해 달력', 'wall', 'season', '새해 (1월 1일 ~ 7일)'], ['season_lucky_pouch', '복주머니', 'desk', 'season', '설날 연휴'], ['season_choco_box', '초콜릿 상자', 'desk', 'season', '밸런타인데이 무렵'],
    ['season_cherry_vase', '벚꽃 가지 화병', 'floor', 'season', '봄 (3월 20일 ~ 4월 20일)'], ['season_pinwheel', '바람개비', 'desk', 'season', '어린이날 무렵'], ['season_carnation', '카네이션', 'desk', 'season', '어버이날 무렵'],
    ['season_fan', '선풍기', 'floor', 'season', '여름 (7월 15일 ~ 8월 20일)'], ['season_songpyeon', '송편 접시', 'desk', 'season', '추석 연휴'], ['season_pumpkin_lantern', '호박 등불', 'floor', 'season', '핼러윈 (10월 25일 ~ 31일)'],
    ['season_snack_box', '과자 상자', 'desk', 'season', '빼빼로데이 무렵'], ['season_snowman', '눈사람 인형', 'desk', 'season', '12월 첫눈 오는 날'], ['season_xmas_tree', '크리스마스 트리', 'floor', 'season', '크리스마스 (12월 18일 ~ 25일)'],
    ['season_year_album', '한 해 앨범', 'wall', 'season', '연말 (12월 26일 ~ 31일)'], ['season_anniv_cake', '1주년 케이크', 'desk', 'season', '앱을 쓴 지 1년 되는 날'],
    ['friend_bouquet', '꽃다발', 'floor', 'friend', '친구 1명이면'], ['friend_ribbon_box', '리본 상자', 'floor', 'friend', '친구 2명이면'], ['friend_letter_rack', '편지 꽂이', 'desk', 'friend', '친구 3명이면'], ['friend_small_bear', '작은 곰 인형', 'floor', 'friend', '친구 4명이면'],
    ['friend_candle', '향초', 'desk', 'friend', '친구 5명이면'], ['friend_balloons', '풍선 묶음', 'floor', 'friend', '친구 6명이면'], ['friend_gift_pot', '작은 화분 선물', 'desk', 'friend', '친구 7명이면'], ['friend_cupcake', '컵케이크', 'desk', 'friend', '친구 8명이면'],
    ['friend_paper_plane', '종이비행기', 'desk', 'friend', '처음 스티커를 보내면'], ['friend_toy_telescope', '장난감 망원경', 'floor', 'friend', '친구 방 구경 10번'], ['friend_wrap_roll', '포장지 롤', 'desk', 'friend', '선물 3번 보내면'],
    ['friend_visit_lunch', '면회 도시락', 'desk', 'friend', '감옥 면회 1번'], ['friend_suitcase', '여행 가방', 'floor', 'friend', '친구 방에 놀러 가기 7번'], ['friend_keyring_frame', '열쇠고리 액자', 'wall', 'friend', '함께 하는 미션 처음 성공'],
  ].map(a => ({ id: a[0], name: a[1], kind: a[2], sub: a[3], how: a[4] || (a[3] === 'week' ? '한 주에 5일 이상 기록 (랜덤)' : '한 달에 20일 이상 기록') }));
  const furnOf = id => FURN.find(f => f.id === id);
  // 도감 "내 가구" 칸 순서 (r33 · UI_SPEC 13-1 표 순서)
  const DEX_BASE = ['heart_cushion', 'wall_clock', 'small_bookshelf', 'frame_landscape', 'round_stool', 'mini_cactus', 'monstera', 'mug_shelf', 'yarn_basket', 'gramophone', 'fishbowl', 'rocking_chair', 'empty_wallet_frame', 'lunch_bag', 'garden_box', 'piggy_bank', 'coin_tower', 'gold_trophy', 'thick_ledger', 'flag'].map(x => 'base_' + x);
  const POOL = sub => FURN.filter(f => f.sub === sub);
  // 계절 가구 기간 [시작 월, 일, 끝 월, 일]. "전후 3일"은 앞뒤로 3일씩(임시, HANDOFF 84번). 설날·추석 연휴는 해마다 달라 표로 (2030년까지)
  const SEASON = { season_newyear_calendar: [1, 1, 1, 7], season_choco_box: [2, 11, 2, 17], season_cherry_vase: [3, 20, 4, 20], season_pinwheel: [5, 2, 5, 8], season_carnation: [5, 5, 5, 11],
    season_fan: [7, 15, 8, 20], season_pumpkin_lantern: [10, 25, 10, 31], season_snack_box: [11, 8, 11, 14], season_xmas_tree: [12, 18, 12, 25], season_year_album: [12, 26, 12, 31] };
  const LUNAR = { season_lucky_pouch: { 2027: [2, 6, 2, 8], 2028: [1, 26, 1, 28], 2029: [2, 12, 2, 14], 2030: [2, 2, 2, 4] }, season_songpyeon: { 2027: [9, 14, 9, 16], 2028: [10, 2, 10, 4], 2029: [9, 21, 9, 23], 2030: [9, 11, 9, 13] } };
  const numKey = n => { const d = new Date(n * 864e5); return dateKeyOf(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); };
  const calKey = () => dateKeyOf(+NOW_YM.slice(0, 4), +NOW_YM.slice(5), TODAY); // 오늘 (달력 날짜)
  const mondayOf = k => { const [y, m, d] = k.split('-').map(Number); return numKey(dayNum(k) - (new Date(y, m - 1, d).getDay() + 6) % 7); };
  function seasonRange(id, year) { // 그해의 기간 [시작 날짜, 끝 날짜] 또는 null
    const r = SEASON[id] || (LUNAR[id] && LUNAR[id][year]);
    if (id === 'season_anniv_cake') { const f = S.furn.first, a = (+f.slice(0, 4) + 1) + f.slice(4); return a.slice(0, 4) === String(year) ? [a, numKey(dayNum(a) + 6)] : null; }
    return r ? [dateKeyOf(year, r[0], r[1]), dateKeyOf(year, r[2], r[3])] : null;
  }
  const newFurn = () => ({ first: calKey(), own: {}, place: {}, act: {}, ns: {}, recs: 0, savN: 0, wk: null, mo: null, chk: null });
  function normFurn(d) {
    const f = newFurn(), isKey = k => /^\d{4}-\d{2}-\d{2}$/.test(k);
    if (!d || typeof d !== 'object') return f;
    if (isKey(d.first)) f.first = d.first;
    if (d.own && typeof d.own === 'object') Object.keys(d.own).forEach(id => { const o = d.own[id]; if (furnOf(id) && o) f.own[id] = { d: isKey(o.d) ? o.d : f.first, why: String(o.why || '').slice(0, 60), new: !!o.new, hist: Array.isArray(o.hist) ? o.hist.slice(0, 50) : [] }; });
    if (d.place && typeof d.place === 'object') Object.keys(SLOTS).forEach(s => { const id = d.place[s], x = furnOf(id); if (x && f.own[id] && x.kind === SLOTS[s][0] && x.sub !== 'friend' && !Object.values(f.place).includes(id)) f.place[s] = id; });
    ['act', 'ns'].forEach(k => { if (d[k] && typeof d[k] === 'object') Object.keys(d[k]).filter(isKey).sort().slice(-400).forEach(x => { f[k][x] = 1; }); });
    f.recs = Math.max(0, d.recs | 0); f.savN = Math.max(0, d.savN | 0);
    if (isKey(d.wk)) f.wk = d.wk; if (isYm(d.mo)) f.mo = d.mo; if (isKey(d.chk)) f.chk = d.chk;
    return f;
  }
  const pendingFurn = id => S.letters.some(l => l.kind === 'gift' && l.data && l.data.furn === id && !l.data.opened);
  const ownCount = sub => FURN.filter(f => (sub ? (sub === 'base' ? f.id.startsWith('base_') : f.sub === sub) : true) && S.furn.own[f.id]).length;
  const placedList = () => Object.keys(S.furn.place).map(s => ({ key: S.furn.place[s], x: SLOTS[s][1], y: SLOTS[s][2], kind: SLOTS[s][0] }));
  const slotOf = id => Object.keys(S.furn.place).find(s => S.furn.place[s] === id) || null;
  /* 가구 소포 보내기: 집배원이 선물 소포로 가져옴. 소포를 열 때 도감에 들어감 */
  function giveFurn(id, why) {
    if (!furnOf(id) || S.furn.own[id] || pendingFurn(id)) return false;
    S.letters.push({ id: uid(), kind: 'gift', key: 'furn-' + id, title: '가구 소포', at: Date.now(), read: false, posted: false, data: { furn: id, why, item: furnOf(id).name } });
    return true;
  }
  /* 가구 받는 조건 확인 (기획 2~4번): 하루에 한 번, 아침 배달 시간에 방이 바뀔 때. 조건을 채운 다음 날 아침에 소포가 옴 */
  function furnCheck() {
    if (DEMO || !S.daily) return;
    const F = S.furn, today = S.daily.key;
    if (F.chk === today) return;
    const first = F.chk == null; F.chk = today;
    const free = sub => POOL(sub).filter(f => !F.own[f.id] && !pendingFurn(f.id));
    const days = Object.keys(F.act), nsd = Object.keys(F.ns).sort();
    // 주간 출석: 지난주(월~일)에 5일 이상 기록 → 아직 없는 주간 가구 중 하나. 다 모았으면 놓친 계절 가구 (임시, 기획 ❓)
    const wk = mondayOf(today);
    if (F.wk && F.wk !== wk) {
      const a = dayNum(F.wk), n = days.filter(k => { const x = dayNum(k); return x >= a && x < a + 7; }).length;
      if (n >= 5) {
        const pool = free('week'), yr = +today.slice(0, 4);
        const missed = pool.length ? [] : free('season').filter(f => { const r = seasonRange(f.id, yr); return r && r[1] < today; });
        const pick = (pool.length ? pool : missed)[Math.floor(Math.random() * (pool.length || missed.length))];
        if (pick) giveFurn(pick.id, '지난주 ' + n + '일 출석 선물');
      }
    }
    F.wk = wk;
    // 한 달 꾸준함: 지난달에 20일 이상 기록 → 귀한 가구를 순서대로
    const mo = today.slice(0, 7);
    if (F.mo && F.mo !== mo) { const n = days.filter(k => k.startsWith(F.mo)).length, nx = free('month')[0]; if (n >= 20 && nx) giveFurn(nx.id, moOf(F.mo) + '월 꾸준함 선물'); }
    F.mo = mo;
    if (!first || days.length || nsd.length) {
      // 무지출 도전
      if (nsd.length) giveFurn('base_empty_wallet_frame', '처음 무지출을 체크한 날');
      if (nsd.some((k, i) => i >= 2 && dayNum(k) - dayNum(nsd[i - 2]) === 2)) giveFurn('base_lunch_bag', '무지출 3일 연속');
      const perMo = {}; nsd.forEach(k => { perMo[k.slice(0, 7)] = (perMo[k.slice(0, 7)] || 0) + 1; });
      if (Object.values(perMo).some(n => n >= 8)) giveFurn('base_garden_box', '한 달에 무지출 8일');
      // 저금
      const savs = m => ((M[m] && M[m].sav) || []).filter(t => !t.out).length;
      if (F.savN > 0 || savs(NOW_YM) > 0) giveFurn('base_piggy_bank', '처음 저금 기록');
      if (savs(NOW_YM) >= 4 || savs(S.daily.ym) >= 4) giveFurn('base_coin_tower', '한 달에 저금 4번 기록');
      // 기록 습관
      if (F.recs >= 100) giveFurn('base_thick_ledger', '기록 100번');
    }
    if (S.daily.lv >= 5 || Object.values(S.hist).some(h => h && h.rule === 'avg' && h.lv >= 5)) giveFurn('base_gold_trophy', '처음 황금 방 도착');
    if (dayNum(today) - dayNum(F.first) >= 99) giveFurn('base_flag', '앱을 쓴 지 100일');
    // 계절 · 행사: 그 기간에 앱을 열면
    const yr = +today.slice(0, 4);
    POOL('season').forEach(f => { const r = seasonRange(f.id, yr); if (r && today >= r[0] && today <= r[1]) giveFurn(f.id, f.name === '1주년 케이크' ? '앱 1주년 선물' : f.how.replace(/ \(.*$/, '').replace(' 무렵', '') + ' 선물'); });
    save('settings');
  }
  const markAct = k => { if (!S.furn.act[k]) { S.furn.act[k] = 1; const ks = Object.keys(S.furn.act).sort(); while (ks.length > 400) delete S.furn.act[ks.shift()]; } };
  /* 가구 그림을 화면에 (도감 칸 · 팝업 · 시트): box 안에 들어가는 가장 큰 정수 배율. sil = 실루엣(없는 가구) */
  function furnPic(id, box, sil) {
    const a = ASSET_MAP[id] || ART_MAP[id], c = el('canvas', { class: 'pixel fpic', 'aria-hidden': 'true' });
    if (!a) { c.width = c.height = 1; return c; }
    const s = Math.max(1, Math.floor(Math.min(box / a.fw, box / a.h)));
    c.width = a.fw; c.height = a.h; c.style.width = a.fw * s + 'px'; c.style.height = a.h * s + 'px';
    const x = c.getContext('2d'), im = x.createImageData(a.fw, a.h);
    for (let j = 0; j < a.h; j++) for (let i = 0; i < a.fw; i++) {
      const q = (j * a.w + i) * 4, o = (j * a.fw + i) * 4; if (a.data[q + 3] < 128) continue;
      if (sil) { im.data[o] = 0xC9; im.data[o + 1] = 0xBE; im.data[o + 2] = 0xAC; } else { im.data[o] = a.data[q]; im.data[o + 1] = a.data[q + 1]; im.data[o + 2] = a.data[q + 2]; }
      im.data[o + 3] = 255;
    }
    x.putImageData(im, 0, 0); return c;
  }
  const dateTxt = k => { const [y, m, d] = k.split('-').map(Number); return y + '년 ' + m + '월 ' + d + '일'; };
  // 가운데 팝업 (도감 팝업 r34 · r35, 소포 r36): 어두운 바탕 + 흰 카드. 바깥을 누르거나 Esc 로 닫힘
  function popup(id, top, kids, label2) {
    const old = $('#' + id); if (old) old.remove();
    const box = el('div', { id, class: 'pop', role: 'dialog', 'aria-modal': 'true', 'aria-label': label2 }, el('div', { class: 'pop-card', style: { top: top + 'px' } }, ...kids));
    box._done = modal(box); return box;
  }
  const closePop = id => { const p = $('#' + id); if (p) p._done(); };
  const popRow = (k, v, rid) => el('div', { class: 'pr' }, el('span', null, k), el('b', { id: rid }, v)); // 팝업 정보 한 줄 (이름 · 값)
  /* 가구 도감 (r33): 전체 화면. 내 가구 → 계절 가구 → 친구 가구 */
  let dexOpen = false, placing = null; // placing = 놓을 자리를 고르는 중인 가구 id (r45)
  function renderDex() {
    const p = $('#p-furn'); p.replaceChildren();
    p.append(el('button', { class: 'hit', id: 'dexBack', 'aria-label': '뒤로', style: { left: '8px', top: '14px', width: '36px', height: '44px' }, onclick: () => { dexOpen = false; render(); } }), T('‹', { x: 20, y: 22, fs: 24 }), T('가구 도감', { x: 44, y: 24, fs: 20, b: true }));
    p.append(el('span', { class: 't r cy', id: 'dexCount', style: { right: '20px', top: '42px', fontSize: '13px', color: 'var(--sub)' } }, '모은 가구 · 장식 ', el('b', { style: { color: 'var(--ink)' } }, String(ownCount() + decoCount())), ' / ' + (FURN.length + MISSIONS.length)));
    let y = 88;
    [['내 가구', 'base', '꾸준히 기록하면 집배원이 가져다줘요', DEX_BASE.map(furnOf)], ['계절 가구', 'season', '그 계절에 앱을 열면 받아요', POOL('season')], ['친구 가구', 'friend', '친구에게 보내는 가구예요. 내 방에는 놓을 수 없어요', POOL('friend')],
      ['아파트 장식', 'deco', '친구들과 함께 하는 미션을 성공하면 우리 아파트에 생겨요', MISSIONS.map(m => ({ id: m.deco, name: m.dname }))]].forEach(([name, key, desc, list]) => {
      p.append(T(name, { x: 24, cy: y + 10, fs: 16, b: true }), el('span', { class: 't r cy', id: 'dexN-' + key, style: { right: '24px', top: (y + 10) + 'px', fontSize: '13px', color: 'var(--sub)' } }, el('b', { style: { color: 'var(--ink)' } }, String(key === 'deco' ? decoCount() : ownCount(key))), ' / ' + list.length),
        T(desc, { x: 24, cy: y + 30, fs: 12, c: 'var(--sub)' }));
      list.forEach((f, i) => {
        const own = key === 'deco' ? S.furn.deco[f.id] : S.furn.own[f.id], cx = 24 + (i % 5) * 70, cy = y + 49 + Math.floor(i / 5) * 70;
        const b = el('button', { type: 'button', class: 'dex-cell' + (own ? ' own' : ''), id: 'dex-' + f.id, 'aria-label': f.name + (own ? '' : key === 'deco' ? ', 아직 없는 장식' : ', 아직 없는 가구'), style: { left: cx + 'px', top: cy + 'px' }, onclick: () => { if (own && own.new) { own.new = false; save('settings'); } if (key === 'deco') decoPopup(f.id); else dexPopup(f.id); render(); } }, furnPic(f.id, 52, !own));
        if (own && own.new) b.append(el('i', { class: 'newdot' }));
        p.append(b);
      });
      y += 49 + Math.ceil(list.length / 5) * 70 - 8 + 24;
    });
    p.style.height = (y - 24 + 76 + 40) + 'px'; // 마지막 칸 아래로 하단 탭(76)과 위로 튀어나온 기록 버튼만큼 더 밀 수 있게
  }
  function dexPopup(id) {
    const f = furnOf(id), own = S.furn.own[id], at = slotOf(id), yr = +calKey().slice(0, 4), row = popRow;
    let how = f.how;
    if (f.sub === 'season' && !own) { const r = seasonRange(id, yr); if (r && r[1] < calKey()) how = '내년에 다시 와요'; }
    const rows = own ? [row('받은 이유', own.why || f.how, 'popWhy'), row('놓는 자리', f.sub === 'friend' ? '내 방에는 놓을 수 없어요' : KIND[f.kind], 'popKind'), f.sub === 'friend' ? '' : row('지금', at ? SLOTS[at][3] + '에 놓여 있어요' : '방에 놓여 있지 않아요', 'popNow')]
      : [row('받는 방법', how, 'popHow'), f.sub === 'friend' ? row('보내기', '친구 연결 뒤에 열려요', 'popKind') : row('놓는 자리', KIND[f.kind], 'popKind')];
    (own && own.hist || []).forEach(h => rows.push(row(h.d || '', h.t || '')));
    popup('furnPop', 250, [
      el('div', { class: 'ph' }, el('div', { class: 'pic88' }, furnPic(id, 78, !own)), el('div', null, el('b', { class: 'pn', id: 'popName' }, f.name), el('p', { id: 'popDate' }, own ? dateTxt(own.d) + '에 받았어요' : '아직 없는 가구예요'), el('span', { class: 'pbadge' + (own ? ' on' : '') }, SUB[f.sub]))),
      el('div', { class: 'pinfo' }, ...rows),
      el('div', { class: 'pair' }, el('button', { type: 'button', class: 'btn', id: 'popClose', onclick: () => closePop('furnPop') }, '닫기'),
        own && f.sub !== 'friend' ? el('button', { type: 'button', class: 'btn primary', id: 'popPlace', onclick: () => { closePop('furnPop'); startPlacing(id); } }, '방에 놓기') : '')], f.name);
  }
  /* 가구 소포 (r36): 소포를 열면 도감에 들어가고, 바로 놓을 수 있음 */
  function parcelPopup(l) {
    const id = l.data.furn, f = furnOf(id); if (!f) return;
    if (!S.furn.own[id]) S.furn.own[id] = { d: calKey(), why: l.data.why || f.how, new: true, hist: [{ d: keyShort(calKey()), t: (l.data.why || f.how) + '로 받았어요' }] };
    l.data.opened = true; l.read = true; save('settings');
    popup('parcelPop', 252, [
      el('p', { class: 'pwhy', id: 'parcelWhy' }, l.data.why || f.how), el('b', { class: 'pt' }, '새 가구가 왔어요'),
      el('div', { class: 'pic128' }, furnPic(id, 118)), el('b', { class: 'pn2', id: 'parcelName' }, f.name),
      el('p', { class: 'psub', id: 'parcelSub' }, '가구 도감에 들어갔어요 · ' + KIND[f.kind] + '에 놓는 가구'),
      el('div', { class: 'pair' }, el('button', { type: 'button', class: 'btn', id: 'parcelLater', onclick: () => closePop('parcelPop') }, '나중에'),
        el('button', { type: 'button', class: 'btn primary', id: 'parcelPlace', onclick: () => { closePop('parcelPop'); startPlacing(id); } }, '방에 놓기'))], '새 가구가 왔어요');
    $('#parcelPop').classList.add('center'); render();
  }
  /* 놓을 자리 고르기 (r45): 홈 방에 그 종류의 빈 자리만 점선, 놓인 자리는 ⇄ */
  function startPlacing(id) { placing = id; dexOpen = false; settingsOpen = false; sheet = null; tab = 'home'; sel = null; $('#scroller').scrollTop = 0; render(); }
  function placeAt(slot, id) {
    const P2 = S.furn.place, was = P2[slot], from = slotOf(id);
    if (from) delete P2[from];
    if (id) P2[slot] = id; else delete P2[slot];
    save('settings');
    return was && was !== id;
  }
  const specialNow = () => !!(opts && SPECIAL_LV.includes(opts.lv | 0));
  const SPECIAL_LV = [-1, 6, 7];
  // 방 위에 겹치는 버튼: 놓인 가구(누르면 가구 상세) 또는 놓을 자리 표시
  function roomMarks(cur) {
    const wrap = $('#roomWrap'); wrap.querySelectorAll('.furn-hit,.slot-mark').forEach(n => n.remove());
    if (!cur || specialNow()) return; // 지난달 방 · 특별 방에는 아직 가구 자리가 없음 (HANDOFF 80번)
    const ze = K / dpr();
    const pf = placing ? furnOf(placing) : null;
    Object.keys(SLOTS).forEach(s => {
      const [kind, x, y, nm] = SLOTS[s], id = S.furn.place[s], a = id && (ASSET_MAP[id] || ART_MAP[id]);
      if (!pf) {
        if (!a) return;
        const w = Math.max(a.fw * ze, 24), h = Math.max(a.h * ze, 24);
        wrap.append(el('button', { type: 'button', class: 'hit furn-hit', id: 'furn-' + s, 'aria-label': furnOf(id).name + ' (' + nm + ')', style: { left: (x * ze - w / 2) + 'px', top: (y * ze - h) + 'px', width: w + 'px', height: h + 'px' },
          onclick: e => { if (DESK && desk && desk.state !== 'open') return; e.stopPropagation(); openSheet('furn', s); } }));
        return;
      }
      if (kind !== pf.kind) return;
      const go = () => { const sw = placeAt(s, placing); placing = null; toast(sw ? '바꿔 놓았어요' : '방에 놓았어요'); render(); };
      if (id === placing) wrap.append(el('div', { class: 'slot-mark here', id: 'slot-' + s, style: { left: (x * ze - 18) + 'px', top: (y * ze - (a ? a.h * ze : 20) - 4) + 'px', width: '36px', height: ((a ? a.h * ze : 20) + 8) + 'px' } }, el('span', null, '지금 자리')));
      else if (id) wrap.append(el('button', { type: 'button', class: 'slot-mark swap', id: 'slot-' + s, 'aria-label': nm + ' 가구와 바꾸기', style: { left: (x * ze - 12) + 'px', top: (y * ze - (a ? a.h * ze / 2 : 10) - 12) + 'px' }, onclick: go }, '⇄'));
      else if (kind === 'wall') wrap.append(el('button', { type: 'button', class: 'slot-mark wall', id: 'slot-' + s, 'aria-label': nm + ' 자리에 놓기', style: { left: (x * ze - 15) + 'px', top: (y * ze - 30) + 'px' }, onclick: go }, '+'));
      else { const w = kind === 'desk' ? 36 : 52, h = kind === 'desk' ? 20 : 28;
        const b = el('button', { type: 'button', class: 'slot-mark floor', id: 'slot-' + s, 'aria-label': nm + ' 자리에 놓기', style: { left: (x * ze - w / 2) + 'px', top: (y * ze - h / 2 - 4) + 'px', width: w + 'px', height: h + 'px' }, onclick: go });
        b.innerHTML = '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><polygon points="' + w / 2 + ',1 ' + (w - 1) + ',' + h / 2 + ' ' + w / 2 + ',' + (h - 1) + ' 1,' + h / 2 + '" fill="rgba(255,255,255,.35)" stroke="#fff" stroke-width="2" stroke-dasharray="4 3"/><rect x="' + (w / 2 - 5) + '" y="' + (h / 2 - 1) + '" width="10" height="2" fill="#fff"/><rect x="' + (w / 2 - 1) + '" y="' + (h / 2 - 5) + '" width="2" height="10" fill="#fff"/></svg>';
        wrap.append(b); }
    });
  }
  function placingBody(h) {
    const f = furnOf(placing);
    h.append(card2(316, 88), B(32, 332, 56, 56, '#FAF0CD', 14, { id: 'placePic' }));
    const pic = furnPic(placing, 48); h.lastChild.classList.add('picbox'); h.lastChild.append(pic);
    h.append(T(f.name + ' · ' + KIND[f.kind] + '에 놓는 가구', { x: 100, cy: 343, fs: 16, b: true, id: 'placeName' }), T('점선 자리를 누르면 바로 놓여요', { x: 100, cy: 364, fs: 12, c: 'var(--sub)' }), T('⇄ 표시를 누르면 놓인 가구와 바꿔요', { x: 100, cy: 381, fs: 12, c: 'var(--sub)' }));
    if (specialNow()) h.append(T('지금 방(특별 방)에는 아직 가구 자리가 없어요', { cx: 195, cy: 480, fs: 13, c: 'var(--sub)', id: 'placeNone' }));
    h.append(el('button', { type: 'button', class: 'btn', id: 'placeCancel', style: { position: 'absolute', left: '20px', top: '412px', width: '350px', background: 'var(--row)' }, onclick: () => { placing = null; render(); } }, '취소'));
  }
  /* 홈에 더하는 것: 가구 도감 버튼의 빨간 점, 무지출 체크(r30 · r31), "커튼 침" 표시 */
  function homeExtras(h, view) {
    const ph = $('#p-home'); ph.querySelectorAll('.home-extra').forEach(n => n.remove());
    ph.classList.toggle('placing', !!placing);
    const fb = $('#furnBtn'), dot = fb.querySelector('.newdot'); if (dot) dot.remove();
    if (Object.values(S.furn.own).some(o => o.new)) fb.append(el('i', { class: 'newdot' }));
    $('#hTitle').style.cssText = placing ? 'left:20px;top:14px;font-size:20px;font-weight:700' : 'left:20px;top:22px;font-size:22px;font-weight:700';
    if (placing) { $('#hTitle').textContent = '놓을 자리 고르기'; return; }
    if (S.prefs.curtain) ph.append(el('button', { type: 'button', class: 'home-extra curtain-chip', id: 'curtainChip', 'aria-label': '커튼 침. 누르면 걷기', onclick: async () => { if (await ask('커튼을 걷을까요? 친구에게 내 방이 다시 보여요.', '걷기')) { S.prefs.curtain = false; save('settings'); toast('커튼을 걷었어요'); render(); } } }, '커튼 침'));
    if (!view.cur || DEMO) return;
    // 무지출 체크: 오늘 지출이 하나도 없을 때만 보임. 지출을 적으면 체크가 풀리고 버튼도 사라짐
    const k = calKey(), spent = ((M[NOW_YM] && M[NOW_YM].tx) || []).some(t => t.d === TODAY);
    if (spent) { if (S.furn.ns[k]) { delete S.furn.ns[k]; save('settings'); } return; }
    const on = !!S.furn.ns[k];
    h.append(el('button', { type: 'button', class: 'ns-btn' + (on ? ' on' : ''), id: 'nsBtn', 'aria-pressed': String(on), onclick: () => {
      if (on) delete S.furn.ns[k]; else { S.furn.ns[k] = 1; markAct(k); }
      save('settings'); toast(on ? '무지출 표시를 풀었어요' : '오늘 무지출로 표시했어요'); render();
    } }, on ? '✓ 오늘 무지출' : '오늘 무지출'));
  }
  /* 가구 상세 (s10 + HANDOFF 81번 임시값): 놓인 가구를 누르면. [빼기] [바꾸기] */
  function furnSheet(inner, slot) {
    const id = S.furn.place[slot], f = furnOf(id), own = S.furn.own[id];
    if (!f || !own) { closeSheet(); return; }
    const body = frame(inner, '가구', { foot: [
      el('button', { type: 'button', class: 'btn', id: 'furnOut', onclick: () => { placeAt(slot, null); closeSheet(); toast(f.name + josaUl(f.name) + ' 방에서 뺐어요'); render(); } }, '빼기'),
      el('button', { type: 'button', class: 'btn primary', id: 'furnSwap', onclick: () => { pickSel = id; openSheet('furnpick', slot); } }, '바꾸기')] });
    body.append(el('div', { class: 'ph', style: { marginTop: '14px' } }, el('div', { class: 'pic88' }, furnPic(id, 78)), el('div', null, el('b', { class: 'pn', id: 'furnName' }, f.name), el('p', null, SLOTS[slot][3] + '에 놓여 있어요'), el('span', { class: 'pbadge on' }, SUB[f.sub]))));
    body.append(gt('히스토리'));
    const hist = own.hist && own.hist.length ? own.hist : [{ d: keyShort(own.d), t: (own.why || f.how) + '로 받았어요' }];
    body.append(el('div', { class: 'gbox', id: 'furnHist' }, ...hist.map(h2 => el('div', { class: 'gr', style: { minHeight: '48px' } }, el('span', { class: 'nm', style: { fontSize: '14px' } }, h2.t), el('span', { style: { fontSize: '12px', color: 'var(--sub)' } }, h2.d)))));
    body.append(el('p', { class: 'note2', style: { fontSize: '12px', textAlign: 'center' } }, '가구는 방 단계에 영향을 주지 않아요'));
  }
  /* 가구 고르기 시트 (r32): 그 자리 종류에 맞는 내 가구. 첫 칸은 비우기 */
  let pickSel = null;
  function furnPickSheet(inner, slot) {
    const kind = SLOTS[slot][0], list = FURN.filter(f => f.kind === kind && f.sub !== 'friend' && S.furn.own[f.id]), cur = S.furn.place[slot] || null;
    if (pickSel !== '' && !list.some(f => f.id === pickSel)) pickSel = cur || '';
    const body = frame(inner, KIND[kind] + ' 자리에 놓기', { foot: [
      el('button', { type: 'button', class: 'btn', id: 'pickDex', onclick: () => { sheet = null; dexOpen = true; settingsOpen = false; tab = 'home'; $('#scroller').scrollTop = 0; render(); } }, '가구 도감'),
      el('button', { type: 'button', class: 'btn primary', id: 'pickOk', onclick: () => { const sw = placeAt(slot, pickSel || null); closeSheet(); toast(!pickSel ? '자리를 비웠어요' : sw ? '바꿔 놓았어요' : '방에 놓았어요'); render(); } }, pickSel ? '여기에 놓기' : '비워 두기')] });
    body.append(el('p', { class: 'note2', id: 'pickCount', style: { fontSize: '13px', margin: '2px 0 14px' } }, KIND[kind] + '에 놓을 수 있는 내 가구 ' + list.length + '개'));
    const grid = el('div', { class: 'pgrid', id: 'pickGrid' });
    const cell = (id, name, pic, extra) => { const on = (id || '') === (pickSel || ''); const b = el('button', { type: 'button', class: 'pcell' + (on ? ' on' : '') + (id ? '' : ' none'), id: 'pick-' + (id || 'none'), 'aria-pressed': String(on), onclick: () => { pickSel = id || ''; renderSheet(); } }, el('span', { class: 'pb' }, pic, extra || ''), el('span', { class: 'pl' }, name)); return b; };
    grid.append(cell('', '비워 두기', el('span', { class: 'pe' }, '비우기')));
    list.forEach(f => { const at = slotOf(f.id); grid.append(cell(f.id, f.name.replace(/^(큰|작은|동그란|미니|아기 돼지) /, ''), furnPic(f.id, 64), at && at !== slot ? el('i', { class: 'placed' }, '놓여 있음') : '')); });
    body.append(grid, el('p', { class: 'note2', style: { fontSize: '12px', textAlign: 'center', marginTop: '18px' } }, '다른 자리에 놓여 있는 가구를 고르면 이 자리로 옮겨요'));
  }

  /* ===== 함께 하는 미션 · 아파트 주변 장식 · 친구 가구 (기획_가구_보상 6~8번, UI_SPEC 13-4 · 13-9 · 13-10, r40 · r43 · r46~r49) =====
     미션 진행은 친구들의 기록을 알아야 해서 서버가 필요함. 서버 전에는 화면과 기록 구조만 있고, 테스트 버전의 테스트 패널로 진행 · 성공을 흉내 냄.
     기록: S.furn.deco { 장식 id: { d 생긴 날, n 함께한 사람 수 } }, S.furn.mis { id 이번 주 미션, done 한 사람 수, ok 성공, fresh 이번 주에 새 장식, sign 이번 주에 간판 },
            S.furn.deeds { visit · gift · sticker 횟수 }, S.furn.fmax 지금까지 가장 많았던 친구 수, S.furn.sent { 친구 이름: 선물 보낸 날 } */
  const MISSIONS = [
    ['record', '다 같이 기록하기', '이번 주 모두 기록 1번 이상', 'apt_deco_flowerbed', '꽃밭', '모두가 한 주 동안 가계부를 적어서 핀 꽃밭이에요', '우리 아파트 잔디 앞'],
    ['nospend', '무지출 릴레이', '이번 주 무지출 날을 합쳐서 사람 수만큼', 'apt_deco_lamp', '가로등', '돈 안 쓴 날을 모아 켜진 가로등이에요', '우리 아파트 잔디 앞'],
    ['save', '다 같이 저금하기', '이번 주 모두 저금 1번 이상', 'apt_deco_roof_flag', '지붕 깃발', '모두 한 번씩 저금해서 올린 깃발이에요', '우리 아파트 옥상 위'],
    ['attend', '다 같이 출석하기', '이번 주 모두 5일 이상 앱 열기', 'apt_deco_bench', '벤치', '한 주 내내 들른 이웃들이 쉬어 가는 벤치예요', '우리 아파트 잔디 앞'],
    ['visit', '서로 구경', '이번 주 모두 친구 방 1번 이상 구경', 'apt_deco_playground', '놀이터', '서로의 방에 놀러 가서 생긴 놀이터예요', '우리 아파트 잔디 앞'],
    ['cheer', '응원 릴레이', '이번 주 스티커를 합쳐서 사람 수×2개', 'apt_deco_fountain', '작은 분수', '응원 스티커가 모여 솟아오른 분수예요', '우리 아파트 잔디 앞'],
    ['all', '여섯 미션 모두', '위 미션을 한 번씩 모두 성공', 'apt_deco_sign', '아파트 간판', '여섯 미션을 모두 함께 해낸 아파트의 간판이에요', '우리 아파트 문 옆'],
  ].map(a => ({ id: a[0], name: a[1], cond: a[2], deco: a[3], dname: a[4], desc: a[5], where: a[6] }));
  const SIGN = MISSIONS[6], missionOf = id => MISSIONS.find(m => m.id === id), decoOf = id => MISSIONS.find(m => m.deco === id);
  const decoCount = () => MISSIONS.filter(m => S.furn.deco[m.deco]).length;
  function normApt(F, d) { // normFurn 뒤에 부름: 장식 · 미션 · 친구 가구 기록 다듬기
    const isKey = k => /^\d{4}-\d{2}-\d{2}$/.test(k); d = d && typeof d === 'object' ? d : {};
    F.deco = {}; if (d.deco && typeof d.deco === 'object') Object.keys(d.deco).forEach(id => { const o = d.deco[id]; if (decoOf(id) && o) F.deco[id] = { d: isKey(o.d) ? o.d : F.first, n: Math.max(1, o.n | 0) }; });
    const m = d.mis; F.mis = m && missionOf(m.id) && m.id !== 'all' ? { id: m.id, done: Math.max(0, m.done | 0), ok: !!m.ok, fresh: !!m.fresh, sign: !!m.sign } : null;
    F.deeds = { visit: 0, gift: 0, sticker: 0 }; if (d.deeds && typeof d.deeds === 'object') Object.keys(F.deeds).forEach(k => { F.deeds[k] = Math.max(0, d.deeds[k] | 0); });
    F.fmax = Math.max(0, d.fmax | 0); F.sent = {};
    if (d.sent && typeof d.sent === 'object') Object.keys(d.sent).slice(0, 60).forEach(k => { if (isKey(d.sent[k])) F.sent[k] = d.sent[k]; });
    return F;
  }
  // 이번 주 미션: 아직 못 받은 장식의 미션이 먼저 (기획 추천). 다 받았으면 차례대로
  function nextMission(after) {
    const six = MISSIONS.slice(0, 6), i0 = after ? six.findIndex(m => m.id === after) + 1 : 0, order = six.slice(i0).concat(six.slice(0, i0));
    return (order.find(m => !S.furn.deco[m.deco]) || order[0]).id;
  }
  // 미션 성공: 처음 성공한 미션이면 그 장식이 생김. 여섯 개를 다 모으면 아파트 간판
  function missionWin(total) {
    const F = S.furn, mi = F.mis, m = mi && missionOf(mi.id); if (!m || mi.ok) return;
    mi.ok = true; mi.done = total; mi.fresh = !F.deco[m.deco];
    if (mi.fresh) F.deco[m.deco] = { d: calKey(), n: total };
    if (!F.deco[SIGN.deco] && MISSIONS.slice(0, 6).every(x => F.deco[x.deco])) { F.deco[SIGN.deco] = { d: calKey(), n: total }; mi.sign = true; }
    if (mi.fresh || mi.sign) friendDeed('mission');
    save('settings');
  }
  /* 친구 가구 해금 (기획 7번): 친구 수(처음 친구가 된 사람만 셈 → 가장 많았던 수) · 친구 미션 */
  const FRIEND_N = ['friend_bouquet', 'friend_ribbon_box', 'friend_letter_rack', 'friend_small_bear', 'friend_candle', 'friend_balloons', 'friend_gift_pot', 'friend_cupcake'];
  function unlockFriend(id, why) {
    if (S.furn.own[id] || !furnOf(id)) return false;
    S.furn.own[id] = { d: calKey(), why, new: true, hist: [] }; return true;
  }
  function friendCountSeen(n) {
    if (!DEMO) U.friends(n);
    if (DEMO || n <= S.furn.fmax) return;
    for (let i = S.furn.fmax; i < Math.min(n, FRIEND_N.length); i++) unlockFriend(FRIEND_N[i], '친구 ' + (i + 1) + '명이 되었어요'); // 알림은 가구 아이콘의 빨간 점
    S.furn.fmax = n; save('settings');
  }
  function friendDeed(kind) {
    const D = S.furn.deeds; if (D[kind] != null) D[kind]++;
    U.deed(kind); // 사용 기록: 횟수만
    if (kind === 'sticker') unlockFriend('friend_paper_plane', '처음 스티커를 보냈어요');
    if (kind === 'visit' && D.visit >= 10) unlockFriend('friend_toy_telescope', '친구 방 구경 10번');
    if (kind === 'gift' && D.gift >= 3) unlockFriend('friend_wrap_roll', '선물 3번 보냈어요');
    if (kind === 'mission') unlockFriend('friend_keyring_frame', '함께 하는 미션 처음 성공');
    save('settings');
  }
  /* 미션 카드 (r43 · 상태 5가지 r49): x 16, 358×64 */
  function missionCard(p, y, total) {
    const F = S.furn, mi = F.mis, m = mi && missionOf(mi.id); if (!m) return false;
    const have = !!F.deco[m.deco], st = mi.ok && mi.sign ? 5 : mi.ok && mi.fresh ? 3 : mi.ok ? 4 : have ? 2 : 1, D = st === 5 ? SIGN : m;
    const done = Math.min(total, mi.ok ? total : mi.done);
    const c = el('div', { class: 'mcard s' + st, id: 'missionCard', 'data-state': String(st), style: { top: y + 'px' } });
    const pic = el('span', { class: 'mpic' + (st === 1 ? '' : st === 5 ? ' gold' : ' on') }, furnPic(D.deco, 40, st === 1));
    if (st === 2 || st === 4) pic.append(el('i', { class: 'mchk' }, '✓'));
    c.append(pic, el('span', { class: 'mtx' },
      el('small', { id: 'missionTop' }, st === 1 ? '이번 주 함께 하는 미션 · 일요일까지' : st === 2 ? '이번 주 미션 · ' + m.dname + josaEun(m.dname) + ' 이미 있어요' : st === 3 ? '이번 주 미션 성공!' : st === 4 ? m.name : '여섯 미션을 모두 함께 해냈어요'),
      el('b', { id: 'missionName' }, st <= 2 ? m.name : st === 3 ? m.dname + josaGa(m.dname) + ' 생겼어요' : st === 4 ? '이번 주 성공!' : '아파트 간판이 생겼어요')));
    if (st <= 2) c.append(el('span', { class: 'mrt' }, el('b', { id: 'missionCount' }, total + '명 중 ' + done + '명'), el('span', { class: 'mdots' }, ...Array.from({ length: total }, (_, i) => el('i', { class: i < done ? 'on' : '' })))));
    else c.append(el('span', { class: 'mpill', id: 'missionCount' }, st === 5 ? '완성' : total + '명 모두'));
    p.append(c); return true;
  }
  /* 장식 팝업 (r47 · r48): 가구 팝업과 같은 틀, 배지는 초록, 버튼은 [닫기] 하나 */
  function decoPopup(id) {
    const m = decoOf(id), own = S.furn.deco[id], row = popRow;
    popup('furnPop', 250, [
      el('div', { class: 'ph' }, el('div', { class: 'pic88' }, furnPic(id, 78, !own)), el('div', null, el('b', { class: 'pn', id: 'popName' }, m.dname), el('p', { id: 'popDate' }, own ? dateTxt(own.d) + '에 생겼어요' : '아직 없는 장식이에요'), el('span', { class: 'pbadge' + (own ? ' green' : '') }, '아파트 장식'))),
      el('p', { class: 'pdesc', id: 'popDesc' }, own ? m.desc : m.id === 'all' ? '여섯 미션을 한 번씩 모두 함께 성공하면 우리 아파트에 생겨요.' : '이 미션이 나온 주에 모두 함께 성공하면 우리 아파트에 생겨요.'),
      el('div', { class: 'pinfo' }, row('미션', m.name, 'popMission'), own ? row('함께한 사람', own.n + '명이 함께했어요', 'popWith') : row('조건', m.cond, 'popCond'), own ? row('자리', m.where, 'popWhere') : ''),
      el('div', { class: 'pair' }, el('button', { type: 'button', class: 'btn', id: 'popClose', onclick: () => closePop('furnPop') }, '닫기'))], m.dname);
  }
  /* 선물하기 시트 (r40, s9 대신): 열린 친구 가구만 보냄. 골라 보내기 + 랜덤으로 보내기. 친구마다 하루 1번 */
  let giftSel = null;
  function giftSheet(inner, name) {
    const list = POOL('friend'), open = list.filter(f => S.furn.own[f.id]), shut = list.filter(f => !S.furn.own[f.id]), today = calKey(), sentToday = S.furn.sent[name] === today;
    if (!open.some(f => f.id === giftSel)) giftSel = open.length ? open[0].id : null;
    const send = id => {
      const f = furnOf(id); S.furn.sent[name] = today; (S.furn.own[id].hist = S.furn.own[id].hist || []).unshift({ d: keyShort(today), t: name + '님에게 보냈어요' });
      const fr = S.test && S.test.friends.find(x => x.name === name); if (fr) (fr.log = fr.log || []).push({ icon: 'gift', text: f.name + josaUl(f.name) + ' 선물했어요', date: shortToday() });
      friendDeed('gift'); closeSheet(); toast(name + '님에게 ' + f.name + josaUl(f.name) + ' 보냈어요'); render();
    };
    const foot = sentToday || !open.length ? [el('p', { class: 'gnone', id: 'giftNone' }, sentToday ? '오늘은 이미 선물했어요 · 내일 다시 보낼 수 있어요' : '아직 열린 친구 가구가 없어요 · 친구가 생기면 하나씩 열려요')]
      : [el('button', { type: 'button', class: 'btn', id: 'giftRandom', onclick: () => send(open[Math.floor(Math.random() * open.length)].id) }, '랜덤으로 보내기'),
        el('button', { type: 'button', class: 'btn primary', id: 'giftSend', onclick: () => send(giftSel) }, furnOf(giftSel).name.replace(/^(작은|장난감) /, '') + ' 보내기')];
    const body = frame(inner, name + '에게 선물하기', { foot });
    body.append(el('p', { class: 'note2', id: 'giftRule2', style: { fontSize: '13px', margin: '2px 0 14px' } }, '친구 가구만 보낼 수 있어요 · 친구마다 하루 1번'));
    const grid = el('div', { class: 'pgrid', id: 'giftGrid' });
    open.forEach(f => grid.append(el('button', { type: 'button', class: 'pcell' + (f.id === giftSel ? ' on' : ''), id: 'gift-' + f.id, 'aria-pressed': String(f.id === giftSel), onclick: () => { giftSel = f.id; renderSheet(); } }, el('span', { class: 'pb' }, furnPic(f.id, 64)), el('span', { class: 'pl' }, f.name.replace(/^(작은|장난감) /, '')))));
    shut.forEach(f => grid.append(el('div', { class: 'pcell shut', id: 'gift-' + f.id }, el('span', { class: 'pb' }, furnPic(f.id, 64, true)), el('span', { class: 'pl' }, f.how.replace('친구 방 구경 10번', '구경 10번 하면').replace('처음 스티커를 보내면', '스티커 보내면').replace('친구 방에 놀러 가기 7번', '놀러 가기 7번').replace('함께 하는 미션 처음 성공', '미션 성공하면').replace('감옥 면회 1번', '면회 가면')))));
    body.append(grid, el('p', { class: 'note2', style: { fontSize: '12px', textAlign: 'center', marginTop: '18px' } }, '보낸 가구는 내 도감에 그대로 남아요'));
  }

  const loadFurn = d => normApt(normFurn(d), d);
  S.furn = loadFurn(S.furn);
  /* 사용 기한이 지난 테스트판: 화면 전체를 덮는 안내 창. 기록은 그대로이고 [백업하기]만 됨. 기한 7일 전부터는 하루 한 번 알림 */
  function expiredCheck() {
    const x = expiry(); if (!x) return false;
    if (!x.over) {
      if (x.left <= 7 && lsGet('expWarn') !== x.today) { lsSet('expWarn', x.today); setTimeout(() => toast('테스트 기간이 ' + (x.left ? x.left + '일' : '오늘까지') + ' 남았어요 · ' + dateTxt(EXPIRES) + '까지'), 1500); }
      return false;
    }
    if ($('#expired')) return true;
    if (DESK && desk && desk.state !== 'open') desk.go('open');
    $('#screen').append(el('div', { id: 'expired', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': '테스트 기간이 끝났어요' },
      el('div', { class: 'ask-card' }, el('b', { class: 'h' }, '테스트 기간이 끝났어요'),
        el('p', { id: 'expiredTxt' }, '이 테스트 버전은 ' + dateTxt(EXPIRES) + '까지 쓸 수 있어요. 새 버전을 받아 설치하면 지금까지 적은 기록이 그대로 이어져요.'),
        el('p', { class: 'sub' }, '그동안 써 주셔서 고마워요. 혹시 몰라 기록을 파일로 저장해 둘 수 있어요.'),
        el('button', { type: 'button', class: 'btn', id: 'expiredBackup', onclick: backup }, '기록 백업하기'))));
    return true;
  }
  function render() {
    expiredCheck();
    daily(); // 하루 한 번(배달 시간)에만 바뀜
    furnCheck(); // 가구 받는 조건도 하루 한 번
    if (bubbleFor) setTimeout(bubbleIfDue, 0);
    const show = dexOpen ? 'furn' : settingsOpen ? 'settings' : tab;
    if (show !== 'home') placing = null; // 놓을 자리 고르기는 홈에서만. 다른 화면으로 가면 그만둠
    ['home', 'assets', 'mail', 'friends', 'settings', 'furn'].forEach(k => { $('#p-' + k).hidden = k !== show; });
    $('#bubble').style.display = show === 'home' ? '' : 'none';
    if (show === 'home') renderHome(); else if (show === 'assets') renderAssets(); else if (show === 'mail') renderMail(); else if (show === 'friends') renderFriends(); else if (show === 'furn') renderDex(); else renderSettings();
    renderTabbar();
    if (sheet) renderSheet();
    checkPlant();
  }
  function bubbleIfDue() {
    if (!bubbleFor) return;
    bubbleFor = null;
    const ev = snapEval(), m = E.message(ev, { prevLv: S.daily.prev, streak: streakOf(), streakLabel: streakTxt(), newMonth: S.daily.newMonth });
    showBubble(m.text);
    if (m.kind === 'free') party(); // 감옥에서 나오는 아침: 방 둘레로 축하 효과
  }
  { const g = UI.ICONS.gear, sc = 20 / g.length; $('#gearBtn').append(iconAt('gear', sc, 20, 20)); }
  { const im = el('img', { alt: '', src: (window.ROOM_ART || {}).icon_share || '' }); $('#shareBtn').append(im); }
  $('#shareBtn').addEventListener('click', () => openSheet('card', sel));
  $('#furnBtn').append(iconAt('chair', 2, 20, 16, '#3A2A2A'));
  $('#furnBtn').addEventListener('click', () => { dexOpen = true; $('#scroller').scrollTop = 0; render(); });
  $('#gearBtn').addEventListener('click', () => { U.tab('settings'); settingsOpen = true; $('#scroller').scrollTop = 0; render(); });
  $('#mailBtn').addEventListener('click', e => { if (DESK && desk && desk.state !== 'open') return; e.stopPropagation(); U.tab('mail'); tab = 'mail'; render(); });
  $('#monthSel').addEventListener('change', e => { sel = e.target.value === S.daily.ym ? null : e.target.value; render(); });
  let lastW = innerWidth;
  window.addEventListener('resize', () => { if (innerWidth === lastW) return; lastW = innerWidth; fit(); if (!typing()) render(); });
  // 창을 배율이 다른 모니터로 옮기면 다시 맞춤 (폭은 그대로일 수 있어서 따로 봄)
  (function watchDpr() { if (!window.matchMedia) return; const mq = matchMedia('(resolution: ' + dpr() + 'dppx)'); if (mq.addEventListener) mq.addEventListener('change', () => { fit(); paint(still ? 0 : performance.now() / 1000); watchDpr(); }, { once: true }); })();

  /* ---------- 날짜 넘김 · 8시 갱신 ---------- */
  let rolling = false;
  async function checkDate() {
    const now = new Date();
    if (!rolling && (now.getDate() !== TODAY || ymOf(now) !== NOW_YM)) {
      rolling = true;
      const monthChanged = ymOf(now) !== NOW_YM;
      TODAY = now.getDate(); NOW_YM = ymOf(now); recDay = null;
      if (monthChanged) { sel = null; await loadMonth(NOW_YM); await finalize(); }
      rolling = false; autoRender();
    }
    if (daily()) { autoRender(); bubbleIfDue(); }
  }
  // 글자를 입력하는 중이면 (입력 칸에 초점) 자동으로 다시 그리지 않음 — 다시 그리면 칸이 사라져 키보드가 닫힘
  function typing() { const a = document.activeElement; return !!a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName); }
  let pendingRender = false;
  const autoRender = () => { if (typing()) { pendingRender = true; return; } pendingRender = false; render(); };
  document.addEventListener('focusout', () => setTimeout(() => { if (pendingRender && !typing()) autoRender(); }, 0));
  // 바뀐 게 있을 때만 다시 그림. 그냥 다시 그리면 누르던 버튼이 사라져 터치가 무시됨 (iframe 안에서 첫 터치 = focus)
  const tick = () => checkDate().then(r => { netSync(); return r; }).then(checkNews).then(checkPost); // 친구 서버는 날짜 확인 바로 뒤에 (집배원 연출을 기다리지 않음)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); if (!DESK) { if (document.hidden) U.close(); else U.open(); } });
  window.addEventListener('pagehide', () => U.close());
  window.addEventListener('focus', tick);
  setInterval(tick, 30000);
  if (NET && srv.has() && !S.net.on) { S.net.on = true; S.net.code = srv.cred().code; } // 기록을 모두 지웠거나 백업을 가져온 뒤: 로그인이 남아 있으면 이어서 씀
  setTimeout(() => netSync(), 300); // 켤 때 한 번: 내 방 올리기 · 친구 방 · 받은 스티커
  setInterval(() => { U.beat(); U.send(); }, 60000); // 사용 기록: 연 시간을 1분마다 적어 두고, 보낼 줄이 있으면 보냄

  /* ---------- 데스크톱 모드 — UI_SPEC 8번. Electron 껍데기(desktop/)에서는 투명 창 전체가 작업 영역, 브라우저에서는 ?desktop 미리보기 ---------- */
  let desk = null;
  const smoother = q => q * q * q * (q * (q * 6 - 15) + 10), smooth = q => q * q * (3 - 2 * q);
  function deskSetup() {
    document.documentElement.classList.add('desk'); document.body.classList.add('desk', 'closed');
    // Electron 창은 작업 표시줄을 뺀 작업 영역이라 작업 표시줄 높이를 따로 빼지 않음. 브라우저 미리보기는 1920×1080 화면의 작업 표시줄(48)을 흉내
    const scr = $('#screen'), TASK = APP ? 0 : 48, POS = 'desk';
    desk = { state: 'closed', x: null, roomBottom: null, anim: null };
    // 방 위치 기억 (다시 켜도 같은 자리). 화면 크기가 바뀌어 밖으로 나가면 안으로
    const saved = lsGet(POS); if (saved && isFinite(saved.x) && isFinite(saved.b)) { desk.x = saved.x; desk.roomBottom = saved.b; }
    const clampPos = () => { if (desk.x == null) return; desk.x = Math.max(-40, Math.min(innerWidth - 350, desk.x)); desk.roomBottom = Math.max(R.H * ZS(), Math.min(innerHeight, desk.roomBottom)); };
    const pos = () => {
      const W = innerWidth, H = innerHeight;
      if (desk.x == null) { desk.x = W - 60 - 390; desk.roomBottom = H - TASK - 20; }
      clampPos();
      const RH = R.H * ZS(), RT = roomTop(), closedTop = desk.roomBottom - RH - RT;
      // 방이 화면 위쪽이면 방은 그 자리, 화면은 아래로 펼침
      const openTop = closedTop - (844 - RT - RH) < 0 ? closedTop : Math.min(closedTop, H - TASK - 12 - 844);
      return { closedTop, openTop: Math.max(Math.min(openTop, closedTop), Math.min(closedTop, 0)) };
    };
    const apply = (e, a) => { const p = pos(); scr.style.left = desk.x + 'px'; scr.style.top = (p.closedTop + (p.openTop - p.closedTop) * e) + 'px'; scr.style.setProperty('--a', a); };
    desk.apply = apply;
    const go = to => {
      if (desk.state === to) return;
      if (to === 'open') { document.body.classList.remove('closed'); if (APP) { APP.setInteractive(true); APP.focus(); } }
      else { tab = 'home'; settingsOpen = false; dexOpen = false; placing = null; if (sheet) closeSheet(); render(); $('#scroller').scrollTop = 0; } // 열린 시트도 같이 닫음 (안 닫으면 시트 그림만 남아 눌러지지 않음)
      const T0 = performance.now(), dur = to === 'open' ? 800 : 650; desk.state = to;
      if (to === 'open') U.open(); else U.close(); // 사용 기록: 메뉴를 연 횟수와 열어 둔 시간
      cancelAnimationFrame(desk.anim);
      if (still) { apply(to === 'open' ? 1 : 0, to === 'open' ? 1 : 0); if (to !== 'open') { document.body.classList.add('closed'); if (APP) APP.setInteractive(false); } if (desk.then) { desk.then(); desk.then = null; } return; }
      const frame = () => {
        const p = Math.min(1, (performance.now() - T0) / dur);
        if (to === 'open') { const e = smoother(Math.min(1, p * 1.15)) + 0.08 * Math.sin(Math.PI * p) * p * p; apply(e, smooth(Math.min(1, p / 0.85))); }
        else { const e = 1 - smoother(p); apply(e, e); }
        if (p < 1) desk.anim = requestAnimationFrame(frame);
        else { if (to !== 'open') { document.body.classList.add('closed'); if (APP) APP.setInteractive(false); } if (desk.then) { desk.then(); desk.then = null; } }
      };
      desk.anim = requestAnimationFrame(frame);
    };
    desk.go = go;
    apply(0, 0);
    // 방: 짧게 누르면 열기/닫기, 누른 채 끌면 위치 이동
    const wrap = $('#roomWrap'); let down = null;
    wrap.addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('button:not(#mailBtn), .slot-mark')) return; if (placing) return; down = { x: e.clientX, y: e.clientY, sx: desk.x, sb: desk.roomBottom, moved: false }; wrap.setPointerCapture(e.pointerId); });
    // 끌기 끝내기: 마우스를 뗀 신호를 못 받았을 때(다른 창으로 넘어감 등)도 방이 마우스를 따라다니지 않게 함
    const dropDrag = () => { if (!down) return; const moved = down.moved; down = null; if (moved) lsSet(POS, { x: desk.x, b: desk.roomBottom }); };
    wrap.addEventListener('pointercancel', dropDrag); wrap.addEventListener('lostpointercapture', () => setTimeout(dropDrag, 0)); window.addEventListener('blur', dropDrag);
    wrap.addEventListener('pointermove', e => {
      if (down && e.pointerType === 'mouse' && e.buttons === 0) { dropDrag(); return; }
      if (!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (!down.moved && Math.hypot(dx, dy) < 5) return;
      down.moved = true; desk.x = down.sx + dx; desk.roomBottom = down.sb + dy; apply(desk.state === 'open' ? 1 : 0, desk.state === 'open' ? 1 : 0);
    });
    wrap.addEventListener('pointerup', e => {
      if (!down) return; const moved = down.moved; down = null;
      if (moved) { lsSet(POS, { x: desk.x, b: desk.roomBottom }); return; }
      const mb = $('#mailBtn').getBoundingClientRect(), onMail = e.clientX >= mb.left && e.clientX <= mb.right && e.clientY >= mb.top && e.clientY <= mb.bottom;
      if (desk.state === 'open' && !onMail) go('closed');
      else if (desk.state !== 'open') { if (onMail) desk.then = () => { tab = 'mail'; render(); }; go('open'); }
      else { tab = 'mail'; render(); }
    });
    document.addEventListener('pointerdown', e => { if (desk.state === 'open' && !scr.contains(e.target) && !dialogOpen()) go('closed'); });
    // 뉴스 원문처럼 밖의 브라우저로 여는 링크: 가계부를 접어 둠 (열어 두면 투명 창이 브라우저 위를 덮어 브라우저가 눌러지지 않음)
    document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[target="_blank"]'); if (a && APP && desk.state === 'open') setTimeout(() => go('closed'), 150); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && desk.state === 'open' && !sheet && !dialogOpen()) go('closed'); });
    window.addEventListener('resize', () => apply(desk.state === 'open' ? 1 : 0, desk.state === 'open' ? 1 : 0));
    window.RoomDesk = { open: () => go('open'), close: () => go('closed'), record: () => { if (desk.state === 'open') { openRecord('tx'); return; } desk.then = () => openRecord('tx'); go('open'); } };
    if (!APP) return;
    /* 클릭 통과: 닫혀 있을 때는 방 그림(투명하지 않은 칸)·말풍선 위에서만 클릭을 받고, 나머지는 바탕화면으로.
       열려 있을 때는 창 전체가 클릭을 받음 (바깥을 누르면 닫히게) */
    const overRoom = (x, y) => {
      const r = cv.getBoundingClientRect(); if (x < r.left || y < r.top || x >= r.right || y >= r.bottom) return false;
      const px = Math.floor((x - r.left) / r.width * R.W), py = Math.floor((y - r.top) / r.height * R.H);
      return img.data[(py * R.W + px) * 4 + 3] > 0;
    };
    document.addEventListener('mousemove', e => { if (desk.state !== 'open' && !down) APP.setInteractive(overRoom(e.clientX, e.clientY)); });
    APP.onCommand(cmd => {
      if (cmd === 'open') go('open');
      else if (cmd === 'record') window.RoomDesk.record();
      else if (cmd === 'blur') { if (desk.state === 'open' && !sheet) go('closed'); }
      else if (cmd === 'tick') tick();
    });
  }

  /* ---------- 시작 ---------- */
  if (APP && APP.news) window.ROOM_NEWS = () => APP.news(); // 데스크톱: 경제지 RSS (desktop/src/news.js)
  loadAllLocal(); loadLocal(NOW_YM); migrateV6();
  /*@test*/
  if (TEST) {
    if (!S.test) S.test = { friends: [], shared: null };
    if (S.test.shared) guestFor(S.test.shared);
    if (S.test.layout) R.setLayout(S.test.layout); // 가구 위치 조정 값 (테스트 저장 공간에만)
    if (S.test.deliver) { C.updateHour = S.test.deliver.h; C.updateMinute = S.test.deliver.m; } // 배달 시간을 1분 뒤로 (테스트)
    // 화면 맨 위 가운데 작은 "테스트" 표시: 누르면 테스트 패널
    $('#screen').append(el('button', { id: 'testPill', 'aria-label': '테스트 패널 열기', onclick: () => openSheet('test') }, '테스트'));
  }
  /*@end*/
  if (DESK) deskSetup();
  fit(); daily(); render(); bubbleIfDue();
  if (S.daily) U.room(S.daily.lv);
  if (!DESK && !document.hidden) U.open();
  if (U.tell()) setTimeout(() => toast('사용 기록(횟수·시간)을 보내요. 금액은 보내지 않아요'), 1200);
  setTimeout(() => U.send(), 4000);
  initCloud().then(finalize).then(() => { daily(); autoRender(); }).then(checkNews).then(checkPost);
  loadArt(); loadAssets();
})();
