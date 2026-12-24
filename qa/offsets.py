"""캡처와 목업을 작은 칸으로 나눠, 칸마다 가장 잘 맞는 어긋남(dx,dy)을 찾음. 2px 넘는 칸만 출력.
사용법: offsets.py 이름 [y0 y1]"""
import sys, numpy as np
from PIL import Image
n = sys.argv[1]; y0, y1 = (int(sys.argv[2]), int(sys.argv[3])) if len(sys.argv) > 3 else (0, 844)
s = np.asarray(Image.open(f'qa/out/{n}_side.png').convert('L')).astype(np.int16)
m, a = s[:, :390], s[:, 390:780]
TW, TH, R = 48, 24, 6
bad = []
for ty in range(y0, y1 - TH, TH // 2):
    for tx in range(R, 390 - TW - R, TW // 2):
        mt = m[ty:ty + TH, tx:tx + TW]
        if mt.std() < 18: continue  # 글자·선이 거의 없는 칸은 건너뜀
        best, bd = None, 1e18
        for dy in range(-R, R + 1):
            if ty + dy < 0 or ty + dy + TH > 844: continue
            for dx in range(-R, R + 1):
                at = a[ty + dy:ty + dy + TH, tx + dx:tx + dx + TW]
                d = np.abs(at - mt).mean()
                if d < bd: bd, best = d, (dx, dy)
        base = np.abs(a[ty:ty + TH, tx:tx + TW] - mt).mean()
        if max(abs(best[0]), abs(best[1])) > 2 and base - bd > 4:
            bad.append((ty, tx, best, round(base, 1), round(bd, 1)))
for b in bad: print('y %3d x %3d  어긋남 dx %+d dy %+d  (차이 %s → %s)' % (b[0], b[1], b[2][0], b[2][1], b[3], b[4]))
print(len(bad), '칸')
