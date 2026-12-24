/* 방구석 가계부 데스크톱 껍데기 (Electron 메인) — UI_PLAN.md 4번, UI_SPEC.md 8번
   - 투명한 창 하나를 화면 작업 영역(작업 표시줄 제외) 전체에 깔고, 화면 안에서 방·메뉴 위치를 움직임
   - 방이 아닌 투명한 곳은 클릭이 바탕화면으로 통과 (화면 쪽이 마우스 위치를 보고 알려 줌)
   - 트레이 메뉴, 바로 기록하기 단축키, 항상 위에 표시, Windows 시작 시 실행, 경제 뉴스 RSS */
const { app, BrowserWindow, screen, Tray, Menu, globalShortcut, ipcMain, protocol, net, nativeImage, shell, powerMonitor } = require('electron');
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const news = require('./news');

const ROOT = path.join(__dirname, '..');          // desktop/ (설치하면 app.asar 안)
const APP_DIR = path.join(ROOT, 'app');           // 화면 파일 (tools/build.js 가 만듦)
const RELEASE = app.isPackaged;                   // 설치 파일로 깐 앱 = 배포판
const TEST = !RELEASE && process.argv.includes('--test'); // npm start = 테스트 모드 (저장 공간 따로)

/* ⚠ 기록이 새 버전에서도 남게 하는 값들 — 처음 정한 뒤 절대 바꾸지 않음 (HANDOFF 1순위 2번)
   바꾸면 새 앱으로 인식해 빈 기록으로 시작함 */
const APP_ID = 'app.roomledger.desktop';          // package.json build.appId 와 같아야 함
const DATA_DIR = 'RoomLedger';                    // 기록 위치: %APPDATA%\RoomLedger (테스트 모드는 RoomLedger-Test)
const ORIGIN = 'app://bundle';                    // 화면 주소. 주소가 바뀌면 저장 공간(localStorage)이 바뀜
app.setPath('userData', path.join(app.getPath('appData'), DATA_DIR + (TEST ? '-Test' : '')));
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

// 데스크톱 설정 (창 밖의 것만. 방 위치는 화면 쪽 localStorage 에)
const PREF_FILE = () => path.join(app.getPath('userData'), 'desktop.json');
const prefs = Object.assign({ alwaysOnTop: true, shortcut: 'CommandOrControl+Shift+L' }, (() => { try { return JSON.parse(fs.readFileSync(PREF_FILE(), 'utf8')); } catch (e) { return {}; } })());
const savePrefs = () => { try { fs.writeFileSync(PREF_FILE(), JSON.stringify(prefs, null, 1)); } catch (e) { } };

let win = null, tray = null;

if (!app.requestSingleInstanceLock()) app.quit();
else app.on('second-instance', () => send('open'));

function send(cmd) { if (!win) return; win.showInactive(); win.webContents.send('desk-cmd', cmd); }

function createWindow() {
  const wa = screen.getPrimaryDisplay().workArea;
  win = new BrowserWindow({
    x: wa.x, y: wa.y, width: wa.width, height: wa.height,
    transparent: true, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    hasShadow: false, skipTaskbar: true, alwaysOnTop: !!prefs.alwaysOnTop, show: false, backgroundColor: '#00000000',
    title: '방구석 가계부',
    // 도구 창(toolbar): 크롬·엣지가 '이 창에 완전히 가려졌다'고 보고 영상을 멈추는 일을 막음 (도구 창은 가림 계산에서 빠짐). Alt+Tab 목록에도 안 나옴
    ...(process.platform === 'win32' ? { type: 'toolbar' } : {}),
    webPreferences: {
      preload: path.join(ROOT, 'boot-preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false, // preload 가 바이트코드를 불러야 해서 sandbox 끔 (화면 쪽에는 Node 없음)
      backgroundThrottling: false,  // 며칠씩 켜 두는 앱: 숨어 있어도 배달 시간 확인이 멈추지 않게
      devTools: !RELEASE, spellcheck: false
    }
  });
  if (prefs.alwaysOnTop) win.setAlwaysOnTop(true, 'floating');
  win.setIgnoreMouseEvents(true, { forward: true }); // 처음엔 모두 통과. 방 위에 마우스가 오면 화면 쪽이 알려 줌
  win.loadURL(ORIGIN + '/' + (TEST ? 'index-test.html' : 'index.html'));
  win.once('ready-to-show', () => win.showInactive());
  // 다른 프로그램을 누르면 열린 메뉴를 닫음
  win.on('blur', () => win.webContents.send('desk-cmd', 'blur'));
  // 화면 밖 링크(뉴스 원문)는 기본 브라우저로
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN)) { e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url); } });
  if (RELEASE) win.webContents.on('before-input-event', (e, input) => { if (input.key === 'F12' || (input.control && input.shift && /^[ijc]$/i.test(input.key))) e.preventDefault(); });
  win.on('closed', () => { win = null; });
}

