// Real Menu AR: one page per dish, any restaurant.
//   URL: ar/?r=<restaurant>&d=<dish>[&lang=ar][&debug=1]   (Burger15.html presets r=demo, d=burger15)
// Picks the strongest AR path the phone really has and says which one it is:
//   1. Android Chrome + ARCore  -> WebXR immersive-ar in this page (world tracking + anchor)
//   2. iPhone / iPad            -> Apple AR Quick Look (native ARKit world tracking)
//   3. anything else            -> interactive 3D preview, labelled "not AR"
import { loadDish, setDishOpacity } from './dish.js';
import { startViewer } from './viewer3d.js';
import { xrSupported, startAR } from './xr.js';

const ROOT = new URL('../', import.meta.url);
const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const boot = document.querySelector('script[data-dish]')?.dataset || {};
const restaurantId = (params.get('r') || boot.restaurant || 'demo').replace(/[^a-z0-9_-]/gi, '');
const dishId = (params.get('d') || boot.dish || '').replace(/[^a-z0-9_-]/gi, '');
const debug = params.has('debug');
const lang = params.get('lang') || ((navigator.language || '').startsWith('ar') ? 'ar' : 'en');

const T = {
  en: {
    loading: 'Loading the dish…',
    viewTable: 'View on your table',
    modeXR: 'Live AR · tracked to your table',
    modeQL: 'AR on iPhone · Apple Quick Look',
    modePreview: '3D preview · not AR',
    previewHelp: 'Drag to turn, pinch to zoom.',
    desktop: 'Open this page on your phone to see the dish on your table.',
    noXR: 'This phone or browser cannot track the table from a web page.',
    tryScene: 'Try Google AR viewer',
    openChrome: 'Open in Chrome',
    inApp: 'Open this link in Chrome to use AR.',
    sceneFailed: 'Google AR viewer is not available on this phone (no ARCore). Showing the 3D preview.',
    scanning: 'Point at the table and move the phone slowly',
    ready: 'Tap anywhere to place it',
    placed: 'Walk around it · look from any side',
    lost: 'Tracking paused · point back at the table',
    lostLong: 'Still searching · point at the table or tap Reset',
    reset: 'Reset placement',
    exit: 'Close',
    sizeNote: 'Real size',
    arFailed: 'AR could not start: ',
    copy: 'Copy test report',
    copied: 'Report copied',
  },
  ar: {
    loading: 'جارٍ تحميل الطبق…',
    viewTable: 'اعرضه على طاولتك',
    modeXR: 'واقع معزز حي · مثبت على طاولتك',
    modeQL: 'واقع معزز على آيفون · Apple Quick Look',
    modePreview: 'معاينة ثلاثية الأبعاد · ليست واقعاً معززاً',
    previewHelp: 'اسحب للتدوير، وقرّب بإصبعين.',
    desktop: 'افتح هذه الصفحة من هاتفك لترى الطبق على طاولتك.',
    noXR: 'هذا الهاتف أو المتصفح لا يستطيع تتبع الطاولة من صفحة ويب.',
    tryScene: 'جرّب عارض Google للواقع المعزز',
    openChrome: 'افتح في Chrome',
    inApp: 'افتح الرابط في Chrome لاستخدام الواقع المعزز.',
    sceneFailed: 'عارض Google غير متوفر على هذا الهاتف (لا يدعم ARCore). نعرض المعاينة ثلاثية الأبعاد.',
    scanning: 'وجّه الهاتف نحو الطاولة وحرّكه ببطء',
    ready: 'المس الشاشة لوضع الطبق',
    placed: 'تجوّل حوله وانظر من كل الجهات',
    lost: 'توقف التتبع · وجّه الهاتف نحو الطاولة',
    lostLong: 'ما زال يبحث · وجّه نحو الطاولة أو اضغط إعادة',
    reset: 'إعادة الوضع',
    exit: 'إغلاق',
    sizeNote: 'الحجم الحقيقي',
    arFailed: 'تعذر تشغيل الواقع المعزز: ',
    copy: 'نسخ تقرير الاختبار',
    copied: 'تم النسخ',
  },
}[lang === 'ar' ? 'ar' : 'en'];

