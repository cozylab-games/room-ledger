// src/ 의 파일들을 합쳐 실행할 수 있는 화면 파일을 만듭니다.
//   node tools/build.js            → dist/index.html(웹), dist/index-test.html(테스트), desktop/app/(데스크톱 개발 실행용)
//   node tools/build.js --release  → desktop/app/ 를 배포판으로 (테스트·예시 기능을 빼고, 화면 코드는 renderer.js 하나로 → 설치 파일 만들 때 바이트코드로 바뀜)
//   node tools/build.js --release --tester T01  → 위와 같고 테스터 표시 T01 을 넣음 (판 번호 0.4.0-T01). desktop/scripts/dist-testers.js 가 씀
//   node tools/build.js --web      → site/ 를 휴대폰 웹 링크용으로 (테스트·예시 기능을 빼고, 친구 서버 켬, 홈 화면에 추가할 때 쓸 아이콘 · 이름표). GitHub Pages 가 이 폴더를 올림
//   배포판의 사용 기한은 desktop/release.json 의 "expires" (비우면 기한 없음)
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), src = path.join(root, 'src'), desk = path.join(root, 'desktop');
const RELEASE = process.argv.includes('--release'), WEB = process.argv.includes('--web');
const argOf = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const TESTER = argOf('--tester');
if (TESTER != null && !/^[A-Z0-9]{1,6}$/.test(TESTER)) throw new Error('--tester 는 영어 대문자·숫자 6자까지예요 (예: T01): ' + TESTER);
const relCfgFile = path.join(__dirname, '..', 'desktop', 'release.json');
const relCfg = fs.existsSync(relCfgFile) ? JSON.parse(fs.readFileSync(relCfgFile, 'utf8')) : {};
if (relCfg.expires && !/^\d{4}-\d{2}-\d{2}$/.test(relCfg.expires)) throw new Error('desktop/release.json 의 expires 는 2027-01-31 처럼 적어요');
const SCRIPTS = ['room.js', 'ui-icons.js', 'engine.js', 'net.js', 'app.js'];
const read = f => fs.readFileSync(path.join(src, f), 'utf8');
const pkg = fs.existsSync(path.join(desk, 'package.json')) ? JSON.parse(fs.readFileSync(path.join(desk, 'package.json'), 'utf8')) : { version: '0.0.0' };

// 특별 단계 방 그림 (src/art/*.png) → data URI 로 넣음. 화면 파일 하나로도 그림이 보이게
const artDir = path.join(src, 'art');
const art = {};
if (fs.existsSync(artDir)) for (const f of fs.readdirSync(artDir).filter(f => /\.png$/i.test(f)).sort()) art[f.replace(/\.png$/i, '')] = 'data:image/png;base64,' + fs.readFileSync(path.join(artDir, f)).toString('base64');
const artJs = 'window.ROOM_ART = ' + JSON.stringify(art) + ';';

