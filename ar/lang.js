// Language and number helpers shared by the menu and the dish page. Arabic is the default.
const q = new URLSearchParams(location.search).get('lang');
let saved = null;
try { if (q === 'ar' || q === 'en') localStorage.setItem('rm-lang', q); saved = localStorage.getItem('rm-lang'); } catch {}
export const lang = q === 'en' || q === 'ar' ? q : saved === 'en' ? 'en' : 'ar';
document.documentElement.lang = lang;
document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

export const pick = o => (o ? o[lang] || o.en || '' : '');
export const num = n => new Intl.NumberFormat(lang === 'ar' ? 'ar-IQ-u-nu-arab' : 'en').format(n);
export const price = iqd => (iqd ? `${num(iqd)} ${lang === 'ar' ? 'د.ع' : 'IQD'}` : '');

// Same page in the other language
export function langLink(a) {
  const u = new URL(location.href);
  u.searchParams.set('lang', lang === 'ar' ? 'en' : 'ar');
  a.href = u.href;
  a.textContent = lang === 'ar' ? 'English' : 'عربي';
  a.lang = lang === 'ar' ? 'en' : 'ar';
}
