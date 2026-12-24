// 경제 뉴스 RSS 주소가 지금도 잘 오는지 확인: npm run test:news  (인터넷 필요)
const news = require('../src/news');
(async () => {
  for (const f of news.FEEDS) {
    try { const r = await fetch(f.url); const xml = await r.text(); const a = news.parse(xml, f.name); console.log((a.length ? 'OK ' : '없음 ') + f.name + ' ' + f.url + ' → 기사 ' + a.length + '개' + (a[0] ? '\n   예: ' + a[0].title + '\n       ' + a[0].summary : '')); }
    catch (e) { console.log('실패 ' + f.name + ' ' + f.url + ' (' + e.message + ')'); }
  }
  const got = await news.fetchNews((u, o) => fetch(u, o));
  console.log('\n오늘의 경제 뉴스로 들어갈 기사 ' + got.length + '개'); got.forEach((a, i) => console.log((i + 1) + '. ' + a.title + ' — ' + a.summary));
})();
