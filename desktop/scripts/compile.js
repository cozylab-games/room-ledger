/* 배포판 코드를 V8 바이트코드(.jsc)로 바꿈 (HANDOFF 4순위 12번 코드 보호)
   바이트코드는 실행할 Electron 과 같은 버전·같은 종류의 프로세스에서 만들어야 해서, Electron 을 잠깐 켜서 만듦:
   - 메인 쪽(main.js, news.js)은 Electron 메인 프로세스에서
   - 화면 쪽(preload.js, renderer.js)은 숨긴 창의 preload 에서
   결과: desktop/jsc/*.jsc  (설치 파일에는 이것만 들어가고 원본 .js 는 안 들어감) */
const { spawnSync } = require('child_process'), path = require('path'), fs = require('fs');
const root = path.join(__dirname, '..'), out = path.join(root, 'jsc');
if (!fs.existsSync(path.join(root, 'app', 'renderer.js'))) { console.error('desktop/app/renderer.js 가 없어요. 먼저 node ../tools/build.js --release'); process.exit(1); }
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out);
const env = Object.assign({}, process.env); delete env.ELECTRON_RUN_AS_NODE;
const r = spawnSync(require('electron'), [path.join(__dirname, 'compile-app')], { stdio: 'inherit', env });
const need = ['main.jsc', 'news.jsc', 'preload.jsc', 'renderer.jsc'].filter(f => !fs.existsSync(path.join(out, f)));
if (r.status !== 0 || need.length) { console.error('바이트코드를 못 만들었어요:', need.join(', ') || ('종료 코드 ' + r.status)); process.exit(1); }
console.log('바이트코드를 만들었어요: desktop/jsc/');
