/* 방구석 가계부 — 친구 서버 연결 (Firebase: 익명 로그인 + Firestore, REST 로 직접 부름. SDK 없음)
   서버에 올리는 것은 "방 모습 정보"와 이름 · 초대 코드 · 스티커뿐. 금액 · 저축률 · 수입 · 기록 · 메모 · 통장은
   이 파일로 넘어오지 않고(app.js 의 netLook 이 방 모습만 골라 줌), 서버 보안 규칙도 정해진 칸만 받음 (docs/서버_친구.md)
   저장 구조:
     codes/{초대 코드}            { uid }                        코드 → 사람 찾기 (만들기만, 고치기 · 지우기 없음)
     users/{uid}                  { v, name, code, seen, room }  나와 내 친구만 읽음. 쓰기는 본인만
     users/{uid}/friends/{친구}   { since, code }                서로의 목록에 한 줄씩 (코드를 아는 사람만 들어올 수 있음)
     users/{uid}/inbox/{id}       { from, kind, emoji, at }      친구가 보낸 스티커. 받은 사람이 읽고 지움 */
(function () {
  'use strict';
  const CFG = { key: 'AIzaSyCGGg2jWRPuxKGJAOTxZaUAEJZC2Qj34Ho', project: 'room-ledger-ebf76' }; // 앱에 넣어 쓰는 공개 값 (보호는 보안 규칙이 함)
  const SIGNUP = 'https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=' + CFG.key;
  const TOKEN = 'https://securetoken.googleapis.com/v1/token?key=' + CFG.key;
  const DB = 'https://firestore.googleapis.com/v1/projects/' + CFG.project + '/databases/(default)/documents/';
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 헷갈리는 글자(0 · O · 1 · I) 없이
  const CODE_RE = /^BANG-[A-Z0-9]{4}$/;

  // Firestore 값 ↔ 보통 값
  const enc = v => v === null || v === undefined ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v }
    : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'string' ? { stringValue: v }
      : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: encF(v) } };
  const encF = o => { const f = {}; Object.keys(o).forEach(k => { f[k] = enc(o[k]); }); return f; };
  const dec = v => 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : 'booleanValue' in v ? v.booleanValue
    : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : 'mapValue' in v ? decF(v.mapValue.fields || {}) : null;
  const decF = f => { const o = {}; Object.keys(f || {}).forEach(k => { o[k] = dec(f[k]); }); return o; };
  const idOf = doc => doc.name.split('/').pop();
  const err = (code, status) => Object.assign(new Error(code), { code, status: status || 0 });

  /* store: { get() → { uid, refresh, code } | null, set(값) } — 로그인 정보는 설정 · 백업과 따로 둠 */
  function create(store, fetchFn) {
    const F = fetchFn || ((u, o) => fetch(u, o));
    let cred = store.get() || null, idToken = null, idExp = 0, busy = null;
    async function http(method, url, body, token) {
      let r;
      try { r = await F(url, { method, headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: body == null ? undefined : JSON.stringify(body) }); }
      catch (e) { throw err('offline'); }
      let j = null; try { j = await r.json(); } catch (e) { }
      return { ok: r.ok, status: r.status, json: j };
    }
    // 로그인: 처음이면 익명 계정을 만들고, 있으면 토큰만 새로 받음
    async function token() {
      if (idToken && Date.now() < idExp) return idToken;
      if (cred && cred.refresh) {
        const r = await http('POST', TOKEN, { grant_type: 'refresh_token', refresh_token: cred.refresh });
        if (r.ok && r.json && r.json.id_token) { idToken = r.json.id_token; idExp = Date.now() + (Number(r.json.expires_in) || 3600) * 1000 - 120000; cred.refresh = r.json.refresh_token || cred.refresh; store.set(cred); return idToken; }
        if (r.status !== 400 && r.status !== 401 && r.status !== 403) throw err('server', r.status); // 계정이 지워진 경우만 아래에서 새로 만듦
        cred = null;
      }
      const r = await http('POST', SIGNUP, { returnSecureToken: true });
      if (!r.ok || !r.json || !r.json.localId) throw err('server', r.status);
      cred = { uid: r.json.localId, refresh: r.json.refreshToken, code: null }; store.set(cred);
      idToken = r.json.idToken; idExp = Date.now() + (Number(r.json.expiresIn) || 3600) * 1000 - 120000;
      return idToken;
    }
    const db = async (method, path, body) => http(method, DB + path, body, await token());
    const getDoc = async path => { const r = await db('GET', path); if (r.status === 404 || r.status === 403) return null; if (!r.ok) throw err('server', r.status); return decF(r.json.fields); };
    const setDoc = async (path, data) => { const r = await db('PATCH', path, { fields: encF(data) }); if (!r.ok) throw err(r.status === 403 ? 'denied' : 'server', r.status); };
    const delDoc = async path => { const r = await db('DELETE', path); if (!r.ok && r.status !== 404) throw err(r.status === 403 ? 'denied' : 'server', r.status); };
    const list = async path => { const r = await db('GET', path + '?pageSize=100'); if (!r.ok) throw err(r.status === 403 ? 'denied' : 'server', r.status); return (r.json.documents || []).map(d => Object.assign({ id: idOf(d) }, decF(d.fields))); };

    // 내 계정과 초대 코드 (처음 한 번 만들고 기억). 한 번에 하나만 돌게 함
    function me() {
      if (cred && cred.code) return Promise.resolve({ uid: cred.uid, code: cred.code });
      if (!busy) busy = (async () => {
        await token();
        for (let i = 0; i < 8; i++) {
          let code = 'BANG-'; for (let k = 0; k < 4; k++) code += ALPHA[Math.floor(Math.random() * ALPHA.length)];
          const r = await db('POST', 'codes?documentId=' + code, { fields: encF({ uid: cred.uid }) });
          if (r.ok) { cred.code = code; store.set(cred); return { uid: cred.uid, code }; }
          if (r.status !== 409 && r.status !== 400) throw err(r.status === 403 ? 'denied' : 'server', r.status); // 409 = 이미 있는 코드 → 다른 코드로 다시
        }
        throw err('server');
      })().finally(() => { busy = null; });
      return busy;
    }
    // 내 방 모습 올리기. look = { name, seen, room } (app.js 가 방 모습만 골라 줌)
    async function push(look) {
      const m = await me();
      await setDoc('users/' + m.uid, { v: 1, name: String(look.name || '').slice(0, 12), code: m.code, seen: String(look.seen || ''), room: look.room || null });
    }
    // 받은 코드로 친구 맺기: 서로의 목록에 한 줄씩. 상대가 수락할 필요 없음
    async function join(code, now) {
      code = String(code || '').trim().toUpperCase().replace(/\s+/g, '');
      if (!CODE_RE.test(code)) throw err('badcode');
      const m = await me();
      if (code === m.code) throw err('self');
      const c = await getDoc('codes/' + code);
      if (!c || !c.uid) throw err('nocode');
      if (c.uid === m.uid) throw err('self');
      const mine = await db('GET', 'users/' + m.uid + '/friends/' + c.uid);
      if (mine.ok) throw err('already');
      const since = now || Date.now();
      try { await setDoc('users/' + c.uid + '/friends/' + m.uid, { since, code }); }  // 상대 목록에 나 (상대 코드를 알아야 규칙이 받아 줌)
      catch (e) { if (e.code !== 'denied' || !(await db('GET', 'users/' + c.uid + '/friends/' + m.uid)).ok) throw e; } // 지난번에 여기까지만 된 경우: 이미 들어가 있으면 이어서
      await setDoc('users/' + m.uid + '/friends/' + c.uid, { since, code: m.code }); // 내 목록에 상대
      const u = await getDoc('users/' + c.uid);
      return Object.assign({ id: c.uid, since }, u || {});
    }
    // 친구 목록 + 친구마다 방 모습. 읽지 못한 친구(아직 방을 올리지 않음)는 이름 없이 돌려줌
    async function friends() {
      const m = await me(), rows = await list('users/' + m.uid + '/friends');
      const out = await Promise.all(rows.map(async r => Object.assign({ id: r.id, since: Number(r.since) || 0 }, await getDoc('users/' + r.id).catch(() => null) || {})));
      return out.sort((a, b) => a.since - b.since);
    }
    async function sticker(fid, emoji, now) {
      const m = await me(), r = await db('POST', 'users/' + fid + '/inbox', { fields: encF({ from: m.uid, kind: 'sticker', emoji: String(emoji).slice(0, 16), at: now || Date.now() }) });
      if (!r.ok) throw err(r.status === 403 ? 'denied' : 'server', r.status);
    }
    async function inbox() { const m = await me(); return list('users/' + m.uid + '/inbox'); }
    async function ack(ids) { const m = await me(); await Promise.all(ids.map(id => delDoc('users/' + m.uid + '/inbox/' + id).catch(() => { }))); }
    const mine = async () => getDoc('users/' + (await me()).uid); // 서버에 있는 내 줄 (기록을 지운 뒤 이름을 되찾을 때)
    return { mine, has: () => !!(cred && cred.code), cred: () => cred ? { uid: cred.uid, code: cred.code } : null, me, push, join, friends, sticker, inbox, ack };
  }
  window.RoomNet = { create, CODE_RE };
})();
