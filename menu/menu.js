// Restaurant menu: menu/?r=<restaurant>[&lang=en]. Every dish links to its 3D / AR page.
import { lang, pick, price, langLink } from '../ar/lang.js';

const T = {
  ar: { head: 'شاهد البرغر على طاولتك قبل أن تطلبه', cta: 'شاهده بالحجم الحقيقي', demo: 'قائمة تجريبية، والأسعار للعرض فقط.', credit: 'نموذج', missing: 'لم نجد هذه القائمة. امسح رمز QR الموجود على الطاولة مرة أخرى.' },
  en: { head: 'See your burger on the table before you order it', cta: 'See it in real size', demo: 'Demo menu. Prices are examples.', credit: 'Model', missing: 'We could not find this menu. Scan the QR code on your table again.' },
}[lang];
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const id = (new URLSearchParams(location.search).get('r') || 'demo').replace(/[^a-z0-9_-]/gi, '');
const root = new URL('../', import.meta.url);
const main = document.querySelector('#menu'), foot = document.querySelector('#foot');

try {
  const res = await fetch(new URL(`catalog/${id}.json`, root));
  if (!res.ok) throw new Error(res.status);
  const cat = await res.json();
  const name = pick(cat.restaurant.name);
  document.title = name;

  (cat.order || Object.keys(cat.dishes)).forEach((key, i) => {
    const d = cat.dishes[key];
    const band = el('section', 'band');
    band.style.cssText = `--band:${d.color || '#c4281b'};--ink:${d.ink || '#fff'};--btn:${d.button || '#f7b21a'};--btn-ink:${d.button_ink || '#2a1206'}`;
    if (i === 0) {
      const top = el('div', 'top'), toggle = el('a', 'lang');
      langLink(toggle);
      top.append(el('p', 'brand', name), toggle);
      band.append(top, el('h1', '', T.head));
    }
    const href = new URL(`ar/?r=${id}&d=${key}&lang=${lang}`, root).href;
    const dish = el('article', 'dish');
    const pic = el('img', 'pic');
    pic.src = new URL(d.image, root).href; pic.alt = ''; pic.width = 1200; pic.height = 1000;
    if (i) pic.loading = 'lazy';
    const info = el('div', 'info');
    const line = el('div', 'line');
    line.append(el('h2', '', pick(d.name)), el('p', 'price', price(d.price_iqd)));
    const go = el('a', 'go', T.cta);
    go.href = href;
    go.setAttribute('aria-label', `${T.cta}: ${pick(d.name)}`);
    info.append(line, el('p', 'desc', pick(d.desc)), go);
    dish.append(pic, info);
    band.append(dish);
    main.append(band);
  });

  if (cat.restaurant.demo) foot.append(el('p', '', T.demo));
  for (const d of Object.values(cat.dishes)) if (d.credit) {
    const p = el('p'), a = el('a', '', d.credit.text);
    a.href = d.credit.url; a.dir = 'ltr';
    p.append(`${T.credit} ${pick(d.name)}: `, a);
    foot.append(p);
  }
} catch (e) {
  console.error(e);
  main.append(el('p', 'missing', T.missing));
}
