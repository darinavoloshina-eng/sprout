  // gardenwise.io/calendar: the ad landing page. ZIP + email in, calendar
  // out, shown right here (and emailed, with the PDF attached). Every step is
  // counted by ad (utm_content) for the Monday report.
  var q; try { q = new URLSearchParams(location.search); } catch (e) { q = { get: function () { return null; } }; }
  var tags = { src: q.get('utm_source') || '', camp: q.get('utm_campaign') || '', ad: q.get('utm_content') || '' };
  try {
    if (tags.src || tags.ad) sessionStorage.setItem('gw-tags', JSON.stringify(tags));
    else tags = JSON.parse(sessionStorage.getItem('gw-tags') || 'null') || tags;
  } catch (e) {}
  function track(ev) {
    var body = JSON.stringify({ e: ev, src: tags.src, camp: tags.camp, ad: tags.ad });
    try { if (navigator.sendBeacon && navigator.sendBeacon(WORKER + '/t', body)) return; } catch (e) {}
    try { fetch(WORKER + '/t', { method: 'POST', body: body, keepalive: true, mode: 'no-cors' }); } catch (e) {}
  }
  track('view');

  var shards = {}, lastZip = '', found = null;
  function findZip(zip) {
    var d = zip[0];
    var p = shards[d] || (shards[d] = fetch('/seed-starting-calculator/zip/' + d + '.json').then(function (r) { return r.json(); }));
    return p.then(function (m) { return m[zip] || null; });
  }
  function checkZip() {
    var zip = $('lp-zip').value.replace(/\D/g, '').slice(0, 5), hint = $('lp-hint');
    if (zip.length !== 5) { found = null; hint.textContent = ''; return Promise.resolve(null); }
    if (zip === lastZip && found) return Promise.resolve(found);
    lastZip = zip;
    return findZip(zip).then(function (hit) {
      if (zip !== lastZip) return found;
      if (!hit) { found = null; hint.textContent = 'We couldn’t find ' + zip + '. Check the ZIP code?'; return null; }
      found = hit;
      var c = C[hit[0]];
      hint.textContent = c[8] ? '✓ Dates for the ' + c[0] + ', ' + c[1] + ' area' : 'Frost is rare near ' + c[0] + ', ' + c[1] + '.';
      track('zip');
      return hit;
    }).catch(function () { hint.textContent = ''; return null; });
  }
  $('lp-zip').addEventListener('input', checkZip);

  $('lp-card').addEventListener('submit', function (e) {
    e.preventDefault();
    var status = $('lp-status'), btn = this.querySelector('button');
    var email = $('lp-email').value.trim();
    if ($('lp-zip').value.replace(/\D/g, '').length !== 5) { status.textContent = 'Enter your 5-digit ZIP code.'; $('lp-zip').focus(); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { status.textContent = 'That email doesn’t look quite right.'; $('lp-email').focus(); return; }
    btn.disabled = true; status.textContent = 'Making your calendar…';
    checkZip().then(function (hit) {
      if (!hit) { btn.disabled = false; status.textContent = 'We couldn’t find that ZIP code. Check it and try again.'; return; }
      var c = C[hit[0]];
      if (!c[8]) {
        btn.disabled = false;
        status.textContent = 'Frost hardly ever comes to the ' + c[0] + ' area, so planting there follows the seasons instead of frost dates. GardenWise plans that for you: see below.';
        $('lp-app-alt').hidden = false;
        return;
      }
      current = { c: c, zip: lastZip };
      var tz = 'America/New_York'; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || tz; } catch (err) {}
      fetch(WORKER + '/calculator', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email, timezone: tz, place: c[0] + ', ' + c[1], lat: c[3], lon: c[4], frost: { last: c[5], first: c[6], warm: c[7] },
          crops: c[8].filter(function (r) { return r[2]; }).map(function (r) { return r[0]; }), calendar: true, events: calEvents(c),
          source: 'calendar-page', slug: c[2], utm: { src: tags.src, camp: tags.camp, ad: tags.ad } })
      }).then(function (r) { return r.json(); }).then(function (res) {
        if (!res.ok) throw new Error();
        try { if (window.fbq) window.fbq('track', 'Lead'); } catch (err) {}
        showCalendar(c);
      }).catch(function () { btn.disabled = false; status.textContent = 'Something went wrong. Please try again.'; });
    });
  });

  function showCalendar(c) {
    if (!renderCal()) return;
    document.body.insertBefore($('calc-print'), $('lp-after'));
    $('lp-place').textContent = c[0] + ', ' + c[1];
    $('lp-pdf').href = '/calendar/pdf/' + c[2] + '.pdf';
    document.body.classList.add('done');
    window.scrollTo(0, 0);
  }
  $('lp-pdf').addEventListener('click', function () { track('pdf'); });
  $('lp-print').addEventListener('click', function () { track('print'); whenImagesLoaded(function () { window.print(); }); });
  [].forEach.call(document.querySelectorAll('.lp-store'), function (a) { a.addEventListener('click', function () { track('app'); }); });
