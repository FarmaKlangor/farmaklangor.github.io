/* BioFarmLab Wiedza: first-party consent and analytics. No third-party tags before opt-in. */
(function () {
  'use strict';
  if (window.__bflKnowledgeConsentLoaded) return;
  window.__bflKnowledgeConsentLoaded = true;

  var KEY = 'bfl_analytics_consent';
  var MAX_AGE = 60 * 60 * 24 * 365;
  var GTM_ID = 'GTM-T99HRRTV';
  var CLARITY_ID = 'yjkcv3h47s';
  var GA4_ID = 'G-DZKS3QW6BM'; // Google tag currently configured for BioFarmLab checkout in public GTM container.
  var started = false;
  var initialized = false;
  var panel = null;
  var trigger = null;
  var locale = (document.documentElement.lang || 'pl').split('-')[0].toLowerCase();
  var copy = {
    pt:{title:'Privacidade e estatísticas',body:'Com a sua autorização, usamos Google Analytics e Microsoft Clarity para compreender quais os artigos que ajudam os leitores. Sem autorização, estas ferramentas não são carregadas.',yes:'Aceitar',no:'Recusar',settings:'Preferências de cookies'},
    pl: {
      title: 'Prywatność i analityka',
      body: 'Za Twoją zgodą używamy Google Analytics i Microsoft Clarity, aby sprawdzać, które artykuły pomagają czytelnikom. Bez zgody nie uruchamiamy tych narzędzi.',
      yes: 'Zgadzam się',
      no: 'Odrzucam',
      settings: 'Ustawienia cookies'
    },
    en: {
      title: 'Privacy and analytics',
      body: 'With your permission, we use Google Analytics and Microsoft Clarity to understand which articles help readers. Without consent, these tools do not load.',
      yes: 'Accept',
      no: 'Decline',
      settings: 'Cookie settings'
    },
    de: {
      title: 'Datenschutz und Analyse',
      body: 'Mit deiner Einwilligung nutzen wir Google Analytics und Microsoft Clarity, um zu erfahren, welche Artikel hilfreich sind. Ohne Zustimmung laden diese Dienste nicht.',
      yes: 'Akzeptieren',
      no: 'Ablehnen',
      settings: 'Cookie-Einstellungen'
    },
    fr: {
      title: 'Confidentialité et statistiques',
      body: 'Avec votre accord, nous utilisons Google Analytics et Microsoft Clarity pour comprendre quels articles sont utiles. Sans accord, ces outils ne se chargent pas.',
      yes: 'Accepter',
      no: 'Refuser',
      settings: 'Paramètres des cookies'
    },
    it: {
      title: 'Privacy e analisi',
      body: 'Con il tuo consenso utilizziamo Google Analytics e Microsoft Clarity per capire quali articoli sono utili. Senza consenso questi strumenti non si caricano.',
      yes: 'Accetto',
      no: 'Rifiuto',
      settings: 'Impostazioni cookie'
    },
    es: {
      title: 'Privacidad y analítica',
      body: 'Con tu consentimiento usamos Google Analytics y Microsoft Clarity para saber qué artículos son útiles. Sin consentimiento, estas herramientas no se cargan.',
      yes: 'Aceptar',
      no: 'Rechazar',
      settings: 'Configuración de cookies'
    }
  };
  var t = copy[locale] || copy.pl;

  function getCookie() {
    try {
      var parts = document.cookie.split(';');
      for (var i = 0; i < parts.length; i++) {
        var s = parts[i].trim();
        if (s.indexOf(KEY + '=') === 0) {
          var v = decodeURIComponent(s.substring(KEY.length + 1));
          if (v === 'granted' || v === 'denied') return v;
        }
      }
    } catch (_) {}
    return null;
  }
  function getConsent() {
    var cookie = getCookie();
    if (cookie) return cookie;
    try {
      var v = window.localStorage.getItem(KEY);
      return v === 'granted' || v === 'denied' ? v : null;
    } catch (_) {
      return null;
    }
  }
  function saveConsent(v) {
    var domain = location.hostname === 'biofarmlab.pl' ||
      location.hostname.endsWith('.biofarmlab.pl') ?
      '; Domain=.biofarmlab.pl' : '';
    var secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = KEY + '=' + encodeURIComponent(v) + domain +
      '; Path=/; Max-Age=' + MAX_AGE + '; SameSite=Lax' + secure;
    try { window.localStorage.setItem(KEY, v); } catch (_) {}
  }
  function gtag() {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(arguments);
  }
  function initConsent() {
    if (initialized) return;
    initialized = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = window.gtag || gtag;
    window.gtag('consent', 'default', {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    });
  }
  function updateConsent(v) {
    initConsent();
    window.gtag('consent', 'update', {
      analytics_storage: v,
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied'
    });
    if (started && typeof window.clarity === 'function') {
      window.clarity('consentv2', {
        ad_Storage: 'denied',
        analytics_Storage: v
      });
      if (v === 'denied') window.clarity('consent', false);
    }
  }
  function startGa4() {
    if (window.__bflKnowledgeGa4Started) return;
    window.__bflKnowledgeGa4Started = true;
    // The published GTM container's GA4 tags have host-bound triggers for the checkout
    // domain, not wiedza.biofarmlab.pl. Configure the same GA4 destination directly here.
    window.gtag('js', new Date());
    window.gtag('config', GA4_ID, { send_page_view: true });
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA4_ID);
    document.head.appendChild(script);
  }

  // One shared sender for prose links, buttons and all published languages.
  // Offer clicks remain clicks: this script never emits begin_checkout or purchase.
  function classifyDestination(url) {
    var host = url.hostname.replace(/^www\./, '').toLowerCase();
    var path = url.pathname.toLowerCase().replace(/\/+$/, '');
    if (host === 'livingsoilshortcut.com' && (path === '' || /^\/(en|de|fr|es|it|pt)$/.test(path))) {
      return { type: 'course', product: 'living-soil-shortcut' };
    }
    if (host === 'northerninstinct.pl' && path === '/szczeniak-w-domu') return { type: 'product', product: 'northern-instinct' };
    if (host !== 'biofarmlab.pl') return null;
    if (/^\/living-soil-shortcut-(en|de|fr|es|it|pt)$/.test(path)) return { type: 'course', product: 'living-soil-shortcut' };
    if (path === '/zywagleba' || path === '/zywagleba/kurs' || path === '/kurs+online') return { type: 'course', product: 'zywa-gleba' };
    if (/^\/(?:[a-z]{2}\/)?modernheat$/.test(path)) return { type: 'product', product: 'modern-heat' };
    if (path === '/out-of-the-box/tezy') return { type: 'product', product: 'debatownia' };
    if (path === '/out-of-the-box') return { type: 'product', product: 'out-of-the-box' };
    if (/^\/(?:laboratorium|badanie-gleby-lub-kompostu|en\/badania-en|(?:en\/)?procedura-pobierania-probek(?:-en)?)$/.test(path)) return { type: 'lab', product: 'laboratory' };
    if (/^\/(?:maszyny(?:-[23])?|machines-(?:en|fr|cz)(?:-2)?|maschinen-de|machine-it|machines_es|przewracarka-kompostu-(?:10|40)kw|en\/windrow-turner-(?:10-kw|40kw))$/.test(path)) return { type: 'machine', product: 'machines' };
    var products = { '/homestead':'homestead', '/termometr-do-kompostu':'thermometer', '/warsztaty':'workshops', '/warsztaty-kompostowe':'workshops', '/warsztaty-glebowa-siec-pokarmowa':'workshops', '/konsultacje-online':'workshops', '/koszulka-just-compost':'merchandise', '/gadzety':'merchandise', '/ebook':'ebook' };
    if (products[path]) return { type: 'product', product: products[path] };
    if (path.indexOf('/worek-na-herbatke-') === 0) return { type: 'product', product: 'compost-bags' };
    return null;
  }

  function trackKnowledgeEvent(event) {
    var target = event.target && (event.target.nodeType === 3 ? event.target.parentElement : event.target);
    var link = target && target.closest ? target.closest('a[href]') : null;
    if (!link) return;
    var url;
    try { url = new URL(link.href, location.href); } catch (_) { return; }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
    var destination = classifyDestination(url);
    var context = link.closest('[data-article-slug]') || document.querySelector('article[data-article-slug]');
    var contextData = context ? context.dataset : {};
    var articleSlug = link.dataset.articleSlug || contextData.articleSlug || '';
    var articleLanguage = link.dataset.articleLanguage || contextData.articleLanguage || document.documentElement.lang;
    var destinationHost = url.hostname.replace(/^www\./, '').toLowerCase();
    var trustedDestination = ['biofarmlab.pl', 'wiedza.biofarmlab.pl', 'livingsoilshortcut.com'].indexOf(destinationHost) !== -1;
    // Pass campaign labels, never user identifiers, through our own destinations.
    // This URL-only attribution works without analytics cookies or storage.
    if (trustedDestination) {
      var originCampaign = new URLSearchParams(location.search);
      ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','utm_id'].forEach(function (key) {
        var value = originCampaign.get(key);
        if (value) url.searchParams.set(key, value);
      });
      if (destination) {
        if (!url.searchParams.has('utm_source')) url.searchParams.set('utm_source', 'biofarmlab');
        if (!url.searchParams.has('utm_medium')) url.searchParams.set('utm_medium', 'knowledge');
        if (!url.searchParams.has('utm_campaign')) url.searchParams.set('utm_campaign', destination.product.replace(/-/g, '_'));
        if (articleSlug && !url.searchParams.has('utm_content')) url.searchParams.set('utm_content', articleSlug);
      }
      link.href = url.toString();
    }
    // Refusal and undecided consent must not queue clicks for later replay.
    if (getConsent() !== 'granted' || typeof window.gtag !== 'function') return;
    var eventName = link.dataset.event || (destination && 'knowledge_' + destination.type + '_click');
    if (!/^knowledge_[a-z0-9_]+$/.test(eventName || '')) return;
    var payload = {
      send_to: GA4_ID,
      transport_type: 'beacon',
      article_slug: articleSlug,
      article_language: articleLanguage,
      article_category: link.dataset.articleCategory || contextData.articleCategory || '',
      article_url: location.origin + location.pathname,
      product_id: destination ? destination.product : '',
      destination_type: link.dataset.destinationType || (destination && destination.type) || '',
      destination_slug: link.dataset.destinationSlug || '',
      destination_url: url.origin + url.pathname,
      link_url: url.origin + url.pathname,
      link_domain: url.hostname
    };
    window.gtag('event', eventName, payload);
  }

  function startTracking() {
    if (started) return;
    started = true;
    window.__bflKnowledgeTrackingStarted = true;
    window.clarity = window.clarity || function () {
      (window.clarity.q = window.clarity.q || []).push(arguments);
    };
    window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' });
    // Required Google Tag Manager page-load event; tags using All Pages rely on gtm.js.
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
    var gtm = document.createElement('script');
    gtm.async = true;
    gtm.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(GTM_ID);
    document.head.appendChild(gtm);
    var clarity = document.createElement('script');
    clarity.async = true;
    clarity.src = 'https://www.clarity.ms/tag/' + encodeURIComponent(CLARITY_ID);
    document.head.appendChild(clarity);
    startGa4();
  }
  function hidePanel() {
    if (panel) panel.hidden = true;
  }
  function setConsent(v) {
    if (v !== 'granted' && v !== 'denied') return;
    saveConsent(v);
    updateConsent(v);
    if (v === 'granted') startTracking();
    hidePanel();
    if (v === 'denied' && started) {
      // Unload previously activated scripts immediately after withdrawing consent.
      location.reload();
    }
  }

  window.BioFarmLabConsent = {
    getAnalyticsConsent: getConsent,
    grantAnalytics: function () { setConsent('granted'); },
    denyAnalytics: function () { setConsent('denied'); },
    showSettings: function () { if (panel) panel.hidden = false; }
  };
  window.addEventListener('bfl:analytics-consent', function (e) {
    setConsent(e.detail && e.detail.granted ? 'granted' : 'denied');
  });

  installDebugNetworkCapture();
  initConsent();
  document.addEventListener('click', trackKnowledgeEvent);
  if (getConsent() === 'granted') {
    updateConsent('granted');
    startTracking();
  }

  function element(tag, text, cls) {
    var el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function installDebugNetworkCapture() {
    var enabled = false;
    try { enabled = new URLSearchParams(location.search).get('bfl_debug') === '1'; }
    catch (_) {}
    if (!enabled) return;
    var attempts = window.__bflAnalyticsOutboundAttempts = [];
    function record(url, method) {
      try {
        var u = new URL(String(url), location.href);
        if (/google-analytics\.com|clarity\.ms/i.test(u.hostname)) {
          attempts.push(method + ' ' + u.hostname + u.pathname);
        }
      } catch (_) {}
    }
    if (typeof window.fetch === 'function') {
      var originalFetch = window.fetch;
      window.fetch = function (input) {
        record(typeof input === 'string' ? input : input && input.url, 'fetch');
        return originalFetch.apply(this, arguments);
      };
    }
    if (window.navigator && typeof window.navigator.sendBeacon === 'function') {
      try {
        var originalBeacon = window.navigator.sendBeacon.bind(window.navigator);
        window.navigator.sendBeacon = function (url, data) {
          record(url, 'beacon');
          return originalBeacon(url, data);
        };
      } catch (_) {}
    }
    if (window.XMLHttpRequest && window.XMLHttpRequest.prototype) {
      var originalOpen = window.XMLHttpRequest.prototype.open;
      window.XMLHttpRequest.prototype.open = function (method, url) {
        record(url, 'xhr');
        return originalOpen.apply(this, arguments);
      };
    }
  }

  function showDiagnosticsIfRequested() {
    var enabled = false;
    try { enabled = new URLSearchParams(location.search).get('bfl_debug') === '1'; }
    catch (_) {}
    if (!enabled) return;
    var diagnostics = element('pre', null, 'bfl-knowledge-debug');
    diagnostics.id = 'bfl-knowledge-debug';
    diagnostics.setAttribute('aria-live', 'polite');
    diagnostics.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;' +
      'font:12px/1.5 ui-monospace,monospace;background:#f4f5ef;color:#20372d;' +
      'border:1px solid #214d37;padding:14px;margin:16px auto;max-width:750px;';
    document.body.appendChild(diagnostics);
    function render() {
      var scripts = Array.from(document.querySelectorAll('script[src]'))
        .map(function (x) { return x.src; });
      var resources = [];
      try { resources = performance.getEntriesByType('resource').map(function (x) { return x.name; }); }
      catch (_) {}
      function scriptExists(part) { return scripts.some(function (x) { return x.indexOf(part) !== -1; }); }
      function requestExists(part) { return resources.some(function (x) { return x.indexOf(part) !== -1; }); }
      function requestCount(part) { return resources.filter(function (x) { return x.indexOf(part) !== -1; }).length; }
      diagnostics.textContent = [
        'BioFarmLab Knowledge — analytics diagnostic (requests observed, not provider confirmations)',
        'Consent: ' + (getConsent() || 'not decided'),
        'GTM node: ' + scriptExists('/gtm.js?id=' + GTM_ID),
        'GTM resource: ' + requestExists('/gtm.js?id=' + GTM_ID),
        'Google GA4 node: ' + scriptExists('/gtag/js?id=' + GA4_ID),
        'Google GA4 resource: ' + requestExists('/gtag/js?id=' + GA4_ID),
        'GA4 collect requests: ' + requestCount('google-analytics.com/g/collect'),
        'Clarity node: ' + scriptExists('clarity.ms/tag/' + CLARITY_ID),
        'Clarity resource: ' + requestExists('clarity.ms/tag/' + CLARITY_ID),
        'Clarity API calls: ' + resources.filter(function (x) { return /clarity\.ms\/(collect|c\.gif|e\/)/.test(x); }).length,
        'Google Tag Manager init: ' + (window.dataLayer || []).some(function (x) { return x && x.event === 'gtm.js'; }),
        'GA4 config queued: ' + (window.dataLayer || []).some(function (x) { return x && x[0] === 'config' && x[1] === GA4_ID; }),
        'GTM container active: ' + !!(window.google_tag_manager && window.google_tag_manager[GTM_ID]),
        'GA4 cookie present: ' + /(?:^|;\\s*)_ga=/.test(document.cookie),
        'Clarity cookie present: ' + /(?:^|;\\s*)_clck=/.test(document.cookie),
        'Tracked outgoing requests: ' + (window.__bflAnalyticsOutboundAttempts || []).join(' | ')
      ].join('\n');
    }
    render();
    window.addEventListener('click', function () { setTimeout(render, 250); setTimeout(render, 3500); });
    setTimeout(render, 2000);
    setTimeout(render, 7000);
  }

  function makeUI() {
    var style = document.createElement('style');
    style.textContent =
      '.bfl-consent{position:fixed;z-index:2147483000;left:12px;right:12px;bottom:12px;' +
      'max-width:650px;margin:auto;padding:20px 22px;background:#f7f5ee;color:#20372d;' +
      'border:1px solid #ccd7c9;border-radius:12px;box-shadow:0 8px 36px #122d2040;' +
      'font:15px/1.5 system-ui,sans-serif;box-sizing:border-box}' +
      '.bfl-consent[hidden]{display:none!important}' +
      '.bfl-consent h2{font:600 19px/1.3 system-ui,sans-serif;margin:0 0 7px}' +
      '.bfl-consent p{font:14px/1.5 system-ui,sans-serif;margin:0 0 15px}' +
      '.bfl-consent-actions{display:flex;gap:12px;flex-wrap:wrap}' +
      '.bfl-consent button{cursor:pointer;min-width:125px;border:1px solid #214d37;' +
      'border-radius:6px;padding:10px 14px;font:600 14px system-ui,sans-serif}' +
      '.bfl-consent-yes{background:#214d37;color:#fff}' +
      '.bfl-consent-no{background:transparent;color:#214d37}' +
      '.bfl-consent-manage{border:none;background:transparent;cursor:pointer;' +
      'text-decoration:underline;color:inherit;padding:5px;font:13px system-ui,sans-serif}' +
      '@media(max-width:420px){.bfl-consent{padding:15px}.bfl-consent-actions button{flex:1}}';
    document.head.appendChild(style);

    panel = element('section', null, 'bfl-consent');
    panel.id = 'bfl-knowledge-consent';
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', t.title);
    var title = element('h2', t.title);
    var description = element('p', t.body);
    var actions = element('div', null, 'bfl-consent-actions');
    var no = element('button', t.no, 'bfl-consent-no');
    var yes = element('button', t.yes, 'bfl-consent-yes');
    no.type = yes.type = 'button';
    no.addEventListener('click', function () { setConsent('denied'); });
    yes.addEventListener('click', function () { setConsent('granted'); });
    actions.appendChild(no);
    actions.appendChild(yes);
    panel.appendChild(title);
    panel.appendChild(description);
    panel.appendChild(actions);
    panel.hidden = getConsent() !== null;
    document.body.appendChild(panel);

    trigger = element('button', t.settings, 'bfl-consent-manage');
    trigger.type = 'button';
    trigger.setAttribute('aria-controls', panel.id);
    trigger.addEventListener('click', function () {
      panel.hidden = false;
      no.focus();
    });
    var footer = document.querySelector('.footer-inner') || document.querySelector('footer') || document.body;
    footer.appendChild(trigger);
  }
  function initUI() {
    makeUI();
    showDiagnosticsIfRequested();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initUI);
  else initUI();
})();