// 화면·배율이 바뀌면 (모니터 연결, 작업 표시줄 이동, Windows 배율 125%·150%) 창을 다시 맞춤
function fitWindow() { if (!win) return; const wa = screen.getPrimaryDisplay().workArea; win.setBounds({ x: wa.x, y: wa.y, width: wa.width, height: wa.height }); }

function trayMenu() {
  return Menu.buildFromTemplate([
    { label: '열기', click: () => send('open') },
    { label: '기록하기', accelerator: prefs.shortcut, click: () => send('record') },
    { type: 'separator' },
    { label: '항상 위에 표시', type: 'checkbox', checked: !!prefs.alwaysOnTop, click: m => { prefs.alwaysOnTop = m.checked; savePrefs(); if (win) win.setAlwaysOnTop(m.checked, 'floating'); } },
    { label: 'Windows 시작 시 실행', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: m => app.setLoginItemSettings({ openAtLogin: m.checked }) },
    { type: 'separator' },
    ...(TEST ? [{ label: '(테스트 모드) 개발자 도구', click: () => win && win.webContents.openDevTools({ mode: 'detach' }) }, { type: 'separator' }] : []),
    { label: '종료', click: () => app.quit() }
  ]);
}

app.whenReady().then(() => {
  // app://bundle/... → desktop/app/... (폴더 밖 파일은 안 줌)
  protocol.handle('app', req => {
    const u = new URL(req.url), file = path.normalize(path.join(APP_DIR, decodeURIComponent(u.pathname)));
    if (!file.startsWith(APP_DIR)) return new Response('', { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  if (RELEASE) Menu.setApplicationMenu(null);
  createWindow();
  const icon = nativeImage.createFromPath(path.join(ROOT, 'build', 'tray.png'));
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  tray.setToolTip('방구석 가계부' + (TEST ? ' (테스트)' : ''));
  tray.setContextMenu(trayMenu());
  tray.on('click', () => send('open'));
  if (!globalShortcut.register(prefs.shortcut, () => send('record'))) console.warn('단축키를 못 썼어요 (다른 프로그램이 쓰는 중):', prefs.shortcut);
  screen.on('display-metrics-changed', fitWindow); screen.on('display-added', fitWindow); screen.on('display-removed', fitWindow);
  // 절전에서 깨어나면 바로 날짜·배달 시간 확인
  powerMonitor.on('resume', () => win && win.webContents.send('desk-cmd', 'tick'));
  powerMonitor.on('unlock-screen', () => win && win.webContents.send('desk-cmd', 'tick'));
});

// 화면 쪽 요청
ipcMain.on('interactive', (e, on) => { if (win && e.sender === win.webContents) win.setIgnoreMouseEvents(!on, { forward: true }); });
ipcMain.on('focus', e => { if (win && e.sender === win.webContents) win.focus(); });
ipcMain.handle('news', () => news.fetchNews((url, o) => net.fetch(url, Object.assign({ headers: { 'User-Agent': 'RoomLedger/' + app.getVersion() } }, o))));
ipcMain.handle('info', () => ({ version: app.getVersion(), test: TEST, release: RELEASE }));

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());
