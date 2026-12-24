/* 화면과 데스크톱 껍데기를 잇는 다리 (preload)
   - 개발 실행: 화면 코드는 index.html 안에 있음 → window.desktopApp 을 화면 쪽에 내보냄
   - 배포판: index.html 에 화면 코드가 없음 → 여기서 renderer(바이트코드)를 불러 실행. 이 경우 화면 코드도 이 preload 와 같은 곳에서 돌아서
     window.desktopApp 을 바로 붙임 (화면 페이지 쪽에서는 코드를 볼 수 없음) */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const path = require('path'), fs = require('fs');

let last = null, handlers = [];
ipcRenderer.on('desk-cmd', (_, cmd) => handlers.forEach(fn => { try { fn(cmd); } catch (e) { } }));
const api = Object.freeze({
  // 방이나 열린 화면 위에 마우스가 있으면 true → 클릭을 받음. 아니면 바탕화면으로 통과
  setInteractive: on => { on = !!on; if (on !== last) { last = on; ipcRenderer.send('interactive', on); } },
  focus: () => ipcRenderer.send('focus'),
  onCommand: fn => { if (typeof fn === 'function') handlers.push(fn); },
  news: () => ipcRenderer.invoke('news'),
  info: () => ipcRenderer.invoke('info')
});

const jsc = path.join(__dirname, 'renderer.jsc'); // 배포판에만 있음 (jsc 폴더)
if (fs.existsSync(jsc)) {
  require('bytenode');
  window.desktopApp = api;
  // 화면(DOM)이 다 만들어진 뒤에 실행 (앱 코드가 시작하자마자 화면 요소를 찾음)
  const run = () => require(jsc);
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', run, { once: true }); else run();
} else contextBridge.exposeInMainWorld('desktopApp', api);
