// 방구석 가계부 – 도트 아이콘과 도트 말풍선 (목업과 같은 데이터)
// 일반 <script src="ui-icons.js">로 불러옵니다 (room.js처럼). 전역 window.UIIcons 로 씁니다.
// 사용: UIIcons.drawIcon(ctx, 'food', x, y, 4)  → 4배 크기로 그림.  tint를 주면 한 색으로(탭 바 꺼짐 #BEB2A5 등)
//       UIIcons.makeIconCanvas('coin', 3, '#3A2A2A') → <canvas> 반환
//       UIIcons.makeBubble('아늑한 방 5일째!') → 말풍선 <canvas> 반환 (꼬리 끝이 아래 가운데)
const ICON_COLORS = {"r": "#E2483D", "w": "#FCFAF4", "s": "#C8C8C8", "b": "#8A5C34", "B": "#C49660", "y": "#F2C230", "o": "#B97A00", "l": "#A0D2F0", "k": "#3A2A2A", "g": "#4FB866", "c": "#5B82C4"};
const ICONS = {
 "sun": [
  "...y...",
  ".y...y.",
  "..yyy..",
  "y.yyy.y",
  "..yyy..",
  ".y...y.",
  "...y..."
 ],
 "food": [
  "........",
  ".rrrrrr.",
  "r......r",
  "wwwwwwww",
  ".wwwwww.",
  "..wwww.."
 ],
 "cafe": [
  "..s.s...",
  "........",
  "wwwwww..",
  "wbbbbwww",
  "wbbbbw.w",
  "wbbbbwww",
  ".wwww..."
 ],
 "shop": [
  "bbbbbbbb",
  "bBBBBBBb",
  "bBBwwBBb",
  "bBBBBBBb",
  "bBBBBBBb",
  "bbbbbbbb"
 ],
 "move": [
  ".yyyyyy.",
  "yllyylly",
  "yyyyyyyy",
  "yyyyyyyy",
  ".k....k."
 ],
 "med": [
  "..gg....",
  "..gg....",
  "gggggg..",
  "gggggg..",
  "..gg....",
  "..gg...."
 ],
 "pet": [
  ".b...b..",
  "bb.b.bb.",
  "...b....",
  ".bbbbb..",
  ".bbbbb..",
  "..bbb..."
 ],
 "hobby": [
  ".kkkkkk.",
  "kkrkkgkk",
  "krrrkkkk",
  "kkrkkkgk",
  ".kkkkkk."
 ],
 "etc": [
  ".wwwww..",
  "wkkkkw..",
  "wwwwww..",
  "wkkkkw..",
  "wwwwww..",
  ".wwwww.."
 ],
 "house": [
  "...rr...",
  "..rrrr..",
  ".rrrrrr.",
  "rrrrrrrr",
  ".bbbbbb.",
  ".bbwwbb.",
  ".bbwwbb."
 ],
 "coin": [
  ".yyyy.",
  "yyooyy",
  "yoyyoy",
  "yoyyoy",
  "yyooyy",
  ".yyyy."
 ],
 "letter": [
  "wwwwwwww",
  "wrwwwwrw",
  "wwrwwrww",
  "wwwrrwww",
  "wwwwwwww"
 ],
 "chair": ["kkkkkkkkk", "k.......k", "k.......k", "kkkkkkkkk", "k.......k", "kkkkkkkkk", "k.......k", "k.......k"],
 "people": [
  ".k...k..",
  "kkk.kkk.",
  ".k...k..",
  "bbb.ccc.",
  "bbb.ccc."
 ],
 "gear": [
  "..k.k...",
  ".kkkkk..",
  "kkk.kkk.",
  ".kkkkk..",
  "..k.k..."
 ],
 "plant": [
  "..g.g...",
  ".ggggg..",
  "..ggg...",
  "...b....",
  ".rrrrr..",
  "..rrr..."
 ],
 "heart": [
  ".rr.rr.",
  "rrrrrrr",
  "rrrrrrr",
  ".rrrrr.",
  "..rrr..",
  "...r..."
 ],
 "star": [
  "...y...",
  "..yyy..",
  "yyyyyyy",
  ".yyyyy.",
  ".yy.yy.",
  "y.....y"
 ],
 "smile": [
  ".yyyyy.",
  "yykykyy",
  "yyyyyyy",
  "ykyyyky",
  "yykkkyy",
  ".yyyyy."
 ],
 "gift": [
  "r..r..r.",
  ".r.r.r..",
  "wwwrwwww",
  "rrrrrrrr",
  "wwwrwwww",
  "wwwrwwww"
 ],
 "news": [
  "wwwwwww",
  "wbbbbbw",
  "wwwwwww",
  "wkkwkkw",
  "wwwwwww",
  "wkkwkkw"
 ],
 "report": [
  "yyyyyyy",
  "ywwwwwy",
  "ywggwwy",
  "ywggrwy",
  "ywwwwwy",
  "yyyyyyy"
 ]
};
function drawIcon(ctx, name, x, y, s = 4, tint = null) {
  const rows = ICONS[name];
  rows.forEach((r, j) => [...r].forEach((c, i) => {
    if (c === '.') return;
    ctx.fillStyle = tint || ICON_COLORS[c];
    ctx.fillRect(x + i * s, y + j * s, s, s);
  }));
}
function makeIconCanvas(name, s = 4, tint = null) {
  const rows = ICONS[name], w = Math.max(...rows.map(r => r.length));
  const cv = document.createElement('canvas');
  cv.width = w * s; cv.height = rows.length * s; cv.className = 'pixel';
  drawIcon(cv.getContext('2d'), name, 0, 0, s, tint);
  return cv;
}
// 도트 말풍선: 몸통 높이 = 글자크기+22, 가로 = 글자폭+28, 꼬리 8px. 모서리는 2px 계단.
function makeBubble(text, fs = 13, dpr = 1) {
  const O = '#3A2A2A', W = '#FFFFFF';
  const font = `700 ${fs}px "Noto Sans KR", sans-serif`;
  const m = document.createElement('canvas').getContext('2d'); m.font = font;
  const tw = Math.round(m.measureText(text).width);
  const w = tw + 28, h = fs + 22;
  const cv = document.createElement('canvas');
  cv.width = w * dpr; cv.height = (h + 8) * dpr; cv.style.width = w + 'px'; cv.style.height = (h + 8) + 'px'; cv.className = 'pixel';
  const c = cv.getContext('2d'); c.scale(dpr, dpr);
  c.fillStyle = O; c.fillRect(2, 0, w - 4, h); c.fillRect(0, 2, w, h - 4);
  c.fillStyle = W; c.fillRect(4, 2, w - 8, h - 4); c.fillRect(2, 4, w - 4, h - 8);
  const cx = Math.floor(w / 2);
  c.fillStyle = O; c.beginPath(); c.moveTo(cx - 6, h - 2); c.lineTo(cx + 6, h - 2); c.lineTo(cx, h + 6); c.fill();
  c.fillStyle = W; c.beginPath(); c.moveTo(cx - 3, h - 3); c.lineTo(cx + 3, h - 3); c.lineTo(cx, h + 2); c.fill();
  c.fillStyle = O; c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(text, w / 2, h / 2 - 1);
  return cv;
}
// 쓰는 곳: 탭 바 house·coin·letter·people(3배) / 톱니 gear(4배) / 지출 항목 food·cafe·shop·move·med·pet·hobby·etc(격자 4배, 기록 줄 3배)
//          편지 news·gift·smile·report(4배) / 친구 버튼 smile·gift(3배) / 노후 목표 plant(4배)

window.UIIcons = { ICONS, ICON_COLORS, drawIcon, makeIconCanvas, makeBubble };
