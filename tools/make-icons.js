// 데스크톱 앱 아이콘 만들기: node tools/make-icons.js → desktop/build/icon.png(256, 설치 파일·작업 표시줄), tray.png(32, 트레이)
// 방 그림(아늑한 방)을 그대로 씀. 최종 아이콘 그림이 생기면 이 두 파일만 바꾸면 됨
const fs = require('fs'), path = require('path'), zlib = require('zlib'), vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = {}; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'src', 'room.js'), 'utf8'), ctx);
const R = ctx.PixelRoom;

function png(w, h, rgba) {
  const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
// 원본 버퍼(W×H)의 (sx,sy,sw,sh)를 정수 배율 k로 키워 size×size 가운데에
function crop(buf, sx, sy, sw, sh, k, size) {
  const out = new Uint8Array(size * size * 4), ox = Math.floor((size - sw * k) / 2), oy = Math.floor((size - sh * k) / 2);
  for (let y = 0; y < sh * k; y++) for (let x = 0; x < sw * k; x++) {
    const X = ox + x, Y = oy + y; if (X < 0 || Y < 0 || X >= size || Y >= size) continue;
    const i = ((sy + Math.floor(y / k)) * R.W + sx + Math.floor(x / k)) * 4, o = (Y * size + X) * 4;
    out.set(buf.slice(i, i + 4), o);
  }
  return out;
}
const out = path.join(root, 'desktop', 'build'); fs.mkdirSync(out, { recursive: true });
const room = Uint8Array.from(R.render({ lv: 3, plant: 6, yard: false, env: { tod: 'day', wx: 'clear' } }, 0));
// 방만 (마당 없이): x 18~154, y 0~120 → 136×120 를 1배로 256 칸 가운데... 정수 배율 1 이면 작아서 화면 그림 영역만 잘라 2배로
fs.writeFileSync(path.join(out, 'icon.png'), png(256, 256, crop(room, 20, 2, 128, 116, 2, 256)));
// 트레이: 아이콘(256)을 32로 줄임 (8×8 칸 평균, 투명한 곳은 빼고)
const icon = crop(room, 20, 2, 128, 116, 2, 256), tray = new Uint8Array(32 * 32 * 4);
for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
  let r = 0, g = 0, b = 0, a = 0;
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const o = ((y * 8 + j) * 256 + x * 8 + i) * 4, w = icon[o + 3] / 255; r += icon[o] * w; g += icon[o + 1] * w; b += icon[o + 2] * w; a += w; }
  const o = (y * 32 + x) * 4; if (a) { tray[o] = r / a; tray[o + 1] = g / a; tray[o + 2] = b / a; } tray[o + 3] = Math.round(a / 64 * 255);
}
fs.writeFileSync(path.join(out, 'tray.png'), png(32, 32, tray));
console.log('desktop/build/icon.png, tray.png 를 만들었어요');
