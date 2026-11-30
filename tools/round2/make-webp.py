"""Make WebP twins of the large JPG/PNG images used on the public pages (Part I5).

python tools/round2/make-webp.py          -> writes <name>.webp next to each source (originals are kept)
Only files above 60 KB are converted. PNGs keep their alpha channel (quality 88); JPGs use quality 82.
server.js webpFor() serves the .webp through <picture> when it exists, so nothing changes if a twin is missing.
"""
import os
import sys

from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public')
FOLDERS = ['img', 'upload/fileManager/banner', 'upload/fileManager/test2', 'upload/fileManager/doctor',
           'upload/fileManager/obsteric', 'upload/fileManager/specialise_banner', 'upload/fileManager/new', 'img/banner']
MIN_BYTES = 60 * 1024

made = skipped = 0
for folder in FOLDERS:
    base = os.path.join(ROOT, folder)
    if not os.path.isdir(base):
        continue
    for name in sorted(os.listdir(base)):
        src = os.path.join(base, name)
        ext = os.path.splitext(name)[1].lower()
        if ext not in ('.png', '.jpg', '.jpeg') or not os.path.isfile(src):
            continue
        if os.path.getsize(src) < MIN_BYTES:
            skipped += 1
            continue
        dst = os.path.splitext(src)[0] + '.webp'
        if os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src):
            continue
        try:
            with Image.open(src) as im:
                has_alpha = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
                im = im.convert('RGBA' if has_alpha else 'RGB')
                im.save(dst, 'WEBP', quality=88 if has_alpha else 82, method=6)
            before, after = os.path.getsize(src), os.path.getsize(dst)
            if after >= before * 0.92:  # not worth it: drop the twin
                os.remove(dst)
                skipped += 1
                continue
            made += 1
            print(f'{folder}/{name}: {before // 1024} KB -> {after // 1024} KB')
        except Exception as e:  # keep going
            print('skip', name, e, file=sys.stderr)
print(f'webp made: {made}, skipped: {skipped}')
