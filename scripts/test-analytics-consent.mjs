import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../js/analytics.js', import.meta.url), 'utf8');

// Run the module against the few browser objects it touches.
function load({ storage = {}, gpc = false, pathname = '/', ownTag = false, storageBlocked = false, cookies = [], noBody = false } = {}) {
    const page = { head: [], body: [], windowOn: [], documentOn: {}, store: { ...storage }, jar: [...cookies], expired: [], focused: 0, returned: 0 };
    const element = tag => ({
        tag, style: {}, on: {}, removed: false,
        addEventListener(type, handler) { (this.on[type] ??= []).push(handler); },
        attachShadow() { return (this.root = { ...element('#shadow-root'), querySelector: () => ({ focus() { page.focused += 1; } }) }); },
        remove() { this.removed = true; page.body.splice(page.body.indexOf(this), 1); },
    });
    const body = { firstChild: null, insertBefore(node, before) { assert.equal(before, this.firstChild); page.body.unshift(node); } };
    const context = {
        location: { pathname, hostname: 'simonelongo.com' },
        navigator: { globalPrivacyControl: gpc },
        setTimeout: () => 0,
        localStorage: {
            getItem(key) { if (storageBlocked) throw new Error('blocked'); return page.store[key] ?? null; },
            setItem(key, value) { if (storageBlocked) throw new Error('blocked'); page.store[key] = value; },
        },
        document: {
            querySelector: () => (ownTag ? {} : null),
            createElement: element,
            head: { appendChild: node => page.head.push(node) },
            body: noBody ? null : body,
            activeElement: { isConnected: true, focus() { page.returned += 1; } },
            addEventListener(type, handler) { (page.documentOn[type] ??= []).push(handler); },
            get cookie() { return page.jar.map(name => `${name}=1`).join('; '); },
            set cookie(value) {
                assert.match(value, /=; Max-Age=0; path=\//);
                page.expired.push(value);
                page.jar = page.jar.filter(name => name !== value.split('=')[0]);
            },
        },
        addEventListener(type, handler, capture) { page.windowOn.push({ type, handler, capture: capture === true }); },
    };
    context.window = context;
    vm.runInNewContext(source, context);
    const fire = (type, event = {}) => page.windowOn.filter(entry => entry.type === type).forEach(entry => entry.handler(event));
    return {
        ...page, context, fire,
        get banner() { return page.body[0]; },
        // Plain copies: values made inside the module's realm have their own prototypes.
        sent: () => JSON.parse(JSON.stringify(context.dataLayer.map(entry => [...entry]))),
        choose(value) { page.body[0].root.on.click[0]({ target: { getAttribute: name => (name === 'data-consent' ? value : null) } }); },
        openSettings() {
            let prevented = 0;
            page.documentOn.click[0]({ target: { closest: selector => (selector === '[data-cookie-settings]' ? {} : null) }, preventDefault: () => { prevented += 1; } });
            return prevented;
        },
        bodyArrives() { context.document.body = body; page.documentOn.DOMContentLoaded[0](); },
        focusCount: () => page.focused,
        returnedCount: () => page.returned,
        disabled: () => context['ga-disable-G-P9G5CS83DZ'],
        jarNow: () => page.jar,
    };
}

const granted = [
    'consent', 'default',
    { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' },
];
const tagUrl = 'https://www.googletagmanager.com/gtag/js?id=G-P9G5CS83DZ';

test('a new visitor is asked, and nothing is loaded or queued for Google first', () => {
    const page = load();
    assert.equal(page.body.length, 1);
    assert.match(page.banner.root.innerHTML, /aria-label="Cookie consent"/);
    assert.match(page.banner.root.innerHTML, /data-consent="denied">Reject<.*data-consent="granted">Accept</);
    assert.equal(page.focusCount(), 0);
    assert.deepEqual(page.head, []);
    page.context.sa('game_start');
    assert.deepEqual(page.sent(), []);
    assert.deepEqual(page.store, {});
});

test('accepting stores the choice, loads the tag once, and grants analytics only', () => {
    const page = load({ pathname: '/sl-cut/' });
    const banner = page.banner;
    page.choose('granted');
    assert.deepEqual(page.store, { site_cookie_consent: 'granted' });
    assert.equal(banner.removed, true);
    assert.deepEqual(page.head.map(node => node.src), [tagUrl]);
    const sent = page.sent();
    assert.deepEqual(sent[0], granted);
    assert.equal(sent[1][0], 'js');
    assert.deepEqual(sent[2], ['config', 'G-P9G5CS83DZ', { content_group: 'game' }]);
    page.context.sa('game_start', { level: 1 });
    assert.deepEqual(page.sent()[3], ['event', 'game_start', { level: 1 }]);
});

test('rejecting stores the choice and loads nothing', () => {
    const page = load({ cookies: ['_ga'] });
    const banner = page.banner;
    page.choose('denied');
    assert.deepEqual(page.store, { site_cookie_consent: 'denied' });
    assert.equal(banner.removed, true);
    assert.deepEqual(page.head, []);
    page.context.sa('game_start');
    assert.deepEqual(page.sent(), []);
    // A first refusal removes nothing: a cookie already here is CurlBro's, set under its own consent.
    assert.deepEqual(page.jarNow(), ['_ga']);
    assert.equal(page.disabled(), undefined);
    assert.equal(page.returnedCount(), 0);
});

test('a returning visitor is not asked again', () => {
    const accepted = load({ storage: { site_cookie_consent: 'granted' } });
    assert.equal(accepted.banner, undefined);
    assert.deepEqual(accepted.head.map(node => node.src), [tagUrl]);
    assert.deepEqual(accepted.sent()[0], granted);

    const rejected = load({ storage: { site_cookie_consent: 'denied' } });
    assert.equal(rejected.banner, undefined);
    assert.deepEqual(rejected.head, []);
    assert.deepEqual(rejected.sent(), []);
});

test('the answer can be changed, and withdrawing stops measurement and removes its cookies', () => {
    const page = load({ storage: { site_cookie_consent: 'granted' }, cookies: ['_ga', '_ga_P9G5CS83DZ', 'theme'] });
    assert.equal(page.openSettings(), 1);
    assert.equal(page.body.length, 1);
    assert.equal(page.focusCount(), 1);
    page.openSettings();
    assert.equal(page.body.length, 1);

    page.choose('denied');
    assert.deepEqual(page.store, { site_cookie_consent: 'denied' });
    assert.deepEqual(page.sent().at(-1), ['consent', 'update', { analytics_storage: 'denied' }]);
    // Denied consent alone would leave the loaded tag sending cookieless hits.
    assert.equal(page.disabled(), true);
    // Focus goes back to the control that opened the settings.
    assert.equal(page.returnedCount(), 1);
    assert.deepEqual(page.jarNow(), ['theme']);
    assert(page.expired.includes('_ga=; Max-Age=0; path=/; domain=.simonelongo.com'));
    assert(page.expired.includes('_ga_P9G5CS83DZ=; Max-Age=0; path=/'));
    assert(!page.expired.some(value => value.endsWith('domain=.com')));
    const before = page.sent().length;
    page.context.sa('game_start');
    assert.equal(page.sent().length, before);

    // Accepting again on the same page resumes without loading the tag twice.
    page.openSettings();
    page.choose('granted');
    assert.deepEqual(page.sent().at(-1), ['consent', 'update', { analytics_storage: 'granted' }]);
    assert.equal(page.disabled(), false);
    assert.equal(page.head.length, 1);
    assert.deepEqual(page.store, { site_cookie_consent: 'granted' });
    page.context.sa('game_start');
    assert.deepEqual(page.sent().at(-1), ['event', 'game_start', {}]);
});

test('a click on the banner that is not a choice decides nothing', () => {
    const page = load();
    page.banner.root.on.click[0]({ target: { getAttribute: () => null } });
    page.banner.root.on.click[0]({ target: null });
    assert.equal(page.body.length, 1);
    assert.deepEqual(page.store, {});
    assert.deepEqual(page.head, []);
    // Clicks elsewhere on the page are not cookie settings.
    page.documentOn.click[0]({ target: { closest: () => null }, preventDefault: () => assert.fail('page link blocked') });
    assert.equal(page.body.length, 1);
});

test('CurlBro asks for itself: its answer is neither borrowed nor written', () => {
    const page = load({ storage: { curlbro_cookie_consent: 'granted' } });
    assert.equal(page.body.length, 1);
    assert.deepEqual(page.head, []);
    page.choose('denied');
    assert.deepEqual(page.store, { curlbro_cookie_consent: 'granted', site_cookie_consent: 'denied' });
    assert.deepEqual(page.head, []);
});

test('Global Privacy Control is a refusal that needs no banner, even over a stored yes', () => {
    for (const storage of [{}, { site_cookie_consent: 'granted' }]) {
        const page = load({ gpc: true, storage });
        assert.equal(page.banner, undefined);
        assert.deepEqual(page.head, []);
        assert.deepEqual(page.sent(), []);
        // Cookie settings explains why instead of offering a choice that would be ignored.
        page.openSettings();
        assert.match(page.banner.root.innerHTML, /Global Privacy Control/);
        assert.doesNotMatch(page.banner.root.innerHTML, /data-consent="granted"/);
        page.choose('close');
        assert.equal(page.body.length, 0);
        assert.deepEqual(page.store, storage);
        assert.deepEqual(page.head, []);
    }
});

test('a page with its own Google tag is left alone', () => {
    const page = load({ ownTag: true, storage: { site_cookie_consent: 'granted' } });
    assert.equal(page.banner, undefined);
    assert.deepEqual(page.head, []);
    assert.equal(page.context.sa, undefined);
    assert.deepEqual(page.windowOn, []);
});

test('blocked storage still lets a visitor answer for the current page', () => {
    const page = load({ storageBlocked: true });
    assert.equal(page.body.length, 1);
    page.choose('granted');
    assert.equal(page.head.length, 1);
    assert.equal(page.body.length, 0);
});

test('only the keys that work the banner are kept from a page that listens for shortcuts', () => {
    const page = load();
    // Capture-phase listeners added while the module loads run before any the page adds later.
    assert.deepEqual(page.windowOn.filter(entry => entry.type.startsWith('key')).map(entry => [entry.type, entry.capture]), [['keydown', true], ['keyup', true]]);
    const stopped = (type, key, path) => {
        let count = 0;
        page.fire(type, { key, composedPath: () => path, stopImmediatePropagation: () => { count += 1; } });
        return count;
    };
    const inBanner = [{}, page.banner, {}];
    for (const key of ['Enter', ' ', 'Tab']) {
        assert.equal(stopped('keydown', key, inBanner), 1, key);
        assert.equal(stopped('keyup', key, inBanner), 1, key);
        assert.equal(stopped('keydown', key, [{}, {}]), 0, key);
    }
    // Driving keys still reach the game while focus rests on the banner.
    for (const key of ['w', 'ArrowUp', 'Shift']) assert.equal(stopped('keyup', key, inBanner), 0, key);
    page.choose('denied');
    assert.equal(stopped('keydown', 'Enter', inBanner), 0);
});

test('a page without a body yet shows the banner once the document is ready', () => {
    const page = load({ noBody: true });
    assert.equal(page.body.length, 0);
    page.bodyArrives();
    assert.equal(page.body.length, 1);
    assert.deepEqual(page.head, []);
});

test('an answer given in another tab or before pressing Back is followed', () => {
    const accepted = load();
    accepted.store.site_cookie_consent = 'granted';
    accepted.fire('storage', { key: 'unrelated' });
    accepted.fire('pageshow', { persisted: false });
    assert.equal(accepted.body.length, 1);
    accepted.fire('storage', { key: 'site_cookie_consent' });
    assert.equal(accepted.body.length, 0);
    assert.deepEqual(accepted.head.map(node => node.src), [tagUrl]);

    const rejected = load();
    rejected.store.site_cookie_consent = 'denied';
    rejected.fire('pageshow', { persisted: true });
    assert.equal(rejected.body.length, 0);
    assert.deepEqual(rejected.head, []);

    const withdrawn = load({ storage: { site_cookie_consent: 'granted' }, cookies: ['_ga'] });
    withdrawn.store.site_cookie_consent = 'denied';
    withdrawn.fire('storage', { key: 'site_cookie_consent' });
    assert.deepEqual(withdrawn.sent().at(-1), ['consent', 'update', { analytics_storage: 'denied' }]);
    assert.equal(withdrawn.disabled(), true);
    assert.deepEqual(withdrawn.jarNow(), []);
});

test('garbage in storage counts as no answer', () => {
    const page = load({ storage: { site_cookie_consent: 'yes' } });
    assert.equal(page.body.length, 1);
    assert.deepEqual(page.head, []);
});

// Play in The SL Cut: the game dispatches slcut:play on the window (see docs/analytics-reporting.md).
const play = (page, detail) => page.fire('slcut:play', { detail });
const events = page => page.sent().filter(entry => entry[0] === 'event').map(entry => entry.slice(1));
const accepted = { storage: { site_cookie_consent: 'granted' }, pathname: '/sl-cut/' };

test('loading the game page counts no play; the first game begun counts once', () => {
    const page = load(accepted);
    assert.deepEqual(page.sent().map(entry => entry[0]), ['consent', 'js', 'config']);
    assert.deepEqual(events(page), []);

    play(page, { kind: 'new' });
    assert.deepEqual(events(page), [['slcut_new_game', {}]]);
    // Load last save, or Start over, later in the same page load is not another start.
    play(page, { kind: 'resume' });
    play(page, { kind: 'new' });
    assert.deepEqual(events(page), [['slcut_new_game', {}]]);
    // The site's other events keep working beside it.
    page.context.sa('game_start', { level: 1 });
    assert.deepEqual(events(page).at(-1), ['game_start', { level: 1 }]);
});

test('a resumed game has its own name', () => {
    const page = load(accepted);
    play(page, { kind: 'resume' });
    play(page, { kind: 'new' });
    play(page, { kind: 'resume' });
    assert.deepEqual(events(page), [['slcut_resume_game', {}]]);
});

test('each completed mission is counted once, by its id, in order', () => {
    const page = load(accepted);
    play(page, { kind: 'new' });
    play(page, { kind: 'mission', mission: 'delicate' });
    play(page, { kind: 'mission', mission: 'delicate' });
    play(page, { kind: 'mission', mission: 'dirty-money' });
    play(page, { kind: 'mission', mission: 'delicate' });
    assert.deepEqual(events(page), [
        ['slcut_new_game', {}],
        ['slcut_mission_complete', { mission_id: 'delicate' }],
        ['slcut_mission_complete', { mission_id: 'dirty-money' }],
    ]);
});

test('nothing but the kind and a well-formed mission id leaves the page', () => {
    const page = load(accepted);
    play(page, { kind: 'new', name: 'A Player', save: { cash: 40 }, pose: { x: 1, z: 2 }, mission: 'delicate' });
    play(page, { kind: 'mission', mission: 'delicate', name: 'A Player', cash: 40, pose: { x: 1, z: 2 }, seconds: 91 });
    assert.deepEqual(events(page), [['slcut_new_game', {}], ['slcut_mission_complete', { mission_id: 'delicate' }]]);

    const before = page.sent().length;
    const notIds = ['Dirty Money', 'DELICATE', 'a@b.co', '', ' ', '-lead', 'trail-', 'two--hyphens', 'under_score', 'dot.step',
        'x'.repeat(41), 12, null, undefined, { toString: () => 'delicate' }, ['delicate']];
    for (const mission of notIds) play(page, { kind: 'mission', mission });
    for (const kind of ['load', 'page_view', 'Mission', '', 3, null, undefined]) play(page, { kind, mission: 'dirty-money' });
    play(page, null);
    page.fire('slcut:play', {});
    page.fire('slcut:play', { detail: 'new' });
    assert.equal(page.sent().length, before);
    // A refused id does not use up the real one.
    play(page, { kind: 'mission', mission: 'x'.repeat(40) });
    play(page, { kind: 'mission', mission: 'dirty-money' });
    assert.deepEqual(events(page).slice(2), [
        ['slcut_mission_complete', { mission_id: 'x'.repeat(40) }],
        ['slcut_mission_complete', { mission_id: 'dirty-money' }],
    ]);
});

test('play before the banner is answered is held: counted on Accept, dropped on Reject', () => {
    for (const storageBlocked of [false, true]) {
        const page = load({ pathname: '/sl-cut/', storageBlocked });
        play(page, { kind: 'new' });
        play(page, { kind: 'mission', mission: 'delicate' });
        assert.deepEqual(page.sent(), []);
        assert.deepEqual(page.head, []);
        assert.deepEqual(page.store, {});
        page.choose('granted');
        assert.deepEqual(page.sent().map(entry => entry[0]), ['consent', 'js', 'config', 'event', 'event']);
        assert.deepEqual(events(page), [['slcut_new_game', {}], ['slcut_mission_complete', { mission_id: 'delicate' }]]);
        // Held play was announced already: it is not counted a second time.
        play(page, { kind: 'new' });
        play(page, { kind: 'mission', mission: 'delicate' });
        assert.equal(events(page).length, 2);
    }

    for (const storageBlocked of [false, true]) {
        const page = load({ pathname: '/sl-cut/', storageBlocked });
        play(page, { kind: 'resume' });
        play(page, { kind: 'mission', mission: 'delicate' });
        page.choose('denied');
        play(page, { kind: 'mission', mission: 'dirty-money' });
        assert.deepEqual(page.sent(), []);
        assert.deepEqual(page.head, []);
        // Changing the answer later does not bring back what was refused.
        page.openSettings();
        page.choose('granted');
        assert.deepEqual(page.sent().map(entry => entry[0]), ['consent', 'js', 'config']);
        play(page, { kind: 'resume' });
        play(page, { kind: 'mission', mission: 'delicate' });
        play(page, { kind: 'mission', mission: 'dirty-money' });
        assert.deepEqual(events(page), []);
    }
});

test('a visitor who refused, or sends Global Privacy Control, has no play counted', () => {
    const everything = page => {
        play(page, { kind: 'new' });
        play(page, { kind: 'resume' });
        play(page, { kind: 'mission', mission: 'delicate' });
    };
    const refused = load({ storage: { site_cookie_consent: 'denied' }, pathname: '/sl-cut/' });
    everything(refused);
    assert.deepEqual(refused.sent(), []);
    assert.deepEqual(refused.head, []);

    for (const storage of [{}, { site_cookie_consent: 'granted' }]) {
        const signalled = load({ gpc: true, storage, pathname: '/sl-cut/' });
        everything(signalled);
        // Closing the notice is not an answer either.
        signalled.openSettings();
        signalled.choose('close');
        everything(signalled);
        assert.deepEqual(signalled.sent(), []);
        assert.deepEqual(signalled.head, []);
    }
});

test('withdrawing consent stops play being counted, here or from another tab', () => {
    const page = load({ ...accepted, cookies: ['_ga'] });
    page.context.document.body.firstChild = null;
    play(page, { kind: 'new' });
    page.openSettings();
    page.choose('denied');
    const before = page.sent().length;
    play(page, { kind: 'mission', mission: 'delicate' });
    assert.equal(page.sent().length, before);
    assert.equal(page.disabled(), true);
    // Accepting again counts what happens from then on, and nothing from the gap.
    page.openSettings();
    page.choose('granted');
    play(page, { kind: 'new' });
    play(page, { kind: 'mission', mission: 'delicate' });
    play(page, { kind: 'mission', mission: 'dirty-money' });
    assert.deepEqual(events(page), [['slcut_new_game', {}], ['slcut_mission_complete', { mission_id: 'dirty-money' }]]);

    const elsewhere = load(accepted);
    elsewhere.store.site_cookie_consent = 'denied';
    elsewhere.fire('storage', { key: 'site_cookie_consent' });
    const after = elsewhere.sent().length;
    play(elsewhere, { kind: 'new' });
    play(elsewhere, { kind: 'mission', mission: 'delicate' });
    assert.equal(elsewhere.sent().length, after);
});

test('an answer given in another tab settles held play the same way', () => {
    const yes = load({ pathname: '/sl-cut/' });
    play(yes, { kind: 'resume' });
    yes.store.site_cookie_consent = 'granted';
    yes.fire('storage', { key: 'site_cookie_consent' });
    assert.deepEqual(events(yes), [['slcut_resume_game', {}]]);

    const no = load({ pathname: '/sl-cut/' });
    play(no, { kind: 'resume' });
    no.store.site_cookie_consent = 'denied';
    no.fire('pageshow', { persisted: true });
    no.store.site_cookie_consent = 'granted';
    no.fire('storage', { key: 'site_cookie_consent' });
    assert.deepEqual(no.sent().map(entry => entry[0]), ['consent', 'js', 'config']);
});

test('a mission id that reads like one of the module\'s own marks is still counted', () => {
    const page = load(accepted);
    play(page, { kind: 'new' });
    // Neither the start mark nor an inherited object key may swallow a real id.
    for (const mission of ['start', 'constructor', 'start', 'constructor']) play(page, { kind: 'mission', mission });
    assert.deepEqual(events(page), [
        ['slcut_new_game', {}],
        ['slcut_mission_complete', { mission_id: 'start' }],
        ['slcut_mission_complete', { mission_id: 'constructor' }],
    ]);
});

test('Global Privacy Control still refuses when an answer arrives from another tab', () => {
    for (const storage of [{}, { site_cookie_consent: 'granted' }]) {
        const page = load({ gpc: true, storage, pathname: '/sl-cut/' });
        play(page, { kind: 'new' });
        page.store.site_cookie_consent = 'granted';
        page.fire('storage', { key: 'site_cookie_consent' });
        page.fire('pageshow', { persisted: true });
        play(page, { kind: 'mission', mission: 'delicate' });
        assert.deepEqual(page.sent(), []);
        assert.deepEqual(page.head, []);
    }
});