// 배포판에서는 테스트 전용 구간(/*@test*/ ~ /*@end*/)을 통째로 뺌
function stripTest(code, name) {
  const out = code.replace(/[ \t]*\/\*@test\*\/[\s\S]*?\/\*@end\*\/[ \t]*\n?/g, '');
  if (/\/\*@(test|end)\*\//.test(out)) throw new Error(name + ': @test / @end 짝이 안 맞아요');
  return out;
}
const scriptsOf = release => SCRIPTS.map(f => release ? stripTest(read(f), f) : read(f));

const guard = `<div id="err" hidden style="background:#c8463f;color:#fff;padding:8px 12px;font-size:13px;white-space:pre-wrap"></div>
<script>
window.addEventListener('error',function(e){var b=document.getElementById('err');if(!b)return;b.hidden=false;b.textContent+='오류: '+(e.message||'알 수 없음')+' ('+(e.lineno||0)+'행)\\n';});
window.addEventListener('unhandledrejection',function(e){var b=document.getElementById('err');if(!b)return;b.hidden=false;b.textContent+='오류: '+((e.reason&&e.reason.message)||e.reason)+'\\n';});
</script>
`;
const page = read('index.html');
for (const f of ['art.js', ...SCRIPTS]) if (!page.includes(`<script src="${f}"></script>`)) throw new Error(`<script src="${f}"></script> 가 index.html 에 없어요`);

/* 화면 파일 만들기
   flags: 앱 코드보다 먼저 정할 값(window.ROOM_*), inline: 스크립트를 파일 안에 넣을지 (false면 renderer.js 로 따로), desktop: 글꼴을 앱 안 파일로 */
function make({ flags = {}, title = '방구석 가계부', inline = true, desktop = false, release = false }) {
  let html = page.replace('<title>방구석 가계부</title>', '<title>' + title + '</title>');
  const flagJs = Object.keys(flags).map(k => 'window.' + k + ' = ' + JSON.stringify(flags[k]) + ';').join(' ');
  if (desktop) {
    // 데스크톱은 인터넷 없이도 같은 글꼴: desktop/fonts 의 Noto Sans KR (SIL OFL 1.1). 파일이 없으면 맑은 고딕
    html = html.replace(/@import url\("https:\/\/fonts\.googleapis\.com[^"]*"\);\n?/, '@font-face{font-family:"Noto Sans KR";src:url("fonts/NotoSansKR.ttf") format("truetype");font-weight:100 900;font-display:block}\n');
    html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="default-src \'self\' app:; img-src \'self\' app: data: blob:; style-src \'self\' \'unsafe-inline\'; script-src \'self\' \'unsafe-inline\'; font-src \'self\' app:; connect-src \'self\' app: https://script.google.com https://script.googleusercontent.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com">');
  }
  const code = scriptsOf(release);
  if (inline) {
    html = html.replace('<body>\n', '<body>\n' + guard + (flagJs ? '<script>' + flagJs + '</script>\n' : ''));
    html = html.replace('<script src="art.js"></script>', () => '<script>\n' + artJs + '\n</script>');
    SCRIPTS.forEach((f, i) => { html = html.replace(`<script src="${f}"></script>`, () => '<script>\n' + code[i] + '\n</script>'); });
    return { html };
  }
  // 배포판: 화면 파일에는 스크립트를 두지 않음. desktop/src/preload.js 가 renderer(.jsc)를 불러 실행
  html = html.replace('<body>\n', '<body>\n' + guard);
  for (const f of ['art.js', ...SCRIPTS]) html = html.replace(`<script src="${f}"></script>\n`, '').replace(`<script src="${f}"></script>`, '');
  const bundle = '/* 방구석 가계부 ' + pkg.version + ' · © 2026 임수. 무단 복제·수정·재배포 금지 */\n' + flagJs + '\n' + artJs + '\n' + code.map((c, i) => '/* ' + SCRIPTS[i] + ' */\n' + c).join('\n;\n');
  return { html, bundle };
}

// assets/ 안의 PNG 목록을 manifest.json으로 만듦 (앱은 이 목록에 있는 그림만 불러옴)
const assets = path.join(root, 'assets');
function assetList() {
  if (!fs.existsSync(assets)) return null;
  const list = [];
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
    const f = path.join(d, e.name);
    if (e.isDirectory()) walk(f);
    else if (/\.png$/i.test(e.name)) {
      const rel = path.relative(assets, f).split(path.sep).join('/');
      if (!/^[a-z0-9_\/]+\.png$/.test(rel)) console.warn('  이름 규칙(영어 소문자·숫자·밑줄)에 안 맞아요:', rel);
      list.push(rel);
    }
  });
  walk(assets); list.sort();
  fs.writeFileSync(path.join(assets, 'manifest.json'), JSON.stringify(list, null, 1));
  return list;
}
const copyAssets = to => { if (!fs.existsSync(assets)) return; fs.rmSync(to, { recursive: true, force: true }); fs.cpSync(assets, to, { recursive: true }); };
// 배포판: assets/ 그림을 파일로 두지 않고 코드 안에 넣음 (2026-12-23 사용자 결정). 이름 → data URI
const packAssets = lst => { const o = {}; (lst || []).forEach(rel => { o[rel.split('/').pop().replace(/\.png$/i, '')] = 'data:image/png;base64,' + fs.readFileSync(path.join(assets, rel)).toString('base64'); }); return o; };

// 데스크톱 화면 폴더 (desktop/app): 화면 파일 + 그림 + 글꼴
function writeDesktop(files, release) {
  const out = path.join(desk, 'app');
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  for (const name in files) fs.writeFileSync(path.join(out, name), files[name]);
  if (!release) copyAssets(path.join(out, 'assets')); // 배포판은 그림이 코드 안에 있어서 assets 폴더를 두지 않음
  const fonts = path.join(desk, 'fonts');
  if (fs.existsSync(path.join(fonts, 'NotoSansKR.ttf'))) fs.cpSync(fonts, path.join(out, 'fonts'), { recursive: true });
  else console.warn('  글꼴 파일이 없어요 (desktop/fonts/NotoSansKR.ttf). desktop 폴더에서 npm run font 로 받아 주세요. 없으면 맑은 고딕으로 보여요');
  return out;
}

