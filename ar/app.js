// Real Menu AR: one page per dish, any restaurant.
//   URL: ar/?r=<restaurant>&d=<dish>[&lang=ar][&debug=1]   (Burger15.html presets r=demo, d=burger15)
// Picks the strongest AR path the phone really has and says which one it is:
//   1. Android Chrome + ARCore  -> WebXR immersive-ar in this page (world tracking + anchor)
//   2. iPhone / iPad            -> Apple AR Quick Look (native ARKit world tracking)
//   3. any other phone          -> live camera view (camview.js): turns with the phone, does not track walking
//   4. computer                 -> interactive 3D preview + QR code to open the dish on a phone
import { loadDish, setDishOpacity } from './dish.js';
import { startViewer } from './viewer3d.js';
import { xrSupported, startAR } from './xr.js';
import { cameraAvailable, startCameraView } from './camview.js';
import { lang, pick, num, price, langLink } from './lang.js';

const ROOT = new URL('../', import.meta.url);
const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const boot = document.querySelector('script[data-dish]')?.dataset || {};
const restaurantId = (params.get('r') || boot.restaurant || 'demo').replace(/[^a-z0-9_-]/gi, '');
const dishId = (params.get('d') || boot.dish || '').replace(/[^a-z0-9_-]/gi, '');
const debug = params.has('debug');

const T = {
  en: {
    loading: 'Loading the dish…',
    viewTable: 'Open camera and place it',
    camStay: 'This phone has no full AR tracking. Stay in your place while the camera is open.',
    camAim: 'Point the camera down at the table',
    camReady: 'Tap to place it',
    camPlaced: 'Drag to turn it, pinch to adjust the size',
    camDenied: 'Camera access is off. Allow the camera for this site in your browser settings, then try again.',
    camNone: 'No camera was found on this device.',
    camFail: 'The camera did not open. Close other apps that use it, then try again.',
    scan: 'Scan with your phone to see it on your table.',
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
    menu: 'Menu',
    inside: "See what's inside",
    close: 'Close the burger',
    cm: 'cm',
    noMenu: 'We could not find this dish. Scan the QR code on your table again.',
    noModel: 'The dish did not load. Check your connection, then reload the page.',
  },
  ar: {
    loading: 'جارٍ تحميل الطبق…',
    viewTable: 'افتح الكاميرا وضعه على طاولتك',
    camStay: 'هذا الهاتف لا يدعم التتبع الكامل، فابقَ في مكانك أثناء فتح الكاميرا.',
    camAim: 'وجّه الكاميرا نحو الطاولة',
    camReady: 'المس الشاشة لوضع الطبق',
    camPlaced: 'اسحب لتدويره، وقرّب بإصبعين لضبط الحجم',
    camDenied: 'الكاميرا غير مسموحة. اسمح بها لهذا الموقع من إعدادات المتصفح ثم حاول مرة أخرى.',
    camNone: 'لم نجد كاميرا في هذا الجهاز.',
    camFail: 'لم تفتح الكاميرا. أغلق التطبيقات الأخرى التي تستخدمها ثم حاول مرة أخرى.',
    scan: 'امسح الرمز بهاتفك لتراه على طاولتك.',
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
    menu: 'القائمة',
    inside: 'شاهد ما بداخله',
    close: 'أغلق البرغر',
    cm: 'سم',
    noMenu: 'لم نجد هذا الطبق. امسح رمز QR الموجود على الطاولة مرة أخرى.',
    noModel: 'لم يتم تحميل الطبق. تحقق من الاتصال ثم أعد تحميل الصفحة.',
  },
}[lang];

// Page furniture is built here so every entry page (ar/, Burger15.html, emulator) stays identical.
$('header').innerHTML = `
  <nav><a id="back"></a><a id="lang"></a></nav>
  <div id="title"><h1 id="dish-name"></h1><p id="price"></p></div>
  <p id="desc"></p>`;
$('footer').innerHTML = `
  <p class="facts"><span id="mode" class="mode"></span><span id="size"></span></p>
  <div id="hint" role="status"></div><div id="actions"></div><p id="credit"></p>`;