document.documentElement.lang = lang === 'ar' ? 'ar' : 'en';
document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

const ua = navigator.userAgent;
const isAndroid = /Android/i.test(ua);
const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const inAppBrowser = /FBAN|FBAV|Instagram|Snapchat|Line\/|TikTok|; wv\)/i.test(ua);
const quickLook = document.createElement('a').relList?.supports?.('ar');

function setMode(kind, text) {
  const b = $('#mode');
  b.className = 'mode ' + kind;
  b.textContent = text;
}
function say(text) { $('#hint').textContent = text || ''; }

async function main() {
  let catalog, dish;
  try {
    catalog = await (await fetch(new URL(`catalog/${restaurantId}.json`, ROOT))).json();
    dish = catalog.dishes[dishId] || Object.values(catalog.dishes)[0];
  } catch (e) {
    say('Menu not found.');
    return;
  }
  const name = dish.name[lang === 'ar' ? 'ar' : 'en'] || dish.name.en;
  $('#dish-name').textContent = name;
  $('#restaurant').textContent = catalog.restaurant.name[lang === 'ar' ? 'ar' : 'en'] || catalog.restaurant.name.en;
  document.title = `${name} · ${catalog.restaurant.name.en}`;
  const s = dish.size_cm;
  if (s) $('#size').textContent = `${T.sizeNote}: ${Math.round(Math.max(s.width, s.depth))} × ${Math.round(s.height)} cm`;

  say(T.loading);
  const dishRoot = await loadDish(dish, ROOT, p => say(`${T.loading} ${Math.round(p * 100)}%`));
  const viewer = startViewer($('#stage'), dishRoot);
  say('');

  const act = $('#actions');
  const xr = isAndroid && !inAppBrowser && await xrSupported();

  if (xr) {
    setMode('live', T.modeXR);
    const btn = button(T.viewTable, 'primary');
    btn.onclick = async () => {
      btn.disabled = true;
      viewer.pause();
      document.body.classList.add('in-ar');
      setDishOpacity(dishRoot, 0);
      try {
        await startAR({
          dishRoot, debug,
          overlay: $('#xr-overlay'),
          ui: arUI(),
          onEnd: rep => {
            document.body.classList.remove('in-ar');
            setDishOpacity(dishRoot, 1);
            viewer.resume();
            btn.disabled = false;
            if (debug) showReport(rep);
          },
        });
      } catch (e) {
        document.body.classList.remove('in-ar');
        setDishOpacity(dishRoot, 1);
        viewer.resume();
        btn.disabled = false;
        say(T.arFailed + (e.message || e));
      }
    };
    act.append(btn);
    say(T.previewHelp);
  } else if (isIOS && quickLook) {
    setMode('native', T.modeQL);
    // Quick Look needs <a rel="ar"> with an <img> as its first child. Scaling is disabled: real size only.
    const a = document.createElement('a');
    a.rel = 'ar';
    a.href = new URL(dish.usdz, ROOT).href + '#allowsContentScaling=0';
    a.className = 'btn primary';
    const img = document.createElement('img');
    img.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
    img.alt = '';
    img.width = img.height = 1;
    a.append(img, document.createTextNode(T.viewTable));
    act.append(a);
    say(T.previewHelp);
  } else if (isAndroid) {
    setMode('preview', T.modePreview);
    if (inAppBrowser) {
      const u = location.href.replace(/^https:\/\//, '');
      const a = link(T.openChrome, `intent://${u}#Intent;scheme=https;package=com.android.chrome;end`, 'primary');
      act.append(a);
      say(T.inApp);
    } else {
      // Scene Viewer also needs ARCore; if missing it returns here with ?noar=1
      const back = new URL(location.href); back.searchParams.set('noar', '1');
      const file = new URL(dish.glb, ROOT).href;
      const sv = 'intent://arvr.google.com/scene-viewer/1.0?file=' + encodeURIComponent(file) +
        '&mode=ar_only&resizable=false&title=' + encodeURIComponent(name) +
        '#Intent;scheme=https;package=com.google.ar.core;action=android.intent.action.VIEW;S.browser_fallback_url=' +
        encodeURIComponent(back.href) + ';end;';
      if (!params.has('noar')) act.append(link(T.tryScene, sv, 'secondary'));
      say(params.has('noar') ? T.sceneFailed : T.noXR);
    }
  } else {
    setMode('preview', T.modePreview);
    say(T.desktop);
  }
  if (debug) $('#mode').textContent += ` · xr=${xr} ql=${!!quickLook} inapp=${inAppBrowser}`;
}

function button(text, cls) {
  const b = document.createElement('button');
  b.className = 'btn ' + cls;
  b.textContent = text;
  return b;
}
function link(text, href, cls) {
  const a = document.createElement('a');
  a.className = 'btn ' + cls;
  a.href = href;
  a.textContent = text;
  return a;
}

// Overlay shown inside the AR session (WebXR DOM overlay): one status line, Reset, Close.
function arUI() {
  const status = $('#xr-status'), reset = $('#xr-reset'), exit = $('#xr-exit'), hud = $('#xr-hud'), copy = $('#xr-copy');
  reset.textContent = T.reset;
  exit.textContent = '✕';
  exit.setAttribute('aria-label', T.exit);
  copy.textContent = T.copy;
  hud.hidden = copy.hidden = !debug;
  let cur = '', placedAt = 0, reportFn = null;
  const text = { scanning: T.scanning, ready: T.ready, placed: T.placed, lost: T.lost, 'lost-long': T.lostLong };
  let lastHud = 0;
  return {
    state(s) {
      if (s === 'placed' && cur !== 'placed' && !placedAt) placedAt = performance.now();
      if (s === 'scanning') placedAt = 0;
      const msg = s === 'placed' && placedAt && performance.now() - placedAt > 3500 ? '' : text[s];
      if (s !== cur || status.textContent !== msg) {
        cur = s;
        status.textContent = msg;
        status.hidden = !msg;
        reset.hidden = !(s === 'placed' || s === 'lost' || s === 'lost-long') || !placedAt;
        status.className = 'status ' + s;
      }
    },
    note(m) { status.textContent = m; status.hidden = false; },
    onReset(f) { reset.onclick = () => { placedAt = 0; f(); }; },
    onExit(f) { exit.onclick = f; },
    onReport(f) {
      reportFn = f;
      copy.onclick = async () => {
        const txt = JSON.stringify(reportFn(), null, 1);
        try { await navigator.clipboard.writeText(txt); copy.textContent = T.copied; } catch { hud.textContent = txt; }
        setTimeout(() => (copy.textContent = T.copy), 1500);
      };
    },
    debug(m, x) {
      const now = performance.now();
      if (now - lastHud < 250) return;
      lastHud = now;
      hud.textContent =
        `fps ${m.fps.toFixed(0)}  phase ${x.phase}  anchor ${x.anchor ? (m.anchorTracked ? 'tracked' : 'NOT tracked') : 'none'}\n` +
        `pose jitter ${m.jitterMm.toFixed(2)} mm  motion(2s) ${m.motionMm.toFixed(0)} mm\n` +
        `anchor shift ${m.anchorShiftMm.toFixed(1)} mm  max step ${(m.anchorMaxStep * 1000).toFixed(1)} mm\n` +
        `lost ${m.trackingLostEvents}x  dist ${m.dist ? (m.dist * 100).toFixed(0) : '-'} cm  elev ${m.elev ? m.elev.toFixed(0) : '-'}°\n` +
        `360: ${m.sectors.map(v => (v ? '■' : '□')).join('')}  taps ignored ${m.tapsIgnored}  light ${x.lightEstimated ? 'ARCore' : 'default'}`;
    },
  };
}

function showReport(rep) {
  const pre = $('#report');
  pre.hidden = false;
  pre.textContent = JSON.stringify(rep, null, 1);
}

main().catch(e => { say('Error: ' + (e.message || e)); console.error(e); });
