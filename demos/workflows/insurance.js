/* The insurance walkthrough: "Application tracker for a life insurance brokerage".
 *
 * Fixtures, screens, actions and steps for /demos/insurance-application-tracker/. The shell
 * in demos/demo-shell.js runs it. Everything on screen is fictional and every "send" only
 * changes local state.
 *
 * The screens, the stage wording and the seven applicants follow the working Broker
 * Dashboard demo (the Applications workspace), checked against these files on
 * 23 December 2026:
 *   src/config/underwriting.ts                         stages, statuses, next-action rules
 *   src/app/applications/ApplicationsList.tsx          the pipeline
 *   src/app/applications/[id]/ApplicationDetail.tsx    one application
 *   src/app/applications/[id]/RequestDocumentDialog.tsx, StageDialog.tsx
 *   src/components/client/ClientTracker.tsx            what the applicant sees
 *   supabase/migrations/…_uw_underwriting_demo.sql     the seed data
 * When one of those changes, change the matching function here.
 *
 * Branding by link (?agency=, ?color=, ?agent=) is handled by DemoKit.resolveBrand; see
 * demos/demo-kit.js.
 */
(function (global) {
  'use strict';

  var S = global.DemoShell, esc = S.esc, icon = S.icon;
  var MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  var WALK = 'jordan';

  /* ------------------------------------------------------------------ configuration */
  var STAGES = [
    { key: 'submitted', label: 'Application submitted', clientLabel: 'Application', owner: 'agency',
      hint: 'Review the submitted application and prepare it for underwriting.',
      client: { title: 'We’ve received your application.', detail: 'Your agency team is reviewing it and preparing it for the next step. No action is needed from you right now.' } },
    { key: 'health_information', label: 'Health information', clientLabel: 'Health information', owner: 'agency',
      hint: 'Gather the health information the carrier needs. Request documents from the applicant as needed.',
      client: { title: 'We’re gathering the information the carrier needs.', detail: 'Your agency team will let you know if anything is needed from you. No action is needed from you right now.' } },
    { key: 'carrier_underwriting', label: 'Carrier underwriting', clientLabel: 'Carrier review', owner: 'carrier',
      hint: 'Waiting on the carrier. Follow up if the carrier requests more information.',
      client: { title: 'Your application is with the carrier for review.', detail: 'No action needed from you right now. We’ll let you know if anything changes.' } },
    { key: 'offer_final', label: 'Offer and final requirements', clientLabel: 'Offer & final steps', owner: 'agency',
      hint: 'Review the carrier’s offer with the applicant and collect any final requirements.',
      client: { title: 'The carrier has responded to your application.', detail: 'Your agent will walk you through the details and any final paperwork. Coverage begins only after these final steps are complete.' } },
    { key: 'coverage_active', label: 'Coverage active', clientLabel: 'Coverage active', owner: 'none',
      hint: 'Policy is in force. Nothing outstanding for underwriting.',
      client: { title: 'Your coverage is active.', detail: 'Your policy is in force. Your agent remains your point of contact for any questions.' } }
  ];
  var OWNER_LABEL = { applicant: 'Applicant', agency: 'Agency', carrier: 'Carrier', none: 'No one' };
  var OWNER_CLIENT_LABEL = { applicant: 'You', agency: 'Your agency team', carrier: 'The insurance carrier', none: 'Nothing pending' };
  var REQ_LABEL = { requested: 'Requested', received: 'Received, awaiting review', accepted: 'Accepted', needs_correction: 'Needs correction' };
  var REQ_CLIENT_LABEL = { requested: 'Action needed', received: 'Received', accepted: 'Reviewed', needs_correction: 'Please resubmit' };
  var PRESETS = [
    { title: 'Health questionnaire', instructions: 'Please complete your health questionnaire and return it here.' },
    { title: 'Proof of income', instructions: 'Please upload a recent pay stub or a tax return summary.' },
    { title: 'Photo ID', instructions: 'Please upload a clear copy of a government-issued photo ID.' },
    { title: 'Bank draft authorization', instructions: 'Please upload the completed bank draft form.' }
  ];
  var DEFAULT_BRAND = { companyName: 'Fernhollow Life Partners', primary: '#1F4E5F', agentName: 'Avery Collins', supportPhone: '(555) 010-2040', supportEmail: 'support@fernhollow.example' };

  function stageIndex(key) { for (var i = 0; i < STAGES.length; i++) if (STAGES[i].key === key) return i; return -1; }
  function getStage(key) { return STAGES[Math.max(0, stageIndex(key))]; }
  function isOpen(r) { return r.status !== 'accepted'; }

  /* Who needs to act next. Derived from the requirements first, then from the stage default.
     Both sides use it, so the broker and the applicant can never be told different things. */
  function nextAction(stageKey, reqs) {
    var applicantOpen = reqs.filter(function (r) { return r.responsible === 'applicant' && (r.status === 'requested' || r.status === 'needs_correction'); });
    if (applicantOpen.length) {
      var corr = applicantOpen.some(function (r) { return r.status === 'needs_correction'; });
      return { owner: 'applicant', summary: applicantOpen.length === 1 ? (corr ? 'Resubmit' : 'Submit') + ': ' + applicantOpen[0].title : applicantOpen.length + ' items waiting on the applicant' };
    }
    var received = reqs.filter(function (r) { return r.status === 'received'; });
    if (received.length) return { owner: 'agency', summary: received.length === 1 ? 'Review received: ' + received[0].title : 'Review ' + received.length + ' received documents' };
    var agencyOpen = reqs.filter(function (r) { return r.responsible === 'agency' && isOpen(r); });
    if (agencyOpen.length) return { owner: 'agency', summary: agencyOpen[0].title };
    var carrierOpen = reqs.filter(function (r) { return r.responsible === 'carrier' && isOpen(r); });
    if (carrierOpen.length) return { owner: 'carrier', summary: 'Carrier: ' + carrierOpen[0].title };
    var st = getStage(stageKey);
    return { owner: st.owner, summary: st.hint };
  }

  /* What the applicant is told right now. Never promises approval, dates or coverage before
     a person at the agency sets that stage. */
  function clientStatus(stageKey, reqs) {
    var action = reqs.filter(function (r) { return r.responsible === 'applicant' && (r.status === 'requested' || r.status === 'needs_correction'); });
    if (action.length) {
      var corr = action.some(function (r) { return r.status === 'needs_correction'; });
      return { mode: 'action',
        title: action.length === 1 ? (corr ? 'Your next step: Send an updated copy of a document.' : 'Your next step: Submit the requested document.') : 'Your next step: Submit ' + action.length + ' requested documents.',
        detail: 'Your agency team needs this to keep your application moving. You’ll find the details below.' };
    }
    if (reqs.some(function (r) { return r.status === 'received'; })) {
      return { mode: 'received', title: 'We’ve received your document. Your agency team will review it.', detail: 'No further action is needed from you on this item right now.' };
    }
    var st = getStage(stageKey);
    return { mode: 'calm', title: st.client.title, detail: st.client.detail };
  }

  /* branding, colour and date helpers are shared by every demo: demos/demo-kit.js */
  var K = global.DemoKit;
  var initials = K.initials, brandMark = K.brandMark;
  var fmtDate = K.fmtDate, fmtTime = K.fmtTime, fmtDateTime = K.fmtDateTime, fmtRelative = K.fmtRelative,
    fmtDuration = K.fmtDuration, fmtCurrency = K.fmtCurrency, maskPhone = K.maskPhone;
  function smsBody(b, first) { return 'Hi ' + first + ', ' + b.companyName + ' has an update on your life insurance application. View your next step here:'; }
  var SMS_LINK = 'secure-link.example/a/7kq2x';
  function tap(ctx) { return ctx.narrow() ? 'Tap' : 'Click'; }
  function tapLc(ctx) { return ctx.narrow() ? 'tap' : 'click'; }

  /* ------------------------------------------------------------------ fixtures */
  function initialState(ctx) {
    var t = ctx.loadedAt;
    function app(id, first, last, phone, policy, carrier, face, agent, stage, stageAgo, lastAgo) {
      return { id: id, first: first, last: last, phone: phone, policy: policy, carrier: carrier, face: face, agent: agent, stage: stage, stageAt: t - stageAgo, lastAt: t - lastAgo };
    }
    function req(id, appId, title, responsible, status, requestedAgo, extra) {
      var r = { id: id, app: appId, title: title, instructions: null, responsible: responsible, status: status, requestedAt: t - requestedAgo, receivedAt: null, reviewedAt: null, note: null, file: null };
      for (var k in (extra || {})) r[k] = extra[k];
      return r;
    }
    return {
      screen: 'list',
      brand: K.resolveBrand(ctx, DEFAULT_BRAND),
      apps: [
        app('jordan', 'Jordan', 'Ellis', '(555) 010-4821', 'Whole Life', 'Northbridge Mutual (fictional)', 500000, null, 'health_information', 2 * DAY + 3 * HOUR, 20 * HOUR),
        app('maya', 'Maya', 'Okafor', '(555) 010-3377', 'Indexed Universal Life', 'Harborview Life (fictional)', 750000, 'Marcus Bell', 'health_information', 4 * DAY, 3 * DAY),
        app('daniel', 'Daniel', 'Reyes', '(555) 010-9150', 'Whole Life', 'Summit Ridge Life (fictional)', 300000, 'Priya Shah', 'health_information', 5 * DAY, 5 * HOUR),
        app('aisha', 'Aisha', 'Thompson', '(555) 010-6604', 'Whole Life', 'Northbridge Mutual (fictional)', 1000000, 'Marcus Bell', 'carrier_underwriting', 9 * DAY, 9 * DAY),
        app('samuel', 'Samuel', 'Whitaker', '(555) 010-2286', 'Indexed Universal Life', 'Harborview Life (fictional)', 600000, 'Priya Shah', 'offer_final', 3 * DAY, 1 * DAY),
        app('elena', 'Elena', 'Marsh', '(555) 010-7712', 'Whole Life', 'Summit Ridge Life (fictional)', 250000, null, 'coverage_active', 6 * DAY, 6 * DAY),
        app('chris', 'Chris', 'Nakamura', '(555) 010-5540', 'Whole Life', 'Harborview Life (fictional)', 400000, 'Marcus Bell', 'submitted', 18 * HOUR, 18 * HOUR)
      ],
      reqs: [
        req('j1', 'jordan', 'Signed application', 'applicant', 'accepted', 6 * DAY, { receivedAt: t - 6 * DAY, reviewedAt: t - (5 * DAY + 20 * HOUR) }),
        req('j2', 'jordan', 'Identity verification', 'applicant', 'accepted', 6 * DAY, { receivedAt: t - 5 * DAY, reviewedAt: t - 4 * DAY }),
        req('m1', 'maya', 'Health questionnaire', 'applicant', 'requested', 3 * DAY, { instructions: PRESETS[0].instructions }),
        req('d1', 'daniel', 'Proof of income', 'applicant', 'received', 2 * DAY, { instructions: PRESETS[1].instructions, receivedAt: t - 5 * HOUR, file: 'sample-proof-of-income.pdf' }),
        req('a1', 'aisha', 'Health questionnaire', 'applicant', 'accepted', 18 * DAY, { receivedAt: t - 15 * DAY, reviewedAt: t - 14 * DAY }),
        req('a2', 'aisha', 'Paramedical exam results', 'carrier', 'requested', 9 * DAY),
        req('s1', 'samuel', 'Signed policy amendment', 'applicant', 'requested', 3 * DAY, { instructions: 'Please sign and return the amendment your agent sent you.' }),
        req('s2', 'samuel', 'Bank draft authorization', 'applicant', 'needs_correction', 3 * DAY, { instructions: PRESETS[3].instructions, receivedAt: t - 2 * DAY, reviewedAt: t - DAY, note: 'The form is missing a signature on page 2. Please sign and upload it again.' }),
        req('e1', 'elena', 'Delivery receipt', 'applicant', 'accepted', 10 * DAY, { receivedAt: t - 8 * DAY, reviewedAt: t - 7 * DAY })
      ],
      notifications: [],                       /* simulated texts for the walkthrough applicant, newest first */
      draft: { preset: 0, title: PRESETS[0].title, instructions: PRESETS[0].instructions },
      requested: false,
      ui: { modal: null, notify: true, justReceived: false }
    };
  }

  function walkApp(state) { return state.apps.filter(function (a) { return a.id === WALK; })[0]; }
  function reqsFor(state, id) { return state.reqs.filter(function (r) { return r.app === id; }); }
  function newReq(state) { return state.reqs.filter(function (r) { return r.id === 'j-new'; })[0]; }
  function agentOf(state, a) { return a.agent || state.brand.agentName; }

  /* ------------------------------------------------------------------ shared pieces */
  function ownerPill(owner) { return '<span class="b-pill b-owner-' + owner + '">' + OWNER_LABEL[owner] + '</span>'; }
  function reqPill(status) { return '<span class="b-pill b-req-' + status + '">' + REQ_LABEL[status] + '</span>'; }
  function stagePill(stage) {
    return '<span class="b-stage' + (stage === 'coverage_active' ? ' b-stage-done' : '') + '"><i aria-hidden="true"></i>' + esc(getStage(stage).label) + '</span>';
  }

  function topNav(state) {
    var b = state.brand;
    return '<header class="b-top"><span class="b-brand">' + brandMark(b, 28) + '<span class="b-brand-name">' + esc(b.companyName) + '</span></span>' +
      '<nav class="b-tabs" aria-label="Workspace"><span class="b-tab on">Applications</span><span class="b-tab b-tab-off">Policy servicing</span></nav>' +
      '<span class="b-user"><span class="b-avatar">' + esc(initials(b.agentName)) + '</span><span class="b-user-name">' + esc(b.agentName) + '</span></span></header>';
  }

  /* The text message as the applicant's phone shows it. `live` makes the link a real control
     (the applicant's side); otherwise it is a picture of the message inside a broker dialog. */
  function messageThread(state, live) {
    var b = state.brand, a = walkApp(state);
    var n = state.notifications[0];
    var when = n ? n.at : Date.now();
    var link = live
      ? '<a href="#" class="p-link" data-action="open-tracker">' + SMS_LINK + '</a>'
      : '<span class="p-link">' + SMS_LINK + '</span>';
    return '<div class="p-statusbar"><span>' + esc(fmtTime(when)) + '</span><span class="p-notch" aria-hidden="true"></span><span aria-hidden="true">●●●</span></div>' +
      '<div class="p-thread-head"><span class="p-back" aria-hidden="true">' + icon('chevron-left') + '</span>' +
      '<span class="p-sender-av">' + esc(initials(b.companyName) || '•') + '</span><span class="p-sender">' + esc(b.companyName) + '</span></div>' +
      '<div class="p-thread"><p class="p-stamp">Text Message · Today ' + esc(fmtTime(when)) + '</p>' +
      '<div class="p-bubble">' + esc(smsBody(b, a.first)) + ' ' + link + '</div></div>' +
      '<div class="p-sim"><span>Simulated message · not sent</span></div>';
  }
  function phone(inner, extra) { return '<div class="p-phone' + (extra ? ' ' + extra : '') + '"><div class="p-screen">' + inner + '</div></div>'; }

  /* ------------------------------------------------------------------ broker: the pipeline */
  function listScreen(state, ctx) {
    var now = ctx.now();
    var rows = state.apps.map(function (a) {
      var list = reqsFor(state, a.id), next = nextAction(a.stage, list);
      return { a: a, next: next, outstanding: list.filter(isOpen).length, awaiting: list.filter(function (r) { return r.status === 'received'; }).length };
    });
    function count(fn) { return rows.filter(fn).length; }
    var awaiting = rows.reduce(function (n, r) { return n + r.awaiting; }, 0);
    var cards = [
      ['In underwriting', count(function (r) { return r.a.stage !== 'coverage_active'; }), 'Not yet active'],
      ['Waiting on applicant', count(function (r) { return r.next.owner === 'applicant'; }), 'Requested or needs correction'],
      ['Agency action', count(function (r) { return r.next.owner === 'agency'; }), awaiting + ' document' + (awaiting === 1 ? '' : 's') + ' awaiting review'],
      ['With carrier', count(function (r) { return r.next.owner === 'carrier'; }), 'No applicant action'],
      ['Coverage active', count(function (r) { return r.a.stage === 'coverage_active'; }), 'Underwriting complete']
    ];
    var html = '<div class="b-page"><div class="b-page-head"><div><h1 class="b-h1">Applications</h1>' +
      '<p class="b-sub">Underwriting progress, outstanding requirements, and who needs to act next.</p></div>' +
      '<span class="b-live"><i aria-hidden="true"></i>Live</span></div>' +
      '<div class="b-cards">' + cards.map(function (c) {
        return '<div class="b-card b-stat"><span class="b-stat-l">' + c[0] + '</span><span class="b-stat-v">' + c[1] + '</span><span class="b-stat-h">' + c[2] + '</span></div>';
      }).join('') + '</div>';

    function nameLink(r, cls) {
      return '<a href="#" class="' + cls + '" data-action="open-app" data-id="' + r.a.id + '">' + esc(r.a.first + ' ' + r.a.last) + '</a>';
    }
    if (ctx.narrow()) {
      html += '<ul class="b-rows">' + rows.map(function (r) {
        return '<li class="b-card b-row">' +
          '<div class="b-row-top">' + nameLink(r, 'b-row-name') + stagePill(r.a.stage) + '</div>' +
          '<p class="b-row-pol">' + esc(r.a.policy) + ' · ' + esc(r.a.carrier) + '</p>' +
          '<div class="b-row-next">' + ownerPill(r.next.owner) + '<span>' + esc(r.next.summary) + '</span></div>' +
          '<p class="b-row-meta">In stage ' + fmtDuration(r.a.stageAt, now) + ' · updated ' + esc(fmtRelative(r.a.lastAt, now)) + '</p></li>';
      }).join('') + '</ul>';
    } else {
      html += '<div class="b-card b-table-wrap"><table class="b-table"><thead><tr><th scope="col">Applicant</th><th scope="col">Policy · Carrier</th>' +
        '<th scope="col">Stage</th><th scope="col">Next action</th><th scope="col" class="c">Open</th><th scope="col">In stage</th></tr></thead><tbody>' +
        rows.map(function (r) {
          return '<tr><td class="nw">' + nameLink(r, 'b-name') + '</td>' +
            '<td><div>' + esc(r.a.policy) + '</div><div class="b-dim">' + esc(r.a.carrier) + '</div></td>' +
            '<td>' + stagePill(r.a.stage) + '</td>' +
            '<td class="b-next">' + ownerPill(r.next.owner) + '<div class="b-dim b-trunc" title="' + esc(r.next.summary) + '">' + esc(r.next.summary) + '</div></td>' +
            '<td class="c">' + (r.outstanding ? '<b>' + r.outstanding + '</b>' : '<span class="b-faint">0</span>') + (r.awaiting ? '<div class="b-review">' + r.awaiting + ' to review</div>' : '') + '</td>' +
            '<td class="b-when">' + fmtDuration(r.a.stageAt, now) + '<div class="b-dim">updated ' + esc(fmtRelative(r.a.lastAt, now)) + '</div></td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    return html + '<p class="b-foot">Stages are illustrative and configurable. Carriers differ, and applications can skip stages or need more information later.</p></div>';
  }

  /* ------------------------------------------------------------------ broker: one application */
  function detailScreen(state, ctx) {
    var now = ctx.now(), a = walkApp(state), reqs = reqsFor(state, a.id);
    var next = nextAction(a.stage, reqs), sees = clientStatus(a.stage, reqs);
    var idx = stageIndex(a.stage), nextStage = idx < STAGES.length - 1 ? STAGES[idx + 1] : null;
    var open = reqs.filter(isOpen).length;

    var html = '<div class="b-page"><div class="b-page-head"><a href="#" class="b-backlink" data-action="noop">' + icon('arrow-left') + 'Applications</a>' +
      '<span class="b-live"><i aria-hidden="true"></i>Live</span></div>' +
      '<div class="b-detail-head"><div><div class="b-title-row"><h1 class="b-h1 b-h1-lg">' + esc(a.first + ' ' + a.last) + '</h1>' + stagePill(a.stage) + '<span class="b-faint b-small">Fictional applicant</span></div>' +
      '<p class="b-sub">' + esc(a.policy) + ' · ' + esc(a.carrier) + ' · ' + fmtCurrency(a.face) + ' face amount</p></div>' +
      '<button type="button" class="b-btn b-btn-primary" data-action="open-request">' + icon('plus') + 'Request document</button></div>';

    var left = '<section class="b-card b-two"><div class="b-two-l"><h2 class="b-label">Next action</h2>' +
      '<div class="b-next-row">' + ownerPill(next.owner) + '<span class="b-faint b-small">responsible</span></div>' +
      '<p class="b-body">' + esc(next.summary) + '</p>' +
      '<p class="b-faint b-small">In ' + esc(getStage(a.stage).label) + ' for ' + fmtDuration(a.stageAt, now) + ' · last update ' + esc(fmtRelative(a.lastAt, now)) + '</p></div>' +
      '<div class="b-two-r"><h2 class="b-label">What the applicant sees now</h2><p class="b-body b-strong">' + esc(sees.title) + '</p>' +
      '<p class="b-body b-dim2">' + esc(sees.detail) + '</p><p class="b-dim b-small">Next step owner shown: ' + OWNER_CLIENT_LABEL[next.owner] + '</p></div></section>';

    left += '<section class="b-card b-pad"><div class="b-sec-head"><h2 class="b-h2">Application stage</h2>' +
      (nextStage ? '<button type="button" class="b-btn b-btn-primary" data-action="open-stage">Advance to ' + esc(nextStage.label) + '</button>' : '') + '</div>' +
      '<ol class="b-stages" aria-label="Stages">' + STAGES.map(function (s, i) {
        var cls = s.key === a.stage ? 'cur' : (i < idx ? 'past' : '');
        return '<li class="' + cls + '"' + (cls === 'cur' ? ' aria-current="step"' : '') + '><div></div><p>' + esc(s.label) + '</p></li>';
      }).join('') + '</ol>' +
      '<p class="b-faint b-small">Stages change only when you confirm them here. Accepting documents never moves the stage, and nothing here reflects a carrier decision unless you set it.</p></section>';

    left += '<section class="b-card" id="b-reqs"><div class="b-sec-head b-pad-h"><h2 class="b-h2">Requirements and documents</h2>' +
      '<span class="b-dim b-small">' + open + ' outstanding · ' + reqs.length + ' total</span></div><ul class="b-reqs">' +
      reqs.slice().reverse().map(function (r) {
        return '<li class="' + (r.status === 'received' ? 'b-req-hot' : '') + '"><div class="b-req-main"><div class="b-req-title"><span class="b-strong">' + esc(r.title) + '</span>' + reqPill(r.status) +
          '<span class="b-faint b-small">From applicant</span></div>' +
          (r.instructions ? '<p class="b-body b-dim2">' + esc(r.instructions) + '</p>' : '') +
          '<p class="b-faint b-small">Requested ' + esc(fmtDateTime(r.requestedAt)) + (r.receivedAt ? ' · Received ' + esc(fmtDateTime(r.receivedAt)) : '') + (r.reviewedAt ? ' · Reviewed ' + esc(fmtDateTime(r.reviewedAt)) : '') + '</p>' +
          (r.file ? '<p class="b-file">' + icon('file-text') + '<span>' + esc(r.file) + '</span><span class="b-tag">Sample file</span></p>' : '') + '</div>' +
          (r.status === 'received' ? '<div class="b-req-acts"><button type="button" class="b-btn b-btn-secondary" data-action="noop">' + icon('undo-2') + 'Needs correction</button>' +
            '<button type="button" class="b-btn b-btn-primary" data-action="accept" data-id="' + r.id + '">' + icon('check') + 'Accept</button></div>' : '') + '</li>';
      }).join('') + '</ul></section>';

    var right = '<section class="b-card b-pad"><div class="b-sec-head"><h2 class="b-h2">Notification history</h2><span class="b-faint b-small">Simulated · none sent</span></div>' +
      (state.notifications.length === 0 ? '<p class="b-dim b-body">No simulated notifications yet.</p>' :
        '<ul class="b-notifs">' + state.notifications.map(function (n) {
          return '<li>' + icon('message-square-text') + '<span><span class="b-body">Text preview · ' + esc(maskPhone(a.phone)) + '</span>' +
            '<span class="b-dim b-small">' + esc(n.why) + ' · ' + esc(fmtRelative(n.at, now)) + ' · Not delivered</span></span></li>';
        }).join('') + '</ul>') + '</section>';

    right += '<section class="b-notes"><div class="b-notes-h">' + icon('lock') + '<h2 class="b-h2">Internal notes</h2></div>' +
      '<p class="b-notes-sub">Agency only. Never shown to the applicant.</p>' +
      '<div class="b-note"><p>Prefers text over phone calls. Wants a banking-focused whole life design; illustration reviewed on the intro call.</p>' +
      '<p class="b-faint b-small">' + esc(agentOf(state, a)) + ' · ' + esc(fmtRelative(ctx.loadedAt - 20 * HOUR, now)) + '</p></div></section>';

    return html + '<div class="b-grid"><div class="b-col">' + left + '</div><div class="b-col">' + right + '</div></div></div>';
  }

  /* ------------------------------------------------------------------ broker: dialogs */
  function requestDialog(state, ctx) {
    var a = walkApp(state), d = state.draft, narrow = ctx.narrow();
    var preview = narrow
      ? '<div class="b-sms-inline"><p class="b-label">Message preview</p><div class="p-bubble">' + esc(smsBody(state.brand, a.first)) + ' <span class="p-link">' + SMS_LINK + '</span></div></div>'
      : '<div class="b-sms-side"><p class="b-label b-center">Message preview</p>' + phone(messageThread(state, false), 'p-phone-sm') + '<p class="b-dim b-small b-center">To: ' + esc(maskPhone(a.phone)) + '</p></div>';

    if (state.ui.modal === 'requested') {
      return '<div class="b-modal-bg"><div class="b-modal b-modal-lg" role="dialog" aria-modal="true" aria-labelledby="m-title">' +
        '<h2 class="b-modal-title" id="m-title">Document requested</h2><div class="b-req-grid"><div class="b-form">' +
        '<ul class="b-done"><li>' + icon('circle-check') + '<span><b>Requirement saved:</b> ' + esc(newReq(state).title) + ' is now requested from ' + esc(a.first) + '.</span></li>' +
        '<li>' + icon('circle-check') + '<span><b>Simulated notification created</b> and added to the notification history.</span></li></ul>' +
        '<p class="b-callout"><b>Not delivered.</b> This demo does not send text messages. The phone shows what ' + esc(a.first) + ' would receive.</p>' +
        '<div class="b-modal-foot"><button type="button" class="b-btn b-btn-primary" data-action="close-modal">Done</button></div></div>' + preview + '</div></div></div>';
    }
    return '<div class="b-modal-bg"><div class="b-modal b-modal-lg" role="dialog" aria-modal="true" aria-labelledby="m-title">' +
      '<h2 class="b-modal-title" id="m-title">Request a document</h2><p class="b-modal-sub">From ' + esc(a.first + ' ' + a.last) + '</p>' +
      '<div class="b-req-grid"><div class="b-form"><div><p class="b-field-l">Common requests</p><div class="b-presets">' +
      PRESETS.map(function (p, i) {
        return '<button type="button" class="b-preset" data-action="preset" data-i="' + i + '" aria-pressed="' + (d.title === p.title) + '">' + esc(p.title) + '</button>';
      }).join('') + '</div></div>' +
      '<label class="b-field"><span class="b-field-l">Document title (visible to applicant)</span><input class="b-input" id="rq-title" maxlength="120" data-input="title" value="' + esc(d.title) + '"></label>' +
      '<label class="b-field"><span class="b-field-l">Instructions for the applicant</span><textarea class="b-input" id="rq-instr" rows="3" maxlength="600" data-input="instructions">' + esc(d.instructions) + '</textarea></label>' +
      '<p class="b-dim b-small">Confirming saves the requirement and creates a <b>simulated</b> text notification. No message is sent. The text never includes the document name or any health details.</p>' +
      '<div class="b-modal-foot"><button type="button" class="b-btn b-btn-secondary" data-action="close-modal">Cancel</button>' +
      '<button type="button" class="b-btn b-btn-primary" data-action="submit-request"' + (d.title.trim() ? '' : ' disabled') + '>Request document</button></div></div>' + preview + '</div></div></div>';
  }

  function stageDialog(state) {
    var a = walkApp(state), reqs = reqsFor(state, a.id);
    var to = STAGES[stageIndex(a.stage) + 1], preview = clientStatus(to.key, reqs);
    var openItems = reqs.filter(function (r) { return isOpen(r) && r.responsible !== 'carrier'; });
    return '<div class="b-modal-bg"><div class="b-modal" role="dialog" aria-modal="true" aria-labelledby="m-title">' +
      '<h2 class="b-modal-title" id="m-title">Move to “' + esc(to.label) + '”?</h2>' +
      '<p class="b-modal-sub">' + esc(a.first + ' ' + a.last) + ' · currently ' + esc(getStage(a.stage).label) + '</p><div class="b-form">' +
      (openItems.length ? '<p class="b-warn">' + icon('triangle-alert') + '<span>' + openItems.length + ' requirement' + (openItems.length === 1 ? ' is' : 's are') + ' not yet accepted: ' +
        esc(openItems.map(function (r) { return r.title; }).join(', ')) + '. You can still move the stage.</span></p>' : '') +
      '<div class="b-sees" id="m-sees"><p class="b-label">The applicant will see</p><p class="b-strong">' + esc(preview.title) + '</p><p class="b-dim2">' + esc(preview.detail) + '</p></div>' +
      '<label class="b-check"><input type="checkbox" id="st-notify" data-input="notify"' + (state.ui.notify ? ' checked' : '') + '><span>Also create a simulated text notification' +
      '<span class="b-dim b-small">Preview only. No message is sent.</span></span></label>' +
      '<div class="b-modal-foot"><button type="button" class="b-btn b-btn-secondary" data-action="close-modal">Cancel</button>' +
      '<button type="button" class="b-btn b-btn-primary" data-action="confirm-stage">Move to ' + esc(to.label) + '</button></div></div></div></div>';
  }

  /* ------------------------------------------------------------------ applicant: the tracker */
  function trackerScreen(state, ctx) {
    var now = ctx.now(), b = state.brand, a = walkApp(state), reqs = reqsFor(state, a.id);
    var status = clientStatus(a.stage, reqs), next = nextAction(a.stage, reqs);
    var idx = stageIndex(a.stage), active = a.stage === 'coverage_active';
    var items = reqs.filter(function (r) { return r.responsible === 'applicant' && (r.status === 'requested' || r.status === 'needs_correction'); });
    var pill = status.mode === 'action' ? ['Action needed', 't-pill-action'] : active ? ['Active', 't-pill-ok'] : ['In progress', 't-pill-brand'];
    var received = newReq(state);

    var html = '<div class="t-page"><header class="t-head"><span class="t-brand">' + brandMark(b, 30) + '<span>' + esc(b.companyName) + '</span></span>' +
      '<span class="t-help">Need help?</span></header>' +
      '<div class="t-hello"><p>Hi ' + esc(a.first) + ',</p><h1>Your application, all in one place.</h1><p>' + esc(a.policy) + ' · ' + esc(a.carrier) + '</p></div>';

    html += '<section class="t-card" id="t-status"><div class="t-card-head"><div><p class="t-kicker">Your application</p><h2>Where things stand</h2></div>' +
      '<span class="t-pill ' + pill[1] + '"><i aria-hidden="true"></i>' + pill[0] + '</span></div>' +
      '<ol class="t-miles" aria-label="Application milestones">' + STAGES.map(function (s, i) {
        var done = active || i < idx, cur = !active && i === idx;
        return '<li class="' + (done ? 'done' : cur ? 'cur' : '') + '"' + (cur ? ' aria-current="step"' : '') + '><span class="t-dot">' + (done ? icon('check') : (i + 1)) + '</span>' +
          '<span class="t-mile"><strong>' + esc(s.clientLabel) + '</strong><small>' + (done ? 'Complete' : cur ? 'In progress' : 'Up next') + '</small></span></li>';
      }).join('') + '</ol>' +
      '<div class="t-now"><p class="t-kicker">Current status</p><h3>' + esc(status.title) + '</h3><p>' + esc(status.detail) + '</p>' +
      '<div class="t-next"><p class="t-kicker t-kicker-muted">Next action</p><p class="t-next-who">' + OWNER_CLIENT_LABEL[next.owner] + '</p>' +
      '<p>' + (next.owner === 'applicant' ? 'Please take care of the request below.' : next.owner === 'none' ? 'You’re all set.' : 'No action needed from you right now. We’ll let you know if anything changes.') + '</p></div></div>' +
      '<p class="t-meta">' + icon('check') + (active ? STAGES.length : idx) + ' of ' + STAGES.length + ' milestones complete<span>' + icon('clock') + 'Last updated ' + esc(fmtRelative(a.lastAt, now)) + '</span></p>' +
      '<p class="t-fine">Milestones are a general guide. Every carrier’s process and timing are different.</p></section>';

    if (state.ui.justReceived && received) {
      html += '<div class="t-received" role="status">' + icon('circle-check') + '<div><p>We’ve received your document. Your agency team will review it.</p>' +
        '<p>' + esc(received.title) + ' · No further action is needed from you on this item right now.</p></div></div>';
    }

    if (items.length) {
      html += '<section class="t-card t-action" id="t-requests"><h2>' + (items.length === 1 ? 'One item needs your attention' : items.length + ' items need your attention') + '</h2><ul>' +
        items.map(function (r) {
          return '<li><div class="t-item"><span class="t-doc t-doc-warm">' + icon('file-text') + '</span><div><p class="t-item-t">' + esc(r.title) + '</p>' +
            '<p class="t-item-i">' + esc(r.instructions || 'Please submit this document.') + '</p><p class="t-fine">Requested ' + esc(fmtDate(r.requestedAt)) + '</p></div></div>' +
            '<button type="button" class="t-btn" data-action="submit-sample" data-id="' + r.id + '">' + icon('upload') + 'Submit sample document</button>' +
            '<p class="t-fine t-center">Demo: submits a fictional sample PDF.</p></li>';
        }).join('') + '</ul></section>';
    }

    html += '<section class="t-card"><h2>Your documents</h2><p class="t-sub">What you’ve shared and anything we still need.</p><ul class="t-docs">' +
      reqs.slice().reverse().map(function (r) {
        return '<li><span class="t-doc">' + icon('file-text') + '</span><span class="t-doc-main"><span>' + esc(r.title) + '</span>' +
          '<small>' + (r.receivedAt ? 'Submitted ' + esc(fmtDate(r.receivedAt)) : 'Requested ' + esc(fmtDate(r.requestedAt))) + '</small></span>' +
          '<span class="t-pill t-doc-' + r.status + '">' + REQ_CLIENT_LABEL[r.status] + '</span></li>';
      }).join('') + '</ul></section>';

    html += '<section class="t-card"><h2>Questions? We’re here.</h2><p class="t-sub">Your agent is <strong>' + esc(agentOf(state, a)) + '</strong> at ' + esc(b.companyName) + '.</p>' +
      '<div class="t-contact"><span>' + icon('phone') + esc(b.supportPhone) + '</span><span>' + icon('mail') + esc(b.supportEmail) + '</span></div></section>' +
      '<footer class="t-foot"><span>' + icon('lock') + 'Your application. One clear view.</span><span>Interactive demo · Fictional data</span></footer></div>';
    return html;
  }

  /* ------------------------------------------------------------------ the frame */
  function render(state, ctx) {
    if (state.screen === 'sms' || state.screen === 'tracker') {
      var a = walkApp(state);
      return '<div class="p-stage"><p class="p-who">' + icon('smartphone') + esc(a.first) + '’s phone · the applicant’s side</p>' +
        phone(state.screen === 'sms' ? messageThread(state, true) : trackerScreen(state, ctx), state.screen === 'tracker' ? 'p-phone-tracker' : '') + '</div>';
    }
    var modal = state.ui.modal;
    return topNav(state) + '<div class="b-main">' + (state.screen === 'detail' ? detailScreen(state, ctx) : listScreen(state, ctx)) + '</div>' +
      (modal === 'request' || modal === 'requested' ? requestDialog(state, ctx) : modal === 'stage' ? stageDialog(state) : '');
  }

  /* ------------------------------------------------------------------ the workflow */
  global.DemoWorkflows.insurance = {
    id: 'insurance',
    title: 'Application tracker for a life insurance brokerage',
    exitUrl: '/industries/#insurance-brokerages',
    exitLabel: 'Back to insurance brokerages',
    cta: { label: 'Book a free 30-minute call', href: '/?intent=insurance-demo#contact',
      note: 'No cost, no obligation. Erick replies within a day, and can show the full working version on the call.' },
    byline: 'Built by Emberforge, a custom software studio in Chattanooga, TN.',
    intro: {
      kicker: 'Interactive demo · about a minute',
      heading: 'When an application goes quiet in underwriting, so does the client.',
      body: 'This is a clickable walkthrough of an application tracker for a life insurance brokerage. You will request a document as the broker, then see exactly what the applicant sees on their phone.',
      by: 'Built by Emberforge, a custom software studio in Chattanooga, TN. Fictional data. Nothing is sent.',
      button: 'Start the demo'
    },
    publicScreens: ['sms', 'tracker'],
    initialState: initialState,
    render: render,
    appLabel: function (state) { return (state.screen === 'sms' || state.screen === 'tracker') ? 'The applicant’s phone, demo copy' : state.brand.companyName + ' broker dashboard, demo copy'; },
    appClass: 'demo-kit',
    appStyle: function (state) { return K.brandStyle(state.brand); },
    guideNote: function (state) {
      return state.brand.custom ? 'Shown as <b>' + esc(state.brand.companyName) + '</b> because the link asked for it. The applicants, carriers and numbers are fictional.' : '';
    },

    actions: {
      'open-app': function (state, el) { if (el.getAttribute('data-id') === WALK) state.screen = 'detail'; },
      'open-request': function (state) {
        state.draft = { preset: 0, title: PRESETS[0].title, instructions: PRESETS[0].instructions };
        state.ui.modal = 'request';
      },
      'preset': function (state, el) {
        var p = PRESETS[+el.getAttribute('data-i')];
        if (p) state.draft = { title: p.title, instructions: p.instructions };
      },
      'submit-request': function (state) {
        var title = state.draft.title.trim(), a = walkApp(state), now = Date.now();
        if (!title || state.requested) return;
        state.reqs.push({ id: 'j-new', app: WALK, title: title, instructions: state.draft.instructions.trim() || null, responsible: 'applicant',
          status: 'requested', requestedAt: now, receivedAt: null, reviewedAt: null, note: null, file: null });
        state.notifications.unshift({ at: now, why: 'Document requested' });
        a.lastAt = now;
        state.requested = true;
        state.ui.modal = 'requested';
      },
      'close-modal': function (state) { state.ui.modal = null; },
      'open-tracker': function (state) { state.screen = 'tracker'; },
      'submit-sample': function (state) {
        var r = newReq(state), now = Date.now();
        if (!r || r.status !== 'requested') return;
        r.status = 'received'; r.receivedAt = now; r.file = 'sample-document.pdf';
        walkApp(state).lastAt = now;
        state.ui.justReceived = true;
      },
      'accept': function (state, el, ctx) {
        var r = newReq(state);
        if (!r || r.status !== 'received') return;
        r.status = 'accepted'; r.reviewedAt = Date.now();
        walkApp(state).lastAt = r.reviewedAt;
        ctx.toast(r.title + ' accepted. The stage has not changed.');
      },
      'open-stage': function (state) { state.ui.modal = 'stage'; },
      'confirm-stage': function (state, el, ctx) {
        var a = walkApp(state), to = STAGES[stageIndex(a.stage) + 1], now = Date.now();
        if (!to) return;
        a.stage = to.key; a.stageAt = now; a.lastAt = now;
        if (state.ui.notify) state.notifications.unshift({ at: now, why: 'Stage update' });
        state.ui.modal = null;
        state.ui.justReceived = false;
        ctx.toast('Moved to ' + to.label + '.' + (state.ui.notify ? ' Simulated notification created (not sent).' : ''));
      }
    },
    inputs: {
      title: function (state, v) { state.draft.title = v; },
      instructions: function (state, v) { state.draft.instructions = v; },
      notify: function (state, v) { state.ui.notify = !!v; }
    },

    steps: [
      { id: 'open', title: 'Open an application', role: 'You are the broker',
        instruction: 'This is the pipeline your team works from. Every row says who has to act next. Open <b>Jordan Ellis</b>.',
        why: 'This replaces the spreadsheet. The counts at the top come from the files themselves, so nobody has to remember to update a status column.',
        target: function () { return '[data-action="open-app"][data-id="jordan"]'; },
        done: function (s) { return s.screen === 'detail'; },
        result: 'Jordan is in Health information with nothing outstanding. The carrier needs a health questionnaire.' },

      { id: 'request', title: 'Request a document', role: 'You are the broker',
        instruction: function (s, ctx) {
          return s.ui.modal === 'request' ? 'Keep <b>Health questionnaire</b> and ' + tapLc(ctx) + ' <b>Request document</b>.' : tap(ctx) + ' <b>Request document</b>.';
        },
        why: 'This is where a file usually stalls: someone has to remember to chase. Here the request, the text and the record of it are one click, and the text stays generic on purpose.',
        target: function (s) { return s.ui.modal === 'request' ? '[data-action="submit-request"]' : (s.ui.modal ? null : '[data-action="open-request"]'); },
        allow: function () { return ['[data-action="preset"]', '[data-input="title"]', '[data-input="instructions"]', '[data-action="close-modal"]']; },
        done: function (s) { return s.requested; },
        result: 'Saved. Jordan gets a text with a link. The text names no document and says nothing about health.' },

      { id: 'text', title: 'Get the text', role: 'You are now Jordan, the applicant',
        enter: function (s) { s.ui.modal = null; s.screen = 'sms'; },
        instruction: function (s, ctx) { return 'This is Jordan’s phone. ' + tap(ctx) + ' the <b>link in the text</b>.'; },
        why: 'No app to install and no password to remember. The message comes from your brokerage, not the carrier, and in a real build the link is secured to this one applicant.',
        target: function () { return '[data-action="open-tracker"]'; },
        done: function (s) { return s.screen === 'tracker'; },
        result: 'This is Jordan’s tracker, under your brand. Scroll it if you like, then press Next.' },

      { id: 'submit', title: 'Send the document', role: 'You are Jordan, the applicant',
        instruction: function (s, ctx) { return 'Jordan sees where the application stands and one item to take care of. ' + tap(ctx) + ' <b>Submit sample document</b>.'; },
        why: 'An applicant who can see the next step tends to do it. And an upload only ever means received: nothing is accepted and no stage moves until your team says so.',
        target: function () { return '[data-action="submit-sample"]'; },
        done: function (s) { var r = newReq(s); return !!r && r.status !== 'requested'; },
        result: 'Received. The tracker says the agency will review it. It does not say approved.' },

      { id: 'review', title: 'Review what came in', role: 'You are the broker',
        enter: function (s) { s.screen = 'detail'; },
        instruction: function (s, ctx) { return 'Back on your side, the questionnaire shows <b>Received, awaiting review</b>. ' + tap(ctx) + ' <b>Accept</b>.'; },
        why: 'Your team stays the reviewer of everything that goes to a carrier. If the document were wrong you would send it back with a note, and the applicant would see exactly what to fix.',
        target: function () { return '[data-action="accept"]'; },
        done: function (s) { var r = newReq(s); return !!r && r.status === 'accepted'; },
        result: 'Accepted. The stage has not moved: accepting a document and advancing a file are separate decisions.' },

      { id: 'advance', title: 'Move the file forward', role: 'You are the broker',
        instruction: function (s, ctx) {
          return s.ui.modal === 'stage' ? 'The dialog shows the exact words Jordan will see. ' + tap(ctx) + ' <b>Move to Carrier underwriting</b>.' : 'The file is ready for the carrier. ' + tap(ctx) + ' <b>Advance to Carrier underwriting</b>.';
        },
        why: 'Stages change only when a person confirms them. Carrier systems stay the system of record, and nothing here claims a carrier decision that has not happened.',
        target: function (s) { return s.ui.modal === 'stage' ? '[data-action="confirm-stage"]' : '[data-action="open-stage"]'; },
        allow: function () { return ['[data-input="notify"]', '.b-check', '[data-action="close-modal"]']; },
        done: function (s) { return walkApp(s).stage === 'carrier_underwriting'; },
        result: 'Moved. Jordan’s tracker has already changed.' },

      { id: 'see', title: 'What the applicant sees now', role: 'You are Jordan, the applicant', passive: true, scroll: 'start',
        enter: function (s) { s.screen = 'tracker'; s.ui.justReceived = false; },
        instruction: 'Jordan’s tracker now says the application is <b>with the carrier</b> and that nothing is needed. That is a status call your team does not have to take.',
        why: 'The weeks of carrier review are when applicants go quiet. A page that says where things stand, in plain words, keeps them in the file.',
        target: function () { return '#t-status .t-now'; } }
    ],

    completion: {
      heading: 'That is the whole loop, with nobody chasing.',
      body: 'One request, one text, one upload, one review, and the applicant always knew where the file stood. Yours would be built around your carriers, your stages and your wording.',
      bullets: [
        'The applicant never had to call to ask where things stand.',
        'A received document is not an accepted one. Your team stays the reviewer.',
        'Texts carry a link and no health details.',
        'Carrier systems stay the system of record.'
      ]
    }
  };
})(window);
