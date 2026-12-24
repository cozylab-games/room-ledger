/* Noto Sans KR 글꼴 받기 (HANDOFF 1순위 3번). 공식 배포처(Google Fonts 저장소)의 파일을 그대로 씀 — 고치지 않음
   라이선스: SIL Open Font License 1.1 → 글꼴과 함께 OFL.txt 를 넣음. 글꼴만 따로 팔지 않음
   결과: desktop/fonts/NotoSansKR.ttf (굵기 100~900 이 한 파일에 든 가변 글꼴), desktop/fonts/OFL.txt
   인터넷이 없으면 건너뜀 (앱은 맑은 고딕으로 보임). 다시 받으려면 npm run font */
const fs = require('fs'), path = require('path'), https = require('https');
const dir = path.join(__dirname, '..', 'fonts');
const SRC = 'https://raw.githubusercontent.com/google/fonts/main/ofl/notosanskr/';
const FILES = [['NotoSansKR%5Bwght%5D.ttf', 'NotoSansKR.ttf'], ['OFL.txt', 'OFL.txt']];
function get(url, to, n = 0) {
  return new Promise((res, rej) => https.get(url, { headers: { 'User-Agent': 'room-ledger' } }, r => {
    if ([301, 302, 307, 308].includes(r.statusCode) && r.headers.location && n < 5) { r.resume(); return get(r.headers.location, to, n + 1).then(res, rej); }
    if (r.statusCode !== 200) { r.resume(); return rej(new Error(url + ' → ' + r.statusCode)); }
    const tmp = to + '.part', f = fs.createWriteStream(tmp); r.pipe(f); f.on('finish', () => f.close(() => { fs.renameSync(tmp, to); res(); })); f.on('error', rej);
  }).on('error', rej));
}
(async () => {
  fs.mkdirSync(dir, { recursive: true });
  if (fs.existsSync(path.join(dir, 'NotoSansKR.ttf')) && fs.existsSync(path.join(dir, 'OFL.txt')) && !process.argv.includes('--force')) { console.log('글꼴이 이미 있어요: desktop/fonts'); return; }
  try {
    for (const [from, to] of FILES) await get(SRC + from, path.join(dir, to));
    const mb = (fs.statSync(path.join(dir, 'NotoSansKR.ttf')).size / 1048576).toFixed(1);
    console.log('Noto Sans KR 을 받았어요 (' + mb + 'MB) → desktop/fonts (라이선스 OFL.txt 함께)');
  } catch (e) { console.warn('글꼴을 받지 못했어요 (' + e.message + '). 나중에 npm run font 로 다시 받아 주세요. 그동안은 맑은 고딕으로 보여요'); }
})();
