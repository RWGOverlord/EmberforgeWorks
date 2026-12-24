/* Emberforge Works interactive demos: the shared shell.
 *
 * One engine for every industry walkthrough. A workflow (demos/workflows/<id>.js) supplies
 * the fixtures, the screens, the actions and the steps; this file supplies everything a
 * walkthrough has in common:
 *
 *   - the page layout: top bar, app frame, guide panel, completion screen
 *   - step progression with Back, Next, Restart and Exit
 *   - the highlight ring and pointer tag on the control the current step is about
 *   - the lock on everything else, so a visitor cannot wander off the workflow
 *   - local demo state, snapshotted at each step so Back restores exactly
 *   - keyboard shortcuts and focus management
 *   - analytics events
 *
 * Nothing here talks to a server. State lives in a closure and dies with the tab. There
 * is no fetch, no storage and no form that submits anywhere.
 *
 * Rendering is deliberately simple: every change re-renders the whole root from HTML
 * strings, then restores focus and caret to the element that had them. That keeps each
 * screen a pure function of state, which is what makes Back and Restart trivial.
 *
 * The shell draws no app chrome of its own. Each industry's product looks different, so
 * the workflow renders the whole inside of the frame, and its stylesheet
 * (demos/workflows/<id>.css) owns the look.
 *
 * A workflow object looks like this (see demos/workflows/insurance.js for a full one):
 *
 *   {
 *     id, title,
 *     exitUrl, exitLabel,                     where Exit goes, and the link's wording at the end
 *     cta: { label, href, note },             the one call to action on the completion screen
 *     initialState(ctx) -> state,             JSON only (it is cloned per step); must set state.screen
 *     render(state, ctx) -> html,             everything inside the frame
 *     publicScreens: ['tracker'],             screens that are not the staff app (adds a class)
 *     appClass: 'demo-kit',                   optional extra class; 'demo-kit' opts in to the shared look
 *     appStyle(state, ctx) -> css text,       optional inline custom properties for the frame
 *     appLabel(state, ctx) -> string,         optional aria-label for the frame
 *     actions: {name: (state, el, ctx)},      click handlers, keyed by data-action
 *     inputs:  {name: (state, value, el, ctx)},  input/change handlers, keyed by data-input
 *     afterRender(state, ctx, frameEl),       optional; runs after every render
 *     guideNote(state, ctx) -> html,          optional small line under the guide's title
 *     byline,                                 optional: who built this, under the guide's title
 *     intro: { kicker, heading, body, by, button },   optional card shown before step 1, for a
 *                                             visitor who arrives cold from an email link
 *     steps: [{ id, title, role, instruction(state, ctx) | string, why, passive,
 *               enter(state, ctx), scroll: 'start',
 *               target(state, ctx) -> selector, allow(state, ctx) -> [selectors],
 *               done(state, ctx) -> bool, result(state, ctx) -> string }],
 *     completion: { heading, body, bullets: [] }
 *   }
 *
 * `role` is who the visitor is playing in that step ("You are the broker"). Most of these
 * workflows have two sides, and the guide says which one is on screen.
 *
 * Tests can read DemoShell.current (state, step, workflow id).
 */
