# One small SVG QR per dish, shown on the dish page when it is opened on a computer.
# python tools/menu/make_codes.py https://<user>.github.io/real-menu/ [restaurant]
import json, os, sys
import qrcode, qrcode.image.svg
base, r = sys.argv[1], (sys.argv[2:] or ['demo'])[0]
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
os.makedirs(os.path.join(root, 'menu', 'codes'), exist_ok=True)
for d in json.load(open(os.path.join(root, 'catalog', r + '.json'), encoding='utf8'))['dishes']:
    q = qrcode.QRCode(border=3, error_correction=qrcode.constants.ERROR_CORRECT_M)
    q.add_data(f'{base}ar/?r={r}&d={d}'); q.make(fit=True)
    q.make_image(image_factory=qrcode.image.svg.SvgPathImage).save(os.path.join(root, 'menu', 'codes', f'{r}-{d}.svg'))
    print(d)
