/* The used auto dealer walkthrough: "Warranty repair board for a used car dealership".
 *
 * Fixtures, screens, actions and steps for /demos/dealer-warranty-claims/. The shell in
 * demos/demo-shell.js runs it; demos/demo-kit.js and demo-kit.css supply the shared look.
 * Everything on screen is fictional and every "send" only changes local state.
 *
 * Who it is for: a dealership that backs its own warranty (a buy-here-pay-here lot, or an
 * independent offering its own limited powertrain cover) and sends the repairs to outside
 * shops. That dealer is the coordinator between the customer and the shops, which is the
 * job this replaces. A dealer selling a third-party service contract is not: there the
 * administrator and the shop handle the claim.
 *
 * It has three sides, so three kinds of screen:
 *   board, claim     the dealership's dashboard (the only party that logs in)
 *   sms, status      the customer's phone: the text, then their status page
 *   shop             the repair shop's phone: a link showing only that shop's jobs
 *
 * The story spans three days, so the workflow keeps its own clock in state.now and moves
 * it forward when a step begins "the next morning" or "two days later". Every timestamp on
 * screen is read against that clock, never the real one.
 */
(function (global) {
  'use strict';

  var S = global.DemoShell, esc = S.esc, icon = S.icon, K = global.DemoKit;
  var MIN = K.MIN, HOUR = K.HOUR, DAY = K.DAY;
  var WALK = 'marcus', SHOP = 'kessler', AUTH = 'RA-1042';
  var DEFAULT_BRAND = { companyName: 'Ridgeline Auto Sales', primary: '#24456B', agentName: 'Renee Alvarez', supportPhone: '(555) 010-3180', supportEmail: 'service@ridgeline-auto.example' };
  var SMS_LINK = 'secure-link.example/c/4m9tq';
  var WARRANTY = '6-month / 6,000-mile limited powertrain warranty';
  var DEDUCTIBLE = 100;
  var ESTIMATE = { diagnosis: 'Shift solenoid pack has failed and the fluid is burnt. Replace the solenoid pack and filter, flush and refill the fluid, then road test.',
    parts: 412, hours: 3.2, labor: 448, total: 860, photo: 'solenoid-pack.jpg' };

  /* ------------------------------------------------------------------ configuration */
  var STAGES = {
    submitted: { label: 'New claim', owner: 'dealer', next: 'Review the claim and record coverage', mile: 0 },
    approved:  { label: 'Waiting to book', owner: 'customer', next: 'Pick a drop-off time', mile: 2 },
    scheduled: { label: 'Drop-off booked', owner: 'customer', next: 'Drop the car off', mile: 3 },
    in_shop:   { label: 'At shop, diagnosing', owner: 'shop', next: 'Diagnose and send an estimate', mile: 3 },
    estimate:  { label: 'Estimate to approve', owner: 'dealer', next: 'Approve the estimate', mile: 3 },
    repairing: { label: 'Repair under way', owner: 'shop', next: 'Finish the repair', mile: 3 },
    ready:     { label: 'Ready for pickup', owner: 'customer', next: 'Pick up the car', mile: 5 },
    closed:    { label: 'Closed', owner: 'none', next: 'Picked up', mile: 5 }
  };
  var MILESTONES = ['Claim received', 'Coverage confirmed', 'Drop-off booked', 'In the shop', 'Ready for pickup'];
  var OWNER = { dealer: ['Dealership', 'b-owner-agency'], customer: ['Customer', 'b-owner-applicant'], shop: ['Shop', 'b-owner-carrier'], none: ['No one', 'b-owner-none'] };
  var SHOPS = [
    { id: 'kessler', name: 'Kessler Transmission', does: 'Transmission and drivetrain', addr: '2140 Mill Road', hours: 'Open until 5:30 PM', load: '2 of your jobs this week', match: true },
    { id: 'eastside', name: 'Eastside Auto Repair', does: 'General repair, A/C, engine', addr: '88 Commerce Street', hours: 'Open until 6:00 PM', load: '5 of your jobs this week' },
    { id: 'northgate', name: 'Northgate Tire & Brake', does: 'Brakes, tires, suspension', addr: '415 Northgate Avenue', hours: 'Open until 5:00 PM', load: '1 of your jobs this week' }
  ];
  function shopById(id) { for (var i = 0; i < SHOPS.length; i++) if (SHOPS[i].id === id) return SHOPS[i]; return null; }

  /* ------------------------------------------------------------------ fixtures */
  function initialState(ctx) {
    var t = ctx.loadedAt, tomorrow = K.startOfDay(t) + DAY;
    function claim(id, first, last, phone, vehicle, miles, concern, stage, shop, openedAgo, stageAgo, extra) {
      var c = { id: id, first: first, last: last, phone: phone, vehicle: vehicle, miles: miles, concern: concern, stage: stage, shop: shop,
        openedAt: t - openedAgo, stageAt: t - stageAgo, covered: stage !== 'submitted', coveredAt: null, slot: null, estimate: null, approvedAt: null, checkedInAt: null };
      for (var k in (extra || {})) c[k] = extra[k];
      return c;
    }
    return {
      screen: 'board',
      now: t,
      brand: K.resolveBrand(ctx, DEFAULT_BRAND),
      slots: [tomorrow + 8 * HOUR, tomorrow + 13.5 * HOUR, tomorrow + DAY + 9 * HOUR],
      shopNext: { kessler: tomorrow + 8 * HOUR, eastside: tomorrow + 2 * DAY + 10 * HOUR, northgate: tomorrow + 9 * HOUR },
      claims: [
        claim('marcus', 'Marcus', 'Hale', '(555) 010-4412', '2018 Ford Escape SE', 61240, 'Transmission slips between 2nd and 3rd gear, worse when it is cold. The wrench light came on this morning.', 'submitted', null, 25 * MIN, 25 * MIN),
        claim('luis', 'Luis', 'Ortega', '(555) 010-2207', '2019 Chevrolet Equinox LT', 48900, 'Check engine light and a rough idle at stop lights.', 'estimate', 'eastside', 4 * DAY, 3 * HOUR, { estimate: 540 }),
        claim('devon', 'Devon', 'Carter', '(555) 010-7765', '2017 Nissan Rogue SV', 72300, 'Will not shift out of park some mornings.', 'in_shop', 'kessler', 8 * DAY, 6 * DAY),
        claim('tanya', 'Tanya', 'Brooks', '(555) 010-9034', '2016 Toyota Camry LE', 84100, 'Air conditioning blows warm after ten minutes.', 'approved', 'eastside', 3 * DAY, 2 * DAY),
        claim('priya', 'Priya', 'Nair', '(555) 010-5518', '2015 Honda Accord EX', 96800, 'Grinding noise when braking at low speed.', 'repairing', 'northgate', 5 * DAY, 1 * DAY, { estimate: 385 }),
        claim('hannah', 'Hannah', 'Schmidt', '(555) 010-6621', '2018 Hyundai Tucson SEL', 57400, 'Coolant leak, temperature gauge climbing.', 'ready', 'eastside', 6 * DAY, 5 * HOUR, { estimate: 610 }),
        claim('ray', 'Ray', 'Thompson', '(555) 010-1189', '2014 Ford F-150 XLT', 118200, 'Whine from the rear differential at highway speed.', 'closed', 'kessler', 15 * DAY, 4 * DAY, { estimate: 1240 })
      ],
      texts: [],                               /* simulated texts to the walkthrough customer, newest first */
      log: [{ at: t - 25 * MIN, who: 'Customer', what: 'Claim started online by Marcus Hale' }],
      ui: { slot: null, shopForm: false }
    };
  }
  function walk(state) { return state.claims.filter(function (c) { return c.id === WALK; })[0]; }
  function addLog(state, who, what) { state.log.unshift({ at: state.now, who: who, what: what }); }
  function addText(state, why) { state.texts.unshift({ at: state.now, why: why }); }
  function setStage(state, c, stage) { c.stage = stage; c.stageAt = state.now; }

  function ownerOf(c) { return c.stage === 'submitted' ? 'dealer' : STAGES[c.stage].owner; }
  function nextOf(c, state) {
    if (c.stage === 'submitted' && c.covered) return 'Assign a shop';
    if (c.stage === 'scheduled' && c.slot) return 'Drop off ' + K.fmtDay(c.slot, state.now);
    if (c.stage === 'estimate' && c.estimate) return 'Approve the estimate: ' + K.fmtCurrency(c.estimate.total || c.estimate);
    return STAGES[c.stage].next;
  }

  /* What the customer is told right now. It never promises a finish date the shop has not given. */
  function custStatus(c, state) {
    var shop = shopById(c.shop);
    if (c.stage === 'approved') return { mode: 'action', title: 'Your next step: pick a drop-off time.', detail: 'Good news: this repair is covered under your warranty. ' + shop.name + ' will do the work.' };
    if (c.stage === 'scheduled') return { mode: 'calm', title: 'You’re booked for ' + K.fmtDay(c.slot, state.now) + '.', detail: 'Bring the car and your keys to ' + shop.name + ', ' + shop.addr + '. We’ll text you once the shop has looked at it.' };
    if (c.stage === 'in_shop') return { mode: 'calm', title: shop.name + ' has your car and is diagnosing it.', detail: 'No action needed from you right now. We’ll text you when there is news.' };
    if (c.stage === 'estimate') return { mode: 'calm', title: 'The shop has found the problem. We’re reviewing the repair.', detail: 'No action needed from you right now.' };
    if (c.stage === 'repairing') return { mode: 'calm', title: 'Your repair is approved and under way.', detail: 'No action needed from you right now. We’ll text you the moment it is ready.' };
    if (c.stage === 'ready') return { mode: 'done', title: 'Your car is ready for pickup.', detail: 'Pick it up from ' + shop.name + ', ' + shop.addr + '. ' + shop.hours + ' today.' };
    return { mode: 'calm', title: 'We’ve received your claim.', detail: 'Our team is reviewing it and will text you with the next step.' };
  }

  /* ------------------------------------------------------------------ shared pieces */
  function ownerPill(o) { return '<span class="b-pill ' + OWNER[o][1] + '">' + OWNER[o][0] + '</span>'; }
  function stagePill(stage) {
    return '<span class="b-stage' + (stage === 'closed' || stage === 'ready' ? ' b-stage-done' : '') + '"><i aria-hidden="true"></i>' + esc(STAGES[stage].label) + '</span>';
  }
  /* "Today, 8:00 AM" reads wrong mid-sentence; weekday names keep their capital. */
  function lc(s) { return s.replace(/^(Today|Tomorrow|Yesterday)/, function (m) { return m.toLowerCase(); }); }
  function photo(name) { return '<span class="d-photo">' + icon('image') + '<span>' + esc(name) + '</span></span>'; }
  function kv(rows) {
    return '<dl class="d-kv">' + rows.filter(Boolean).map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>'; }).join('') + '</dl>';
  }
  function estimateTable(c) {
    var e = c.estimate;
    return '<table class="d-est"><tbody><tr><td>Parts</td><td>' + K.fmtCurrency(e.parts) + '</td></tr>' +
      '<tr><td>Labor, ' + e.hours + ' hours</td><td>' + K.fmtCurrency(e.labor) + '</td></tr>' +
      '<tr class="d-est-total"><td>Total</td><td>' + K.fmtCurrency(e.total) + '</td></tr></tbody></table>';
  }

  function topNav(state) {
    var b = state.brand;
    return '<header class="b-top"><span class="b-brand">' + K.brandMark(b, 28) + '<span class="b-brand-name">' + esc(b.companyName) + '</span></span>' +
      '<nav class="b-tabs" aria-label="Workspace"><span class="b-tab on">Warranty claims</span><span class="b-tab b-tab-off">Shops</span><span class="b-tab b-tab-off">Renewals</span></nav>' +
      '<span class="b-user"><span class="b-avatar">' + esc(K.initials(b.agentName)) + '</span><span class="b-user-name">' + esc(b.agentName) + '</span></span></header>';
  }

  /* ------------------------------------------------------------------ dealership: the board */
  function boardScreen(state, ctx) {
    var now = state.now, rows = state.claims;
    function count(fn) { return rows.filter(fn).length; }
    var open = function (c) { return c.stage !== 'closed'; };
    var cards = [
      ['Open claims', count(open), 'Across ' + SHOPS.length + ' shops'],
      ['Waiting on you', count(function (c) { return open(c) && ownerOf(c) === 'dealer'; }), 'Coverage or an estimate'],
      ['Waiting on customer', count(function (c) { return ownerOf(c) === 'customer' && c.stage !== 'ready'; }), 'To book or drop off'],
      ['At a shop', count(function (c) { return ownerOf(c) === 'shop'; }), 'Diagnosing or repairing'],
      ['Ready for pickup', count(function (c) { return c.stage === 'ready'; }), 'Customer has been told']
    ];
    var html = '<div class="b-page"><div class="b-page-head"><div><h1 class="b-h1">Warranty claims</h1>' +
      '<p class="b-sub">Every open claim, which shop has the car, and who has to act next.</p></div>' +
      '<span class="b-live"><i aria-hidden="true"></i>Live</span></div>' +
      '<div class="b-cards">' + cards.map(function (c) {
        return '<div class="b-card b-stat"><span class="b-stat-l">' + c[0] + '</span><span class="b-stat-v">' + c[1] + '</span><span class="b-stat-h">' + c[2] + '</span></div>';
      }).join('') + '</div>';

    function nameLink(c, cls) { return '<a href="#" class="' + cls + '" data-action="open-claim" data-id="' + c.id + '">' + esc(c.first + ' ' + c.last) + '</a>'; }
    function shopName(c) { var s = shopById(c.shop); return s ? esc(s.name) : '<span class="b-faint">Not assigned</span>'; }
    function age(c) {
      var stale = ownerOf(c) === 'shop' && now - c.stageAt > 4 * DAY;
      return '<span' + (stale ? ' class="d-stale"' : '') + '>' + K.fmtDuration(c.stageAt, now) + '</span>';
    }
    if (ctx.narrow()) {
      html += '<ul class="b-rows">' + rows.map(function (c) {
        return '<li class="b-card b-row"><div class="b-row-top">' + nameLink(c, 'b-row-name') + stagePill(c.stage) + '</div>' +
          '<p class="b-row-pol">' + esc(c.vehicle) + ' · ' + shopName(c) + '</p>' +
          '<div class="b-row-next">' + ownerPill(ownerOf(c)) + '<span>' + esc(nextOf(c, state)) + '</span></div>' +
          '<p class="b-row-meta">In this stage ' + age(c) + ' · opened ' + esc(K.fmtRelative(c.openedAt, now)) + '</p></li>';
      }).join('') + '</ul>';
    } else {
      html += '<div class="b-card b-table-wrap"><table class="b-table"><thead><tr><th scope="col">Customer · Vehicle</th><th scope="col">Shop</th>' +
        '<th scope="col">Stage</th><th scope="col">Waiting on</th><th scope="col">In stage</th></tr></thead><tbody>' +
        rows.map(function (c) {
          return '<tr><td>' + nameLink(c, 'b-name') + '<div class="b-dim">' + esc(c.vehicle) + '</div></td>' +
            '<td class="nw">' + shopName(c) + '</td><td>' + stagePill(c.stage) + '</td>' +
            '<td class="b-next">' + ownerPill(ownerOf(c)) + '<div class="b-dim b-trunc" title="' + esc(nextOf(c, state)) + '">' + esc(nextOf(c, state)) + '</div></td>' +
            '<td class="b-when nw">' + age(c) + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    return html + '<p class="b-foot">Stages and wording are illustrative. A real build follows your warranty terms and the shops you already use.</p></div>';
  }

  /* ------------------------------------------------------------------ dealership: one claim */
  function claimScreen(state, ctx) {
    var now = state.now, b = state.brand, c = walk(state), shop = shopById(c.shop);

    var html = '<div class="b-page"><div class="b-page-head"><a href="#" class="b-backlink" data-action="noop">' + icon('arrow-left') + 'Warranty claims</a>' +
      '<span class="b-live"><i aria-hidden="true"></i>Live</span></div>' +
      '<div class="b-detail-head"><div><div class="b-title-row"><h1 class="b-h1 b-h1-lg">' + esc(c.first + ' ' + c.last) + '</h1>' + stagePill(c.stage) + '<span class="b-faint b-small">Fictional customer</span></div>' +
      '<p class="b-sub">' + esc(c.vehicle) + ' · ' + c.miles.toLocaleString('en-US') + ' miles · sold 74 days ago</p></div>' +
      '<div class="b-next-row">' + ownerPill(ownerOf(c)) + '<span class="b-dim2 b-small">' + esc(nextOf(c, state)) + '</span></div></div>';

    var left = '<section class="b-card b-pad"><div class="b-sec-head"><h2 class="b-h2">Claim from the customer</h2>' +
      '<span class="b-dim b-small">Started online · ' + esc(K.fmtRelative(c.openedAt, now)) + '</span></div>' +
      '<blockquote class="d-quote">' + esc(c.concern) + '</blockquote>' +
      kv([['Drivable', 'Yes, with care'], ['Photo', photo('dash-warning.jpg')]]) + '</section>';

    left += '<section class="b-card b-pad" id="d-coverage"><div class="b-sec-head"><h2 class="b-h2">Coverage decision</h2><span class="b-dim b-small">Yours to make</span></div>';
    if (!c.covered) {
      left += '<p class="b-body b-dim2 d-gap">On file: ' + WARRANTY + ', dealer-backed, with 106 days and about 4,100 miles left. Transmission is a listed component.</p>' +
        '<div class="d-acts"><button type="button" class="b-btn b-btn-secondary" data-action="noop">Not covered</button>' +
        '<button type="button" class="b-btn b-btn-primary" data-action="cover">' + icon('shield-check') + 'Covered: record the decision</button></div>';
    } else {
      left += '<p class="d-recorded">' + icon('circle-check') + '<span><b>Covered</b> under the ' + WARRANTY + ', with a ' + K.fmtCurrency(DEDUCTIBLE) + ' deductible. ' +
        'Recorded by ' + esc(b.agentName) + ', ' + esc(K.fmtDateTime(c.coveredAt)) + '.</span></p>';
    }
    left += '</section>';

    if (c.covered && !c.shop) {
      left += '<section class="b-card b-pad" id="d-shops"><div class="b-sec-head"><h2 class="b-h2">Assign a shop</h2><span class="b-dim b-small">Live availability from each shop’s calendar</span></div><ul class="d-shops">' +
        SHOPS.map(function (s) {
          return '<li' + (s.match ? ' class="d-shop-match"' : '') + '><div class="d-shop-main"><p class="b-strong">' + esc(s.name) + (s.match ? '<span class="b-tag d-tag-match">Best match</span>' : '') + '</p>' +
            '<p class="b-dim">' + esc(s.does) + ' · ' + esc(s.load) + '</p>' +
            '<p class="b-small d-next">' + icon('calendar') + 'Next opening: ' + esc(K.fmtDay(state.shopNext[s.id], now)) + '</p></div>' +
            '<button type="button" class="b-btn ' + (s.match ? 'b-btn-primary' : 'b-btn-secondary') + '" data-action="assign" data-shop="' + s.id + '">Assign</button></li>';
        }).join('') + '</ul></section>';
    }
    if (shop) {
      left += '<section class="b-card b-pad" id="d-repair"><div class="b-sec-head"><h2 class="b-h2">Repair at ' + esc(shop.name) + '</h2><span class="b-dim b-small">' + esc(shop.addr) + '</span></div>' +
        kv([
          ['Drop-off', c.slot ? esc(K.fmtDay(c.slot, now)) + (c.checkedInAt ? ' · checked in ' + esc(K.fmtTime(c.checkedInAt)) : ' · booked by ' + esc(c.first)) : 'Waiting for ' + esc(c.first) + ' to pick a time'],
          c.estimate ? ['Diagnosis', esc(c.estimate.diagnosis)] : null,
          c.estimate ? ['Photo from shop', photo(c.estimate.photo)] : null
        ]);
      if (c.estimate) {
        left += '<div class="d-est-wrap" id="d-estimate"><p class="b-label">Estimate from the shop</p>' + estimateTable(c) +
          '<p class="b-dim2 b-small">Customer pays the ' + K.fmtCurrency(DEDUCTIBLE) + ' deductible. You pay ' + K.fmtCurrency(c.estimate.total - DEDUCTIBLE) + '.</p>';
        if (c.stage === 'estimate') {
          left += '<div class="d-acts"><button type="button" class="b-btn b-btn-secondary" data-action="noop">Question it</button>' +
            '<button type="button" class="b-btn b-btn-primary" data-action="approve">' + icon('check') + 'Approve ' + K.fmtCurrency(c.estimate.total) + '</button></div>';
        } else {
          left += '<p class="d-recorded">' + icon('circle-check') + '<span><b>Approved.</b> Authorization ' + AUTH + ', by ' + esc(b.agentName) + ', ' + esc(K.fmtDateTime(c.approvedAt)) + '.</span></p>';
        }
        left += '</div>';
      }
      left += '</section>';
    }

    var right = '<section class="b-card b-pad"><h2 class="b-h2">Warranty on file</h2>' +
      kv([['Cover', WARRANTY], ['Backed by', esc(b.companyName)], ['Deductible', K.fmtCurrency(DEDUCTIBLE) + ' per visit'], ['Remaining', '106 days · about 4,100 miles']]) + '</section>';

    right += '<section class="b-card b-pad"><div class="b-sec-head"><h2 class="b-h2">Texts to the customer</h2><span class="b-faint b-small">Simulated · none sent</span></div>' +
      (state.texts.length === 0 ? '<p class="b-dim b-body">Nothing sent yet.</p>' :
        '<ul class="b-notifs">' + state.texts.map(function (n) {
          return '<li>' + icon('message-square-text') + '<span><span class="b-body">' + esc(n.why) + '</span>' +
            '<span class="b-dim b-small">' + esc(K.maskPhone(c.phone)) + ' · ' + esc(K.fmtRelative(n.at, now)) + ' · Not delivered</span></span></li>';
        }).join('') + '</ul>') + '</section>';

    right += '<section class="b-card b-pad"><h2 class="b-h2">Activity</h2><ol class="d-log">' + state.log.map(function (e) {
      return '<li><span class="b-body">' + esc(e.what) + '</span><span class="b-faint b-small">' + esc(e.who) + ' · ' + esc(K.fmtDateTime(e.at)) + '</span></li>';
    }).join('') + '</ol></section>';

    return html + '<div class="b-grid"><div class="b-col">' + left + '</div><div class="b-col">' + right + '</div></div></div>';
  }

  /* ------------------------------------------------------------------ customer: the status page */
  function statusScreen(state) {
    var now = state.now, b = state.brand, c = walk(state), shop = shopById(c.shop), st = custStatus(c, state);
    var mile = STAGES[c.stage].mile, allDone = mile >= MILESTONES.length;
    var pill = st.mode === 'action' ? ['Action needed', 't-pill-action'] : st.mode === 'done' ? ['Ready', 't-pill-ok'] : ['In progress', 't-pill-brand'];

    var html = '<div class="t-page"><header class="t-head"><span class="t-brand">' + K.brandMark(b, 30) + '<span>' + esc(b.companyName) + '</span></span>' +
      '<span class="t-help">Need help?</span></header>' +
      '<div class="t-hello"><p>Hi ' + esc(c.first) + ',</p><h1>Your warranty repair, start to finish.</h1><p>' + esc(c.vehicle) + '</p></div>';

    html += '<section class="t-card" id="t-status"><div class="t-card-head"><div><p class="t-kicker">Your repair</p><h2>Where things stand</h2></div>' +
      '<span class="t-pill ' + pill[1] + '"><i aria-hidden="true"></i>' + pill[0] + '</span></div>' +
      '<ol class="t-miles" aria-label="Repair milestones">' + MILESTONES.map(function (m, i) {
        var done = allDone || i < mile, cur = !allDone && i === mile;
        return '<li class="' + (done ? 'done' : cur ? 'cur' : '') + '"' + (cur ? ' aria-current="step"' : '') + '><span class="t-dot">' + (done ? icon('check') : (i + 1)) + '</span>' +
          '<span class="t-mile"><strong>' + m + '</strong><small>' + (done ? 'Complete' : cur ? 'In progress' : 'Up next') + '</small></span></li>';
      }).join('') + '</ol>' +
      '<div class="t-now"><p class="t-kicker">Current status</p><h3>' + esc(st.title) + '</h3><p>' + esc(st.detail) + '</p>' +
      (c.stage === 'ready' ? '<div class="t-next"><p class="t-kicker t-kicker-muted">What you pay</p><p class="t-next-who">' + K.fmtCurrency(DEDUCTIBLE) + ' deductible, at the shop</p><p>The rest of the repair is covered by your warranty.</p></div>' : '') +
      '</div><p class="t-meta"><span>' + icon('clock') + 'Last updated ' + esc(K.fmtRelative(c.stageAt, now)) + '</span></p></section>';

    if (c.stage === 'approved') {
      html += '<section class="t-card t-action" id="t-book"><h2>Pick a drop-off time</h2><p class="t-sub">' + esc(shop.name) + ' · ' + esc(shop.addr) + '</p><div class="d-slots">' +
        state.slots.map(function (s, i) {
          return '<button type="button" class="d-slot" data-action="slot" data-i="' + i + '" aria-pressed="' + (state.ui.slot === i) + '">' + icon('calendar') + esc(K.fmtDay(s, now)) + '</button>';
        }).join('') + '</div>' +
        '<button type="button" class="t-btn" data-action="book"' + (state.ui.slot === null ? ' disabled' : '') + '>' + icon('calendar-check') + 'Confirm drop-off</button>' +
        '<p class="t-fine t-center">Times come from the shop’s own calendar.</p></section>';
    } else if (shop) {
      html += '<section class="t-card"><h2>Your repair shop</h2><p class="t-sub"><strong>' + esc(shop.name) + '</strong> · ' + esc(shop.addr) + '</p><ul class="t-docs">' +
        '<li><span class="t-doc">' + icon('calendar') + '</span><span class="t-doc-main"><span>Drop-off</span><small>' + esc(K.fmtDay(c.slot, now)) + '</small></span>' +
        '<span class="t-pill ' + (c.checkedInAt ? 't-doc-accepted">Done' : 't-doc-received">Booked') + '</span></li>' +
        '<li><span class="t-doc">' + icon('wrench') + '</span><span class="t-doc-main"><span>Repair</span><small>' + (c.stage === 'ready' ? 'Finished ' + esc(lc(K.fmtDay(c.stageAt, now))) : c.stage === 'repairing' ? 'Approved and under way' : 'Not started yet') + '</small></span>' +
        '<span class="t-pill ' + (c.stage === 'ready' ? 't-doc-accepted">Done' : c.stage === 'repairing' ? 't-doc-received">In progress' : 't-doc-requested">Waiting') + '</span></li></ul></section>';
    }

    html += '<section class="t-card"><h2>Questions? We’re here.</h2><p class="t-sub">Your contact is <strong>' + esc(b.agentName) + '</strong> at ' + esc(b.companyName) + '.</p>' +
      '<div class="t-contact"><span>' + icon('phone') + esc(b.supportPhone) + '</span><span>' + icon('mail') + esc(b.supportEmail) + '</span></div></section>' +
      '<footer class="t-foot"><span>' + icon('lock') + 'Your repair. One clear view.</span><span>Interactive demo · Fictional data</span></footer></div>';
    return html;
  }

  /* ------------------------------------------------------------------ shop: its own jobs */
  function shopScreen(state) {
    var now = state.now, b = state.brand, c = walk(state), shop = shopById(SHOP);
    var devon = state.claims.filter(function (x) { return x.id === 'devon'; })[0];
    var pill = { in_shop: ['Diagnosing', 't-doc-requested'], estimate: ['Estimate sent', 't-doc-received'], repairing: ['Approved', 't-doc-accepted'], ready: ['Ready', 't-doc-accepted'] }[c.stage] || ['Booked', 't-doc-received'];

    var html = '<div class="t-page"><header class="t-head"><span class="t-brand"><span class="x-mark d-shop-mark" style="width:30px;height:30px;font-size:13px">' + esc(K.initials(shop.name)) + '</span><span>' + esc(shop.name) + '</span></span>' +
      '<span class="t-help">No login</span></header>' +
      '<div class="t-hello"><p>Jobs from ' + esc(b.companyName) + '</p><h1>Your jobs</h1><p>This link shows only the jobs assigned to your shop.</p></div>';

    html += '<section class="t-card" id="s-job"><div class="t-card-head"><div><p class="t-kicker">Warranty repair</p><h2>' + esc(c.vehicle) + '</h2></div>' +
      '<span class="t-pill ' + pill[1] + '">' + pill[0] + '</span></div>' +
      '<p class="t-sub">' + esc(c.first + ' ' + c.last) + ' · dropped off ' + esc(lc(K.fmtDay(c.checkedInAt, now))) + '</p>' +
      '<blockquote class="d-quote">' + esc(c.concern) + '</blockquote>';
    if (c.stage === 'in_shop' && !state.ui.shopForm) {
      html += '<p class="t-fine">Authorized so far: diagnosis only.</p>' +
        '<button type="button" class="t-btn" data-action="open-estimate">' + icon('clipboard-check') + 'Add diagnosis and estimate</button>';
    } else if (c.stage === 'in_shop') {
      html += '<div class="s-form"><p class="t-kicker t-kicker-muted">Diagnosis</p><p class="s-field">' + esc(ESTIMATE.diagnosis) + '</p>' +
        '<div class="s-row"><div><p class="t-kicker t-kicker-muted">Parts</p><p class="s-field">' + K.fmtCurrency(ESTIMATE.parts) + '</p></div>' +
        '<div><p class="t-kicker t-kicker-muted">Labor, ' + ESTIMATE.hours + ' h</p><p class="s-field">' + K.fmtCurrency(ESTIMATE.labor) + '</p></div></div>' +
        '<p class="s-photo">' + photo(ESTIMATE.photo) + '<span class="t-fine">Photo attached</span></p>' +
        '<p class="s-total"><span>Total</span><b>' + K.fmtCurrency(ESTIMATE.total) + '</b></p></div>' +
        '<button type="button" class="t-btn" data-action="send-estimate">' + icon('arrow-right') + 'Send estimate to ' + esc(b.companyName) + '</button>' +
        '<p class="t-fine t-center">Demo: the estimate is filled in for you.</p>';
    } else if (c.stage === 'estimate') {
      html += '<div class="t-received s-note" role="status">' + icon('clock') + '<div><p>Estimate sent. Waiting for approval.</p><p>Do not start the repair until ' + esc(b.companyName) + ' approves it.</p></div></div>';
    } else if (c.stage === 'repairing') {
      html += '<div class="t-received s-note" role="status">' + icon('circle-check') + '<div><p>Approved: ' + K.fmtCurrency(ESTIMATE.total) + ' · Authorization ' + AUTH + '</p>' +
        '<p>Bill ' + esc(b.companyName) + ' ' + K.fmtCurrency(ESTIMATE.total - DEDUCTIBLE) + '. Collect the ' + K.fmtCurrency(DEDUCTIBLE) + ' deductible from the customer.</p></div></div>' +
        '<button type="button" class="t-btn" data-action="mark-ready">' + icon('check') + 'Mark ready for pickup</button>';
    } else if (c.stage === 'ready') {
      html += '<div class="t-received s-note" role="status">' + icon('circle-check') + '<div><p>Marked ready for pickup.</p><p>' + esc(c.first) + ' and ' + esc(b.companyName) + ' have both been told.</p></div></div>';
    }
    html += '</section>';

    html += '<section class="t-card"><div class="t-card-head"><div><p class="t-kicker">Warranty repair</p><h2>' + esc(devon.vehicle) + '</h2></div><span class="t-pill t-doc-requested">Diagnosing</span></div>' +
      '<p class="t-sub">' + esc(devon.first + ' ' + devon.last) + ' · with you for ' + K.fmtDuration(devon.stageAt, now) + '</p>' +
      '<p class="s-nudge">' + icon('triangle-alert') + esc(b.companyName) + ' asked for an update on this one.</p></section>' +
      '<footer class="t-foot"><span>' + icon('lock') + 'Only your shop’s jobs are shown here.</span><span>Interactive demo · Fictional data</span></footer></div>';
    return html;
  }

  /* ------------------------------------------------------------------ the frame */
  function render(state, ctx) {
    var c = walk(state);
    if (state.screen === 'sms') {
      return K.phoneStage(c.first + '’s phone · the customer’s side', K.smsThread({ sender: state.brand.companyName, at: state.texts.length ? state.texts[state.texts.length - 1].at : state.now,
        body: 'Hi ' + c.first + ', this is ' + state.brand.companyName + '. Your warranty repair is approved. Pick a drop-off time here:', link: SMS_LINK, action: 'open-status' }));
    }
    if (state.screen === 'status') return K.phoneStage(c.first + '’s phone · the customer’s side', statusScreen(state), 'p-phone-tracker');
    if (state.screen === 'shop') return K.phoneStage(shopById(SHOP).name + ' · the shop’s side', shopScreen(state), 'p-phone-tracker');
    return topNav(state) + '<div class="b-main">' + (state.screen === 'claim' ? claimScreen(state, ctx) : boardScreen(state, ctx)) + '</div>';
  }

  /* ------------------------------------------------------------------ the workflow */
  global.DemoWorkflows.dealers = {
    id: 'dealers',
    title: 'Warranty repair board for a used car dealership',
    byline: 'Built by Emberforge, a custom software studio in Chattanooga, TN.',
    intro: {
      kicker: 'Interactive demo · about a minute',
      heading: 'Half a staffer’s day goes to phone tag between the customer and the shops.',
      body: 'This is a clickable walkthrough of a warranty repair board for a dealership that backs its own warranty and sends the work to outside shops. You will play all three sides: the dealership, the customer and the repair shop.',
      by: 'Built by Emberforge, a custom software studio in Chattanooga, TN. Fictional data. Nothing is sent.',
      button: 'Start the demo'
    },
    exitUrl: '/industries/#auto-dealers',
    exitLabel: 'Back to used auto dealerships',
    cta: { label: 'Book a free 30-minute call', href: '/?intent=dealers-demo#contact', note: 'No cost, no obligation. Erick replies within a day to set a time.' },
    publicScreens: ['sms', 'status', 'shop'],
    appClass: 'demo-kit',
    initialState: initialState,
    render: render,
    appLabel: function (state) {
      return state.screen === 'shop' ? 'The repair shop’s phone, demo copy' : (state.screen === 'sms' || state.screen === 'status') ? 'The customer’s phone, demo copy' : state.brand.companyName + ' claims dashboard, demo copy';
    },
    appStyle: function (state) { return K.brandStyle(state.brand); },
    guideNote: function (state) { return K.brandNote(state.brand, 'The customers, shops and numbers are fictional.'); },

    actions: {
      'open-claim': function (state, el) { if (el.getAttribute('data-id') === WALK) state.screen = 'claim'; },
      'cover': function (state) {
        var c = walk(state);
        if (c.covered) return;
        c.covered = true; c.coveredAt = state.now;
        addLog(state, state.brand.agentName, 'Coverage recorded: covered, ' + K.fmtCurrency(DEDUCTIBLE) + ' deductible');
      },
      'assign': function (state, el, ctx) {
        var c = walk(state), s = shopById(el.getAttribute('data-shop'));
        if (!s || !c.covered || c.shop) return;
        c.shop = s.id;
        setStage(state, c, 'approved');
        addLog(state, state.brand.agentName, 'Assigned to ' + s.name);
        addText(state, 'Approved: pick a drop-off time');
        ctx.toast('Assigned to ' + s.name + '. Simulated text created for ' + c.first + ' (not sent).');
      },
      'open-status': function (state) { state.screen = 'status'; },
      'slot': function (state, el) { state.ui.slot = +el.getAttribute('data-i'); },
      'book': function (state) {
        var c = walk(state);
        if (state.ui.slot === null || c.stage !== 'approved') return;
        c.slot = state.slots[state.ui.slot];
        setStage(state, c, 'scheduled');
        addLog(state, 'Customer', 'Drop-off booked for ' + K.fmtDateTime(c.slot));
      },
      'open-estimate': function (state) { state.ui.shopForm = true; },
      'send-estimate': function (state) {
        var c = walk(state);
        if (c.stage !== 'in_shop') return;
        c.estimate = JSON.parse(JSON.stringify(ESTIMATE));
        setStage(state, c, 'estimate');
        state.ui.shopForm = false;
        addLog(state, shopById(SHOP).name, 'Diagnosis and estimate received: ' + K.fmtCurrency(ESTIMATE.total));
      },
      'approve': function (state, el, ctx) {
        var c = walk(state);
        if (c.stage !== 'estimate') return;
        c.approvedAt = state.now;
        setStage(state, c, 'repairing');
        addLog(state, state.brand.agentName, 'Estimate approved: ' + K.fmtCurrency(c.estimate.total) + ', authorization ' + AUTH);
        addText(state, 'Repair approved and under way');
        ctx.toast('Approved. ' + shopById(SHOP).name + ' can start, and ' + c.first + ' has been told.');
      },
      'mark-ready': function (state) {
        var c = walk(state);
        if (c.stage !== 'repairing') return;
        setStage(state, c, 'ready');
        addLog(state, shopById(SHOP).name, 'Marked ready for pickup');
        addText(state, 'Ready for pickup');
      }
    },

    steps: [
      { id: 'open', title: 'Open the new claim', role: 'You are the dealership',
        instruction: 'This board is every open claim, which shop has the car and who has to act next. Marcus started a claim online 25 minutes ago. Open <b>Marcus Hale</b>.',
        why: 'Today this lives in one person’s head and a notepad. Here anyone on your team can see where each car is, and a job that has sat at a shop too long shows in red.',
        target: function () { return '[data-action="open-claim"][data-id="marcus"]'; },
        done: function (s) { return s.screen === 'claim'; },
        result: 'Marcus described the problem himself and attached a photo. Nobody took that call.' },

      { id: 'assign', title: 'Decide coverage, pick a shop', role: 'You are the dealership',
        instruction: function (s, ctx) {
          return walk(s).covered ? 'Now choose who does the work. ' + K.tap(ctx) + ' <b>Assign</b> beside Kessler Transmission.' : 'Coverage is still your call. ' + K.tap(ctx) + ' <b>Covered: record the decision</b>.';
        },
        why: 'How you decide coverage does not change. The system records who decided and when, then shows each shop’s next opening, so you choose a shop without calling three of them.',
        target: function (s) { var c = walk(s); return !c.covered ? '[data-action="cover"]' : (!c.shop ? '[data-action="assign"][data-shop="kessler"]' : null); },
        done: function (s) { return !!walk(s).shop; },
        result: 'Recorded and assigned. Marcus gets a text asking him to pick a drop-off time.' },

      { id: 'book', title: 'Book the drop-off', role: 'You are now Marcus, the customer',
        enter: function (s) { s.screen = 'sms'; },
        instruction: function (s, ctx) {
          if (s.screen === 'sms') return 'This is Marcus’s phone. ' + K.tap(ctx) + ' the <b>link in the text</b>.';
          return s.ui.slot === null ? 'His repair is covered and he can book it himself. Pick a <b>drop-off time</b>.' : K.tap(ctx) + ' <b>Confirm drop-off</b>.';
        },
        why: 'No app and no password. The times come from the shop’s own calendar, so the customer books a real opening and your staff make no calls to arrange it.',
        target: function (s) { return s.screen === 'sms' ? '[data-action="open-status"]' : (s.ui.slot === null ? '[data-action="slot"][data-i="0"]' : '[data-action="book"]'); },
        allow: function () { return ['[data-action="slot"]']; },
        done: function (s) { return walk(s).stage === 'scheduled'; },
        result: 'Booked. The shop now has the job on its list, and nobody picked up a phone.' },

      { id: 'estimate', title: 'Diagnose and quote', role: 'You are now the repair shop',
        enter: function (s) {
          var c = walk(s);
          s.now = c.slot + 5 * MIN; c.checkedInAt = s.now; setStage(s, c, 'in_shop');
          addLog(s, shopById(SHOP).name, 'Car checked in');
          s.now = c.slot + 2 * HOUR + 20 * MIN;
          s.screen = 'shop'; s.ui.shopForm = false;
        },
        instruction: function (s, ctx) {
          return s.ui.shopForm ? 'The diagnosis, the estimate and a photo are filled in. ' + K.tap(ctx) + ' <b>Send estimate</b>.' : 'Marcus has dropped the car off. This is the shop’s view: a link, no login, only its own jobs. ' + K.tap(ctx) + ' <b>Add diagnosis and estimate</b>.';
        },
        why: 'A shop will not learn new software for one dealer. A link that opens on a phone and shows only its jobs is something a service writer will actually use.',
        target: function (s) { return s.ui.shopForm ? '[data-action="send-estimate"]' : '[data-action="open-estimate"]'; },
        done: function (s) { return walk(s).stage === 'estimate'; },
        result: 'Sent. The shop is told not to start until you approve.' },

      { id: 'approve', title: 'Approve the cost', role: 'You are the dealership',
        enter: function (s) { s.now += 35 * MIN; s.screen = 'claim'; },
        instruction: function (s, ctx) { return 'The estimate is on the claim with the diagnosis and the shop’s photo. ' + K.tap(ctx) + ' <b>Approve $860</b>.'; },
        why: 'Repair costs creep when nobody checks estimates. Here no work starts until you approve it, and the approval is logged with an authorization number, your name and the time.',
        target: function () { return '[data-action="approve"]'; },
        done: function (s) { return walk(s).stage === 'repairing'; },
        result: 'Approved and logged. The shop can start, and Marcus has been told without a call.' },

      { id: 'ready', title: 'Finish the job', role: 'You are the repair shop',
        enter: function (s) { s.now = K.startOfDay(s.now) + 2 * DAY + 15 * HOUR + 10 * MIN; s.screen = 'shop'; },
        instruction: function (s, ctx) { return 'Two days later the repair is done. The shop sees what was approved and who pays what. ' + K.tap(ctx) + ' <b>Mark ready for pickup</b>.'; },
        why: 'This one tap replaces the call your staff make to the shop and then the call they make to the customer.',
        target: function () { return '[data-action="mark-ready"]'; },
        done: function (s) { return walk(s).stage === 'ready'; },
        result: 'Done. You and Marcus are both told at once.' },

      { id: 'see', title: 'What the customer sees now', role: 'You are Marcus, the customer', passive: true, scroll: 'start',
        enter: function (s) { s.now += 2 * MIN; s.screen = 'status'; },
        instruction: 'Marcus’s page says the car is <b>ready for pickup</b>, where to get it and what he owes. He never had to call to ask where his car was.',
        why: 'The repair is rarely what a customer remembers. Being kept in the dark is. A claim that feels handled is what makes the next warranty an easy sale.',
        target: function () { return '#t-status .t-now'; } }
    ],

    completion: {
      heading: 'One claim, three parties, no phone tag.',
      body: 'The customer booked it, the shop quoted it, you approved it, and everyone could see where the car was. Yours would be built around your warranty terms, your shops and the DMS you already run.',
      bullets: [
        'The customer never called to ask where the car was.',
        'Each shop saw only its own jobs, with no login.',
        'No repair started before you approved the cost.',
        'Coverage decisions stayed yours. The system only recorded them.'
      ]
    }
  };
})(window);
