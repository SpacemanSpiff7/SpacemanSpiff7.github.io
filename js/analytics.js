/* Shared GA4 analytics module — simonelongo.com
   Consent first: the Google tag loads only after the visitor accepts the
   banner below. Also provides content grouping and the sa() event helper.
   Any element with a data-cookie-settings attribute reopens the banner.
   Counts play in The SL Cut from the game's own slcut:play event.
   Reading the numbers: docs/analytics-reporting.md
   Load with: <script defer src="/js/analytics.js?v=3"></script>            */

window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}

(function() {
  var MEASUREMENT_ID = 'G-P9G5CS83DZ';
  var CONSENT_KEY = 'site_cookie_consent';     // 'granted' or 'denied'

  // 1. Guard: a page that loads its own Google tag (CurlBro) also asks for itself
  if (document.querySelector('script[src*="googletagmanager.com/gtag/js"]')) return;

  var measuring = false;   // consent is granted right now
  var tagLoaded = false;   // gtag.js has been added to this page
  var banner = null;       // the open banner, if any
  var returnFocus = null;  // where focus was when Cookie settings opened it
  var DISABLE = 'ga-disable-' + MEASUREMENT_ID;   // Google's switch: blocks every hit
  var played = {};         // play this page load has already announced (section 9)
  var waiting = [];        // play announced before the banner was answered; null once it is

  // 2. Event helper with 500ms debounce per event name. Silent without consent.
  var timers = {};
  window.sa = function(name, params) {
    if (!measuring || timers[name]) return;
    timers[name] = true;
    gtag('event', name, params || {});
    setTimeout(function() { delete timers[name]; }, 500);
  };

  function contentGroup() {
    var p = location.pathname.replace(/index\.html$/, '').replace(/([^/])$/, '$1/');
    var groups = {
      '/': 'homepage',
      '/curlbro/': 'app',
      '/fakejira/': 'app',
      '/traffic-therapy/': 'game',
      '/sl-cut/': 'game',
      '/grocery-project-files/seasonal-produce/web/': 'app'
    };
    return groups[p]
      || (p.indexOf('/guide') !== -1 ? 'guide' : null)
      || (p.indexOf('running-game') !== -1 ? 'game' : null)
      || (p.indexOf('consulting') !== -1 ? 'landing' : null)
      || (p.indexOf('spine-editor') !== -1 ? 'tool' : null)
      || (p.indexOf('stone-fruit') !== -1 ? 'guide' : null)
      || (p.indexOf('/tools/') !== -1 ? 'tool' : 'other');
  }

  // 3. Start measuring. Consent covers analytics only: ad signals stay denied.
  function start() {
    if (measuring) return;
    measuring = true;
    if (tagLoaded) {
      // Accepted again after withdrawing on this page
      window[DISABLE] = false;
      gtag('consent', 'update', { analytics_storage: 'granted' });
      return;
    }
    tagLoaded = true;
    gtag('consent', 'default', {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'granted'
    });
    var gtagScript = document.createElement('script');
    gtagScript.async = true;
    gtagScript.src = 'https://www.googletagmanager.com/gtag/js?id=' + MEASUREMENT_ID;
    document.head.appendChild(gtagScript);
    gtag('js', new Date());
    gtag('config', MEASUREMENT_ID, { content_group: contentGroup() });
    // Play that began while the banner was still open is counted now, once
    var held = waiting || [];
    waiting = null;
    held.forEach(function(entry) { gtag('event', entry[0], entry[1]); });
  }

  // 4. Withdrawal: stop sending and remove the cookies Analytics set. Denying
  // consent alone is not enough: a loaded tag would keep sending cookieless hits.
  function stop() {
    measuring = false;
    waiting = null;
    window[DISABLE] = true;
    gtag('consent', 'update', { analytics_storage: 'denied' });
    var labels = location.hostname.split('.');
    document.cookie.split(';').forEach(function(part) {
      var name = part.split('=')[0].trim();
      if (name !== '_ga' && name.indexOf('_ga_') !== 0) return;
      document.cookie = name + '=; Max-Age=0; path=/';
      for (var i = 0; i < labels.length - 1; i++) {
        document.cookie = name + '=; Max-Age=0; path=/; domain=.' + labels.slice(i).join('.');
      }
    });
  }

  // A refusal also drops any play held while the banner was open
  function refuse() {
    waiting = null;
    if (measuring) stop();
  }

  function decision() {
    // Global Privacy Control (CCPA/GPC) is a refusal: do not ask, do not measure
    if (navigator.globalPrivacyControl) return 'denied';
    try {
      var value = localStorage.getItem(CONSENT_KEY);
      return value === 'granted' || value === 'denied' ? value : null;
    } catch (e) {
      return null;
    }
  }

  function closeBanner() {
    if (banner) banner.remove();
    banner = null;
    if (returnFocus && returnFocus.isConnected) returnFocus.focus();
    returnFocus = null;
  }

  // 5. Consent banner. A shadow root keeps every page's own CSS out of it.
  function openBanner(takeFocus) {
    if (banner) return;
    var host = document.createElement('site-consent');
    host.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483000;display:flex;' +
      'justify-content:center;padding:12px;padding-bottom:calc(12px + env(safe-area-inset-bottom, 0px));' +
      'pointer-events:none;';
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    var signalled = !!navigator.globalPrivacyControl;
    root.innerHTML =
      '<style>' +
      '.consent{pointer-events:auto;box-sizing:border-box;width:100%;max-width:600px;display:flex;flex-wrap:wrap;' +
        'align-items:center;gap:12px 16px;padding:14px 16px;background:rgba(0,0,0,0.92);color:rgba(255,255,255,0.86);' +
        'border:1px solid rgba(255,255,255,0.28);border-radius:12px;text-align:left;letter-spacing:normal;' +
        'text-transform:none;font:14px/1.45 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;' +
        '-webkit-user-select:text;user-select:text;}' +
      '.consent p{flex:1 1 260px;margin:0;}' +
      '.consent a{color:#fff;text-decoration:underline;text-underline-offset:2px;}' +
      '.consent div{display:flex;flex:0 0 auto;gap:8px;margin-left:auto;}' +
      '.consent button{min-width:88px;min-height:44px;margin:0;padding:0 16px;font:inherit;font-weight:600;color:#fff;' +
        'background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.45);border-radius:10px;cursor:pointer;}' +
      '.consent button:hover{background:rgba(255,255,255,0.18);}' +
      '.consent a:focus-visible,.consent button:focus-visible{outline:2px solid #00FFFF;outline-offset:2px;}' +
      '@media (max-width:480px){.consent div{width:100%;}.consent button{flex:1;}}' +
      '</style>' +
      '<section class="consent" aria-label="Cookie consent">' +
      (signalled
        ? '<p>Your browser sends a Global Privacy Control signal, so analytics stays off on this site.</p>' +
          '<div><button type="button" data-consent="close">Close</button></div>'
        : '<p>This site uses Google Analytics cookies to count visits. Analytics stays off unless you accept. ' +
          '<a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">' +
          'How Google uses this data</a></p>' +
          '<div><button type="button" data-consent="denied">Reject</button>' +
          '<button type="button" data-consent="granted">Accept</button></div>') +
      '</section>';

    function stopBubble(event) { event.stopPropagation(); }
    host.addEventListener('pointerdown', stopBubble);
    host.addEventListener('mousedown', stopBubble);
    host.addEventListener('dblclick', stopBubble);
    host.addEventListener('click', stopBubble);

    root.addEventListener('click', function(event) {
      var choice = event.target && event.target.getAttribute && event.target.getAttribute('data-consent');
      if (!choice) return;
      closeBanner();
      if (choice === 'close') return;
      try { localStorage.setItem(CONSENT_KEY, choice); } catch (e) { /* asked again on the next page */ }
      if (choice === 'granted') start();
      else refuse();
    });

    // Early in the document, so keyboard and screen-reader users reach it soon
    document.body.insertBefore(host, document.body.firstChild);
    banner = host;
    if (takeFocus) {
      returnFocus = document.activeElement;
      root.querySelector('button').focus();
    }
  }

  // 6. Pages with global shortcuts (The SL Cut drives on Enter) must not react to
  // the keys that work the banner. Registered now, in the capture phase, so it
  // runs before listeners a page adds later. Other keys still reach the page.
  function shield(event) {
    if (!banner || !event.composedPath || event.composedPath().indexOf(banner) === -1) return;
    var key = event.key;
    if (key === 'Enter' || key === ' ' || key === 'Spacebar' || key === 'Tab') event.stopImmediatePropagation();
  }
  window.addEventListener('keydown', shield, true);
  window.addEventListener('keyup', shield, true);

  // 7. Follow an answer given in another tab, or before returning with Back
  function follow() {
    var decided = decision();
    if (decided) closeBanner();
    if (decided === 'granted') start();
    else if (decided === 'denied') refuse();
  }
  window.addEventListener('pageshow', function(event) { if (event.persisted) follow(); });
  window.addEventListener('storage', function(event) { if (event.key === CONSENT_KEY) follow(); });

  // 8. "Cookie settings" controls reopen the banner so the answer can be changed
  document.addEventListener('click', function(event) {
    if (!event.target || !event.target.closest || !event.target.closest('[data-cookie-settings]')) return;
    event.preventDefault();
    openBanner(true);
  });

  // 9. Play in The SL Cut. The game announces on the window when a game is begun
  // or resumed from its menu and when a story mission is completed; it measures
  // nothing itself. A page load counts one start (the first) and each mission
  // once. Only the kind and a mission id that looks like an id are read: nothing
  // else the event carries can reach Google.
  function count(name, params) {
    if (measuring) gtag('event', name, params);
    else if (waiting) waiting.push([name, params]);
  }
  window.addEventListener('slcut:play', function(event) {
    var detail = event && event.detail;
    var kind = detail && detail.kind;
    if (kind === 'new' || kind === 'resume') {
      if (played.start) return;
      played.start = true;
      count(kind === 'new' ? 'slcut_new_game' : 'slcut_resume_game', {});
    } else if (kind === 'mission') {
      var id = detail.mission;
      if (typeof id !== 'string' || id.length > 40 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) return;
      if (played['mission:' + id]) return;
      played['mission:' + id] = true;
      count('slcut_mission_complete', { mission_id: id });
    }
  });

  var decided = decision();
  if (decided === 'granted') start();
  else if (decided === 'denied') refuse();
  else if (document.body) openBanner(false);
  else document.addEventListener('DOMContentLoaded', function() { openBanner(false); });
})();