(function (global) {
  'use strict';

  var ICONS = {"check":"<path d=\"M20 6 9 17l-5-5\"/>","circle-check":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m9 12 2 2 4-4\"/>","chevron-left":"<path d=\"m15 18-6-6 6-6\"/>","chevron-right":"<path d=\"m9 18 6-6-6-6\"/>","chevron-down":"<path d=\"m6 9 6 6 6-6\"/>","arrow-down":"<path d=\"M12 5v14\"/><path d=\"m19 12-7 7-7-7\"/>","arrow-up":"<path d=\"m5 12 7-7 7 7\"/><path d=\"M12 19V5\"/>","x":"<path d=\"M18 6 6 18\"/><path d=\"m6 6 12 12\"/>","rotate-ccw":"<path d=\"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8\"/><path d=\"M3 3v5h5\"/>","play":"<path d=\"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z\"/>","arrow-left":"<path d=\"m12 19-7-7 7-7\"/><path d=\"M19 12H5\"/>","arrow-right":"<path d=\"M5 12h14\"/><path d=\"m12 5 7 7-7 7\"/>","plus":"<path d=\"M5 12h14\"/><path d=\"M12 5v14\"/>","file-text":"<path d=\"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z\"/><path d=\"M14 2v5a1 1 0 0 0 1 1h5\"/><path d=\"M10 9H8\"/><path d=\"M16 13H8\"/><path d=\"M16 17H8\"/>","lock":"<rect width=\"18\" height=\"11\" x=\"3\" y=\"11\" rx=\"2\" ry=\"2\"/><path d=\"M7 11V7a5 5 0 0 1 10 0v4\"/>","message-square-text":"<path d=\"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z\"/><path d=\"M7 11h10\"/><path d=\"M7 15h6\"/><path d=\"M7 7h8\"/>","upload":"<path d=\"M12 3v12\"/><path d=\"m17 8-5-5-5 5\"/><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/>","clock":"<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 6v6l4 2\"/>","phone":"<path d=\"M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384\"/>","mail":"<path d=\"m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7\"/><rect x=\"2\" y=\"4\" width=\"20\" height=\"16\" rx=\"2\"/>","sparkles":"<path d=\"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z\"/><path d=\"M20 2v4\"/><path d=\"M22 4h-4\"/><circle cx=\"4\" cy=\"20\" r=\"2\"/>","triangle-alert":"<path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\"/><path d=\"M12 9v4\"/><path d=\"M12 17h.01\"/>","undo-2":"<path d=\"M9 14 4 9l5-5\"/><path d=\"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11\"/>","signal":"<path d=\"M2 20h.01\"/><path d=\"M7 20v-4\"/><path d=\"M12 20v-8\"/><path d=\"M17 20V8\"/><path d=\"M22 4v16\"/>","smartphone":"<rect width=\"14\" height=\"20\" x=\"5\" y=\"2\" rx=\"2\" ry=\"2\"/><path d=\"M12 18h.01\"/>","user-round":"<circle cx=\"12\" cy=\"8\" r=\"5\"/><path d=\"M20 21a8 8 0 0 0-16 0\"/>","shield-check":"<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\"/><path d=\"m9 12 2 2 4-4\"/>","calendar":"<path d=\"M8 2v4\"/><path d=\"M16 2v4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path d=\"M3 10h18\"/>","camera":"<path d=\"M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z\"/><circle cx=\"12\" cy=\"13\" r=\"3\"/>","wrench":"<path d=\"M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z\"/>","car":"<path d=\"M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2\"/><circle cx=\"7\" cy=\"17\" r=\"2\"/><path d=\"M9 17h6\"/><circle cx=\"17\" cy=\"17\" r=\"2\"/>","map-pin":"<path d=\"M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0\"/><circle cx=\"12\" cy=\"10\" r=\"3\"/>","store":"<path d=\"M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5\"/><path d=\"M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244\"/><path d=\"M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05\"/>","image":"<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\"/><circle cx=\"9\" cy=\"9\" r=\"2\"/><path d=\"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21\"/>","receipt":"<path d=\"M12 17V7\"/><path d=\"M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8\"/><path d=\"M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z\"/>","clipboard-check":"<rect width=\"8\" height=\"4\" x=\"8\" y=\"2\" rx=\"1\" ry=\"1\"/><path d=\"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2\"/><path d=\"m9 14 2 2 4-4\"/>","calendar-check":"<path d=\"M8 2v4\"/><path d=\"M16 2v4\"/><rect width=\"18\" height=\"18\" x=\"3\" y=\"4\" rx=\"2\"/><path d=\"M3 10h18\"/><path d=\"m9 16 2 2 4-4\"/>"};

  function icon(name, cls) {
    var body = ICONS[name];
    if (!body) return '';
    return '<svg class="ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function param(name) {
    try { return new global.URLSearchParams(global.location.search).get(name) || ''; } catch (e) { return ''; }
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function val(x, state, ctx) {
    if (typeof x !== 'function') return x;
    try { return x(state, ctx); } catch (e) { if (global.console) console.error('[demo] step text failed', e); return ''; }
  }

  var INTERACTIVE = 'a[href], button, input, select, textarea, [role="switch"], [role="radio"], [tabindex]';

  function start(wf) {
    var root = document.getElementById('demo-root');
    if (!root) return;
    document.body.classList.add('demo-page');

    var loadedAt = Date.now();
    var state, step, snaps, fired, lastTarget, completed, narrow = false, folded = false;
    var focusStepNext = false, firstRender = true, toastTimer = null;
    var intro = !!wf.intro;                 /* first load only: Restart goes straight to step 1 */
    var frameEl = null;

    var toastEl = document.createElement('div');
    toastEl.className = 'demo-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);

    function toast(msg) {
      toastEl.textContent = msg;
      toastEl.classList.add('on');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, 3200);
    }

    function track(name, params) {
      var p = Object.assign({ workflow_id: wf.id }, params || {});
      try {
        if (typeof global.gtag === 'function') global.gtag('event', name, Object.assign({ transport_type: 'beacon' }, p));
      } catch (e) { /* analytics must never break the demo */ }
      (global.__demoEvents = global.__demoEvents || []).push({ name: name, params: p });
    }

    var ctx = {
      icon: icon, esc: esc, param: param, toast: toast, track: track,
      loadedAt: loadedAt,                    /* fixtures hang their timestamps off this, so Restart is stable */
      now: function () { return Date.now(); },
      narrow: function () { return narrow; },
      step: function () { return step; }
    };

    function init() {
      state = wf.initialState(ctx);
      step = 0; snaps = [clone(state)]; fired = {}; lastTarget = null; completed = false;
    }

    function cur() { return wf.steps[step]; }
    function isDone() { var s = cur(); return s.passive ? true : !!s.done(state, ctx); }
    function targetSel() {
      var s = cur();
      try { return s.target ? s.target(state, ctx) : null; } catch (e) { if (global.console) console.error('[demo] step target failed', e); return null; }
    }
    function isLast() { return step === wf.steps.length - 1; }

    /* ---------------------------------------------------------------- markup */
    function appFrame() {
      var isPublic = (wf.publicScreens || []).indexOf(state.screen) !== -1;
      var style = wf.appStyle ? val(wf.appStyle, state, ctx) : '';
      var label = wf.appLabel ? val(wf.appLabel, state, ctx) : wf.title + ', demo copy';
      var html = '';
      try { html = wf.render(state, ctx); } catch (e) { if (global.console) console.error('[demo] render failed', e); html = '<div class="demo-loading">This screen could not be drawn.</div>'; }
      return '<div class="demo-app demo-app--' + esc(wf.id) + (wf.appClass ? ' ' + esc(wf.appClass) : '') + (isPublic ? ' demo-app--public' : '') + (narrow ? ' demo-app--narrow' : '') +
        '" id="demo-app" aria-label="' + esc(label) + '"' + (style ? ' style="' + esc(style) + '"' : '') + '>' + html + '</div>';
    }

    function ctaBlock() {
      var c = wf.cta;
      return '<div class="g-cta"><a class="demo-btn-primary" href="' + esc(c.href) + '" data-guide="cta">' + esc(c.label) + '</a>' +
        '<a class="g-btn" href="' + esc(wf.exitUrl) + '" data-guide="return">' + icon('arrow-left') + esc(wf.exitLabel) + '</a></div>' +
        (c.note ? '<p class="g-assure">' + esc(c.note) + '</p>' : '');
    }

    function guideBody() {
      var s = cur(), n = wf.steps.length, done = isDone();
      var instr = val(s.instruction, state, ctx) || '';
      var why = val(s.why, state, ctx);
      var note = wf.guideNote ? val(wf.guideNote, state, ctx) : '';
      var result = done && s.result ? val(s.result, state, ctx) : '';
      var pct = Math.round(((step + (done ? 1 : 0)) / n) * 100);
      return '<div class="g-kicker"><span class="demo-pill">Interactive demo</span><span>Fictional data · nothing is sent</span></div>' +
        '<p class="g-title">' + esc(wf.title) + '</p>' +
        (wf.byline ? '<p class="g-by">' + esc(wf.byline) + '</p>' : '') +
        (note ? '<p class="g-note">' + note + '</p>' : '') +
        '<div class="g-progress"><span>Step ' + (step + 1) + ' of ' + n + '</span><div class="g-track" aria-hidden="true"><div style="width:' + pct + '%"></div></div></div>' +
        '<div class="g-card">' + (s.role ? '<p class="g-role">' + icon('user-round') + esc(s.role) + '</p>' : '') +
        '<h2 class="g-step" id="g-step" tabindex="-1"><span class="g-n">' + (step + 1) + '</span>' + esc(s.title) + '</h2>' +
        '<p class="g-do">' + icon(s.passive ? 'circle-check' : 'play') + (s.passive ? 'Have a look, then press Next' : 'Your turn') + '</p>' +
        '<p class="g-instr" id="g-instr">' + instr + '</p>' +
        '<div aria-live="polite">' + (result ? '<div class="g-result">' + icon('circle-check') + '<span>' + result + '</span></div>' : '') + '</div></div>' +
        (why ? '<details class="g-why" open><summary>Why this matters</summary><p>' + why + '</p></details>' : '') +
        '<div class="g-ctl"><button type="button" class="g-btn" id="g-back" data-guide="back"' + (step === 0 ? ' disabled' : '') + '>' + icon('chevron-left') + 'Back</button>' +
        '<button type="button" class="g-btn g-btn-next' + (done ? ' g-ready' : '') + '" id="g-next" data-guide="next"' + (done ? '' : ' disabled') +
        (done ? '' : ' aria-describedby="g-instr"') + '>' + (isLast() ? 'Finish' : 'Next') + icon('chevron-right') + '</button></div>' +
        '<div class="g-links"><button type="button" data-guide="restart">' + icon('rotate-ccw') + 'Restart</button>' +
        '<a href="' + esc(wf.exitUrl) + '" data-guide="exit">' + icon('x') + 'Exit demo</a></div>' +
        '<p class="g-keys"><kbd>→</kbd> next · <kbd>←</kbd> back, when you are not typing</p>';
    }

    function guideDone() {
      var c = wf.completion;
      return '<div class="g-kicker"><span class="demo-pill">Interactive demo</span><span>Complete</span></div>' +
        '<p class="g-title">' + esc(wf.title) + '</p>' +
        '<div class="g-progress"><span>' + wf.steps.length + ' of ' + wf.steps.length + ' steps done</span><div class="g-track" aria-hidden="true"><div style="width:100%"></div></div></div>' +
        '<h2 class="g-step" id="g-step" tabindex="-1">' + esc(c.heading) + '</h2>' +
        '<ul class="g-done-list">' + c.bullets.map(function (b) { return '<li>' + icon('circle-check') + '<span>' + b + '</span></li>'; }).join('') + '</ul>' +
        ctaBlock() +
        '<div class="g-links"><button type="button" data-guide="restart">' + icon('rotate-ccw') + 'Run it again</button></div>';
    }

    function doneOverlay() {
      var c = wf.completion;
      return '<div class="demo-done" role="dialog" aria-labelledby="done-h"><div class="demo-done-card">' + icon('circle-check', 'ico-big') +
        '<h2 id="done-h">' + esc(c.heading) + '</h2><p>' + c.body + '</p>' + ctaBlock() +
        '<div class="g-links"><button type="button" data-guide="restart">' + icon('rotate-ccw') + 'Run it again</button></div>' +
        '</div></div>';
    }

    function introOverlay() {
      var c = wf.intro;
      return '<div class="demo-done demo-intro" role="dialog" aria-labelledby="intro-h"><div class="demo-done-card">' +
        (c.kicker ? '<p class="demo-intro-kicker">' + esc(c.kicker) + '</p>' : '') +
        '<h2 id="intro-h">' + esc(c.heading) + '</h2><p>' + c.body + '</p>' +
        '<div class="g-cta"><button type="button" class="demo-btn-primary" id="demo-begin" data-guide="begin">' + esc(c.button || 'Start the demo') + '</button></div>' +
        (c.by ? '<p class="g-assure">' + esc(c.by) + '</p>' : '') + '</div></div>';
    }

    function layout() {
      var s = cur();
      return '<div class="demo-top"><a class="demo-top-logo" href="/" aria-label="Emberforge Works home">' +
        '<img src="/images/logo-mark.png" alt="" width="51" height="30"><span>Emberforge&nbsp;Works</span></a>' +
        '<div class="demo-top-label"><span class="demo-pill">Interactive demo</span><span>Fictional data · nothing is sent</span></div>' +
        '<a class="demo-top-exit" href="' + esc(wf.exitUrl) + '" data-guide="exit">' + icon('x') + 'Exit<span class="demo-top-exit-w"> demo</span></a></div>' +
        '<div class="demo-body"><div class="demo-frame" id="demo-frame">' + appFrame() + (completed ? doneOverlay() : intro ? introOverlay() : '') + '</div>' +
        '<aside class="demo-guide' + (folded ? ' folded' : '') + (intro ? ' demo-guide--wait' : '') + '" id="demo-guide" aria-label="Demo guide">' +
        '<div class="g-bar">' +
        '<button type="button" class="g-bar-main" data-guide="fold" aria-expanded="' + !folded + '" aria-controls="g-body">' +
        '<span class="g-bar-n" aria-hidden="true">' + (completed ? icon('check') : (step + 1)) + '</span>' +
        '<span class="sr-only">' + (completed ? 'Complete. ' : 'Step ' + (step + 1) + ' of ' + wf.steps.length + '. ') + '</span>' +
        '<span class="g-bar-t">' + (completed ? esc(wf.completion.heading) : (isDone() && s.result ? icon('circle-check', 'g-bar-ok') + val(s.result, state, ctx) : val(s.instruction, state, ctx))) + '</span>' +
        '<span class="g-bar-chev">' + icon('chevron-down') + '</span></button>' +
        (!completed && isDone() ? '<button type="button" class="g-bar-next" data-guide="next">' + (isLast() ? 'Finish' : 'Next') + icon('chevron-right') + '</button>' : '') +
        '</div>' +
        '<div class="g-body" id="g-body">' + (completed ? guideDone() : guideBody()) + '</div></aside></div>';
    }

    /* ---------------------------------------------------------------- render */
    /* Every render rebuilds the frame, which would reset each scrolling pane to the top and
       then scroll it back to the highlighted control: a visible jump on every click. So the
       panes' scroll positions are carried across the rebuild, keyed by tag, classes and
       position, and dropped only when the step changes scene. */
    var keepScroll = true, lastScreen = null;
    function scrollKey(el) {
      var cls = el.className && typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(function (c) { return c !== 'demo-hl' && c !== 'demo-locked'; }).join('.') : '';
      var sel = el.tagName.toLowerCase() + (cls ? '.' + cls : '');
      var all = frameEl.querySelectorAll(sel), idx = -1;
      for (var i = 0; i < all.length; i++) if (all[i] === el) { idx = i; break; }
      return { sel: el.id ? '#' + el.id : sel, idx: el.id ? 0 : idx };
    }
    function saveScrolls() {
      var out = [];
      if (!frameEl || !keepScroll) return out;
      var els = frameEl.querySelectorAll('*');
      for (var i = 0; i < els.length; i++) {
        if (els[i].scrollTop > 0 || els[i].scrollLeft > 0) { var k = scrollKey(els[i]); k.top = els[i].scrollTop; k.left = els[i].scrollLeft; out.push(k); }
      }
      return out;
    }
    function restoreScrolls(list) {
      for (var i = 0; i < list.length; i++) {
        var el = null;
        try { el = frameEl.querySelectorAll(list[i].sel)[list[i].idx]; } catch (e) { el = null; }
        if (el) { el.scrollTop = list[i].top; el.scrollLeft = list[i].left; }
      }
    }

    function render() {
      var active = document.activeElement, focusId = null, selStart = null, selEnd = null;
      if (active && active.id && root.contains(active)) {
        focusId = active.id;
        try { if (typeof active.selectionStart === 'number') { selStart = active.selectionStart; selEnd = active.selectionEnd; } } catch (e) { /* not a text field */ }
      }
      var guideOpen = null, why = root.querySelector('.g-why');
      if (why) guideOpen = why.open;
      var scrolls = state.screen === lastScreen ? saveScrolls() : [];   /* a new screen starts at the top */
      lastScreen = state.screen;
      root.innerHTML = layout();
      frameEl = document.getElementById('demo-app');
      why = root.querySelector('.g-why');
      if (why && guideOpen !== null) why.open = guideOpen;
      restoreScrolls(scrolls);
      keepScroll = true;
      applyLocks();
      applyHighlight();
      if (wf.afterRender) { try { wf.afterRender(state, ctx, frameEl); } catch (e) { if (global.console) console.error('[demo] afterRender failed', e); } }
      if (focusStepNext) {
        focusStepNext = false;
        var h = document.getElementById('g-step');
        if (h) h.focus({ preventScroll: true });
      } else if (focusId) {
        var el = document.getElementById(focusId);
        if (el && !el.disabled) {
          el.focus({ preventScroll: true });
          try { if (selStart !== null && typeof el.setSelectionRange === 'function') el.setSelectionRange(selStart, selEnd); } catch (e) { /* not a text field */ }
        }
      }
      measureGuide();
      firstRender = false;
    }

    function allowedSelectors() {
      var s = cur(), list = [];
      var t = targetSel();
      if (t) list.push(t);
      if (s.allow) list = list.concat(s.allow(state, ctx) || []);
      list.push('[data-demo-free]');
      return list;
    }

    function applyLocks() {
      if (!frameEl) return;
      var allowed = allowedSelectors();
      if (completed || intro) allowed = [];
      var els = frameEl.querySelectorAll(INTERACTIVE);
      for (var i = 0; i < els.length; i++) {
        var el = els[i], ok = false;
        for (var j = 0; j < allowed.length; j++) {
          var sel = allowed[j];
          try { if (el.matches(sel) || el.closest(sel)) { ok = true; break; } } catch (e) { /* bad selector: treat as locked */ }
        }
        if (!ok) {
          el.classList.add('demo-locked');
          el.setAttribute('aria-disabled', 'true');
          el.setAttribute('tabindex', '-1');
        }
      }
    }

    /* Scroll only the app's own panes, never the window. scrollIntoView moves every scrollable
       ancestor including the window, and on a phone the keyboard has usually moved the window
       already, so putting it back after each target change read as the screen jumping to the
       top. Walks up from the target and settles each scrolling pane in turn. */
    function scrollPanes(el, block, smooth) {
      var node = el.parentNode, shift = 0;
      while (node && node.nodeType === 1 && node !== frameEl.parentNode) {
        var oy = getComputedStyle(node).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight + 1) {
          var r = el.getBoundingClientRect(), p = node.getBoundingClientRect();
          var top = (r.top - shift) - p.top - (block === 'start' ? 12 : (p.height - r.height) / 2);
          var dest = Math.max(0, Math.min(node.scrollTop + top, node.scrollHeight - node.clientHeight));
          var move = dest - node.scrollTop;
          if (Math.abs(move) > 1) {
            try { node.scrollTo({ top: dest, behavior: smooth ? 'smooth' : 'auto' }); } catch (e) { node.scrollTop = dest; }
            shift += move;   /* where the target will sit once this pane has moved */
          }
        }
        node = node.parentNode;
      }
    }

    var hlEl = null, pointerEl = null;
    function applyHighlight() {
      hlEl = null;
      if (!frameEl || completed || intro) { positionPointer(); return; }
      var sel = isDone() && !cur().passive ? null : targetSel();
      if (!sel) { lastTarget = null; positionPointer(); return; }
      var el = null;
      try { el = frameEl.querySelector(sel); } catch (e) { el = null; }
      if (!el) { positionPointer(); return; }
      el.classList.add('demo-hl');
      hlEl = el;
      if (sel !== lastTarget) {
        lastTarget = sel;
        var r = el.getBoundingClientRect(), a = frameEl.getBoundingClientRect();
        var inView = r.top >= a.top + 8 && r.bottom <= a.bottom - 8;
        /* a step can ask for its target at the top (scroll: 'start'): right for a tall panel
           the visitor is meant to read from its heading, wrong for a button */
        var block = cur().scroll || 'center';
        if (!inView || block === 'start') scrollPanes(el, block, !firstRender);
      }
      positionPointer();
    }

    /* An ember tag beside the highlighted control, so a ring on a coloured button cannot be
       missed. It sits to the right of the control, or to the left when there is no room, and
       follows the control while the app scrolls. Hidden when the control is out of view. */
    function positionPointer() {
      var frame = document.getElementById('demo-frame');
      if (!frame) return;
      if (!pointerEl || pointerEl.parentNode !== frame) {
        pointerEl = document.createElement('div');
        pointerEl.className = 'demo-pointer';
        pointerEl.setAttribute('aria-hidden', 'true');
        frame.appendChild(pointerEl);
      }
      if (!hlEl || !frameEl || !frameEl.contains(hlEl)) { pointerEl.hidden = true; return; }
      var fr = frame.getBoundingClientRect();
      function box(el) { var b = el.getBoundingClientRect(); return { top: b.top - fr.top, bottom: b.bottom - fr.top, left: b.left - fr.left, right: b.right - fr.left, width: b.width, height: b.height }; }
      var r = box(hlEl), f = box(frame), a = box(frameEl);
      var out = r.bottom < a.top + 8 || r.top > a.bottom - 8 || r.width === 0;
      if (out) { pointerEl.hidden = true; return; }
      var passive = cur().passive;
      var word = passive ? 'Read this' : (narrow ? 'Tap here' : 'Click here');
      pointerEl.innerHTML = icon('arrow-left') + word;
      pointerEl.hidden = false;
      var w = pointerEl.offsetWidth;
      var top = r.top + r.height / 2;
      var left = r.right + 14;
      if (left + w > f.width - 8) {
        left = r.left - w - 14;
        pointerEl.innerHTML = word + icon('arrow-right');
        /* no room on either side, or a phone where the left side is usually another button:
           sit on the control's top edge instead, or its bottom edge at the top of the frame */
        if (left < 8 || narrow) {
          pointerEl.innerHTML = word + icon('arrow-down');
          left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, f.width - w - 8)); top = r.top - 20;
          if (top < a.top + 16) { top = r.bottom + 20; pointerEl.innerHTML = word + icon('arrow-up'); }
        }
      }
      pointerEl.style.top = Math.round(top) + 'px';
      pointerEl.style.left = Math.round(left) + 'px';
    }
    var pointerRaf = null;
    function schedulePointer() {
      if (pointerRaf) return;
      pointerRaf = global.requestAnimationFrame(function () { pointerRaf = null; positionPointer(); });
    }
    root.addEventListener('scroll', schedulePointer, true);
    global.addEventListener('resize', schedulePointer);

    setInterval(function () { if (hlEl && pointerEl && !pointerEl.hidden) positionPointer(); }, 400);

    function measureGuide() {
      var g = document.getElementById('demo-guide');
      if (!g) return;
      document.body.style.setProperty('--guide-h', g.offsetHeight + 'px');
    }

    /* ---------------------------------------------------------------- steps */
    function afterChange() {
      if (!completed && isDone() && !cur().passive && !fired[step]) {
        fired[step] = true;
        track('demo_step_completed', { step: step + 1, step_id: cur().id });
      }
      render();
    }

    function begin() {
      if (!intro) return;
      intro = false;
      track('demo_begun');
      focusStepNext = true;
      render();
    }
    function next() {
      if (completed || intro) return;
      if (!isDone()) { toast('Finish this step first: ' + document.getElementById('g-instr').textContent); return; }
      if (cur().passive && !fired[step]) { fired[step] = true; track('demo_step_completed', { step: step + 1, step_id: cur().id }); }
      if (isLast()) { completed = true; track('demo_completed', { steps: wf.steps.length }); focusStepNext = true; render(); return; }
      step += 1;
      if (cur().enter) cur().enter(state, ctx);
      snaps[step] = clone(state);
      lastTarget = null;
      focusStepNext = true;
      keepScroll = false;
      render();
    }
    function back() {
      if (completed || step === 0) return;
      step -= 1;
      state = clone(snaps[step]);
      lastTarget = null;
      focusStepNext = true;
      keepScroll = false;
      render();
    }
    function restart() {
      init();
      track('demo_restarted');
      focusStepNext = true;
      keepScroll = false;
      render();
    }

    /* Hold navigation just long enough for the beacon to leave. The timer always runs, so
       analytics can never trap anyone. */
    function leave(e, href, eventName, params) {
      track(eventName, params);
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      setTimeout(function () { global.location.href = href; }, 250);
    }

    /* ---------------------------------------------------------------- events */
    function lockedTarget(e) {
      var t = e.target && e.target.closest ? e.target.closest('.demo-locked') : null;
      return t && frameEl && frameEl.contains(t) ? t : null;
    }
    function guard(e) {
      var t = lockedTarget(e);
      if (!t) return;
      if (e.type === 'keydown' && !/^(Enter| |Spacebar|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/.test(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.type === 'click' || e.type === 'keydown') toast('That is outside this walkthrough. Follow the guide, or exit the demo.');
    }
    root.addEventListener('mousedown', guard, true);
    root.addEventListener('click', guard, true);
    root.addEventListener('keydown', guard, true);
    root.addEventListener('focusin', function (e) { var t = lockedTarget(e); if (t) t.blur(); }, true);

    root.addEventListener('click', function (e) {
      var g = e.target.closest('[data-guide]');
      if (g) {
        var k = g.getAttribute('data-guide');
        if (k === 'begin') begin();
        else if (k === 'next') next();
        else if (k === 'back') back();
        else if (k === 'restart') restart();
        else if (k === 'fold') { folded = !folded; render(); }
        else if (k === 'exit') leave(e, g.href, 'demo_exited', { step: step + 1, completed: completed ? 1 : 0 });
        else if (k === 'return') leave(e, g.href, 'demo_returned_to_site', { completed: 1 });
        else if (k === 'cta') leave(e, g.href, 'demo_cta_clicked', { completed: completed ? 1 : 0 });
        return;
      }
      if (!frameEl || !frameEl.contains(e.target)) return;
      var a = e.target.closest('[data-action]');
      if (!a) return;
      if (a.tagName === 'A') e.preventDefault();
      var name = a.getAttribute('data-action');
      if (name === 'noop') { toast('Not part of this demo.'); return; }
      if (wf.actions && wf.actions[name]) { wf.actions[name](state, a, ctx); afterChange(); }
    });

    function onInput(e) {
      var el = e.target.closest ? e.target.closest('[data-input]') : null;
      if (!el || !frameEl || !frameEl.contains(el)) return;
      var name = el.getAttribute('data-input');
      if (wf.inputs && wf.inputs[name]) {
        var v = el.type === 'checkbox' ? el.checked : el.value;
        wf.inputs[name](state, v, el, ctx);
        afterChange();
      }
    }
    root.addEventListener('input', onInput);
    root.addEventListener('change', function (e) {
      /* text fields already re-rendered on input; selects, dates and checkboxes only fire change */
      var el = e.target;
      if (el.tagName === 'SELECT' || el.type === 'date') onInput(e);
    });
    root.addEventListener('submit', function (e) { e.preventDefault(); });

    document.addEventListener('keydown', function (e) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      var a = document.activeElement, tag = a && a.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || (a && a.isContentEditable)) return;
      if (intro) { if (e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); begin(); } return; }
      if (e.key === 'ArrowRight' && !completed && isDone()) { e.preventDefault(); next(); }
      else if (e.key === 'ArrowLeft' && !completed) { e.preventDefault(); back(); }
    });

    /* the frame decides its own breakpoint, not the viewport: the guide takes 360px of it */
    function checkNarrow() {
      var f = document.getElementById('demo-frame');
      if (!f) return;
      var n = f.clientWidth < 800;
      if (n !== narrow) { narrow = n; render(); }
      else measureGuide();
    }
    if (typeof global.ResizeObserver === 'function') {
      new global.ResizeObserver(function () { checkNarrow(); }).observe(document.body);
    } else {
      global.addEventListener('resize', checkNarrow);
    }

    /* ---------------------------------------------------------------- go */
    init();
    narrow = global.innerWidth < 1000 ? global.innerWidth < 800 : (global.innerWidth - 360 - 36) < 800;
    folded = global.innerWidth < 1000;   /* phones: the bar is the guide until it is tapped */
    render();
    checkNarrow();
    track('demo_started', { steps: wf.steps.length });

    global.DemoShell.current = {
      get state() { return state; },
      get step() { return step; },
      get completed() { return completed; },
      get intro() { return intro; },
      begin: begin,
      get narrow() { return narrow; },
      get done() { return isDone(); },
      target: function () { return targetSel(); },
      next: next, back: back, restart: restart,
      render: render,
      workflow: wf.id
    };
  }

  global.DemoWorkflows = global.DemoWorkflows || {};
  global.DemoShell = { start: start, icon: icon, esc: esc, param: param };
})(window);
