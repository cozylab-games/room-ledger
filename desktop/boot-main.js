// 설치한 앱이면 바이트코드(jsc/main.jsc), 개발 실행이면 src/main.js 를 씀
const path = require('path'), fs = require('fs');
const jsc = path.join(__dirname, 'jsc', 'main.jsc');
if (require('electron').app.isPackaged && fs.existsSync(jsc)) { require('bytenode'); require(jsc); }
else require('./src/main.js');
