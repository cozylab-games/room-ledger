// 바이트코드 만들기 전용 (scripts/compile.js 가 켬). 창은 보이지 않음
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path'), bytenode = require(require.resolve('bytenode', { paths: [path.join(__dirname, '..', '..')] }));
const root = path.join(__dirname, '..', '..'), out = path.join(root, 'jsc');
app.whenReady().then(async () => {
  try {
    for (const f of ['main.js', 'news.js']) await bytenode.compileFile({ filename: path.join(root, 'src', f), output: path.join(out, f.replace(/\.js$/, '.jsc')) });
  } catch (e) { console.error(e); app.exit(1); return; }
  const w = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: false, contextIsolation: true } });
  ipcMain.once('done', (_, err) => { if (err) { console.error(err); app.exit(1); } else app.exit(0); });
  w.loadURL('data:text/html,<p>compile</p>');
});
