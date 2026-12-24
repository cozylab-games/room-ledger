// 계산 엔진 단위 테스트 (HANDOFF.md "확정된 기획" 1번의 예시 숫자).  사용법: node qa/engine_test.js
require('../src/engine.js');
const E = globalThis.Engine;
let pass = 0, fail = 0;
const ok = (name, cond, detail) => { if (cond) pass++; else { fail++; console.log('실패:', name, detail === undefined ? '' : detail); } };
const r1 = x => Math.round(x * 1000) / 10;

// 같은 소득대 평균 저축률 E(수입)
[[200, 10.0], [300, 17.2], [400, 29.1], [500, 35.0], [700, 40.7], [906.6, 45.1], [1200, 45.1], [100, 10.0], [438.1, 32.8], [112.6, 10.0]]
  .forEach(([m, e]) => ok('E(' + m + '만) = ' + e + '%', r1(E.expectedRate(m * 1e4)) === e, r1(E.expectedRate(m * 1e4))));
ok('수입 0이면 E는 최소값', E.expectedRate(0) === 0.10);
// 단계
const a = E.evaluate({ income: 3e6, saved: 3e5 });
ok('300만에 30만 저금 → 아늑한 방(3)', a.lv === 3, a.lv);
ok('비교값 58%', Math.floor(a.C * 100) === 58, a.C);
ok('여유로운 방까지 약 9만 원', E.manOf(a.need) === 9, a.need);
ok('다음 단계 = 4', a.next === 4);
ok('황금 방까지 약 22만 원', E.manOf(1.0 * a.E * 3e6 - 3e5) === 22);
ok('평균 금액 약 52만', E.manRound(a.avgAmt) === 52, a.avgAmt);
const b = E.evaluate({ income: 5e6, saved: 5e5 });
ok('500만에 50만 → 살 만한 방(2), C 29%', b.lv === 2 && Math.floor(b.C * 100) === 28 || Math.floor(b.C * 100) === 29, b.C);
// 경계: 정확히 25%·50%·75%·100%이면 위 단계
const E3 = E.expectedRate(3e6);
[[0.2499, 1], [0.25, 2], [0.5, 3], [0.75, 4], [1.0, 5], [1.7, 5], [0, 1]].forEach(([c, lv]) => ok('C ' + c * 100 + '% → ' + lv + '단계', E.evaluate({ income: 3e6, saved: c * E3 * 3e6 }).lv === lv, E.evaluate({ income: 3e6, saved: c * E3 * 3e6 }).lv));
ok('황금 방이면 다음 단계 없음', E.evaluate({ income: 3e6, saved: 2e6 }).need === null);
// 적자 (적자 주의는 2026-12-04에 뺌)
const d = E.evaluate({ income: 3e6, fixed: 2e6, spent: 9e5, saved: 2e5 });
ok('고정비+지출+저금 > 수입 → 0단계', d.lv === 0 && d.deficit, d);
ok('딱 수입만큼이면 적자 아님', E.evaluate({ income: 3e6, fixed: 2e6, spent: 8e5, saved: 2e5 }).lv !== 0);
const c = E.evaluate({ income: 3e6, fixed: 1.8e6, spent: 7e5, saved: 3e5 });
ok('여유가 적어도 적자 전에는 단계 그대로 (적자 주의 없음)', c.lv === 3 && c.caution === undefined, c);
ok('저금은 많이 해도 지출은 단계를 직접 내리지 않음', E.evaluate({ income: 3e6, fixed: 0, spent: 2e6, saved: 3e5 }).lv === 3);
// 수입 없음
const n = E.evaluate({});
ok('기록이 하나도 없으면 빈털터리 방, 안내 표시', n.lv === 1 && n.noIncome);
// 수입이 0원이어도 나간 돈이 있으면 기록대로 적자 (2026-12-10 결정)
const z = E.evaluate({ spent: 1e5 });
ok('수입 0원 + 지출 → 적자(파리 날리는 방)', z.lv === 0 && z.deficit && !z.noIncome && z.margin === -1e5 && z.zeroIncome, z);
ok('수입 0원 + 고정비만 → 적자', E.evaluate({ fixed: 5e5 }).deficit);
ok('수입 0원 + 저금만 → 적자 (저축률로 계산하지 않음)', E.evaluate({ saved: 3e5 }).lv === 0);
ok('달 중간: 저금을 많이 해도 나간 돈이 수입보다 많으면 적자', E.evaluate({ income: 1e6, fixed: 5e5, spent: 2e5, saved: 6e5 }).lv === 0);
// 고정비 경고
[[1.5e6, 0], [1.51e6, 1], [2.1e6, 1], [2.11e6, 2]].forEach(([f, lv]) => ok('고정비 ' + f / 3e4 + '% → 경고 ' + lv, E.fixedWarn(f, 3e6).level === lv));
ok('수입 없으면 고정비 경고 없음', E.fixedWarn(1e6, 0).level === 0);
// 문구 우선순위: 새 달 > 올라감 > 내려감 > 유지
ok('새 달이 가장 먼저', E.message(c, { newMonth: true, prevLv: 1 }).kind === 'newMonth');
ok('여유가 적어도 말풍선은 유지 문구', E.message(c, { prevLv: 3, streak: 5 }).text === '아늑한 방 5일째!');
ok('적자로 떨어지면 내려감 문구', E.message(d, { prevLv: 3 }).kind === 'down');
ok('올라감', E.message(a, { prevLv: 2 }).text === '저금해서 한 단계 올랐어요');
ok('내려감', E.message(a, { prevLv: 4 }).text === '어제보다 한 단계 내려갔어요');
ok('유지 문구', E.message(a, { prevLv: 3, streak: 5 }).text === '아늑한 방 5일째!', E.message(a, { prevLv: 3, streak: 5 }).text);
// 아침 8시 기준 날짜
const as = s => { const x = E.asOf(new Date(s)); return x.m + '/' + x.d; };
ok('8시 전이면 어제', as('2026-12-03T07:59:00') === '12/2');
ok('8시부터 오늘', as('2026-12-03T08:00:00') === '12/3');
ok('1일 8시 전이면 지난달 말일', as('2026-12-01T07:00:00') === '11/30');
// 화분
ok('화분 52% → 작은 나무', E.CONFIG.plantNames[E.plantOf(0.52)] === '작은 나무');
ok('화분 100% → 금빛 열매', E.plantOf(1) === 11);
// 특별 단계 (HANDOFF "특별 단계") — 지난달부터 거꾸로 월별 방 단계
const gold = E.evaluate({ income: 3e6, fixed: 1e6, spent: 3e5, saved: 6e5 }), def = E.evaluate({ income: 3e6, fixed: 2e6, spent: 1.42e6, saved: 0 });
ok('황금 방 확인용 평가가 5단계', gold.lv === 5 && !gold.deficit, gold);
// 감옥 방 (2026-12-10·11 "적자·감옥 판정"): 감옥인지는 앱이 정해서 넘김 (지난달이 적자로 끝났고 아직 나오지 못함)
ok('감옥 표시가 있으면 감옥 방, 적자 달 수 J = 지금 적자 1 + 지난 적자 달', (r => r.lv === -1 && r.J === 2)(E.special(def, [0], true)), E.special(def, [0], true));
ok('감옥 표시가 없으면 달 중간 적자는 파리 날리는 방', E.special(def, [0]).lv === 0 && E.special(def, [1]).lv === 0);
ok('지난달 감옥 방(옛 기록 −1)도 적자로 끝난 달로 셈 (J 3)', E.special(def, [-1, 0]).J === 3);
ok('감옥에 있고 이번 달은 아직 기록 없음 → 감옥 그대로, 적자 1달째', (r => r.lv === -1 && r.J === 1)(E.special(E.evaluate({}), [0, 3], true)));
ok('감옥이 아니면 평소 단계', E.special(gold, [0, 0]).lv === 5);
ok('감옥이 황금 연속보다 먼저', E.special(gold, [5, 5, 5, 5, 5], true).lv === -1);
// 감옥에서 나오는 조건: 이번 달 수입 > 이번 달 나간 돈 (수입이 있어야 함)
ok('나오는 조건: 수입이 나간 돈보다 많음', E.canLeaveJail(gold) && E.canLeaveJail(E.evaluate({ income: 1e6, fixed: 5e5, spent: 4e5, saved: 9e4 })));
ok('나오는 조건 아님: 기록 없음(0원 대 0원) · 같음 · 적자 · 수입 0원', !E.canLeaveJail(E.evaluate({})) && !E.canLeaveJail(E.evaluate({ income: 1e6, spent: 1e6 })) && !E.canLeaveJail(def) && !E.canLeaveJail(z));
// 유지 기간 글자 (UI_SPEC 12-6): 첫 한 달은 날, 같은 날짜가 다시 오면 달
ok('첫날 1일째', E.streakText('2027-03-05', '2027-03-05') === '1일째');
ok('3월 5일부터 → 4월 4일 31일째', E.streakText('2027-03-05', '2027-04-04') === '31일째');
ok('4월 5일부터 1달째', E.streakText('2027-03-05', '2027-04-05') === '1달째' && E.streakText('2027-03-05', '2027-05-04') === '1달째');
ok('5월 5일 2달째, 해를 넘겨 12달째', E.streakText('2027-03-05', '2027-05-05') === '2달째' && E.streakText('2027-03-05', '2028-03-05') === '12달째');
ok('31일 시작: 그달 마지막 날에 한 달이 참 (1/31 → 2/28 1달째)', E.streakText('2027-01-31', '2027-02-27') === '28일째' && E.streakText('2027-01-31', '2027-02-28') === '1달째' && E.streakText('2027-01-31', '2027-03-30') === '1달째' && E.streakText('2027-01-31', '2027-03-31') === '2달째');
ok('새 달로 넘어가도 이어서 셈 (11/20 → 12/3 14일째)', E.streakText('2026-11-20', '2026-12-03') === '14일째');
ok('말풍선 유지 문구에 달', E.message(c, { prevLv: 3, streak: 40, streakLabel: '1달째' }).text === '아늑한 방 1달째!');
ok('예시2: 지난 5달 황금 + 이번 달 황금 → 다이아몬드 방 (K 6)', (r => r.lv === 6 && r.K === 6)(E.special(gold, [5, 5, 5, 5, 5])));
ok('지난 4달 황금이면 아직 황금 방 (K 5)', (r => r.lv === 5 && r.K === 5)(E.special(gold, [5, 5, 5, 5])));
ok('예시3: 지난 11달 황금 이상 → 우주 방 (K 12)', (r => r.lv === 7 && r.K === 12)(E.special(gold, [6, 6, 6, 6, 6, 6, 5, 5, 5, 5, 5])));
ok('다이아몬드·우주로 끝난 달도 황금 연속으로 셈', E.special(gold, [7, 6, 5, 5, 5]).lv === 6);
ok('중간에 황금 미만으로 끝난 달이 있으면 끊김', E.special(gold, [5, 5, 4, 5, 5, 5, 5]).K === 3);
ok('기록 없는 달·예전 기준 달(null)에서 끊김', E.special(gold, [5, 5, null, 5, 5, 5]).K === 3);
const early = E.evaluate({ income: 3e6, fixed: 1e6, spent: 1e5, saved: 0 });
ok('새 달 초 낮은 단계: 특별 단계 아님, 연속 숫자 0 (끊기지는 않음 — 월별 방은 그대로)', (r => r.lv === 1 && r.K === 0)(E.special(early, [5, 5, 5, 5, 5])));
ok('기록 없는 달은 특별 단계 없음', E.special(E.evaluate({}), [0]).lv === 1);
ok('단계 이름 −1·6·7', E.stageName(-1) === '감옥 방' && E.stageName(6) === '다이아몬드 방' && E.stageName(7) === '우주 방' && E.stageName(3) === '아늑한 방');
// 특별 단계 말풍선: 들어감·나옴 > 새 달 > 올라감 > 내려감 > 유지
const lv = (ev, l) => Object.assign({}, ev, { lv: l });
ok('감옥 방 들어감', E.message(lv(def, -1), { prevLv: 0, newMonth: true }).text === '감옥 방이 됐어요');
ok('감옥 방 나옴', E.message(lv(gold, 3), { prevLv: -1 }).text === '적자를 벗어나 감옥에서 나왔어요!');
ok('다이아몬드 방 됨', E.message(lv(gold, 6), { prevLv: 5 }).text === '다이아몬드 방이 됐어요!');
ok('우주 방 됨', E.message(lv(gold, 7), { prevLv: 6 }).text === '우주 방으로 떠나요!');
ok('다이아몬드 방 유지는 유지 문구', E.message(lv(gold, 6), { prevLv: 6, streak: 3 }).text === '다이아몬드 방 3일째!');
ok('우주 방에서 다이아몬드로 내려가면 내려감 문구', E.message(lv(gold, 6), { prevLv: 7 }).kind === 'down');
// 저금 꺼냄: 모은 돈이 마이너스여도 계산됨 (적자 판정은 그대로)
const neg = E.evaluate({ income: 3e6, fixed: 1e6, spent: 5e5, saved: -2e5 });
ok('꺼낸 돈이 더 많으면 모은 돈 마이너스 → 빈털터리 방, 적자 아님', neg.lv === 1 && !neg.deficit && neg.R < 0, neg);
// 배달 시각에 분이 있을 때 (테스트 버전 "1분 뒤로")
E.CONFIG.updateHour = 15; E.CONFIG.updateMinute = 31;
ok('15:31 배달이면 15:30은 어제', as('2026-12-03T15:30:00') === '12/2');
ok('15:31부터 오늘', as('2026-12-03T15:31:00') === '12/3');
E.CONFIG.updateHour = 8; E.CONFIG.updateMinute = 0;
console.log('엔진 테스트: ' + pass + '개 통과, ' + fail + '개 실패');
process.exit(fail ? 1 : 0);
