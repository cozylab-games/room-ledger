/* 도트 아이소메트릭 방 렌더러. render(opts, t초) → RGBA 버퍼(W×H)
   opts: lv −1~7(방 단계. −1 감옥·6 다이아몬드·7 우주는 그림 파일로), top/n(지출 1위 물건), plant 0~11, chars, env{tod,wx}, over{key,frame}(맨 위 효과 층),
         yard(false면 마당 없이 방만), mail 0~2(우체통 상태), postman{phase,k}
   assets 폴더 그림이 setAssets로 들어오면 그 그림을 쓰고, 없으면 아래 코드 도트를 씀 */
(function (root) {
  'use strict';
  // 방 바닥 N=32, 벽 높이 44. 왼쪽 앞에 마당(가로 18px)을 붙여 전체 154×128
  const N = 32, WH = 44, YARD = 18, W = 4 * N + 8 + YARD, OX = 2 * N + 4 + YARD, OY = WH + 3, H = 128, CH = 118;
  const K = N / 28; // 예전 28칸 방 기준으로 잡은 좌표를 늘릴 때 씀
  const LV = 6;
  let buf = null, mask = null, skyPaint = false, curT = 0, ENV = { tod: 'day', wx: 'clear' };
  /* 가구 위치 표 (바닥 칸 u·v 단위. 화면에서 u+1 = 오른쪽 아래 대각선, v+1 = 왼쪽 아래 대각선)
     desk·bed·rug·plant는 원래 자리에서 얼마나 옮길지, lamp는 책상 왼쪽 뒤 모서리에서 얼마나 떨어져 있는지.
     테스트 버전의 "가구 위치 조정"에서 옮겨 보고 나온 숫자를 여기에 적으면 실제 앱에도 반영됨 (실제 앱에는 조정 기능 없음) */
  const LAYOUT_DEFAULT = {
    desk: { u: 0, v: 0 }, lamp: { u: 2, v: 2 }, bed: { u: 0, v: 0 }, rug: { u: 0, v: 0 }, plant: { u: 0, v: 0 },
    // 창문: wall = 'right'(오른쪽 벽, 기본) / 'left'. a = 벽을 따라 옮긴 칸(+는 방 앞쪽), h = 높이(+는 위). 액자(여유로운 방부터)는 창문 반대쪽 벽에 걸림
    window: { wall: 'right', a: 0, h: 0 },
    // 보이기: 'auto' = 방 단계대로(조명·러그는 아늑한 방부터), 'on' = 어느 단계든 보임, 'off' = 숨김
    show: { desk: 'auto', lamp: 'auto', bed: 'auto', rug: 'auto', plant: 'auto' },
    // 특별 방(감옥·다이아몬드·우주) 가구: 옮긴 것만 적음. { 가구 이름: { x, y(원래 자리에서 옮긴 픽셀), show: 'on' | 'off' } }. 비어 있으면 원래 그림 그대로
    special: { jail: {}, diamond: {}, space: {} }
  };
  const WIN_RANGE = { a: [-7.5, 10.5], h: [-10, 6] }; // 창문이 벽 밖으로 나가지 않는 범위
  let LAYOUT = JSON.parse(JSON.stringify(LAYOUT_DEFAULT));
  const vis = (k, def) => LAYOUT.show[k] === 'on' ? true : LAYOUT.show[k] === 'off' ? false : def;
  /* ---- 리소스(PNG) ---- 키: { w, h, fw, frames, data(RGBA) } */
  // A: assets 폴더에서 사용자가 넣은 그림 (있으면 우선), ART: 앱에 들어 있는 특별 단계 그림 (docs/ui/rooms → src/art)
  let A = {}, ART = {};
  function setAssets(map) { A = map || {}; }
  function setArt(map) { ART = map || {}; }
  const hasArt = key => !!(A[key] || ART[key]);
  // 키 이름의 그림을 (ax, ay)에 맨 아래 가운데를 맞춰 찍음. 그림이 없으면 false
  function blit(key, frame, ax, ay, flip) {
    const a = A[key] || ART[key]; if (!a) return false;
    const fw = a.fw, f = ((frame | 0) % a.frames + a.frames) % a.frames, x0 = Math.round(ax - fw / 2), y0 = Math.round(ay - a.h);
    for (let y = 0; y < a.h; y++) for (let x = 0; x < fw; x++) {
      const sx = f * fw + (flip ? fw - 1 - x : x), i = (y * a.w + sx) * 4;
      if (a.data[i + 3] < 128) continue;
      const X = x0 + x, Y = y0 + y; if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const j = Y * W + X, o = j * 4; mask[j] = skyPaint ? 1 : 0;
      buf[o] = a.data[i]; buf[o + 1] = a.data[i + 1]; buf[o + 2] = a.data[i + 2]; buf[o + 3] = 255;
    }
    return true;
  }
  const cache = {};
  function rgb(c) { let k = cache[c]; if (!k) { const n = parseInt(c.slice(1), 16); k = cache[c] = [n >> 16, (n >> 8) & 255, n & 255]; } return k; }
  function px(x, y, c) { x = Math.floor(x); y = Math.floor(y); if (x < 0 || y < 0 || x >= W || y >= H) return; const j = y * W + x, i = j * 4, k = rgb(c); mask[j] = skyPaint ? 1 : 0; buf[i] = k[0]; buf[i + 1] = k[1]; buf[i + 2] = k[2]; buf[i + 3] = 255; }
  function rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(x + i, y + j, c); }
  function P(u, v, z) { return [OX + (u - v) * 2, OY + u + v - (z || 0)]; }
  function poly(pts, c) {
    let y0 = 1e9, y1 = -1e9;
    for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
    for (let y = Math.floor(y0); y < Math.ceil(y1); y++) {
      const yc = y + 0.5; let a = 1e9, b = -1e9;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        if ((p[1] <= yc && q[1] > yc) || (q[1] <= yc && p[1] > yc)) {
          const x = p[0] + (yc - p[1]) * (q[0] - p[0]) / (q[1] - p[1]);
          a = Math.min(a, x); b = Math.max(b, x);
        }
      }
      if (b >= a) for (let x = Math.round(a); x < Math.round(b); x++) px(x, y, c);
    }
  }
  function box(u, v, du, dv, z0, h, top, left, right) {
    poly([P(u + du, v, z0 + h), P(u + du, v + dv, z0 + h), P(u + du, v + dv, z0), P(u + du, v, z0)], right);
    poly([P(u, v + dv, z0 + h), P(u + du, v + dv, z0 + h), P(u + du, v + dv, z0), P(u, v + dv, z0)], left);
    poly([P(u, v, z0 + h), P(u + du, v, z0 + h), P(u + du, v + dv, z0 + h), P(u, v + dv, z0 + h)], top);
  }
  function flat(u, v, du, dv, c) { poly([P(u, v), P(u + du, v), P(u + du, v + dv), P(u, v + dv)], c); }
  function hsh(a, b) { let n = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; n = Math.imul(n ^ (n >> 13), 1274126177); return ((n ^ (n >> 16)) >>> 0) / 4294967296; }
  function sprite(x, y, rows, pal) { for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) { const ch = rows[j][i]; if (ch !== '.') px(x + i, y + j, pal[ch]); } }

  const PAL = [
    { // 0 적자
      wl: ['#b9b3a0', '#aca690'], wr: ['#a39d8b', '#96907d'], trimL: '#6b5a48', trimR: '#5b4c3d',
      f1: '#7d7263', f2: '#716758', f3: '#5e5548', slabL: '#4f473c', slabR: '#433c33',
      tears: { l: [{ a: 8, h: 26, r: 7, i: 1 }, { a: 21, h: 15, r: 5, i: 2 }], r: [{ a: 23, h: 27, r: 6, i: 3 }] }
    },
    { // 1 빈털터리 (시작 상태)
      wl: ['#d9d2bf', '#cdc5b0'], wr: ['#c4bca8', '#b8b09b'], trimL: '#7a644c', trimR: '#69553f',
      f1: '#9d8468', f2: '#8f775c', f3: '#7c664e', slabL: '#6a563f', slabR: '#5a4935',
      tears: { l: [{ a: 19, h: 28, r: 5, i: 4 }], r: [] }
    },
    { // 2 국가 평균 이상
      wl: ['#d8dff0', '#c9d2ea'], wr: ['#c2cbe3', '#b3bdd9'], trimL: '#8a6a4a', trimR: '#77593c',
      f1: '#b98a5e', f2: '#a97b50', f3: '#946a43', slabL: '#7d5a3a', slabR: '#6a4b2f',
      tears: { l: [], r: [] }
    },
    { // 3 직장인 평균선
      wl: ['#f0e6cf', '#e7dbbf'], wr: ['#e0d3b6', '#d6c8a8'], trimL: '#8f6c48', trimR: '#7b5b3a',
      f1: '#c08d5c', f2: '#b07e4e', f3: '#9a6c42', slabL: '#825c38', slabR: '#6f4e2e',
      tears: { l: [], r: [] }
    },
    { // 4 잘 모으는 편
      wl: ['#cfe8d8', '#bfe0cc'], wr: ['#b9d9c6', '#a9cfb9'], trimL: '#8f6c48', trimR: '#7b5b3a',
      f1: '#c4925f', f2: '#b38150', f3: '#9d6f43', slabL: '#855e3a', slabR: '#714f2f',
      tears: { l: [], r: [] }
    },
    { // 5 파이어족: 황금 방
      wl: ['#f8dc7a', '#f0cc55'], wr: ['#e8c24a', '#ddb33a'], trimL: '#a8781a', trimR: '#94680f',
      f1: '#d89c56', f2: '#c98c48', f3: '#b47a3c', slabL: '#8c5f30', slabR: '#774f26',
      tears: { l: [], r: [] }, gold: true
    }
  ];

  function wallColor(left, a, h, L, p) {
    const w = left ? p.wl : p.wr, trim = left ? p.trimL : p.trimR;
    if (h <= 3) return trim;
    if (h > WH - 1.5) return trim;
    let c = (Math.floor(a * 2 / 4) % 2) ? w[0] : w[1];
    if (L === 5 && (Math.floor(a * 2) + Math.floor(h)) % 9 === 0) c = '#fff1b8'; // 황금 벽지 반짝임
    const onWin = left === (LAYOUT.window.wall === 'left'), wa = a - LAYOUT.window.a, wh = h - LAYOUT.window.h;
    if (onWin) { // 창문: 시간과 날씨에 따라 바뀌는 하늘 (위치는 LAYOUT.window)
      if (wa >= 7.5 && wa <= 21.5 && wh >= 13.5 && wh < 15.5) return '#efe6d2';
      if (wa >= 8 && wa <= 21 && wh >= 15.5 && wh <= 36) {
        if (!inPane(wa, wh)) return L === 0 ? '#6f6557' : L === 5 ? '#c9961c' : '#f4ecd8';
        if (L === 0 && Math.abs((wa - 10) * 2 - (wh - 17)) < 1) return '#dfe6ea';
        if (L === 0 && Math.abs((wa - 16) * 2 + (wh - 32)) < 1 && wh > 26) return '#dfe6ea';
        skyPaint = true; return sky(wa, wh);
      }
    } else if (L >= 4) { // 액자 (창문 반대쪽 벽)
      if (a >= 9 && a <= 17 && h >= 20 && h <= 32) {
        if (a < 9.5 || a > 16.5 || h < 21 || h > 31) return '#d9a400';
        if (h < 23 + Math.max(0, 3 - Math.abs(a - 13) * 1.2)) return '#4fa36b';
        return '#bfe6ff';
      }
    } else if (L === 0) { // 벽 금
      if (h > 20 && Math.abs(a - (25 + Math.sin(h * 0.9) * 0.9)) < 0.3) return '#6f6a5c';
    }
    const ts = left ? p.tears.l : p.tears.r;
    for (const t of ts) {
      const da = (a - t.a) * 2, dh = h - t.h, d2 = da * da + dh * dh;
      const ang = Math.atan2(dh, da);
      const rr = t.r * (0.7 + 0.5 * hsh(Math.floor(ang * 3 + 10), t.i));
      if (d2 < rr * rr) {
        const row = Math.floor(h / 4), bx = Math.floor(a * 2 + (row % 2) * 4);
        return (Math.floor(h) % 4 === 0 || bx % 8 === 0) ? '#8d8578' : (left ? '#b5846a' : '#a17359');
      }
      if (Math.abs(da) < t.r * 0.55 && dh < 0 && dh > -t.r - 4) return '#efe8d6';
    }
    return c;
  }

  const inPane = (a, h) => a >= 9 && a <= 20 && h >= 17 && h <= 34.5 && Math.abs(a - 14.5) >= 0.5 && Math.abs(h - 25.7) >= 0.8;
  const SKY = { dawn: ['#8a9ad8', '#c4a2c6', '#f4b896'], day: ['#58aae8', '#78c0f0', '#a2d6f6'], dusk: ['#4a4896', '#ab5f8c', '#f09658'], night: ['#0e1532', '#162048', '#212d5e'] };
  const GREY = { dawn: ['#7d8494', '#939aa8', '#a8aeba'], day: ['#8794a2', '#9ca7b3', '#b1bac4'], dusk: ['#5c586f', '#736d86', '#8b839b'], night: ['#13182a', '#1a2032', '#232a3c'] };
  function sky(a, h) {
    const t = curT, tod = ENV.tod, wx = ENV.wx, X = (a - 9) * 2, col = Math.round(X), grey = wx !== 'clear';
    const y = (h - 17) / 17.5, dith = (col + Math.floor(h)) % 2;
    const band = y > 0.68 || (y > 0.62 && dith) ? 0 : y > 0.34 || (y > 0.28 && dith) ? 1 : 2;
    let c = (grey ? GREY : SKY)[tod][band];
    if (!grey) {
      if (tod === 'night') {
        const dx = (a - 17.5) * 2, dh = h - 30.5, dx2 = dx + 1.6;
        if (dx * dx + dh * dh < 7 && !(dx2 * dx2 + (dh - 0.6) * (dh - 0.6) < 6)) return '#fff2b0';
        const r = hsh(col, Math.floor(h) * 3 + 7);
        if (r < 0.06) { const tw = Math.floor(t * 2 + r * 50) % 4; return tw === 0 ? c : r < 0.02 ? '#ffffff' : '#c9d4ff'; }
      } else {
        const sa = tod === 'dawn' ? 11.5 : 17.5, sh = tod === 'day' ? 30.5 : 20.5, dx = (a - sa) * 2, dh = h - sh;
        if (dx * dx + dh * dh < 6.5) return tod === 'day' ? '#ffe066' : '#ffb347';
        if (dx * dx + dh * dh < 11 && tod === 'day' && dith) return '#fff3a8';
        const cx = (t * 1.5) % 30 - 4, ex = (X - cx) / 5, ey = (h - 27.5) / 1.5, fx = (X - cx - 1) / 3, fy = (h - 29) / 1.4;
        if (ex * ex + ey * ey < 1 || fx * fx + fy * fy < 1) return tod === 'day' ? '#ffffff' : '#f6d6d0';
      }
    } else {
      const wave = Math.sin((X + t * 2) * 0.45) * 1.2 + Math.sin((X + t * 1.3) * 0.21 + 1) * 1.5;
      const night = tod === 'night';
      if (h > 28 + wave) return (Math.floor(h) % 3 === 0 && dith) ? (night ? '#323a50' : '#e6eaee') : (night ? '#2a3144' : '#d0d6dc');
      if (h > 26.8 + wave) return night ? '#20273a' : '#aeb7c1';
    }
    if (wx === 'rain') {
      const rc = Math.round(X) + Math.floor(h / 2);
      if (hsh(rc, 11) < 0.35 && ((h + t * 26 + hsh(rc, 13) * 30) % 9) < 2.5) return tod === 'night' ? '#8fa3c8' : '#eef6ff';
    } else if (wx === 'snow') {
      const sc = Math.round(X + Math.sin(t * 1.5 + h * 0.4) * 0.8);
      if (hsh(sc, 21) < 0.45) { const hf = 34.5 - ((t * 4 + hsh(sc, 23) * 40) % 19); if (Math.abs(h - hf) < 0.6) return '#ffffff'; }
    }
    return c;
  }

  function drawShell(L, p) {
    if (A['room_' + L]) { // 방 그림이 있으면 그걸 깔고, 창문 유리 자리(투명)에만 하늘을 그림
      blit('room_' + L, 0, W / 2, H);
      for (let x = OX; x < OX + 2 * N; x++) {
        const a = (x + 0.5 - OX) / 2, fy = OY + a - 0.5;
        for (let y = Math.ceil(fy) - 1; ; y--) {
          const h = fy - y; if (h > WH) break;
          if (!inPane(a, h) || buf[(y * W + x) * 4 + 3]) continue;
          skyPaint = true; px(x, y, sky(a, h)); skyPaint = false;
        }
      }
      return;
    }
    for (let y = OY; y < OY + 2 * N; y++) for (let x = OX - 2 * N; x < OX + 2 * N; x++) {
      const dx = (x + 0.5 - OX) / 2, dy = y + 0.5 - OY, u = (dy + dx) / 2, v = (dy - dx) / 2;
      if (u < 0 || v < 0 || u >= N || v >= N) continue;
      let c = ((Math.floor(u / 7) + Math.floor(v / 7)) % 2) ? p.f1 : p.f2;
      if (L === 0 && hsh(Math.floor(u / 1.5), Math.floor(v / 1.5)) < 0.07) c = p.f3;
      px(x, y, c);
    }
    poly([P(0, N, 0), P(N, N, 0), P(N, N, -3), P(0, N, -3)], p.slabL);
    poly([P(N, 0, 0), P(N, N, 0), P(N, N, -3), P(N, 0, -3)], p.slabR);
    for (let x = OX - 2 * N; x < OX + 2 * N; x++) {
      const left = x < OX, a = left ? (OX - x - 0.5) / 2 : (x + 0.5 - OX) / 2, fy = OY + a - 0.5;
      for (let y = Math.ceil(fy) - 1; ; y--) { const h = fy - y; if (h > WH) break; skyPaint = false; const c = wallColor(left, a, h, L, p); px(x, y, c); skyPaint = false; }
    }
    if (L === 0) { // 거미줄
      const top = OY - WH + 1, c = '#eeeee6';
      for (let i = 0; i < 12; i++) { px(OX, top + i, c); if (i % 2 === 0) { px(OX - 1 - i, top + i / 2 + 1, c); px(OX + i, top + i / 2 + 1, c); } }
      for (const r of [4, 8]) for (let k = 0; k <= r; k += 2) { px(OX - 1 - k, top + r + 1 - k / 2 + (k ? 1 : 0), c); px(OX + k, top + r + 1 - k / 2 + (k ? 1 : 0), c); }
      // 바닥 금
      let cx = P(9, 22), x = cx[0], y = cx[1];
      for (let i = 0; i < 16; i++) { px(x, y, '#4a4238'); x += 1; y += (i % 3 === 0) ? -1 : (i % 2); }
    }
  }

  function coinStack(u, v, n, z) {
    const b = P(u, v, z || 0);
    for (let i = 0; i < n; i++) { const y = b[1] - i * 2; rect(b[0] - 3, y, 6, 1, '#b97a00'); rect(b[0] - 3, y - 1, 6, 1, '#f2b90f'); }
    const ty = b[1] - (n - 1) * 2 - 2; rect(b[0] - 2, ty, 4, 1, '#ffe680'); px(b[0] - 1, ty + 1, '#fff6c2');
  }
  function bills(u, v) { box(u, v, 4, 3, 0, 2, '#7ad08f', '#3f9a61', '#2f7d4d'); const m = P(u + 2, v + 1.5, 2); rect(m[0] - 1, m[1] - 1, 2, 2, '#f4fff4'); }

  const DOG = ['..........dd..', '.........bbbb.', '.........bkbbn', '.........bbbb.', '..bbbbbbbbbb..', '..bbbbbbbbbb..', '..bbbbbbbbbb..', '..bb.....bb...', '..bb.....bb...'];
  const PIG = ['.pp..p.', 'ppppppo', 'ppkpppo', '.p...p.'];

  /* 지출 1위 항목의 물건 */
  const SPOTS = [[12, 25], [6, 23], [17, 28.5], [22.5, 26.5], [3, 28], [27, 23.5], [9.5, 29.5]];
  function prop(type, i, u, v) {
    const q = P(u, v), x = q[0], y = q[1], k = i % 3;
    if (type === 'trash') { const tq = ['etc', 'food', 'etc'][k]; return prop(tq, k === 1 ? 0 : 0, u, v); }
    if (type === 'food') {
      if (k === 0) { box(u, v, 3, 3, 0, 1, '#f4f4ee', '#d6d6cc', '#c2c2b8'); box(u + .3, v + .3, 2.6, 2.6, 1, 1, '#ffffff', '#dcdcd2', '#c8c8be'); const m = P(u + 1.5, v + 1.5, 2); rect(m[0] - 1, m[1], 2, 1, '#e2483d'); }
      else if (k === 1) { box(u, v, 2, 2, 0, 3, '#f0584c', '#c23a30', '#9f2c24'); const m = P(u + 1, v + 2, 1); rect(m[0] - 1, m[1] - 1, 2, 1, '#ffd84a'); }
      else { box(u, v, 2, 2, 0, 2, '#f6ecd0', '#d8443a', '#b8362e'); px(x, y - 3, '#8a8a80'); px(x + 1, y - 4, '#8a8a80'); }
    } else if (type === 'shop') {
      if (k !== 1) { box(u, v, 4, 3, 0, 3, '#4a3a28', '#b08a55', '#96733f'); const a = P(u, v + 3, 3), b = P(u + 4, v, 3); rect(a[0] - 3, a[1] - 1, 3, 1, '#c9a26b'); rect(b[0], b[1] - 1, 3, 1, '#c9a26b'); const m = P(u + 2, v + 3, 1); rect(m[0], m[1] - 1, 1, 2, '#e6d2a8'); }
      else { box(u, v, 2, 1, 0, 4, '#f6a9bd', '#e07a96', '#c9617e'); const m = P(u + 1, v + .5, 4); px(m[0] - 1, m[1] - 1, '#7a5a3a'); px(m[0], m[1] - 2, '#7a5a3a'); px(m[0] + 1, m[1] - 1, '#7a5a3a'); }
    } else if (type === 'med') {
      if (k !== 1) { box(u, v, 3, 2, 0, 1, '#ffffff', '#dcdcdc', '#c8c8c8'); const m = P(u + 1.5, v + 1, 1); rect(m[0] - 1, m[1], 3, 1, '#2fae6a'); rect(m[0], m[1] - 1, 1, 3, '#2fae6a'); }
      else { box(u, v, 1.5, 1.5, 0, 3, '#ffffff', '#f08a3c', '#d6722a'); }
    } else if (type === 'pet') {
      if (k === 0) { rect(x - 1, y - 3, 3, 3, '#e2483d'); px(x - 1, y - 3, '#f6a09a'); }
      else if (k === 1) { rect(x - 2, y - 1, 5, 1, '#f4f0e4'); px(x - 3, y - 2, '#f4f0e4'); px(x - 3, y, '#f4f0e4'); px(x + 3, y - 2, '#f4f0e4'); px(x + 3, y, '#f4f0e4'); }
      else { [[0, 0], [2, 1], [-2, 1], [1, -1], [-1, 2], [3, 0]].forEach(d => px(x + d[0], y + d[1], '#8a5a2c')); }
    } else if (type === 'move') {
      if (k !== 1) { box(u, v, 4, 2, 0, 2, '#f7d24a', '#d9a400', '#b98500'); box(u + 1, v + .2, 2, 1.6, 2, 1, '#bfe6ff', '#8fc0de', '#77a8c6'); const a = P(u + .5, v + 2), b = P(u + 3.5, v + 2); rect(a[0], a[1], 2, 1, '#22303a'); rect(b[0], b[1], 2, 1, '#22303a'); }
      else { box(u, v, 3, 2, 0, 1, '#4a86d9', '#3668b0', '#2b5594'); }
    } else if (type === 'hobby') {
      if (k !== 1) { box(u, v, 3, 2, 0, 1, '#d9534a', '#b03c34', '#8f2f29'); box(u, v, 3, 2, 1, 1, '#4a86d9', '#3668b0', '#2b5594'); box(u + .2, v, 2.6, 2, 2, 1, '#f2c230', '#d9a400', '#b98500'); }
      else { box(u, v, 3, 2, 0, 1, '#3a4250', '#2a313c', '#20262f'); const m = P(u + 1.5, v + 1, 1); px(m[0] - 2, m[1], '#e2483d'); px(m[0] + 2, m[1], '#4fb866'); }
    } else if (type === 'cafe') {
      if (k !== 1) { box(u, v, 1.5, 1.5, 0, 4, '#ffffff', '#e8dcc8', '#d2c4ac'); const m = P(u + .75, v + 1.5, 2); rect(m[0] - 2, m[1] - 1, 4, 1, '#8a5a2c'); const s = P(u + .75, v + .75, 4); rect(s[0], s[1] - 3, 1, 3, '#e2483d'); }
      else { box(u, v, 1, 1, 0, 5, '#5fbf7a', '#3a8554', '#2d6b43'); const s = P(u + .5, v + .5, 5); rect(s[0] - 1, s[1] - 2, 2, 2, '#3a8554'); }
    } else {
      if (k !== 1) { rect(x - 1, y - 2, 3, 2, '#f1ece0'); px(x, y - 3, '#f1ece0'); px(x + 1, y - 1, '#c9c2b0'); px(x - 1, y - 2, '#c9c2b0'); }
      else { box(u, v, 1.5, 3, 0, .5, '#ffffff', '#dcdcdc', '#c8c8c8'); }
    }
  }

  /* ---- 화분 ---- g: 0 씨앗, 1 새싹, 2 떡잎, 3~5 줄기와 잎, 6~8 나무, 9 꽃봉오리, 10 꽃, 11 금빛 열매 */
  const PLANT_MAX = 11;
  function drawPlant(q, g, t, glow) {
    const x = q[0], y = q[1], L1 = '#4fb866', L2 = '#6fd07f', L3 = '#3f9a55';
    rect(x - 2, y - 1, 4, 1, '#5a3a22');                     // 흙
    if (g === 0) { px(x, y - 2, '#c9a26b'); px(x - 1, y - 2, '#9a7a4a'); return; }
    if (g === 1) { px(x, y - 2, L3); px(x, y - 3, L3); px(x - 1, y - 4, L2); px(x + 1, y - 4, L2); return; }
    if (g === 2) { rect(x, y - 5, 1, 4, L3); rect(x - 3, y - 6, 3, 2, L1); rect(x + 1, y - 7, 3, 2, L2); return; }
    const tree = g >= 6, hh = Math.round(3 + g * 1.5);
    rect(x - (tree ? 1 : 0), y - hh, tree ? 2 : 1, hh - 1, tree ? '#7a5a3a' : L3);
    // 줄기를 따라 양쪽으로 번갈아 붙는 잎
    for (let i = 0; i < Math.min(g, 7); i++) {
      const ly = y - 4 - i * Math.max(1.4, (hh - 5) / 7), side = i % 2 ? 1 : -1, w = 2 + (i % 3 === 0 ? 1 : 0);
      rect(side > 0 ? x + 1 : x - w, Math.round(ly), w, 2, i % 2 ? L1 : L2);
    }
    // 6단계부터 위쪽에 둥근 잎 덩어리, 단계마다 커짐
    if (tree) {
      const r = 2.5 + (g - 5) * 0.9, cy = y - hh - r * 0.6;
      for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r * 1.3); dx <= Math.ceil(r * 1.3); dx++) {
        if ((dx / 1.3) * (dx / 1.3) + dy * dy > r * r) continue;
        px(x + dx, cy + dy, (dx + dy) % 3 === 0 ? L2 : dy > r * 0.3 ? L3 : L1);
      }
      const spots = [[-3, -1], [3, -2], [0, -4], [-5, 1], [5, 1], [-2, 2], [2, 3], [-6, -2], [6, -3]];
      if (g >= 9) spots.slice(0, g === 9 ? 3 : 7).forEach((d, i) => {
        const sx = x + Math.round(d[0] * r / 6), sy = Math.round(cy + d[1] * r / 6);
        if (g === 9) { px(sx, sy, '#f6a0b8'); }                                   // 꽃봉오리
        else if (g === 10) { px(sx, sy, '#ffffff'); px(sx - 1, sy, '#f27a9a'); px(sx + 1, sy, '#f27a9a'); px(sx, sy - 1, '#f27a9a'); px(sx, sy + 1, '#f27a9a'); px(sx, sy, '#ffe066'); }
        else { rect(sx, sy, 2, 2, '#f2c230'); px(sx, sy, '#fff1b8'); }          // 금빛 열매
      });
      if (g === 11) [[-8, -3], [8, -1], [0, -9]].forEach((d, i) => { if ((Math.floor(t * 4) + i) % 3) px(x + d[0], cy + d[1], '#fff6c2'); });
    }
    // 방금 자랐을 때 잠깐 반짝임
    if (glow != null && glow < 4) {
      const n = 6, rad = 6 + glow * 3;
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + glow * 2, sx = x + Math.cos(a) * rad, sy = y - hh * 0.7 + Math.sin(a) * rad * 0.7;
        if (Math.floor(t * 8 + i) % 2) { px(sx, sy, '#fff6c2'); px(sx + 1, sy, '#ffe066'); px(sx, sy - 1, '#ffe066'); } }
    }
  }

  /* ---- 마당 · 우체통 · 집배원 ---- */
  const MB = [5, N + 5];               // 우체통 자리 (바닥 좌표)
  const PATH_V = N + 7, PATH_U0 = -8, PATH_U1 = 2.5; // 집배원이 걷는 디딤돌 길
  function drawYard() {
    const q = P(5.5, N + 4.5);
    if (blit('yard', 0, q[0], q[1] + 6)) return;
    for (let y = OY + N; y < H; y++) for (let x = 0; x < OX; x++) {
      const dx = (x + 0.5 - OX) / 2, dy = y + 0.5 - OY, u = (dy + dx) / 2, v = (dy - dx) / 2;
      if (u < -1 || u > 11 || v < N + 0.6 || v > N + 9.5) continue;
      const edge = u < 0 || u > 10 || v > N + 8.6;
      let c = edge ? '#4f8a3a' : ((Math.floor(u / 2) + Math.floor(v / 2)) % 2 ? '#7cc05a' : '#6db24e');
      if (!edge && hsh(Math.floor(u * 2), Math.floor(v * 2)) < 0.04) c = hsh(Math.floor(u), 9) < 0.5 ? '#fff6c2' : '#f2a0b4';
      px(x, y, c);
    }
    for (let u = -0.5; u <= 9; u += 2.6) { const s = P(u, PATH_V); rect(s[0] - 2, s[1] - 1, 4, 2, '#a9a49a'); rect(s[0] - 1, s[1] - 1, 2, 1, '#c9c4ba'); }
  }
  function drawMailbox(state, t) {
    const q = P(MB[0], MB[1]), x = q[0], y = q[1], f = Math.floor(t * 3) % 2;
    if (state === 2) [[-7, 1], [5, 2], [-3, 3]].forEach((d, i) => { rect(x + d[0], y + d[1] - 1, 4, 3, '#ffffff'); px(x + d[0] + 1, y + d[1], '#c8463f'); px(x + d[0] + 3, y + d[1] + 1, '#9aa3ab'); });
    const key = 'mailbox_' + state;
    if (!blit(key, f, x, y + 1)) {
      // 쿼터뷰: 편지 넣는 문이 왼쪽 앞(디딤돌 쪽)을 보고, 깃발은 오른쪽 옆면
      const u0 = MB[0] - 1.2, v0 = MB[1] - 1.6, du = 2.4, dv = 3.2, z0 = 9, hb = 5;
      box(MB[0] - 0.4, MB[1] - 0.4, 0.8, 0.8, 0, z0, '#94693e', '#7a5530', '#5f4124');           // 기둥
      box(u0 - 0.2, v0 - 0.2, du + 0.4, dv + 0.4, z0 - 1, 1, '#94693e', '#7a5530', '#5f4124');   // 받침
      box(u0, v0, du, dv, z0, hb, '#e8665a', '#d9483b', '#b83a30');                              // 몸통
      box(u0 + 0.3, v0, du - 0.6, dv, z0 + hb, 1, '#f08070', '#e05548', '#c4443a');              // 둥근 지붕
      // 앞면(왼쪽 아래를 보는 면) 문 테두리와 손잡이
      const fv = v0 + dv, L = (uu, zz) => P(uu, fv, zz);
      for (let zz = z0 + 0.8; zz <= z0 + hb - 0.6; zz += 0.5) for (let uu = u0 + 0.45; uu <= u0 + du - 0.45; uu += 0.25) { const d1 = L(uu, zz); px(d1[0], d1[1], '#a8362c'); } // 문
      { const k = L(u0 + du / 2, z0 + hb / 2); px(k[0], k[1], '#f2c230'); }
      // 새 편지: 지붕 아래 틈으로 편지가 삐져나와 깜빡임
      if (state >= 1 && (f || state === 2)) { const e1 = L(u0 + du / 2, z0 + hb + 1); rect(e1[0] - 2, e1[1] - 2, 4, 3, '#ffffff'); px(e1[0], e1[1] - 1, '#c8463f'); }
      // 깃발: 오른쪽 옆면(u = u0 + du)에 붙음. 내려가면 눕고, 올라가면 섬
      const R2 = (vv, zz) => P(u0 + du + 0.15, vv, zz);
      const pole = (zTop, vv) => { for (let zz = z0 + 1; zz <= zTop; zz += 0.5) { const p1 = R2(vv, zz); px(p1[0], p1[1], '#4a3220'); } };
      if (state === 0) { pole(z0 + 3, v0 + 0.6); for (let i = 0; i < 4; i++) { const p1 = R2(v0 + 0.9 + i * 0.45, z0 + 3); rect(p1[0], p1[1] - 1, 1, 2, '#f2c230'); } }
      else { pole(z0 + hb + 5, v0 + 0.6); for (let i = 0; i < 4; i++) { const p1 = R2(v0 + 0.9 + i * 0.45, z0 + hb + 5); rect(p1[0], p1[1] - 1, 1, 3, i === 3 ? '#c99a10' : '#f2c230'); } }
    }
    if (state === 2) { // 느낌표 말풍선 9×13, 위아래로 1px 통통
      const bx = x - 4, by = y - 34 - f;
      if (!blit('mailbox_alert', f, x, by + 13)) {
        rect(bx + 1, by, 7, 10, '#ffffff'); rect(bx, by + 1, 9, 8, '#ffffff');
        rect(bx + 1, by - 1, 7, 1, '#22303a'); rect(bx + 1, by + 10, 7, 1, '#22303a'); rect(bx - 1, by + 1, 1, 8, '#22303a'); rect(bx + 9, by + 1, 1, 8, '#22303a');
        px(bx, by, '#22303a'); px(bx + 8, by, '#22303a'); px(bx, by + 9, '#22303a'); px(bx + 8, by + 9, '#22303a');
        rect(bx + 3, by + 11, 3, 1, '#ffffff'); px(bx + 4, by + 12, '#ffffff'); px(bx + 2, by + 11, '#22303a'); px(bx + 6, by + 11, '#22303a'); px(bx + 3, by + 12, '#22303a'); px(bx + 5, by + 12, '#22303a'); px(bx + 4, by + 13, '#22303a');
        rect(bx + 4, by + 2, 1, 4, '#d9302a'); px(bx + 4, by + 7, '#d9302a');
      }
    }
  }
  const POSTMAN = ['..nnnn..', '.nnnnnnv', '.nyyyyn.', '.skssks.', '.ssssss.', '..cccc..', '.cccccg.', 'scccccgs', '..ccccg.', '..mmmmg.', '..m..m..', '..m..m..', '..b..b..'];
  function drawPostman(pm, t) {
    const out = pm.phase === 'out', u = pm.phase === 'in' ? PATH_U0 + (PATH_U1 - PATH_U0) * pm.k : out ? PATH_U1 + (PATH_U0 - PATH_U1) * pm.k : PATH_U1;
    const q = P(u, PATH_V), f = Math.floor(t * 6) % 2, walking = pm.phase === 'in' || out;
    const key = { in: 'postman_walk_in', deliver: 'postman_deliver', wave: 'postman_wave', out: A.postman_walk_out ? 'postman_walk_out' : 'postman_walk_in' }[pm.phase];
    if (blit(key, Math.floor(t * 8), q[0], q[1] + 1, out && !A.postman_walk_out)) return;
    const rows = POSTMAN.slice(); let y = q[1] - 12;
    if (walking && f) { rows[10] = '...mm...'; rows[11] = '...mm...'; rows[12] = '...bb...'; y -= 1; }
    if (pm.phase === 'wave') rows[7] = 'scccccg.';
    const pal = { n: '#2b4a7a', v: '#1d3558', y: '#f2c230', s: '#f6cfa6', k: '#2b2118', c: '#8fb8e8', g: '#8a5a2c', m: '#2b3a55', b: '#3a2a2a' };
    const x = q[0] - 4;
    if (out) { for (let j = 0; j < rows.length; j++) for (let i = 0; i < 8; i++) { const ch = rows[j][7 - i]; if (ch !== '.') px(x + i, y + j, pal[ch]); } }
    else sprite(x, y, rows, pal);
    if (pm.phase === 'deliver') { rect(x + 8, y + 7, 2, 1, pal.c); rect(x + 10, y + 6 - f, 3, 2, '#ffffff'); }
    if (pm.phase === 'wave') { px(x + 8, y + 6, pal.c); px(x + 9, y + 5 - f, pal.s); px(x + 9, y + 4 - f, pal.s); }
    rect(q[0] - 3, q[1], 6, 1, '#4f8a3a');
  }

  /* 사람 캐릭터: act = walk | idle | sit | nap | wave | jump */
  const BODY = ['..hhhh..', '.hhhhhh.', '.hssssh.', '.skssks.', '.ssssss.', '..cccc..', '.cccccc.', 'sccccccs', '..cccc..', '..pppp..', '..p..p..', '..p..p..', '..b..b..'];
  const MOTION = { walk: 'walk', idle: 'idle', wave: 'idle', jump: 'happy', sit: 'sit', nap: 'sleep' };
  function person(c, t, p) {
    const q = P(c.u, c.v), f = Math.floor(t * 6 + (c.seed || 0)) % 2;
    const back = c.act === 'walk' && (c.tu + c.tv) < (c.u + c.v);
    const who = c.me ? 'owner' : 'guest', mo = MOTION[c.act] || 'idle';
    if (blit('char_' + who + '_' + mo + '_' + (back ? 'back' : 'front'), Math.floor(t * 7 + (c.seed || 0)), q[0], q[1] + 1, c.act === 'walk' && c.tu < c.u)
      || (back && blit('char_' + who + '_' + mo + '_front', Math.floor(t * 7), q[0], q[1] + 1, false))) return;
    let x = q[0] - 4, y = q[1] - 12; const rows = BODY.slice();
    const pal = { h: c.hair, s: '#f6cfa6', k: '#2b2118', c: c.shirt, p: c.pants, b: '#3a2a2a' };
    rect(q[0] - 3, q[1], 6, 1, p.f3);
    const sitting = c.act === 'sit' || c.act === 'nap';
    if (sitting) { rows.length = 9; rows.push('.pppppp.', '.b....b.'); y += 2; }
    else if (c.act === 'walk' && f) { rows[10] = '...pp...'; rows[11] = '...pp...'; rows[12] = '...bb...'; y -= 1; }
    else if (c.act === 'jump' && f) y -= 3;
    if (c.act === 'nap' || (c.act === 'idle' && Math.floor(t * 2 + (c.seed || 0)) % 7 === 0)) rows[3] = '.ssssss.';
    if (c.act === 'wave') rows[7] = 'scccccc.';
    sprite(x, y, rows, pal);
    if (c.act === 'wave') { px(x + 7, y + 6, pal.c); px(x + 8, y + 5 - f, pal.s); px(x + 8, y + 4 - f, pal.s); }
    if (c.act === 'nap') { const zx = x + 8, zy = y - 4 - f; rect(zx, zy, 3, 1, '#22303a'); px(zx + 1, zy + 1, '#22303a'); rect(zx, zy + 2, 3, 1, '#22303a'); }
    if (c.act === 'jump' && f) { px(x + 9, y + 1, '#f2b90f'); px(x + 9, y, '#f2b90f'); px(x + 10, y, '#f2b90f'); px(x + 8, y + 2, '#f2b90f'); }
    if (c.me) { rect(x + 2, y - 5, 4, 1, '#f2b90f'); rect(x + 3, y - 4, 2, 1, '#f2b90f'); }
  }

  /* 특별 단계 방 (−1 감옥 · 6 다이아몬드 · 7 우주): 방 그림 한 장 위에 강아지·캐릭터·지출 물건, 그 위에 앞층(쇠창살)이나 움직임 층.
     그림이 아직 없으면(불러오기 전) 가장 가까운 평소 단계(0 · 5)로 그림 */
  const SPECIAL = {
    '-1': { room: 'room_jail', front: 'room_jail_front', dog: 'obj_dog_jail', at: [13, 17, 1], base: 0, dim: true },
    6: { room: 'room_6', fx: 'fx_room_6', ms: 110, dog: 'obj_dog_diamond', at: [19, 25, -1], base: 5, dim: true },
    7: { room: 'room_7', fx: 'fx_room_7', ms: 120, dog: 'obj_dog_space', at: [17, 24, -1], base: 5, dim: false }
  };
  const layer = (key, frame) => { const a = A[key] || ART[key]; return a ? blit(key, frame, a.fw / 2, a.h) : false; };
  /* 특별 방 조각 (src/art, 원본은 docs/dots/6_특별방_조각). [가구 이름, 그림 이름, x, y] = 방 그림(154×128) 안 왼쪽 위 자리, 겹치는 순서대로.
     shell = 벽·바닥 한 장, back = 캐릭터 뒤에 그리는 가구, front = 캐릭터 앞에 그리는 것(쇠창살).
     원래 자리 그대로 겹치면 room_jail · room_6 · room_7 한 장짜리 그림과 한 점도 다르지 않음 (docs/dots/special_split.py 가 확인)
     가구를 옮긴 값은 LAYOUT.special 에 (테스트 버전의 "가구 위치 조정"에서 옮겨 보고 LAYOUT_DEFAULT 에 적음) */
  const PARTS = {
    '-1': { key: 'jail', shell: 'room_jail_shell',
      back: [['floor_crack', 'jail_floor_crack', 82, 89], ['drain', 'jail_drain', 59, 86], ['window', 'jail_window', 122, 27], ['tally', 'jail_tally', 48, 27], ['leak_right', 'jail_leak_right', 106, 16], ['leak_left', 'jail_leak_left', 31, 27], ['puddle_1', 'jail_puddle_1', 105, 62], ['puddle_2', 'jail_puddle_2', 31, 75], ['cobweb_corner', 'jail_cobweb_corner', 74, 4], ['cobweb_left', 'jail_cobweb_left', 23, 32], ['bulb', 'jail_bulb', 104, 13], ['bed', 'jail_bed', 76, 46], ['toilet', 'jail_toilet', 36, 59], ['tray', 'jail_tray', 84, 83], ['ball', 'jail_ball', 61, 73]],
      front: [['bars', 'room_jail_bars', 0, 0], ['lock', 'jail_lock', 49, 79]] },
    '6': { key: 'diamond', shell: 'room_diamond_shell',
      back: [['window', 'diamond_window', 120, 28], ['chandelier', 'diamond_chandelier', 81, 19], ['bed', 'diamond_bed', 56, 42], ['pedestal', 'diamond_pedestal', 98, 70], ['rainbow', 'diamond_rainbow', 86, 48], ['big_diamond', 'diamond_big_diamond', 92, 52], ['crystal_1', 'diamond_crystal_1', 134, 64], ['crystal_2', 'diamond_crystal_2', 140, 70], ['crystal_3', 'diamond_crystal_3', 132, 68], ['crystal_4', 'diamond_crystal_4', 31, 66], ['crystal_5', 'diamond_crystal_5', 28, 71], ['crystal_6', 'diamond_crystal_6', 39, 68], ['gem_1', 'diamond_gem_1', 123, 75], ['gem_2', 'diamond_gem_1', 121, 78], ['gem_3', 'diamond_gem_1', 117, 76], ['gem_4', 'diamond_gem_1', 49, 78], ['gem_5', 'diamond_gem_1', 51, 81], ['gem_6', 'diamond_gem_1', 91, 95], ['gem_7', 'diamond_gem_1', 89, 98], ['gem_8', 'diamond_gem_1', 57, 86], ['rug', 'diamond_rug', 52, 81]],
      front: [] },
    '7': { key: 'space', shell: 'room_space_shell',
      back: [['planet', 'space_planet', 115, 33], ['moon', 'space_moon', 67, 19], ['portal', 'space_portal', 38, 39], ['bed', 'space_bed', 58, 44], ['asteroid_1', 'space_asteroid_1', 122, 56], ['asteroid_2', 'space_asteroid_2', 62, 60], ['asteroid_3', 'space_asteroid_3', 98, 78], ['telescope', 'space_telescope', 88, 80]],
      front: [] },
  };
  const put = (key, x, y) => { const a = ART[key]; return a ? blit(key, 0, x + a.fw / 2, y + a.h) : false; };
  // 조각으로 그릴 수 있는지: 조각 그림이 다 들어 있고, 사용자가 assets 에 한 장짜리 방 그림을 넣지 않았을 때
  const partsOf = (lv, sp) => { const pt = PARTS[lv]; return pt && !A[sp.room] && ART[pt.shell] && pt.back.concat(pt.front).every(q => ART[q[1]]) ? pt : null; };
  function drawParts(pt, list) {
    const mv = LAYOUT.special[pt.key] || {};
    for (const [name, key, x, y] of list) { const m = mv[name]; if (m && m.show === 'off') continue; put(key, x + (m ? m.x : 0), y + (m ? m.y : 0)); }
  }
  function darken() {
    if (ENV.tod !== 'night' && ENV.tod !== 'dusk') return;
    const m = ENV.tod === 'night' ? [0.72, 0.76, 0.95] : [0.97, 0.9, 0.85];
    for (let j = 0; j < W * H; j++) if (!mask[j] && buf[j * 4 + 3]) { const i = j * 4; buf[i] *= m[0]; buf[i + 1] *= m[1]; buf[i + 2] *= m[2]; }
  }
  function renderSpecial(o, t, sp) {
    const p = PAL[sp.base];
    if (o.yard !== false) drawYard();
    const pt = partsOf(o.lv | 0, sp);
    if (pt) { put(pt.shell, 0, 0); drawParts(pt, pt.back); } else layer(sp.room, 0);
    const q = P(sp.at[0], sp.at[1]);
    const ents = [{ d: sp.at[0] + sp.at[1], draw: () => blit(sp.dog, Math.floor(t * 6), q[0], q[1] + sp.at[2]) }];
    (o.chars || []).forEach(c => ents.push({ d: c.u + c.v, draw: () => person(c, t, p) }));
    ents.sort((a, b) => a.d - b.d).forEach(e => e.draw());
    drawSpend(o);
    if (o.yard !== false) { drawMailbox(Math.max(0, Math.min(2, o.mail | 0)), t); if (o.postman) drawPostman(o.postman, t); }
    if (sp.dim) darken();
    if (pt) drawParts(pt, pt.front); else if (sp.front) layer(sp.front, 0);
    if (sp.fx) layer(sp.fx, Math.floor(t * 1000 / sp.ms));
    if (o.over) layer(o.over.key, o.over.frame);
    return buf;
  }
  // 지출 1위 항목 물건
  function drawSpend(o) {
    if (!o.top || !(o.n > 0)) return;
    const lvN = Math.min(3, o.n), pq = P(SPOTS[0][0], SPOTS[0][1]);
    if (blit('spend_' + o.top + '_' + (lvN - 1), 0, pq[0], pq[1] + 1)) return;
    const cnt = Math.min(SPOTS.length, o.n * 2 + (o.n >= 3 ? 1 : 0));
    SPOTS.slice(0, cnt).map((s2, i) => [s2, i]).sort((a, b) => (a[0][0] + a[0][1]) - (b[0][0] + b[0][1])).forEach(e => prop(o.top, e[1], e[0][0], e[0][1]));
  }

  function render(o, t) {
    if (typeof o === 'number') o = { lv: o };
    t = t || 0;
    curT = t; ENV = Object.assign({ tod: 'day', wx: 'clear' }, o.env || {});
    if (!buf) { buf = new Uint8ClampedArray(W * H * 4); mask = new Uint8Array(W * H); }
    buf.fill(0); mask.fill(0);
    const sp = SPECIAL[o.lv | 0];
    if (sp && hasArt(sp.room)) return renderSpecial(o, t, sp);
    const L = sp ? sp.base : Math.max(0, Math.min(LV - 1, o.lv | 0)), p = PAL[L], gold = L === 5;
    const G = o.plant == null ? 1 : Math.max(0, Math.min(PLANT_MAX, o.plant | 0));
    drawShell(L, p);
    if (o.yard !== false) drawYard();
    // 보상 가구 (UI_SPEC 13-2): o.furn = [{ key, x, y, kind }] — x, y 는 그림 아래 가운데가 닿는 점(1배). 벽 가구는 벽 바로 다음
    const FU = (o.furn || []).filter(f => hasArt(f.key));
    FU.filter(f => f.kind === 'wall').forEach(f => blit(f.key, 0, f.x, f.y));

    // 러그 (3단계부터)
    if (vis('rug', L >= 3)) {
      const rug = [['#6b6458', '#857d6e'], ['#6b6458', '#857d6e'], ['#3f7f8c', '#5fa7b3'], ['#3f7f8c', '#5fa7b3'], ['#3d8a5c', '#62b37f'], ['#d9a400', '#b8323a']][L];
      const ru = LAYOUT.rug.u, rv = LAYOUT.rug.v;
      flat(14 + ru, 11 + rv, 12, 12, rug[0]); flat(15 + ru, 12 + rv, 10, 10, rug[1]); if (gold) flat(17.5 + ru, 14.5 + rv, 5, 5, '#d24b52');
    }

    // 책상: 1단계까지는 박스 책상, 2단계부터 나무 책상, 5단계는 황금
    const du = LAYOUT.desk.u, dv = LAYOUT.desk.v, deskOn = vis('desk', true);
    if (!deskOn) { /* 숨김 */ } else if (L >= 2) {
      box(15 + du, 1 + dv, 10, 5, 0, 9, gold ? '#f2c230' : '#b07a48', gold ? '#c99a10' : '#8a5c34', gold ? '#a87c08' : '#744b29');
      const d = P(25 + du, 3.5 + dv, 5); rect(d[0] - 1, d[1], 1, 1, gold ? '#fff1b8' : '#e8c070');
      if (L >= 4) { const s2 = P(20.5 + du, 3.5 + dv, 9); sprite(s2[0] - 4, s2[1] - 5, PIG, { p: '#f29bb2', o: '#d9708c', k: '#3a2a2a' }); }
      if (gold) { coinStack(17 + du, 3 + dv, 4, 9); coinStack(23.5 + du, 3.5 + dv, 2, 9); }
    } else {
      box(17 + du, 2 + dv, 6, 5, 0, 5, '#c9a26b', '#b08a55', '#96733f');
      const a1 = P(20 + du, 2 + dv, 5), b1 = P(20 + du, 7 + dv, 5); for (let i = 0; i <= 5; i++) px(a1[0] + (b1[0] - a1[0]) * i / 5, a1[1] + (b1[1] - a1[1]) * i / 5, '#e6d2a8');
    }

    // 침대: 1단계까지는 바닥 이불, 2단계부터 침대
    const bu = LAYOUT.bed.u, bv = LAYOUT.bed.v;
    if (!vis('bed', true)) { /* 숨김 */ } else if (L >= 2) {
      const blan = [null, null, ['#5b82c4', '#4467a3', '#38568a'], ['#d9825a', '#b8663f', '#9c5433'], ['#58b08a', '#3f8f6c', '#33775a'], ['#f2c230', '#d4a412', '#b88a08']][L];
      box(1 + bu, 2 + bv, 9, 16, 0, 4, gold ? '#e0b020' : '#9a6b40', gold ? '#b88a10' : '#7d5530', gold ? '#9c740a' : '#684527');
      box(1 + bu, 2 + bv, 9, 16, 4, 2, '#f1ece0', '#d8d1c0', '#c4bca9');
      box(2 + bu, 3 + bv, 7, 4, 6, 1, '#ffffff', '#dcdcdc', '#c8c8c8');
      box(1 + bu, 8 + bv, 9, 10, 4, 3, blan[0], blan[1], blan[2]);
    } else {
      box(1 + bu, 3 + bv, 9, 15, 0, 2, '#b8b3a3', '#98937f', '#858070');
      box(1 + bu, 10 + bv, 9, 8, 2, 1, L === 1 ? '#8a917c' : '#7c8270', L === 1 ? '#6f7663' : '#666c5b', L === 1 ? '#5f6655' : '#585e4f');
      if (L === 1) { const q = P(5 + bu, 13 + bv, 3); rect(q[0] - 1, q[1] - 1, 3, 3, '#b9b08f'); }
    }

    // 탁상 조명 (3단계부터): 책상 위. 위치는 LAYOUT.lamp (책상 왼쪽 뒤 모서리 기준). 밤에는 켜져서 어두워지지 않음
    if (vis('lamp', L >= 3)) {
      // 책상 위에 놓임: 나무 책상(2단계부터)은 높이 9, 박스 책상은 높이 5 (모서리도 2·1칸 다름). 책상을 숨기면 바닥에
      const wood = L >= 2, TOP = !deskOn ? 0 : wood ? 9 : 5;
      const lit = ENV.tod === 'night' || ENV.tod === 'dusk', LU = (wood ? 15 : 17) + du + LAYOUT.lamp.u, LV2 = (wood ? 1 : 2) + dv + LAYOUT.lamp.v, q = P(LU, LV2, TOP);
      rect(q[0] - 1, q[1] - 1, 3, 1, gold ? '#a87c08' : '#3a3530'); rect(q[0], q[1] - 5, 1, 5, gold ? '#c99a10' : '#5a524a');
      skyPaint = lit; box(LU - 1, LV2 - 1, 2, 2, TOP + 5, 4, lit ? '#fff4c8' : '#efe3c8', lit ? '#ffe28a' : '#d8c7a3', lit ? '#f6cf6a' : '#c4b28c'); skyPaint = false;
      if (lit) { const g = P(LU, LV2, TOP + 4); for (let dy = 0; dy < 3; dy++) for (let dx = -2 - dy; dx <= 2 + dy; dx++) if ((dx + dy) % 2 === 0) { skyPaint = true; px(g[0] + dx, g[1] + dy, '#ffe9a8'); skyPaint = false; } }
    }

    // 책상 위 보상 가구: 책상(과 탁상 조명) 바로 다음
    FU.filter(f => f.kind === 'desk').forEach(f => blit(f.key, 0, f.x, f.y));

    // 화분 (노후 목표 진행에 따라 12단계로 자람: 0 씨앗 ~ 11 금빛 열매)
    const pu = LAYOUT.plant.u, pv = LAYOUT.plant.v;
    if (vis('plant', true)) box(29 + pu, 1 + pv, 2, 2, 0, 3, gold ? '#e0b020' : '#c7714a', gold ? '#b88a10' : '#a55a38', gold ? '#9c740a' : '#8c4a2d');
    if (vis('plant', true)) drawPlant(P(30 + pu, 2 + pv, 3), G, t, o.plantGlow);

    // 금고 (5단계)
    if (gold) {
      box(19 * K, 20 * K, 5, 4, 0, 6, '#6a7480', '#4f5862', '#3d454e');
      const k = P(19 * K + 2.5, 20 * K + 4, 3); rect(k[0] - 1, k[1] - 2, 3, 3, '#f2c230'); px(k[0], k[1] - 1, '#3d454e');
      coinStack(19 * K + 1.5, 20 * K + 1.5, 3, 6);
    }

    // 밥그릇 + 강아지 + 사람 캐릭터 (뒤에 있는 것부터 그림)
    box(24, 14, 2, 2, 0, 1, L >= 2 ? '#8a5a2c' : '#3d4654', gold ? '#f2c230' : '#c9d2dc', gold ? '#c99a10' : '#aab4c0');
    const ents = [{ d: 33, draw: () => {
      const happy = L >= 2, q = P(17, 16), x = q[0] - 7, y = q[1] - 9 + (happy && Math.floor(t * 2) % 4 === 0 ? -1 : 0);
      const body = L === 0 ? '#c9a070' : '#e8b06a', dk = L === 0 ? '#a77f52' : '#c98f4e';
      if (!blit(gold ? 'obj_dog_gold' : 'obj_dog', Math.floor(t * 6), q[0], q[1] + 1)) {
        sprite(x, y, DOG, { b: body, d: dk, k: '#2b2118', n: '#2b2118' });
        if (gold) { for (let i = 3; i <= 9; i++) for (let j = 4; j <= 6; j++) px(x + i, y + j, (i + j) % 3 ? '#f2c230' : '#c99a10'); px(x + 10, y + 4, '#f2c230'); }
        if (happy) { const f = Math.floor(t * 6) % 2; px(x + 1, y + 4, dk); px(x, y + 3 - f, dk); px(x, y + 2 - f, dk); px(x + 12, y + 3, '#f27a8a'); }
        else { px(x + 1, y + 4, dk); px(x + 1, y + 5, dk); px(x, y + 6, dk); px(x + 10, y, body); px(x + 11, y, body); px(x + 12, y + 1, dk); }
      }
    } }];
    (o.chars || []).forEach(c => ents.push({ d: c.u + c.v, draw: () => person(c, t, p) }));
    // 바닥 보상 가구: 기준점이 뒤(위)쪽인 것부터, 강아지·사람과 앞뒤를 맞춰 그림
    FU.filter(f => f.kind === 'floor').forEach(f => ents.push({ d: f.y - OY, draw: () => blit(f.key, 0, f.x, f.y) }));
    ents.sort((a, b) => a.d - b.d).forEach(e => e.draw());

    // 지출 1위 항목 물건 (+ 적자면 쓰레기 더미)
    if (L === 0) [[7.5, 26.5], [21, 28]].forEach((s2, i) => prop('trash', i, s2[0], s2[1]));
    drawSpend(o);

    // 돈: 4단계부터 쌓이기 시작, 5단계는 돈다발과 금괴까지
    const stacks = [[], [], [], [],
      [[5, 24, 4], [8, 26, 2], [12, 25, 3], [25, 24, 5], [22, 26, 2]],
      [[4, 21, 6], [7, 23, 4], [5, 26, 8], [9, 26, 3], [12, 24, 5], [14, 26.5, 7], [17, 25, 4], [26, 17, 5], [27, 26, 6], [23, 27, 3], [26.5, 12, 3]]][L];
    if (L === 4) bills(3, 21 * K);
    if (gold) { bills(10 * K, 21 * K); bills(1.5, 24 * K); [[24, 27.5], [25.5, 29.5]].forEach(g => { box(g[0], g[1], 2.5, 1.2, 0, 1.5, '#ffe066', '#e0b020', '#c99a10'); }); }
    stacks.map(s2 => [s2[0] * K, s2[1] * K, s2[2]]).sort((a, b) => (a[0] + a[1]) - (b[0] + b[1])).forEach(s2 => coinStack(s2[0], s2[1], s2[2]));

    // 마당 우체통과 집배원
    if (o.yard !== false) {
      drawMailbox(Math.max(0, Math.min(2, o.mail | 0)), t);
      if (o.postman) drawPostman(o.postman, t);
    }

    // 반짝이
    if (L >= 4) {
      const sp = gold ? [[30, 70], [52, 92], [78, 96], [112, 84], [100, 56], [18, 78], [60, 30], [95, 40]] : [[34, 80], [110, 82]];
      sp.map(s2 => [OX + (s2[0] - 64) * K, OY + (s2[1] - 48) * K]).forEach((s2, i) => { const f = Math.floor(t * 4 + i * 1.7) % 4; if (f === 0) return; px(s2[0], s2[1], '#ffffff'); if (f === 2) { px(s2[0] - 1, s2[1], '#fff6c2'); px(s2[0] + 1, s2[1], '#fff6c2'); px(s2[0], s2[1] - 1, '#fff6c2'); px(s2[0], s2[1] + 1, '#fff6c2'); } });
    }
    // 파리 (적자일 때만)
    const flies = L === 0 ? 3 : 0;
    for (let i = 0; i < flies; i++) {
      const cx = OX + ([70, 40, 96][i] - 64) * K, cy = OY + ([58, 74, 70][i] - 48) * K;
      const x = cx + Math.cos(t * (1.7 + i * 0.6) + i * 2) * (10 + i * 3) + Math.sin(t * 5.3 + i) * 2;
      const y = cy + Math.sin(t * (2.3 + i * 0.4) + i) * (6 + i * 2);
      if (!blit('obj_fly', Math.floor(t * 8 + i), x, y + 4)) {
        px(x, y, '#1f1b16'); px(x + 1, y, '#1f1b16');
        if (Math.floor(t * 8 + i) % 2) { px(x, y - 1, '#dfe6ea'); px(x + 1, y - 1, '#dfe6ea'); } else { px(x - 1, y - 1, '#dfe6ea'); px(x + 2, y - 1, '#dfe6ea'); }
      }
    }
    // 밤에는 창문 하늘과 켜진 조명만 남기고 방을 어둡게
    darken();
    // 한 번만 재생하는 효과 층 (감옥 탈출 축하 등): 방·캐릭터 위에 그림. over = { key, frame }
    if (o.over) layer(o.over.key, o.over.frame);
    return buf;
  }

  const mbq = P(MB[0], MB[1]);
  // 가구 위치 바꾸기 (테스트 버전의 위치 조정에서만 씀). 빈 값이면 표의 기본값으로
  function setLayout(o) {
    LAYOUT = JSON.parse(JSON.stringify(LAYOUT_DEFAULT));
    if (!o || typeof o !== 'object') return;
    for (const k of ['desk', 'lamp', 'bed', 'rug', 'plant']) if (o[k]) { const u = +o[k].u, v = +o[k].v; if (isFinite(u)) LAYOUT[k].u = u; if (isFinite(v)) LAYOUT[k].v = v; }
    if (o.window) {
      const w = LAYOUT.window, cl = (x, r) => Math.max(r[0], Math.min(r[1], x));
      if (o.window.wall === 'left' || o.window.wall === 'right') w.wall = o.window.wall;
      if (isFinite(+o.window.a)) w.a = cl(+o.window.a, WIN_RANGE.a); if (isFinite(+o.window.h)) w.h = cl(+o.window.h, WIN_RANGE.h);
    }
    if (o.show) for (const k in LAYOUT.show) if (['auto', 'on', 'off'].includes(o.show[k])) LAYOUT.show[k] = o.show[k];
    // 특별 방 가구: 아는 방·아는 가구 이름만, 옮긴 게 없는 항목은 적지 않음
    if (o.special) for (const lv in PARTS) {
      const pt = PARTS[lv], src = o.special[pt.key], names = pt.back.concat(pt.front).map(q => q[0]);
      if (src && typeof src === 'object') for (const n of names) {
        const m = src[n]; if (!m) continue;
        const x = Math.round(+m.x) || 0, y = Math.round(+m.y) || 0, show = m.show === 'off' ? 'off' : 'on';
        if (x || y || show === 'off') LAYOUT.special[pt.key][n] = { x: Math.max(-154, Math.min(154, x)), y: Math.max(-128, Math.min(128, y)), show };
      }
    }
  }
  const getLayout = () => JSON.parse(JSON.stringify(LAYOUT));
  root.PixelRoom = {
    setLayout, getLayout, LAYOUT_DEFAULT, WIN_RANGE,
    W, H, N, OX, OY, LV, CH,
    CX: OX - 2 * N, CW: 4 * N,             // 마당 없이 방만 자를 때 (월별 방)
    MAILBOX: { x: mbq[0] - 8, y: mbq[1] - 36, w: 18, h: 38 }, // 우체통 누르는 영역
    PLANT_MAX, render, setAssets, setArt, hasArt, SPECIAL, PARTS
  };
})(typeof window !== 'undefined' ? window : globalThis);
