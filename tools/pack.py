"""Packs Google's Quick, Draw! doodles and the two paintings into doodles.js and pictures.js.

python3 pack.py DATA_DIR
DATA_DIR holds <word>.npy from gs://quickdraw_dataset/full/numpy_bitmap/ and van-gogh.jpg, vermeer.jpg.
"""
import base64, gzip, io, sys, pathlib
import numpy as np
from PIL import Image

WORDS = ['cat', 'fish', 'pizza', 'bicycle', 'house', 'sun', 'umbrella', 'eyeglasses', 'cactus', 'ice cream']
data, out = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parent.parent
b64 = lambda b: base64.b64encode(b).decode()

def pack(first, last):
    parts = []
    for word in WORDS:
        path = data / (word.replace(' ', '_') + '.npy')
        x = np.fromfile(path, np.uint8, offset=80, count=784 * last).reshape(-1, 14, 2, 14, 2)[first:last]
        x = np.round(x.astype(np.float32).mean((2, 4)) / 85).astype(np.uint8).reshape(-1, 4)
        parts.append(x[:, 0] | x[:, 1] << 2 | x[:, 2] << 4 | x[:, 3] << 6)
    return b64(gzip.compress(np.concatenate(parts).tobytes(), 9, mtime=0))

(out / 'doodles.js').write_text(
    '// Doodles from Google\'s Quick, Draw! dataset (CC BY 4.0), shrunk by tools/pack.py\n'
    f'const DOODLES = {{ train: "{pack(0, 4000)}", test: "{pack(8000, 8200)}" }};\n'
    'if (typeof module !== "undefined") module.exports = DOODLES;\n')

def picture(name, box, size):
    im = Image.open(data / name).convert('RGB').crop(box)
    if im.width > size: im = im.resize((size, size), Image.LANCZOS)
    b = io.BytesIO(); im.save(b, 'JPEG', quality=92, subsampling=0)
    return b64(b.getvalue())

(out / 'pictures.js').write_text(
    '// Paintings from The Metropolitan Museum of Art, Open Access (CC0), cropped by tools/pack.py\n'
    f'const PICTURES = {{ vanGogh: "{picture("van-gogh.jpg", (24, 22, 532, 530), 1024)}", '
    f'vermeer: "{picture("vermeer.jpg", (900, 500, 3000, 2600), 1024)}" }};\n')
