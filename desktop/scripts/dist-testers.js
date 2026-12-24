/* 테스터마다 설치 파일 따로 만들기 (2026-12-23 사용자 결정: 테스터별 표시)
   쓰는 법: desktop/testers.txt 에 한 줄에 한 명씩 "T01 수민" 처럼 적고 →  desktop 폴더에서  npm run dist:testers
   - 설치 파일마다 판 번호 뒤에 테스터 표시가 몰래 들어감 (0.4.0-T01). 설정 맨 아래 앱 정보와 사용 기록 시트의 "버전" 칸에 그대로 보임
   - 파일 이름에는 표시만 넣음 (RoomLedger-Setup-0.4.0-T01.exe). 누가 어떤 번호인지는 release/테스터목록.txt 에만 적고, 앱 안에는 이름을 넣지 않음
   - 사용 기한은 desktop/release.json 의 expires */
const { spawnSync } = require('child_process'), path = require('path'), fs = require('fs');
const root = path.join(__dirname, '..'), list = path.join(root, 'testers.txt');
if (!fs.existsSync(list)) { console.error('desktop/testers.txt 가 없어요. 한 줄에 한 명씩 "T01 수민" 처럼 적어 주세요.'); process.exit(1); }
const testers = fs.readFileSync(list, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => { const [code, ...name] = l.split(/\s+/); return { code: code.toUpperCase(), name: name.join(' ') }; });
const bad = testers.filter(t => !/^[A-Z0-9]{1,6}$/.test(t.code));
if (bad.length) { console.error('표시는 영어 대문자·숫자 6자까지예요 (예: T01): ' + bad.map(t => t.code).join(', ')); process.exit(1); }
const dup = testers.map(t => t.code).filter((c, i, a) => a.indexOf(c) !== i);
if (dup.length) { console.error('같은 표시가 두 번 있어요: ' + dup.join(', ')); process.exit(1); }
if (!testers.length) { console.error('desktop/testers.txt 에 테스터가 없어요'); process.exit(1); }
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')), rel = JSON.parse(fs.readFileSync(path.join(root, 'release.json'), 'utf8'));
const node = process.execPath, run = (args, cwd) => { const r = spawnSync(node, args, { stdio: 'inherit', cwd: cwd || root }); if (r.status !== 0) process.exit(r.status || 1); };
(async () => {
  const builder = require('electron-builder');
  for (const t of testers) {
    console.log('\n=== ' + t.code + (t.name ? ' (' + t.name + ')' : '') + ' ===');
    run([path.join(root, '..', 'tools', 'build.js'), '--release', '--tester', t.code]);
    run([path.join(__dirname, 'compile.js')]);
    const config = Object.assign({}, pkg.build, { nsis: Object.assign({}, pkg.build.nsis, { artifactName: 'RoomLedger-Setup-${version}-' + t.code + '.${ext}' }) });
    await builder.build({ targets: builder.Platform.WINDOWS.createTarget('nsis', builder.Arch.x64), config, projectDir: root });
  }
  const out = path.join(root, pkg.build.directories.output || 'release'); fs.mkdirSync(out, { recursive: true });
  const lines = ['방구석 가계부 테스터 목록 (' + new Date().toLocaleDateString('ko-KR') + ' 만듦 · 판 ' + pkg.version + ' · 사용 기한 ' + (rel.expires || '없음') + ')', '이 파일은 나눠 주지 마세요. 앱 안에는 이름이 들어가지 않고 표시(T01 등)만 들어가요.', ''];
  testers.forEach(t => lines.push(t.code + '\t' + (t.name || '') + '\tRoomLedger-Setup-' + pkg.version + '-' + t.code + '.exe'));
  fs.writeFileSync(path.join(out, '테스터목록.txt'), '\ufeff' + lines.join('\r\n'));
  console.log('\n설치 파일 ' + testers.length + '개를 만들었어요: ' + out);
})().catch(e => { console.error(e); process.exit(1); });
