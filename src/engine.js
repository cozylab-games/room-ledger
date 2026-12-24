/* 방 단계 계산 (화면과 무관한 순수 계산) — HANDOFF.md "확정된 기획" 1번
   방의 등급 = 내 저축률이 같은 소득대 평균 저축률의 몇 %인가
   방의 지저분함 = 그달 많이 쓴 지출 종류 (물건으로 쌓임) */
(function (root) {
  'use strict';
  // 기준 숫자는 여기서만 바꾸면 됨. 가계동향조사가 새로 나오면 1년에 한 번 갱신
  const CONFIG = {
    // 같은 소득대 평균: [월 처분가능소득(원), 남기는 비율] — 국가데이터처 2025년 3분기 가계동향조사 (1인 이상 전체 가구)
    points: [[1126000, -0.231], [4381000, 0.328], [9066000, 0.451]],
    minE: 0.10, maxE: 0.451,              // 평균 저축률은 10% ~ 45.1%로 자름
    stages: [0.25, 0.50, 0.75, 1.00],     // 단계 2~5가 시작되는 비교값 C (평균의 25·50·75·100%)
    fixedWarn: [0.50, 0.70],              // 고정비 ÷ 수입: 50% 넘으면 주황, 70% 넘으면 빨강
    updateHour: 8,                        // 매일 아침 8시에 방이 바뀜 (설정의 배달 시간 6~10시)
    updateMinute: 0,                      // 테스트 버전의 '배달 시간을 1분 뒤로'에서만 바뀜
    source: '국가데이터처 가계동향조사(2025) 소득대별 평균 기준',
    stageNames: ['파리 날리는 방', '빈털터리 방', '살 만한 방', '아늑한 방', '여유로운 방', '황금 방'],
    // 특별 단계 (몇 달 연속인지로 맨 아래·맨 위에 하나씩): −1 감옥 방, 6 다이아몬드 방, 7 우주 방
    specialNames: { '-1': '감옥 방', 6: '다이아몬드 방', 7: '우주 방' },
    diamondMonths: 6, spaceMonths: 12,    // 감옥 방은 달 수가 아니라 '적자로 끝난 달의 다음 달'로 정함 (2026-12-10, 아래 special)
    // 화분: 노후 목표 대비 모은 돈(주식 평가금 + 저금) 비율. 이 값을 넘을 때마다 한 단계 자람 (단계 1~11)
    plantSteps: [0.01, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0],
    plantNames: ['씨앗', '새싹', '떡잎', '어린 줄기', '잎이 난 줄기', '키 큰 줄기', '작은 나무', '나무', '무성한 나무', '꽃봉오리', '꽃 핀 나무', '금빛 열매']
  };
  // 단계 이름 (−1 ~ 7)
  const stageName = lv => CONFIG.specialNames[lv] || CONFIG.stageNames[Math.max(0, Math.min(5, lv | 0))];
  const plantOf = p => { let g = 0; CONFIG.plantSteps.forEach((th, i) => { if (p >= th) g = i + 1; }); return g; };

  // 같은 소득대 평균 저축률 E(수입): 기준점 세 개를 로그 눈금으로 이음
  function expectedRate(income) {
    const P = CONFIG.points;
    if (!(income > 0)) return CONFIG.minE;
    let e;
    if (income >= P[P.length - 1][0]) e = P[P.length - 1][1];
    else {
      let i = 0; while (i < P.length - 2 && income > P[i + 1][0]) i++;
      const [x0, y0] = P[i], [x1, y1] = P[i + 1], t = Math.log(income / x0) / Math.log(x1 / x0);
      e = y0 + t * (y1 - y0);
    }
    return Math.max(CONFIG.minE, Math.min(CONFIG.maxE, e));
  }
  // 비교값 C로 단계 1~5
  const stageOf = C => { let lv = 1; CONFIG.stages.forEach((th, i) => { if (C >= th - 1e-9) lv = i + 2; }); return lv; };

  /* 한 달(또는 그날까지) 평가
     income: 이번 달 수입 (매달 들어오는 돈 + 기록한 수입), fixed: 고정비, spent: 지출, saved: 이번 달 저금·투자로 옮긴 돈 */
  function evaluate({ income = 0, fixed = 0, spent = 0, saved = 0 }) {
    const out = { income, fixed, spent, saved, lv: 1, R: null, E: null, C: null, avgAmt: null, next: null, need: null, deficit: false, margin: null, noIncome: false };
    // 수입도 나간 돈도 없으면(그달 기록이 하나도 없으면) 빈털터리 방 + "수입을 기록하면 방이 바뀌어요"
    // 수입이 0원이어도 나간 돈이 있으면 기록대로 적자 (2026-12-10 결정)
    if (!(income > 0)) {
      const outSum = fixed + spent + saved;
      if (!(outSum > 0)) { out.noIncome = true; return out; }
      return Object.assign(out, { R: 0, E: expectedRate(0), C: 0, avgAmt: 0, margin: -outSum, deficit: true, lv: 0, zeroIncome: true });
    }
    const E = expectedRate(income), R = saved / income, C = R / E, margin = income - fixed - spent - saved;
    Object.assign(out, { R, E, C, avgAmt: E * income, margin });
    if (margin < 0) { out.deficit = true; out.lv = 0; return out; }
    out.lv = stageOf(C);
    if (out.lv < 5) { out.next = out.lv + 1; out.need = Math.max(0, CONFIG.stages[out.lv - 1] * E * income - saved); }
    return out;
  }
  // 다음 단계까지 금액 문구용: 만 원 단위로 올림 ("약 9만 원")
  const manOf = n => Math.max(1, Math.ceil(n / 10000 - 1e-9));
  const manRound = n => Math.round(n / 10000);

  // 고정비 경고: 0 없음, 1 주황(50~70%), 2 빨강(70% 초과)
  function fixedWarn(fixed, income) {
    if (!(income > 0)) return { level: 0, ratio: null };
    const r = fixed / income, [a, b] = CONFIG.fixedWarn;
    return { level: r > b ? 2 : r > a ? 1 : 0, ratio: r };
  }

  /* 특별 단계 (docs/규칙_방단계.md "특별 단계" · "적자·감옥 판정")
     ev: 이번 달 지금 평가(evaluate 결과, lv 0~5), past: 지난달부터 거꾸로 그달 월별 방 단계 목록
     (기록이 없는 달·예전 기준 달은 null → 그 자리에서 연속이 끊김)
     jail: 지금 감옥 방인지 (앱이 정해서 넘김 — 지난달이 적자로 끝났고, 이번 달 수입이 나간 돈보다 많아진 적이 아직 없을 때)
     적자 달 수 J = (지금 적자면 1) + 지난달부터 거꾸로 이어서 적자(0 이하)로 끝난 달 수 → 빨강 칩 "적자 N달째"
     황금 연속 K = (지금 황금이면 1) + 지난달부터 5 이상으로 끝난 달 수 */
  function special(ev, past, jail) {
    const run = ok => { let n = 0; for (const lv of past || []) { if (lv == null || !ok(lv)) break; n++; } return n; };
    const gold = !ev.noIncome && !ev.deficit && ev.lv >= 5;
    const J = (ev.deficit ? 1 : 0) + run(lv => lv <= 0);
    const K = gold ? 1 + run(lv => lv >= 5) : 0;
    let lv = ev.lv;
    if (jail) lv = -1;
    else if (gold && K >= CONFIG.spaceMonths) lv = 7;
    else if (gold && K >= CONFIG.diamondMonths) lv = 6;
    return { lv, base: ev.lv, J, K };
  }

  /* 말풍선 문구. 우선순위: 특별 단계 들어감·나옴 > 새 달 > 올라감 > 내려감 > 유지
     ("적자 주의"는 정보가 많아져서 뺌 — 2026-12-04 결정. 적자가 되면 방이 0단계로 바뀌고 홈 안내 칸이 빨갛게 됨)
     ev: evaluate 결과(lv는 특별 단계까지 반영), prevLv: 어제 아침 단계(없으면 null), streak: 같은 단계가 이어진 날 수, newMonth: 오늘이 새 달 첫 갱신 */
  function message(ev, { prevLv = null, streak = 1, streakLabel = null, newMonth = false } = {}) {
    const lv = ev.lv;
    if (lv === -1 && prevLv !== -1) return { kind: 'jail', text: '감옥 방이 됐어요' };
    if (prevLv === -1 && lv !== -1) return { kind: 'free', text: '적자를 벗어나 감옥에서 나왔어요!' };
    if (lv === 7 && prevLv !== 7) return { kind: 'space', text: '우주 방으로 떠나요!' };
    if (lv === 6 && prevLv !== 6 && prevLv !== 7) return { kind: 'diamond', text: '다이아몬드 방이 됐어요!' };
    if (newMonth) return { kind: 'newMonth', text: '새 달 시작! 이번 달도 모아 볼까요?' };
    if (prevLv != null && lv > prevLv) return { kind: 'up', text: '저금해서 한 단계 올랐어요' };
    if (prevLv != null && lv < prevLv) return { kind: 'down', text: '어제보다 한 단계 내려갔어요' };
    // "다음 단계" 문구는 홈 카드 안내 칸에 늘 보이므로 말풍선은 목업(s1)처럼 유지 일수를 띄움 (질문으로 남김)
    return { kind: 'keep', text: stageName(lv) + ' ' + (streakLabel || streak + '일째') + '!' };
  }

  // 감옥에서 나오는 조건: 이번 달 수입을 기록했고, 이번 달 수입이 이번 달에 나간 돈(고정비 + 지출 + 저금·투자)보다 많을 때
  const canLeaveJail = ev => ev.income > 0 && ev.income > ev.fixed + ev.spent + ev.saved;
  /* 유지 기간 글자: 첫 한 달은 "N일째", 유지 시작일과 같은 날짜가 다시 오면 그날부터 "N달째" (2026-12-10 결정, UI_SPEC 12-6)
     since·today: 'YYYY-MM-DD'. 시작일이 그달에 없는 날(31일 등)이면 그달 마지막 날에 한 달이 참 */
  function streakText(since, today) {
    const [y1, m1, d1] = since.split('-').map(Number), [y2, m2, d2] = today.split('-').map(Number);
    let mo = (y2 - y1) * 12 + (m2 - m1);
    if (d2 < Math.min(d1, new Date(y2, m2, 0).getDate())) mo--;
    if (mo >= 1) return mo + '달째';
    return (Math.round((new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1)) / 864e5) + 1) + '일째';
  }

  // 가장 많이 쓴 종류와 물건이 쌓이는 정도(0~3). budget = 쓸 수 있는 돈 (수입 − 고정비 − 저금·투자)
  function topOf(tx, budget) {
    const by = {}; let total = 0;
    tx.forEach(t => { by[t.type || 'etc'] = (by[t.type || 'etc'] || 0) + t.amt; total += t.amt; });
    let top = null, amt = 0;
    for (const k in by) if (by[k] > amt) { amt = by[k]; top = k; }
    const r = budget > 0 ? amt / budget : (amt > 0 ? 0.2 : 0);
    return { top, amt, total, n: r > 0.5 ? 3 : r > 0.3 ? 2 : r > 0.12 ? 1 : 0 };
  }

  /* 지금 방에 반영되는 시점: 매일 아침 8시. 8시 전이면 어제 8시 갱신 그대로
     돌려주는 값: { y, m, d } — 이 날짜까지의 기록으로 방을 정함 */
  function asOf(now) {
    const t = new Date(now.getTime());
    if (t.getHours() * 60 + t.getMinutes() < CONFIG.updateHour * 60 + (CONFIG.updateMinute || 0)) t.setDate(t.getDate() - 1);
    return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() };
  }

  root.Engine = { CONFIG, stageName, special, canLeaveJail, streakText, plantOf, expectedRate, stageOf, evaluate, manOf, manRound, fixedWarn, message, topOf, asOf };
})(typeof window !== 'undefined' ? window : globalThis);
