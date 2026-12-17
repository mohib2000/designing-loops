import math, sys
from pptx import Presentation
from pptx.util import Emu
prs = Presentation(sys.argv[1])
bad = 0
for i, s in enumerate(prs.slides, 1):
    for sh in s.shapes:
        if not sh.has_text_frame or not sh.text_frame.text.strip(): continue
        w = Emu(sh.width).inches - 0.1; h = Emu(sh.height).inches
        need = 0
        for p in sh.text_frame.paragraphs:
            if not p.runs: continue
            r = p.runs[0]; size = r.font.size.pt
            mono = (r.font.name or "") == "Consolas"
            cw = size * (0.55 if mono else 0.5) * (1.05 if r.font.bold else 1) / 72
            cpl = max(1, int(w / cw))
            lines = max(1, math.ceil(len(p.text) / cpl))
            need += lines * size * 1.2 / 72 + 6 / 72
        if need > h + 0.05:
            bad += 1
            print(f"slide {i}: need {need:.2f}in > box {h:.2f}in :: {sh.text_frame.text[:60]!r}")
print("overflow candidates:", bad)
