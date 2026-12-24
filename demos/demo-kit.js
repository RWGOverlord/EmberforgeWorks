/* Emberforge Works interactive demos: helpers every workflow shares.
 *
 * Branding by link, date and money formatting, and the phone frame. The matching styles
 * are in demos/demo-kit.css. Load order on a demo page: demo-shell.js, demo-kit.js, then
 * the workflow.
 *
 * Branding by link, for sending a demo to one prospect:
 *   ?agency=Harbor+Life+Group     the business name on the dashboard, the text and the status page
 *   ?color=1F4E5F                 six hex digits, their main brand colour
 *   ?agent=Dana+Whitfield         the staff member the outside party is told about
 * Only those three are read. Each is cleaned and length-capped, and none is stored or sent
 * anywhere. A colour too pale to read on white is ignored. With no parameters a workflow
 * shows its own fictional business.
 */
(function (global) {
  'use strict';

  var S = global.DemoShell, esc = S.esc, icon = S.icon;
  var MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;

  /* ------------------------------------------------------------------ branding */
  function cleanName(raw, max) {
    return String(raw || '').replace(/[^A-Za-z0-9\u00C0-\u024F &.,'’\-]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
  }
  function rgb(hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.slice(i, i + 2), 16); }); }
  function luminance(hex) {
    var c = rgb(hex).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) { var l1 = luminance(a), l2 = luminance(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); }
  function tint(hex, pct) {
    return '#' + rgb(hex).map(function (v) { var m = Math.round(v * pct + 255 * (1 - pct)).toString(16); return m.length < 2 ? '0' + m : m; }).join('');
  }
  function initials(name) {
    return String(name).split(/\s+/).filter(function (w) { return /^[A-Za-z\u00C0-\u024F]/.test(w); }).map(function (w) { return w[0]; }).join('').toUpperCase().slice(0, 2);
  }
  /* defaults: { companyName, primary, agentName, supportPhone, supportEmail }. The result is
     plain JSON, so it can live in a workflow's state. */
  function resolveBrand(ctx, defaults) {
    var b = { companyName: defaults.companyName, primary: defaults.primary, agentName: defaults.agentName,
      supportPhone: defaults.supportPhone, supportEmail: defaults.supportEmail, custom: false };
    var agency = cleanName(ctx.param('agency'), 48);
    if (agency.length >= 2) { b.companyName = agency; b.supportEmail = 'support@your-business.example'; b.custom = true; }
    var agent = cleanName(ctx.param('agent'), 40);
    if (agent.length >= 2) b.agentName = agent;
    var m = /^#?([0-9a-fA-F]{6})$/.exec(ctx.param('color'));
    if (m && contrast('#' + m[1], '#ffffff') >= 3) b.primary = '#' + m[1].toUpperCase();
    b.onPrimary = contrast(b.primary, '#ffffff') >= contrast(b.primary, '#111827') ? '#ffffff' : '#111827';
    b.tint = tint(b.primary, 0.09);
    b.tintStrong = tint(b.primary, 0.18);
    return b;
  }
  function brandStyle(b) {
    return '--brand:' + b.primary + ';--on-brand:' + b.onPrimary + ';--brand-tint:' + b.tint + ';--brand-tint-2:' + b.tintStrong;
  }
  function brandMark(b, size) {
    return '<span class="x-mark" style="width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size * 0.42) + 'px">' + esc(initials(b.companyName) || '•') + '</span>';
  }
  function brandNote(b, rest) {
    return b.custom ? 'Shown as <b>' + esc(b.companyName) + '</b> because the link asked for it. ' + rest : '';
  }

  /* ------------------------------------------------------------------ formatting */
  function fmtDate(ts) { return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
  function fmtTime(ts) { return new Date(ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); }
  function fmtDateTime(ts) { return new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
  function fmtRelative(ts, now) {
    var min = Math.floor(Math.max(0, now - ts) / MIN);
    if (min < 1) return 'just now';
    if (min < 60) return min + ' minute' + (min === 1 ? '' : 's') + ' ago';
    var hr = Math.floor(min / 60);
    if (hr < 24) return hr + ' hour' + (hr === 1 ? '' : 's') + ' ago';
    var day = Math.floor(hr / 24);
    if (day === 1) return 'yesterday';
    if (day < 7) return day + ' days ago';
    return fmtDate(ts);
  }
  function fmtDuration(ts, now) {
    var min = Math.floor(Math.max(0, now - ts) / MIN);
    if (min < 60) return Math.max(1, min) + 'm';
    var hr = Math.floor(min / 60);
    if (hr < 24) return hr + 'h';
    var day = Math.floor(hr / 24);
    return day < 14 ? day + 'd' : Math.floor(day / 7) + 'w';
  }
  function startOfDay(ts) { var d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); }
  /* "Today, 8:00 AM", "Tomorrow, 8:00 AM", then "Thu, Dec 24, 8:00 AM" */
  function fmtDay(ts, now) {
    var days = Math.round((startOfDay(ts) - startOfDay(now)) / DAY);
    var day = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days === -1 ? 'Yesterday' :
      new Date(ts).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return day + ', ' + fmtTime(ts);
  }
  function fmtCurrency(n) { return '$' + Number(n).toLocaleString('en-US'); }
  function maskPhone(phone) { var d = String(phone).replace(/\D/g, ''); return '(•••) •••-••' + d.slice(-2); }

  /* ------------------------------------------------------------------ the phone */
  function phone(inner, extra) { return '<div class="p-phone' + (extra ? ' ' + extra : '') + '"><div class="p-screen">' + inner + '</div></div>'; }
  /* A text message as the recipient's phone shows it. o: { sender, body, link, action, at }.
     With `action` the link is a live control (data-action); without, it is a picture of the
     message, for a preview inside a staff dialog. */
  function smsThread(o) {
    var link = o.action
      ? '<a href="#" class="p-link" data-action="' + esc(o.action) + '">' + esc(o.link) + '</a>'
      : '<span class="p-link">' + esc(o.link) + '</span>';
    return '<div class="p-statusbar"><span>' + esc(fmtTime(o.at)) + '</span><span class="p-notch" aria-hidden="true"></span><span aria-hidden="true">●●●</span></div>' +
      '<div class="p-thread-head"><span class="p-back" aria-hidden="true">' + icon('chevron-left') + '</span>' +
      '<span class="p-sender-av">' + esc(initials(o.sender) || '•') + '</span><span class="p-sender">' + esc(o.sender) + '</span></div>' +
      '<div class="p-thread"><p class="p-stamp">Text Message · Today ' + esc(fmtTime(o.at)) + '</p>' +
      '<div class="p-bubble">' + esc(o.body) + ' ' + link + '</div></div>' +
      '<div class="p-sim"><span>Simulated message · not sent</span></div>';
  }
  /* the outside party's side of the frame: a labelled phone */
  function phoneStage(who, inner, extra) {
    return '<div class="p-stage"><p class="p-who">' + icon('smartphone') + esc(who) + '</p>' + phone(inner, extra) + '</div>';
  }
  function tap(ctx) { return ctx.narrow() ? 'Tap' : 'Click'; }
  function tapLc(ctx) { return ctx.narrow() ? 'tap' : 'click'; }

  global.DemoKit = {
    MIN: MIN, HOUR: HOUR, DAY: DAY,
    resolveBrand: resolveBrand, brandStyle: brandStyle, brandMark: brandMark, brandNote: brandNote, initials: initials,
    fmtDate: fmtDate, fmtTime: fmtTime, fmtDateTime: fmtDateTime, fmtRelative: fmtRelative, fmtDuration: fmtDuration,
    fmtDay: fmtDay, startOfDay: startOfDay, fmtCurrency: fmtCurrency, maskPhone: maskPhone,
    phone: phone, phoneStage: phoneStage, smsThread: smsThread, tap: tap, tapLc: tapLc
  };
})(window);
