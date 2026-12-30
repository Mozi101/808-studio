/* 808 Studio — catalogue, player and video lightbox. */
(function () {
  var el = document.getElementById('tracks');
  var emptyEl = document.getElementById('empty');
  if (!el) return;

  var audio = document.getElementById('audio');
  var player = document.getElementById('player');
  var pp = document.getElementById('pp');
  var ppIcon = document.getElementById('ppIcon');
  var seek = document.getElementById('seek');
  var timeEl = document.getElementById('time');
  var plTitle = document.getElementById('plTitle');
  var plMeta = document.getElementById('plMeta');
  var lb = document.getElementById('lightbox');
  var lbVideo = document.getElementById('lbVideo');
  var lbTitle = document.getElementById('lbTitle');

  var TRACKS = [];
  var current = null;
  var seeking = false;

  var ICON_PLAY = '<path d="M0 0l10 5-10 5z"/>';
  var ICON_PAUSE = '<path d="M0 0h3.2v10H0zM6.8 0H10v10H6.8z"/>';
  var ICON_FILM = '<path d="M0 1h10v8H0zM2.5 1v8M7.5 1v8M0 5h10"/>';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function dict() {
    var l = document.documentElement.lang || 'en';
    return (window.I18N && window.I18N[l]) || {};
  }

  function t(key, fallback) {
    var d = dict();
    return d[key] || fallback || '';
  }

  function typeLabel(track) {
    return t('type_' + (track.type || 'beat'), track.type || '');
  }

  function fmt(s) {
    if (!isFinite(s) || s < 0) s = 0;
    var m = Math.floor(s / 60), x = Math.floor(s % 60);
    return m + ':' + (x < 10 ? '0' : '') + x;
  }

  function wave(seed) {
    var s = (Math.abs(Math.sin(seed * 12.9898) * 43758.5453) % 1) * 233280;
    var out = '', n = 34, W = 64, H = 22, gap = W / n;
    for (var i = 0; i < n; i++) {
      s = (s * 9301 + 49297) % 233280;
      var rnd = s / 233280;
      var env = Math.sin(Math.PI * (i / (n - 1))) * 0.8 + 0.2;
      var h = (0.15 + rnd * 0.85) * env * (H - 2);
      out += '<rect x="' + (i * gap + gap * 0.2).toFixed(2) + '" y="' + ((H - h) / 2).toFixed(2) +
             '" width="' + (gap * 0.6).toFixed(2) + '" height="' + h.toFixed(2) + '" fill="currentColor"/>';
    }
    return '<svg viewBox="0 0 64 22" preserveAspectRatio="none" aria-hidden="true">' + out + '</svg>';
  }

  function render() {
    if (!TRACKS.length) {
      el.innerHTML = '';
      el.hidden = true;
      if (emptyEl) emptyEl.hidden = false;
      return;
    }
    el.hidden = false;
    if (emptyEl) emptyEl.hidden = true;

    var html = '<div class="track-head">' +
      '<span>' + esc(t('col_no', 'No.')) + '</span>' +
      '<span>' + esc(t('col_title', 'Title')) + '</span>' +
      '<span>' + esc(t('col_type', 'Type')) + '</span>' +
      '<span>' + esc(t('col_year', 'Year')) + '</span>' +
      '<span>' + esc(t('col_time', 'Time')) + '</span><span></span></div>';

    TRACKS.forEach(function (tr, i) {
      var n = String(i + 1);
      while (n.length < 3) n = '0' + n;
      html += '<div class="track' + (current && current.id === tr.id && !audio.paused ? ' playing' : '') + '" data-id="' + esc(tr.id) + '">' +
        '<span class="idx">' + n + '</span>' +
        '<span class="title"><b>' + esc(tr.title) + '</b>' + wave(i + 3) + '</span>' +
        '<span class="meta">' + esc(typeLabel(tr)) + '</span>' +
        '<span class="meta">' + esc(tr.year || '') + '</span>' +
        '<span class="dur" data-dur="' + esc(tr.id) + '">' + (tr.duration || '—') + '</span>' +
        '<button class="play" data-play="' + esc(tr.id) + '" aria-label="Play ' + esc(tr.title) + '">' +
        '<svg viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.4" style="width:11px;height:11px">' +
        (tr.kind === 'video' ? ICON_FILM : ICON_PLAY) + '</svg></button></div>';
    });
    el.innerHTML = html;
  }

  function setIcon(playing) {
    ppIcon.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
    ppIcon.setAttribute('fill', 'currentColor');
    pp.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }

  function markPlaying() {
    Array.prototype.forEach.call(el.querySelectorAll('.track'), function (row) {
      var on = !!(current && row.dataset.id === current.id && !audio.paused);
      row.classList.toggle('playing', on);
      var btn = row.querySelector('[data-play]');
      if (btn && row.dataset.id === (current && current.id)) {
        btn.innerHTML = '<svg viewBox="0 0 10 10" fill="currentColor" style="width:11px;height:11px">' + (on ? ICON_PAUSE : ICON_PLAY) + '</svg>';
      }
    });
  }

  function playAudio(tr) {
    if (!current || current.id !== tr.id) {
      current = tr;
      retries = 0;
      lastAt = 0;
      audio.src = tr.src;
      plTitle.textContent = tr.title;
      plMeta.textContent = typeLabel(tr) + (tr.year ? ' · ' + tr.year : '');
    }
    player.classList.add('up');
    audio.play().catch(function () {});
  }

  function toggle() {
    if (!current) return;
    if (audio.paused) audio.play().catch(function () {}); else audio.pause();
  }

  function openVideo(tr) {
    audio.pause();
    lbTitle.textContent = tr.title;
    lbVideo.src = tr.src;
    lb.classList.add('open');
    lbVideo.play().catch(function () {});
  }

  function closeVideo() {
    lb.classList.remove('open');
    lbVideo.pause();
    lbVideo.removeAttribute('src');
    lbVideo.load();
  }

  el.addEventListener('click', function (e) {
    var row = e.target.closest('.track');
    if (!row) return;
    var btn = row.querySelector('[data-play]');
    if (!btn) return;
    var id = btn.getAttribute('data-play');
    var tr = TRACKS.filter(function (x) { return x.id === id; })[0];
    if (!tr) return;
    if (tr.kind === 'video') { openVideo(tr); return; }
    if (current && current.id === tr.id) { toggle(); } else { playAudio(tr); }
  });

  pp.addEventListener('click', toggle);

  document.getElementById('plClose').addEventListener('click', function () {
    audio.pause();
    player.classList.remove('up');
    current = null;
    markPlaying();
  });

  document.getElementById('lbClose').addEventListener('click', closeVideo);
  lb.addEventListener('click', function (e) { if (e.target === lb) closeVideo(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeVideo(); }
  });

  audio.addEventListener('play', function () { setIcon(true); markPlaying(); });
  audio.addEventListener('pause', function () { setIcon(false); markPlaying(); });
  audio.addEventListener('loadedmetadata', function () {
    if (current) {
      var d = el.querySelector('[data-dur="' + current.id + '"]');
      if (d) d.textContent = fmt(audio.duration);
    }
    updateTime();
  });
  audio.addEventListener('timeupdate', function () { if (!seeking) { lastAt = audio.currentTime || 0; updateTime(); } });
  audio.addEventListener('ended', function () { setIcon(false); markPlaying(); seek.value = 0; });
  var retries = 0;
  var lastAt = 0;
  audio.addEventListener('error', function () {
    if (!current) return;
    // A dropped range request should not end the track: reload at the same
    // spot a couple of times before showing the error.
    if (retries < 2 && !audio.paused) {
      retries++;
      var at = lastAt || audio.currentTime || 0;
      var src = current.src;
      audio.src = src + (src.indexOf('?') > -1 ? '&' : '?') + 'r=' + retries;
      audio.addEventListener('loadedmetadata', function once() {
        audio.removeEventListener('loadedmetadata', once);
        try { audio.currentTime = at; } catch (e) {}
        audio.play().catch(function () {});
      });
      audio.load();
      return;
    }
    plMeta.textContent = t('play_error', 'Cannot play this file');
    setIcon(false);
    markPlaying();
  });
  lbVideo.addEventListener('error', function () {
    lbTitle.textContent = t('play_error', 'Cannot play this file');
  });

  function updateTime() {
    var dur = audio.duration || 0;
    var cur = audio.currentTime || 0;
    if (dur) seek.value = String(Math.round((cur / dur) * 1000));
    timeEl.textContent = fmt(cur) + ' / ' + fmt(dur);
  }

  seek.addEventListener('input', function () {
    seeking = true;
    var dur = audio.duration || 0;
    timeEl.textContent = fmt((seek.value / 1000) * dur) + ' / ' + fmt(dur);
  });
  seek.addEventListener('change', function () {
    var dur = audio.duration || 0;
    if (dur) audio.currentTime = (seek.value / 1000) * dur;
    seeking = false;
  });

  window.renderTracks = render;

  fetch('/api/tracks?fresh=1&v=' + Date.now(), { headers: { Accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : { tracks: [] }; })
    .then(function (d) { TRACKS = (d && d.tracks) || []; render(); })
    .catch(function () { TRACKS = []; render(); });
})();
