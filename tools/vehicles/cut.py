import sys
from rembg import remove, new_session
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGB")
out = remove(im, session=new_session("isnet-general-use"))
out.save(dst)
print(out.size)
