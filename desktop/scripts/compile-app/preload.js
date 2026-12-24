// 화면 프로세스에서 바이트코드 만들기 (설치한 앱의 화면과 같은 종류의 프로세스여야 그대로 읽힘)
const { ipcRenderer } = require('electron'), path = require('path');
const root = path.join(__dirname, '..', '..'), out = path.join(root, 'jsc');
const bytenode = require(require.resolve('bytenode', { paths: [root] }));
(async () => {
  try {
    await bytenode.compileFile({ filename: path.join(root, 'src', 'preload.js'), output: path.join(out, 'preload.jsc') });
    await bytenode.compileFile({ filename: path.join(root, 'app', 'renderer.js'), output: path.join(out, 'renderer.jsc') });
    ipcRenderer.send('done', null);
  } catch (e) { ipcRenderer.send('done', String(e && e.stack || e)); }
})();
