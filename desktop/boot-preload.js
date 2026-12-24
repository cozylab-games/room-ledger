// 설치한 앱(app.asar 안)이면 바이트코드(jsc/preload.jsc), 개발 실행이면 src/preload.js 를 씀
const path = require('path'), fs = require('fs');
const jsc = path.join(__dirname, 'jsc', 'preload.jsc');
if (__dirname.includes('app.asar') && fs.existsSync(jsc)) { require('bytenode'); require(jsc); }
else require('./src/preload.js');
