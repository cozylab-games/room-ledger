/* 오늘의 경제 뉴스 (HANDOFF 2순위 4번): 경제지 RSS에서 기사 5개 — 제목, 한 줄 요약, 원문 링크.
   기사 본문은 저작권 때문에 넣지 않음 (요약은 RSS가 주는 설명 앞부분만 짧게).
   fetchNews(fetch) — fetch 는 Electron net.fetch (테스트에서는 가짜를 넣음). 인터넷이 없으면 빈 목록 → 그날 뉴스 편지는 건너뜀 */
'use strict';
// 위에서부터 차례로 받아 기사 5개를 채움. 주소가 바뀌면 여기만 고치면 됨 (npm run test:news 로 확인)
const FEEDS = [
  { name: '한국경제', url: 'https://www.hankyung.com/feed/economy' },
  { name: '매일경제', url: 'https://www.mk.co.kr/rss/30100041/' },
  { name: '매일경제', url: 'https://www.mk.co.kr/rss/50000001/' }
];
const COUNT = 5, SUMMARY_MAX = 60, TIMEOUT = 10000;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };
function decode(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<\/?(br|p|div|li|h\d)\b[^>]*>/gi, ' ').replace(/<[^>]*>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] || m)
    .replace(/<\/?(br|p|div|li|h\d)\b[^>]*>/gi, ' ').replace(/<[^>]*>/g, '') // 엔티티로 숨어 있던 태그
    .replace(/\s+/g, ' ').trim();
}
const tag = (xml, name) => { const m = xml.match(new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i')); return m ? m[1] : ''; };
// 한 줄 요약: 첫 문장, 길면 SUMMARY_MAX 자에서 자르고 "…"
function summarize(text, title) {
  let s = decode(text);
  if (!s || s === title) return '';
  const end = s.search(/[.!?。](?=\s|$)/);
  if (end >= 4) s = s.slice(0, end + 1).trim();
  return s.length > SUMMARY_MAX ? s.slice(0, SUMMARY_MAX - 1).trim() + '…' : s;
}
// RSS 2.0 (<item>) 과 Atom (<entry>) 둘 다
function parse(xml, source) {
  const out = [], items = String(xml).match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) || [];
  for (const it of items) {
    const title = decode(tag(it, 'title'));
    let link = decode(tag(it, 'link'));
    if (!link) { const m = it.match(/<link[^>]*href="([^"]+)"/i); if (m) link = m[1]; }
    if (!title || !/^https?:\/\//.test(link)) continue;
    out.push({ title: title.slice(0, 120), summary: summarize(tag(it, 'description') || tag(it, 'summary'), title), url: link, source });
  }
  return out;
}
async function fetchNews(fetchFn) {
  const got = [], seen = new Set();
  for (const f of FEEDS) {
    if (got.length >= COUNT) break;
    try {
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT);
      const r = await fetchFn(f.url, { signal: ctl.signal }); clearTimeout(timer);
      if (!r || !r.ok) continue;
      for (const a of parse(await r.text(), f.name)) { if (got.length >= COUNT) break; if (seen.has(a.title)) continue; seen.add(a.title); got.push(a); }
    } catch (e) { /* 인터넷 없음·주소 바뀜 → 다음 주소 */ }
  }
  return got.slice(0, COUNT);
}
module.exports = { FEEDS, parse, decode, summarize, fetchNews };