langLink($('#lang'));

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
    say(T.noMenu);
    return;
  }
  const name = pick(dish.name);
  $('#dish-name').textContent = name;
  $('#price').textContent = price(dish.price_iqd);
  $('#desc').textContent = pick(dish.desc);
  $('#back').href = new URL(`menu/?r=${restaurantId}&lang=${lang}`, ROOT).href;
  $('#back').textContent = T.menu;
  document.title = `${name} · ${pick(catalog.restaurant.name)}`;
  const css = document.documentElement.style;
  if (dish.color) {
    css.setProperty('--band', dish.color); css.setProperty('--ink', dish.ink);
    css.setProperty('--btn', dish.button); css.setProperty('--btn-ink', dish.button_ink);
    $('meta[name=theme-color]')?.setAttribute('content', dish.color);
  }
  const s = dish.size_cm;
  if (s) $('#size').textContent = `${T.sizeNote}: ${num(Math.round(Math.max(s.width, s.depth)))} × ${num(Math.round(s.height))} ${T.cm}`;
  if (dish.credit) {
    const c = link(dish.credit.text, dish.credit.url, '');
    c.className = ''; c.dir = 'ltr';
    $('#credit').append(c);
  }

  // The menu picture is rendered from the same model, so it stands in while the 3D file downloads.
  let poster = null;
  if (dish.image) {
    poster = document.createElement('img');
    poster.id = 'poster'; poster.alt = ''; poster.src = new URL(dish.image, ROOT).href;
    const mid = ($('#title').getBoundingClientRect().bottom + $('footer').getBoundingClientRect().top) / 2;
    poster.style.top = `${mid}px`;
    $('#stage').append(poster);
  }
  say(T.loading);
  let dishRoot;
  try {
    dishRoot = await loadDish(dish, ROOT, p => say(`${T.loading} ${num(Math.round(p * 100))}%`));
  } catch (e) { console.error(e); say(T.noModel); return; }
  dishRoot.userData.layers.forEach(l => { l.label = pick(l); });
  const viewer = startViewer($('#stage'), dishRoot, () => poster?.remove());   // swap on the first 3D frame
  say('');

  const act = $('#actions');
  let inside = null;
  if (dishRoot.userData.layers.length) {
    inside = button(T.inside, 'secondary');
    inside.setAttribute('aria-pressed', 'false');
    inside.onclick = () => {
      const on = inside.getAttribute('aria-pressed') !== 'true';
      inside.setAttribute('aria-pressed', on);
      inside.textContent = on ? T.close : T.inside;
      document.body.classList.toggle('open', on);
      viewer.setOpen(on);
    };
    act.append(inside);
  }
  const closeInside = () => {                 // AR always shows the closed, real-size dish
    if (!inside) return;
    inside.setAttribute('aria-pressed', 'false');
    inside.textContent = T.inside;
    document.body.classList.remove('open');
    viewer.closeNow();
  };
  function cameraButton(cls) {
    if (!cameraAvailable()) return null;
    const b = button(T.viewTable, cls);
    b.id = 'open-camera';
    b.onclick = async () => {
      b.disabled = true;
      const back = () => {
        document.body.classList.remove('in-ar');
        setDishOpacity(dishRoot, 1);
        viewer.resume();
        b.disabled = false;
      };
      try {
        closeInside();
        viewer.pause();
        const view = await startCameraView({
          dishRoot,
          overlay: $('#xr-overlay'),
          ui: arUI({ scanning: T.camAim, ready: T.camReady, placed: T.camPlaced }),
          onEnd: back,
        });
        document.body.classList.add('in-ar');
        if (debug) window.__cam = view;
      } catch (e) {
        console.error(e);
        back();
        say(e.name === 'NotAllowedError' ? T.camDenied : e.name === 'NotFoundError' ? T.camNone : T.camFail);
      }
    };
    return b;
  }
  const xr = isAndroid && !inAppBrowser && await xrSupported();

  if (xr) {
    setMode('live', T.modeXR);
    const btn = button(T.viewTable, 'primary');
    btn.onclick = async () => {
      btn.disabled = true;
      closeInside();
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
        const cam = !$('#open-camera') && cameraButton('primary');   // full AR refused to start: still show it on the camera
        if (cam) btn.replaceWith(cam);
      }
    };
    act.prepend(btn);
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
    act.prepend(a);
    say(T.previewHelp);
  } else if (isAndroid || isIOS) {
    setMode('preview', T.modePreview);
    const cam = cameraButton('primary');
    say(cam ? T.camStay : T.noXR);
    if (inAppBrowser && isAndroid) {
      const u = location.href.replace(/^https:\/\//, '');
      act.prepend(link(T.openChrome, `intent://${u}#Intent;scheme=https;package=com.android.chrome;end`, cam ? 'secondary' : 'primary'));
      say(T.inApp);
    } else if (isAndroid && !('xr' in navigator)) {
      // A browser without WebXR on a phone that may still have ARCore: offer Google's own viewer too.
      // If ARCore is missing it returns here with ?noar=1
      const back = new URL(location.href); back.searchParams.set('noar', '1');
      const file = new URL(dish.glb, ROOT).href;
      const sv = 'intent://arvr.google.com/scene-viewer/1.0?file=' + encodeURIComponent(file) +
        '&mode=ar_only&resizable=false&title=' + encodeURIComponent(name) +
        '#Intent;scheme=https;package=com.google.ar.core;action=android.intent.action.VIEW;S.browser_fallback_url=' +
        encodeURIComponent(back.href) + ';end;';
      if (!params.has('noar')) act.prepend(link(T.tryScene, sv, 'secondary'));
      else if (!cam) say(T.sceneFailed);
    }
    if (cam) act.prepend(cam);
  } else {
    setMode('preview', T.modePreview);
    const code = document.createElement('img');
    code.id = 'code'; code.alt = T.scan; code.src = new URL(`menu/codes/${restaurantId}-${dishId || 'menu'}.svg`, ROOT).href;
    code.onload = () => { $('footer').prepend(code); say(T.scan); };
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
function arUI(own) {
  const status = $('#xr-status'), reset = $('#xr-reset'), exit = $('#xr-exit'), hud = $('#xr-hud'), copy = $('#xr-copy');
  reset.textContent = T.reset;
  exit.textContent = '✕';
  exit.setAttribute('aria-label', T.exit);
  copy.textContent = T.copy;
  hud.hidden = copy.hidden = !debug || !!own;
  let cur = '', placedAt = 0, reportFn = null;
  const text = { scanning: T.scanning, ready: T.ready, placed: T.placed, lost: T.lost, 'lost-long': T.lostLong, ...own };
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