const list = assetList();
const VER = { ROOM_VERSION: pkg.version };
const BAD = ['function testSheet', 'function renderLayoutBar', 'function specialTest', 'function addFakeFriend', 'const DEMO_FRIENDS', 'const DEMO_LETTERS', 'room-ledger-test:clock'];
if (WEB) {
  // 휴대폰 웹 링크: 화면 파일 하나 + web/ 의 아이콘 · 이름표. 그림은 코드 안에, 친구 서버 켬. 판 번호 뒤에 -W 를 붙여 사용 기록에서 데스크톱과 구분
  const flags = Object.assign({ ROOM_RELEASE: true, ROOM_NET: true }, VER, { ROOM_BUILD: TESTER || 'W', ROOM_ASSETS: packAssets(list) });
  if (relCfg.expires) flags.ROOM_EXPIRES = relCfg.expires;
  const r = make({ flags, release: true });
  for (const bad of BAD) if (r.html.includes(bad)) throw new Error('웹판에 테스트 기능이 남았어요: ' + bad);
  const head = ['<meta name="robots" content="noindex, nofollow">', '<meta name="theme-color" content="#F3EDE0">', '<meta name="mobile-web-app-capable" content="yes">', '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-title" content="방구석 가계부">', '<link rel="manifest" href="manifest.webmanifest">', '<link rel="icon" type="image/png" href="icon-192.png">', '<link rel="apple-touch-icon" href="icon-180.png">'].join('\n');
  const html = r.html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<!-- 방구석 가계부 ' + pkg.version + ' · © 2026 임수 (코지랩 게임즈). 무단 복제·수정·재배포 금지 -->\n' + head);
  const out = path.join(root, 'site');
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  fs.cpSync(path.join(root, 'web'), out, { recursive: true });
  fs.writeFileSync(path.join(out, 'index.html'), html); fs.writeFileSync(path.join(out, '.nojekyll'), '');
  console.log('site/ 웹판을 만들었어요 (' + html.length.toLocaleString() + '자 · 판 번호 ' + pkg.version + '-' + flags.ROOM_BUILD + ' · 사용 기한 ' + (relCfg.expires || '없음') + ')');
} else if (RELEASE) {
  const flags = Object.assign({ ROOM_RELEASE: true, ROOM_DESKTOP: true }, VER, { ROOM_ASSETS: packAssets(list) });
  if (relCfg.expires) flags.ROOM_EXPIRES = relCfg.expires;
  if (TESTER) flags.ROOM_BUILD = TESTER;
  const r = make({ flags, inline: false, desktop: true, release: true });
  for (const bad of BAD) if (r.bundle.includes(bad)) throw new Error('배포판에 테스트 기능이 남았어요: ' + bad);
  writeDesktop({ 'index.html': r.html, 'renderer.js': r.bundle }, true);
  console.log('desktop/app 배포판을 만들었어요 (화면 코드 ' + r.bundle.length.toLocaleString() + '자 → 설치 파일을 만들 때 바이트코드로 바뀜)');
  console.log('  판 번호 ' + pkg.version + (TESTER ? '-' + TESTER : '') + ' · 사용 기한 ' + (relCfg.expires || '없음') + ' · 코드 안에 넣은 그림 ' + Object.keys(flags.ROOM_ASSETS).length + '개 (+ 앱 그림 ' + Object.keys(art).length + '개)');
} else {
  const web = make({});
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(root, 'dist', 'index.html'), web.html);
  console.log('dist/index.html 만들었어요 (' + web.html.length.toLocaleString() + '자)');
  // 테스트용: 같은 코드에 테스트 모드만 켬 (예시 데이터·테스트 패널·시간 넘기기, 저장 공간 따로)
  const test = make({ flags: { ROOM_TEST: true }, title: '방구석 가계부 (테스트)' });
  fs.writeFileSync(path.join(root, 'dist', 'index-test.html'), test.html);
  console.log('dist/index-test.html 만들었어요 (테스트용)');
  if (list) { copyAssets(path.join(root, 'dist', 'assets')); console.log('그림 ' + list.length + '개를 manifest.json에 적고 dist/assets 로 복사했어요'); }
  // 데스크톱 개발 실행용 (npm start = 테스트 모드, npm run start:real = 실제 기록)
  if (fs.existsSync(desk)) {
    writeDesktop({ 'index.html': make({ flags: Object.assign({ ROOM_DESKTOP: true }, VER), desktop: true }).html,
      'index-test.html': make({ flags: Object.assign({ ROOM_DESKTOP: true, ROOM_TEST: true }, VER), title: '방구석 가계부 (테스트)', desktop: true }).html });
    console.log('desktop/app 개발 실행용을 만들었어요');
  }
}
