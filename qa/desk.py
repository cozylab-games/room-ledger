import sys; sys.path.insert(0, 'qa')
from shots import *
from PIL import Image
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=CHROME)
    ctx = b.new_context(viewport={'width': 1920, 'height': 1080}, device_scale_factor=1, timezone_id='Asia/Seoul')
    p = ctx.new_page(); p.clock.install(time=NOW)
    p.add_init_script('localStorage.setItem("room-ledger:settings",' + json.dumps(json.dumps(SETTINGS)) + ');localStorage.setItem("room-ledger:m-2026-12",' + json.dumps(json.dumps(MONTH_HOME)) + ');')
    errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
    p.goto(DIST + '?desktop'); p.wait_for_timeout(300)
    p.screenshot(path='qa/out/desk_closed.png')
    p.mouse.click(1470 + 41 + 200, 756 + 120)  # 방 클릭 (우체통 말고)
    p.clock.run_for(400); p.wait_for_timeout(50); p.screenshot(path='qa/out/desk_mid.png')
    p.clock.run_for(800); p.wait_for_timeout(100); p.screenshot(path='qa/out/desk_open.png')
    r = p.evaluate("(()=>{const s=document.getElementById('screen').getBoundingClientRect();const c=document.getElementById('room').getBoundingClientRect();return [s.left,s.top,s.width,s.height,c.left,c.top]})()")
    print('열림 화면', r)
    p.keyboard.press('Escape'); p.clock.run_for(800); p.wait_for_timeout(100)
    r = p.evaluate("(()=>{const c=document.getElementById('room').getBoundingClientRect();return [c.left,c.top, document.body.className]})()")
    print('닫힘 방', r, errs)
    b.close()
for n, ref in [('desk_closed', '04_데스크톱_평소.png'), ('desk_open', '05_데스크톱_열림.png')]:
    a = Image.open(f'qa/out/{n}.png').convert('RGB'); m = Image.open(ROOT / 'docs' / 'ui' / ref).convert('RGB')
    Image.blend(a, m, .5).crop((1400, 150, 1920, 1080)).save(f'qa/out/{n}_blend.png')
