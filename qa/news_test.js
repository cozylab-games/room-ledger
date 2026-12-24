// 경제 뉴스 RSS 읽기 검사 (desktop/src/news.js): node qa/news_test.js
const N = require('../desktop/src/news');
let pass = 0, fail = 0; const ok = (n, c, d) => { if (c) pass++; else { fail++; console.log('실패:', n, d === undefined ? '' : JSON.stringify(d)); } };
const rss = `<?xml version="1.0" encoding="UTF-8"?><rss><channel><title>경제</title>
<item><title><![CDATA[기준금리 동결…"내년 상반기 인하 검토"]]></title><link>https://www.example.co.kr/a/1</link>
<description><![CDATA[<p>한국은행이 기준금리를 연 2.5%로 동결했다. 물가 흐름을 더 지켜보겠다는 판단이다.</p><img src="x.jpg">]]></description><pubDate>Sun, 06 Dec 2026 07:00:00 +0900</pubDate></item>
<item><title>환율 1,400원대 &amp; 수출 &#8216;호조&#8217;</title><link>https://www.example.co.kr/a/2</link><description>&lt;b&gt;원·달러 환율&lt;/b&gt;이 사흘째 올랐다. 수출은 늘었다.</description></item>
<item><title>링크 없는 기사</title><description>요약</description></item>
<item><title>${'아주 긴 제목 '.repeat(30)}</title><link>http://www.example.co.kr/a/3</link><description>${'가'.repeat(200)}</description></item>
</channel></rss>`;
const a = N.parse(rss, '테스트');
ok('링크 있는 기사만 3개', a.length === 3, a.length);
ok('CDATA 제목', a[0].title === '기준금리 동결…"내년 상반기 인하 검토"', a[0].title);
ok('요약은 첫 문장만 (태그 없이)', a[0].summary === '한국은행이 기준금리를 연 2.5%로 동결했다.', a[0].summary);
ok('엔티티 풀기', a[1].title === '환율 1,400원대 & 수출 ‘호조’' && a[1].summary === '원·달러 환율이 사흘째 올랐다.', a[1]);
ok('긴 요약은 60자에서 자르고 …', a[2].summary.length <= 60 && a[2].summary.endsWith('…'), a[2].summary.length);
ok('제목도 120자까지', a[2].title.length <= 120);
const atom = `<feed><entry><title>아톰 기사</title><link rel="alternate" href="https://ex.com/b"/><summary>아톰 요약입니다. 둘째 문장.</summary></entry></feed>`;
const b = N.parse(atom, 'atom');
ok('Atom 형식도', b.length === 1 && b[0].url === 'https://ex.com/b' && b[0].summary === '아톰 요약입니다.', b);
// 여러 주소에서 5개 채우기, 실패한 주소는 건너뜀, 같은 제목은 한 번만
(async () => {
  const many = n => `<rss>${Array.from({ length: n }, (_, i) => `<item><title>기사 ${i}</title><link>https://e.com/${i}</link><description>요약 ${i}.</description></item>`).join('')}</rss>`;
  let calls = [];
  const fake = async url => { calls.push(url); if (calls.length === 1) throw new Error('offline'); if (calls.length === 2) return { ok: true, text: async () => many(3) }; return { ok: true, text: async () => many(8) }; };
  const got = await N.fetchNews(fake);
  ok('첫 주소 실패 → 다음 주소들로 5개 채움 (같은 제목 한 번만)', got.length === 5 && new Set(got.map(x => x.title)).size === 5 && calls.length === 3, { got: got.map(x => x.title), calls: calls.length });
  const none = await N.fetchNews(async () => { throw new Error('offline'); });
  ok('인터넷이 없으면 빈 목록', Array.isArray(none) && none.length === 0);
  console.log('뉴스 테스트: ' + pass + '개 통과, ' + fail + '개 실패');
  process.exit(fail ? 1 : 0);
})();
