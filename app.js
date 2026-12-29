/* 타로노트 · 화면 동작 */
(function () {
  'use strict';

  var E = window.TarotEngine;
  var AI = window.TarotAI;
  var CFG = window.TAROTNOTE_CONFIG || {};
  var CARDS = window.TAROT_CARDS || [];
  var PASS_KEY = 'tarotnote_pass_v1';
  var JOURNAL_KEY = 'tarotnote_journal_v1';
  var DAILY_KEY = 'tarotnote_daily_v1';
  var JOURNAL_MAX = 30;
  var SITE_URL = 'https://tarotnotekr.github.io/';
  var DAY_MS = 86400000;

  function $(id) { return document.getElementById(id); }

  function setStatus(id, text, kind) {
    var el = $(id);
    if (!el) return;
    el.textContent = text || '';
    el.className = 'status-line' + (kind ? ' is-' + kind : '');
  }

  var state = {
    mode: 'free',
    free: {
      topic: E.TOPICS_FREE[0], card: null, shuffled: [],
      loading: false, retrying: false, aiReading: null, aiFallback: false, aiFallbackReason: '', requestId: 0,
      safety: null
    },
    deep: {
      topic: E.TOPICS_DEEP[0], picks: [], shuffled: [],
      reading: null, input: null, sampleKey: null, source: null, provider: null,
      fallback: false, fallbackReason: '', loading: false,
      aiReading: null, aiFollowups: null, aiFallback: false, requestId: 0,
      followupUsed: false, followupLoading: false, followupResult: null,
      safety: null
    },
    pass: null,
    journal: [],
    journalFilter: 'all',
    daily: null,
    share: {}
  };

  /* ── 심층 패스(이용권) ── */
  function loadPass() {
    try {
      var raw = localStorage.getItem(PASS_KEY);
      if (!raw) return null;
      var p = JSON.parse(raw);
      if (p && p.expiresAt && p.expiresAt > Date.now()) return p;
    } catch (e) {}
    return null;
  }
  function savePass(p) {
    state.pass = p;
    try { localStorage.setItem(PASS_KEY, JSON.stringify(p)); } catch (e) {}
  }
  function passActive() {
    return !!(state.pass && state.pass.expiresAt > Date.now());
  }
  function daysLeft() {
    if (!passActive()) return 0;
    return Math.max(1, Math.ceil((state.pass.expiresAt - Date.now()) / DAY_MS));
  }
  function formatDate(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dateKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function formatStamp(ts) {
    var d = new Date(ts);
    return dateKey(d) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function formatDotDate(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '.' + pad2(d.getMonth() + 1) + '.' + pad2(d.getDate());
  }

  /* ── 유틸 ── */
  function shuffle(arr) {
    var a = arr.slice();
    var rnd = [];
    try {
      if (window.crypto && window.crypto.getRandomValues) {
        var buf = new Uint32Array(a.length);
        window.crypto.getRandomValues(buf);
        for (var k = 0; k < buf.length; k++) rnd.push(buf[k]);
      }
    } catch (e) {}
    for (var i = a.length - 1; i > 0; i--) {
      var r = i < rnd.length ? rnd[i] : Math.floor(Math.random() * 4294967295);
      var j = r % (i + 1);
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function scrollToEl(node) {
    if (!node || typeof node.scrollIntoView !== 'function') return;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try { node.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); } catch (e) {}
  }

  /* ── 카드 그림 ── */
  var SVG_NS = 'http://www.w3.org/2000/svg';
  function svgNode(tag, attrs, text) {
    var n = document.createElementNS(SVG_NS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { n.setAttribute(k, String(attrs[k])); });
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  /* 이미지가 열리지 않을 때 대신 보여 주는 카드 번호·상징 SVG */
  function cardFallbackSvg(card) {
    var svg = svgNode('svg', {
      viewBox: '0 0 200 300',
      'class': 'ta-fallback-svg',
      role: 'img',
      'aria-label': card.name_ko + ' (' + card.name_en + ') — 카드 ' + card.num + ', ' + card.motif
    });
    svg.appendChild(svgNode('rect', { x: 5, y: 5, width: 190, height: 290, rx: 14, fill: 'none', stroke: 'currentColor', 'stroke-opacity': 0.45, 'stroke-width': 1.5 }));
    svg.appendChild(svgNode('rect', { x: 13, y: 13, width: 174, height: 274, rx: 10, fill: 'none', stroke: 'currentColor', 'stroke-opacity': 0.25, 'stroke-width': 1 }));
    svg.appendChild(svgNode('text', { x: 100, y: 44, 'text-anchor': 'middle', 'font-family': 'Georgia, "Times New Roman", serif', 'font-size': 19, 'letter-spacing': 2.5, fill: 'currentColor', opacity: 0.85 }, card.num));
    svg.appendChild(svgNode('circle', { cx: 100, cy: 128, r: 44, fill: 'none', stroke: 'currentColor', 'stroke-opacity': 0.4, 'stroke-width': 1.5 }));
    svg.appendChild(svgNode('circle', { cx: 100, cy: 128, r: 33, fill: 'none', stroke: 'currentColor', 'stroke-opacity': 0.22, 'stroke-width': 1 }));
    svg.appendChild(svgNode('text', { x: 100, y: 143, 'text-anchor': 'middle', 'font-size': 46, fill: 'currentColor', opacity: 0.8 }, '✦'));
    svg.appendChild(svgNode('text', { x: 100, y: 212, 'text-anchor': 'middle', 'font-family': '"Noto Serif KR", Georgia, serif', 'font-size': 22, 'font-weight': 700, fill: 'currentColor' }, card.name_ko));
    svg.appendChild(svgNode('text', { x: 100, y: 233, 'text-anchor': 'middle', 'font-family': 'Georgia, "Times New Roman", serif', 'font-size': 10, 'letter-spacing': 1.2, fill: 'currentColor', opacity: 0.68 }, card.name_en.toUpperCase()));
    svg.appendChild(svgNode('text', { x: 100, y: 266, 'text-anchor': 'middle', 'font-family': '"Noto Sans KR", sans-serif', 'font-size': 12, fill: 'currentColor', opacity: 0.78 }, card.motif));
    return svg;
  }

  /* 타로 그림(figure.tarot-art): RWS 이미지를 보여 주고, 실패하면 SVG 폴백으로 바꾼다. */
  function cardArtEl(card, size) {
    var fig = el('figure', 'tarot-art' + (size ? ' ' + size : ''));
    fig.style.setProperty('--hue', card.hue);
    fig.setAttribute('data-card', card.id);

    function showFallback() {
      if (fig.classList.contains('is-fallback')) return;
      fig.classList.remove('is-error');
      fig.classList.add('is-fallback');
      var frame = fig.querySelector('.ta-frame');
      if (!frame) return;
      frame.innerHTML = '';
      frame.appendChild(cardFallbackSvg(card));
    }

    var frame = el('div', 'ta-frame');
    if (card.image) {
      var img = document.createElement('img');
      img.className = 'ta-img';
      img.alt = card.name_ko;
      img.width = 350;
      img.height = 602;
      img.decoding = 'async';
      img.addEventListener('error', function () {
        fig.classList.add('is-error');
        showFallback();
      });
      img.addEventListener('load', function () { fig.classList.add('is-loaded'); });
      img.src = card.image;
      frame.appendChild(img);
    } else {
      fig.classList.add('is-fallback');
      frame.appendChild(cardFallbackSvg(card));
    }
    fig.appendChild(frame);
    return fig;
  }

  /* ── 고민별 빠른 시작 칩 ── */
  function syncQuickChips(target) {
    if (!target || !target.id) return;
    var chips = document.querySelectorAll('.quick-chip[data-target="' + target.id + '"]');
    for (var i = 0; i < chips.length; i++) {
      var active = target.value === (chips[i].getAttribute('data-text') || '');
      chips[i].classList.toggle('is-selected', active);
      chips[i].setAttribute('aria-pressed', String(active));
    }
  }

  function quickHintFor(target) {
    if (!target || !target.id) return null;
    return document.querySelector('.quick-hint[data-hint-for="' + target.id + '"]');
  }
  function showQuickHint(target, msg) {
    var hint = quickHintFor(target);
    if (!hint) return;
    hint.textContent = msg || '';
    hint.hidden = !msg;
  }

  /* ── 고민 문장 함께 저장(opt-in) ──
     기본은 꺼짐. 체크했을 때만 기록장에 질문 원문을 남긴다. */
  function questionSaveEnabled() {
    var boxes = document.querySelectorAll('.save-question-toggle');
    for (var i = 0; i < boxes.length; i++) if (boxes[i].checked) return true;
    return false;
  }

  /* ── 주제 칩 ── */
  function renderTopics(which) {
    var box = $(which === 'free' ? 'topics-free' : 'topics-deep');
    var list = which === 'free' ? E.TOPICS_FREE : E.TOPICS_DEEP;
    box.innerHTML = '';
    list.forEach(function (topic) {
      var b = el('button', 'topic-chip', topic);
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(state[which].topic === topic));
      b.addEventListener('click', function () {
        state[which].topic = topic;
        renderTopics(which);
      });
      box.appendChild(b);
    });
  }

  /* ── 무료 1장 ── */
  function renderDeckFree() {
    var deck = $('deck-free');
    deck.innerHTML = '';
    state.free.shuffled.forEach(function (cardId, idx) {
      var b = el('button', 'deck-card');
      b.type = 'button';
      b.setAttribute('aria-label', '카드 ' + (idx + 1) + '번째 고르기');
      var mark = el('span', 'back-mark', '✦');
      mark.setAttribute('aria-hidden', 'true');
      b.appendChild(mark);
      if (state.free.card) {
        b.disabled = true;
        if (state.free.card.id === cardId) b.classList.add('is-picked');
      }
      b.addEventListener('click', function () { pickFree(cardId); });
      deck.appendChild(b);
    });
  }

  function pickFree(cardId) {
    if (state.free.card || state.free.loading) return;
    state.free.card = E.getCard(cardId);
    state.free.aiReading = null;
    state.free.aiFallback = false;
    state.free.aiFallbackReason = '';
    state.free.retrying = false;
    state.free.safety = null;
    renderDeckFree();
    $('free-reset').hidden = false;

    var question = $('q-free').value.trim();
    // v16 안전 가드: 응급·위기 표현이 있으면 카드 풀이·AI 호출 없이 안전 안내를 먼저 보여 준다.
    var guard = question && E.detectSafety ? E.detectSafety(question) : null;
    if (guard && guard.active) {
      state.free.safety = guard;
      renderFreeResult();
      scrollToEl($('result-free'));
      return;
    }
    if (AI.proxyEnabled() && question) {
      startFreeAi(question);
      return;
    }
    renderFreeResult();
    scrollToEl($('free-picked'));
    recordFree();
  }

  function startFreeAi(question) {
    var card = state.free.card;
    if (!card) return;
    state.free.loading = true;
    state.free.retrying = false;
    var reqId = ++state.free.requestId;
    renderFreeLoading();
    scrollToEl($('free-picked'));
    AI.requestFree(card, question, state.free.topic, {
      onRetry: function () {
        if (reqId !== state.free.requestId || !state.free.loading) return;
        state.free.retrying = true;
        renderFreeLoading();
      }
    }).then(function (res) {
      if (reqId !== state.free.requestId || !state.free.card) return;
      state.free.loading = false;
      state.free.retrying = false;
      if (res && res.source === 'ai' && res.reading) {
        state.free.aiReading = res.reading;
        state.free.aiFallback = false;
        state.free.aiFallbackReason = '';
      } else {
        state.free.aiReading = null;
        state.free.aiFallback = true;
        state.free.aiFallbackReason = (res && res.fallbackReason) || '';
      }
      renderDeckFree();
      renderFreeResult();
      scrollToEl($('free-picked'));
      recordFree();
    });
  }

  function resetFree() {
    state.free.requestId++;
    state.free.loading = false;
    state.free.retrying = false;
    state.free.card = null;
    state.free.aiReading = null;
    state.free.aiFallback = false;
    state.free.aiFallbackReason = '';
    state.free.safety = null;
    state.free.shuffled = shuffle(CARDS.map(function (c) { return c.id; }));
    $('free-reset').hidden = true;
    $('free-picked').hidden = true;
    $('free-picked').innerHTML = '';
    $('result-free').innerHTML = '';
    delete state.share.free;
    renderDeckFree();
  }

  function recordFree() {
    var card = state.free.card;
    if (!card) return;
    // 안전 안내를 보여 준 경우에는 타로 풀이 기록·집계를 남기지 않는다.
    if (state.free.safety && state.free.safety.active) return;
    // Only after the actual result has rendered: no question or card sent.
    if (window.TarotMetrics) window.TarotMetrics.completeFree();
    var question = $('q-free').value.trim();
    var res = state.free.aiReading ? null : E.localFree(card, question, state.free.topic);
    var summary = state.free.aiReading ? state.free.aiReading.summary : res.act;
    addJournal({
      type: 'one', typeLabel: '1장', topic: state.free.topic,
      question: questionSaveEnabled() ? question : '',
      cards: [{ id: card.id, name_ko: card.name_ko, orientation: 'upright' }],
      summary: summary
    });
  }

  // v20: 하루 무료 정밀 풀이 한도(429·quota_exceeded 등)로 마감된 경우와 일시 오류를 구분해 안내한다.
  // v21: 분당 제한(rate_limit)과 일일 한도 마감(quota_exceeded)을 나눠 안내한다.
  function isRateLimitFallback(reason) {
    return /^rate[_ -]?limit(?:ed)?$|^too[_ -]?many/i.test(String(reason || ''));
  }

  function isQuotaFallback(reason) {
    return /quota|daily|resource[ _-]?exhausted/i.test(String(reason || ''));
  }

  function aiFallbackBadge(reason) {
    var rateLimited = isRateLimitFallback(reason);
    var soldOut = !rateLimited && isQuotaFallback(reason);
    var badge = el('p', 'ai-fallback-badge', rateLimited
      ? '잠시 뒤 다시 열려요 (지금은 기본 풀이로 보여드려요)'
      : soldOut
        ? '오늘 무료 정밀 풀이 한도가 마감됐어요 · 내일 다시 열려요 (지금은 기본 풀이로 보여드려요)'
        : '지금은 정밀 맞춤 풀이가 잠시 어려워 기기 안 자체 풀이로 보여드려요.');
    badge.setAttribute('role', 'status');
    badge.setAttribute('data-fallback-reason', rateLimited ? 'rate_limit' : soldOut ? 'quota_exceeded' : 'temporary');
    return badge;
  }

  function renderFreeReveal(card, topic) {
    var wrap = $('free-picked');
    wrap.innerHTML = '';
    var grid = el('div', 'reveal-grid');
    grid.appendChild(cardArtEl(card, 'big'));
    var info = el('div', 'reveal-info');
    info.appendChild(el('p', 'reveal-eyebrow', '무료 · 카드 한 장 · ' + topic));
    var name = el('h2', 'reveal-name', card.name_ko);
    name.appendChild(el('small', '', card.name_en));
    info.appendChild(name);
    info.appendChild(el('p', 'reveal-symbols', card.symbols.join(' · ')));
    grid.appendChild(info);
    wrap.appendChild(grid);
    wrap.hidden = false;
  }

  function renderFreeLoading() {
    var card = state.free.card;
    if (!card) return;
    renderFreeReveal(card, state.free.topic);
    var out = $('result-free');
    out.innerHTML = '';
    var box = el('div', 'ai-loading');
    box.setAttribute('role', 'status');
    box.appendChild(el('span', 'ai-loading-orn', '✦'));
    box.appendChild(el('span', '', state.free.retrying
      ? '잠시 연결이 불안정했어요. 한 번 더 시도하는 중이에요...'
      : '카드를 읽으며 사연을 살펴보는 중이에요...'));
    out.appendChild(box);
  }

  /* ── v17 안전 가드 화면 (응급 건강·정서적 위기): 따뜻한 위로 → 부드러운 안전 안내 ── */
  function safetyCallLink(href, num, desc) {
    var a = el('a', 'safety-call');
    a.setAttribute('href', href);
    a.appendChild(el('b', '', num));
    a.appendChild(el('span', '', desc));
    return a;
  }

  function buildSafetyGuard(guard, scope) {
    var isEmergency = !!(guard && guard.emergency);
    var isCrisis = !!(guard && guard.crisis);
    var both = isEmergency && isCrisis;

    var box = el('article', 'safety-guard');
    box.setAttribute('role', 'alert');
    box.setAttribute('data-safety-scope', scope);
    box.setAttribute('data-safety-level', (guard && guard.level) || '');
    box.appendChild(el('p', 'safety-kicker', '잠시, 먼저 드리는 말'));
    box.appendChild(el('h2', 'safety-title', both
      ? '지금 많이 힘드시고 놀라우셨겠어요.'
      : isEmergency
        ? '지금 많이 놀라고 아프시겠어요.'
        : '지금 많이 힘드셨죠. 혼자 버티지 않으셔도 돼요.'));
    box.appendChild(el('p', 'safety-lead', both
      ? '몸도 마음도 지금은 가장 먼저 돌봐야 할 때예요. 혼자 참거나 버티지 마시고, 지금 이 마음을 기대어 놓을 곳과 바로 도움을 받을 수 있는 길을 함께 두었어요.'
      : isEmergency
        ? '몸이 보내는 급한 신호는 무엇보다 먼저 돌봐야 해요. 지금 혼자 참거나 지나가길 기다리지 마시고, 편하고 빠르게 전문가의 도움을 받으실 수 있게 바로 연결해 드릴게요.'
        : '얼마나 버겁고 지치셨으면 여기까지 마음을 꺼내셨을까요. 지금 느끼는 무거움은 결코 당신이 약해서가 아니에요. 오늘만큼은 억지로 괜찮은 척하지 않으셔도 돼요. 지금 이 마음을 잠시라도 기대어 털어놓을 수 있도록, 조용히 이야기를 들어 주는 곳을 옆에 두었어요.'));

    if (isEmergency) {
      var em = el('section', 'safety-block is-emergency');
      em.appendChild(el('h3', 'safety-block-title', '지금 몸부터 살펴 주세요'));
      em.appendChild(el('p', '', '가슴 통증이나 숨참, 피를 토하는 증상, 의식이 흐려지는 느낌이 있다면 지켜보지 말고 바로 전문가에게 알려 주세요. 119가 가장 빠르고 안전하게 도움을 받을 수 있는 길이에요.'));
      var emRow = el('div', 'safety-calls');
      emRow.appendChild(safetyCallLink('tel:119', '119', '가장 빠르고 안전해요\n지금 바로 연결'));
      em.appendChild(emRow);
      em.appendChild(el('p', '', '주변에 가족이나 함께 있는 분이 있다면 지금 바로 불러 도움을 요청해 주세요. 119 연결이 어려우면 가까운 응급실이나 의료진에게도 바로 알려 주세요.'));
      box.appendChild(em);
    }
    if (isCrisis) {
      var cr = el('section', 'safety-block is-crisis');
      cr.appendChild(el('h3', 'safety-block-title', '지금 마음을 편하게 털어놓을 수 있는 곳'));
      var crRow = el('div', 'safety-calls');
      crRow.appendChild(safetyCallLink('tel:109', '109', '자살예방 상담전화 · 24시간 무료,\n부담 없이 전화해도 돼요'));
      crRow.appendChild(safetyCallLink('tel:15770199', '1577-0199', '정신건강 상담전화 · 24시간'));
      crRow.appendChild(safetyCallLink('tel:112', '112', '즉각 위험할 때'));
      if (!isEmergency) crRow.appendChild(safetyCallLink('tel:119', '119', '응급일 때'));
      cr.appendChild(crRow);
      cr.appendChild(el('p', '', '가까운 가족이나 친구, 믿을 수 있는 한 분에게 지금 이 마음을 조심스레 전해 보셔도 좋아요.'));
      box.appendChild(cr);
    }

    box.appendChild(el('p', 'safety-outro', both
      ? '무엇보다 당신의 몸과 마음, 안전이 제일 소중해요. 조금 숨을 고를 수 있게 되면 언제든 다시 만나요. 기다리고 있을게요.'
      : isEmergency
        ? '무엇보다 당신의 몸과 안전이 제일 소중해요. 몸이 괜찮아지신 뒤에 언제든 다시 만나요.'
        : '마음이 조금이라도 숨을 고를 수 있게 된 뒤에, 언제든 다시 들러 주세요. 기다리고 있을게요.'));

    var editBtn = el('button', 'btn ghost small safety-edit', '적은 내용 고치기');
    editBtn.type = 'button';
    editBtn.setAttribute('data-safety-edit', scope);
    box.appendChild(editBtn);
    return box;
  }

  function renderFreeResult() {
    var card = state.free.card;
    if (!card) return;
    var question = $('q-free').value.trim();
    var topic = state.free.topic;
    var ai = state.free.aiReading;

    // v16 안전 가드: 카드 풀이 대신 안전 안내만 보여 준다.
    if (state.free.safety && state.free.safety.active) {
      var revealWrap = $('free-picked');
      revealWrap.hidden = true;
      revealWrap.innerHTML = '';
      var safetyOut = $('result-free');
      safetyOut.innerHTML = '';
      safetyOut.appendChild(buildSafetyGuard(state.free.safety, 'free'));
      return;
    }

    renderFreeReveal(card, topic);

    var out = $('result-free');
    out.innerHTML = '';
    var cardWrap = el('article', 'reading-card');

    if (ai) {
      cardWrap.appendChild(el('p', 'kicker', '무료 · 카드 한 장 · 정밀 맞춤 풀이'));
      cardWrap.appendChild(el('h2', 'reading-headline', ai.summary));
      if (question) {
        var qText = question;
        if (qText.length > 150) qText = qText.slice(0, 149) + '…';
        cardWrap.appendChild(el('p', 'reading-question', '“' + qText + '”'));
      }
      cardWrap.appendChild(el('p', 'reading-meta', '풀이 방식: ' + AI.providerLabel('worker') + ' · 주제: ' + topic));

      var a1 = el('section', 'reading-block');
      var ah1 = el('h3');
      ah1.appendChild(el('span', 'num-badge', '1'));
      ah1.appendChild(document.createTextNode('핵심 통찰'));
      a1.appendChild(ah1);
      a1.appendChild(el('p', '', ai.insight));
      cardWrap.appendChild(a1);

      var a2 = el('section', 'reading-block action-block');
      var ah2 = el('h3');
      ah2.appendChild(el('span', 'num-badge', '2'));
      ah2.appendChild(document.createTextNode('지금 해볼 일'));
      a2.appendChild(ah2);
      a2.appendChild(el('p', 'action-title', ai.action));
      cardWrap.appendChild(a2);

      cardWrap.appendChild(el('p', 'fine', ai.disclaimer));
      cardWrap.appendChild(el('p', 'fine', '선택하신 동의에 따라 입력한 고민·주제·카드로 정밀 맞춤 풀이를 만들었어요.'));

      state.share.free = {
        scope: 'free', badge: '무료 · 카드 한 장', date: formatDotDate(Date.now()),
        title: card.name_ko, subtitle: card.name_en,
        cards: [{ id: card.id, name_ko: card.name_ko, name_en: card.name_en, image: card.image }],
        lines: [firstSentence(ai.summary + ' ' + ai.insight, 72), '지금 해볼 일 · ' + ai.action],
        linkCards: [card.id]
      };
    } else {
      var res = E.localFree(card, question, topic);

      if (state.free.aiFallback) cardWrap.appendChild(aiFallbackBadge(state.free.aiFallbackReason));

      cardWrap.appendChild(el('p', 'kicker', '무료 · 카드 한 장 · ' + res.bucketLabel));
      if (question) {
        var lqText = question;
        if (lqText.length > 150) lqText = lqText.slice(0, 149) + '…';
        cardWrap.appendChild(el('p', 'reading-question', '“' + lqText + '”'));
      }
      cardWrap.appendChild(el('p', 'reading-meta', '풀이 방식: 기기 안 자체 풀이 · 주제: ' + topic));

      var b1 = el('section', 'reading-block');
      var h1 = el('h3');
      h1.appendChild(el('span', 'num-badge', '1'));
      h1.appendChild(document.createTextNode('오늘의 관점'));
      b1.appendChild(h1);
      if (res.reflect) b1.appendChild(el('p', 'reading-reflect', res.reflect));
      b1.appendChild(el('p', '', res.cardView || res.view));
      cardWrap.appendChild(b1);

      var b2 = el('section', 'reading-block action-block');
      var h2 = el('h3');
      h2.appendChild(el('span', 'num-badge', '2'));
      h2.appendChild(document.createTextNode('오늘 해볼 일'));
      b2.appendChild(h2);
      b2.appendChild(el('p', 'action-title', res.act));
      cardWrap.appendChild(b2);

      cardWrap.appendChild(el('p', 'fine', state.free.aiFallback
        ? '기본 풀이는 이 기기 안에서 만들었어요.'
        : '이 풀이는 이 기기 안에서만 만들었어요. 질문과 카드는 서버로 보내지 않았어요.'));

      state.share.free = {
        scope: 'free', badge: '무료 · 카드 한 장', date: formatDotDate(Date.now()),
        title: card.name_ko, subtitle: card.name_en,
        cards: [{ id: card.id, name_ko: card.name_ko, name_en: card.name_en, image: card.image }],
        lines: [firstSentence(res.view, 72), '오늘 해볼 일 · ' + res.act],
        linkCards: [card.id]
      };
    }
    cardWrap.appendChild(shareBox('free'));

    var deepBtn = el('button', 'btn primary deep-cta', '더 깊게 보기 (카드 3장)');
    deepBtn.type = 'button';
    deepBtn.setAttribute('data-switch', 'deep');
    cardWrap.appendChild(deepBtn);

    out.appendChild(cardWrap);
  }

  /* ── 심층 3장: 안내/접근 ── */
  function renderDeepAccess() {
    var unlocked = passActive();
    $('deep-gate').hidden = unlocked;
    $('deep-body').hidden = !unlocked;
    if (unlocked && !$('deck-deep').children.length) {
      ensureDeepDeck();
    }
  }

  function deepHasResult() {
    return !!(state.deep.reading || state.deep.aiReading);
  }

  function renderDeepSlots() {
    var box = $('deep-slots');
    box.innerHTML = '';
    var ol = el('ol', 'slot-steps');
    E.SLOTS.forEach(function (slot, i) {
      var done = state.deep.picks.length > i;
      var current = state.deep.picks.length === i && !deepHasResult();
      var li = el('li', done ? 'is-done' : (current ? 'is-current' : ''));
      li.appendChild(el('span', 'slot-num', String(i + 1)));
      li.appendChild(el('span', '', (i + 1) + '번 ' + E.SLOT_LABELS[slot]));
      ol.appendChild(li);
    });
    box.appendChild(ol);

    var picked = $('deep-picked');
    picked.innerHTML = '';
    E.SLOTS.forEach(function (slot, i) {
      var cardId = state.deep.picks[i];
      if (!cardId) {
        var empty = el('div', 'picked-empty', (i + 1) + '번 카드');
        picked.appendChild(empty);
        return;
      }
      var card = E.getCard(cardId);
      var item = el('div', 'picked-card');
      item.appendChild(el('p', 'picked-slot', (i + 1) + '번 · ' + E.SLOT_LABELS[slot]));
      item.appendChild(cardArtEl(card, 'thumb'));
      var nm = el('p', 'picked-name', card.name_ko);
      nm.appendChild(el('small', '', card.name_en));
      item.appendChild(nm);
      item.appendChild(el('p', 'picked-symbols', card.symbols.slice(0, 2).join(' · ')));
      picked.appendChild(item);
    });
    picked.hidden = state.deep.picks.length === 0;

    var guide = document.createElement('p');
    guide.className = 'deck-guide';
    guide.style.margin = '0 0 10px';
    if (deepHasResult()) {
      guide.textContent = '세 장의 카드를 모두 펼쳤어요. 아래에서 풀이를 확인하세요.';
    } else if (state.deep.picks.length < 3) {
      guide.textContent = (state.deep.picks.length + 1) + '번 자리 · ' + E.SLOT_LABELS[E.SLOTS[state.deep.picks.length]] + ' 카드를 골라보세요.';
    } else {
      guide.textContent = '세 장이 준비됐어요. 아래 안내를 읽고 풀이를 눌러보세요.';
    }
    box.insertBefore(guide, ol);
  }

  function ensureDeepDeck() {
    if (!state.deep.shuffled.length) {
      state.deep.shuffled = shuffle(CARDS.map(function (c) { return c.id; }));
    }
    renderDeckDeep();
  }

  function renderDeckDeep() {
    var deck = $('deck-deep');
    deck.innerHTML = '';
    var locked = state.deep.picks.length >= 3 || deepHasResult() || state.deep.loading;
    state.deep.shuffled.forEach(function (cardId, idx) {
      var b = el('button', 'deck-card');
      b.type = 'button';
      b.setAttribute('aria-label', '카드 ' + (idx + 1) + '번째 고르기');
      var mark = el('span', 'back-mark', '✦');
      mark.setAttribute('aria-hidden', 'true');
      b.appendChild(mark);
      if (locked) {
        b.disabled = true;
        if (state.deep.picks.indexOf(cardId) >= 0) b.classList.add('is-used');
      }
      b.addEventListener('click', function () { pickDeep(cardId); });
      deck.appendChild(b);
    });
    updateDeepRunButton();
  }

  function updateDeepRunButton() {
    var btn = $('deep-run');
    var ready = passActive() && state.deep.picks.length === 3 && !deepHasResult() && !state.deep.loading;
    btn.disabled = !ready;
  }

  function pickDeep(cardId) {
    if (deepHasResult() || state.deep.loading) return;
    if (state.deep.picks.length >= 3) return;
    if (state.deep.picks.indexOf(cardId) >= 0) return;
    state.deep.picks.push(cardId);
    renderDeckDeep();
    renderDeepSlots();
    $('deep-reset').hidden = state.deep.picks.length === 0;
    if (state.deep.picks.length === 3) {
      setStatus('deep-status', '세 장이 준비됐어요. 안내를 읽고 ‘3장 심층 풀이 보기’를 눌러 주세요.', '');
    }
  }

  function resetDeep() {
    state.deep.requestId++;
    state.deep.picks = [];
    state.deep.shuffled = shuffle(CARDS.map(function (c) { return c.id; }));
    state.deep.reading = null;
    state.deep.aiReading = null;
    state.deep.aiFollowups = null;
    state.deep.aiFallback = false;
    state.deep.input = null;
    state.deep.sampleKey = null;
    state.deep.source = null;
    state.deep.provider = null;
    state.deep.fallback = false;
    state.deep.fallbackReason = '';
    state.deep.followupUsed = false;
    state.deep.followupLoading = false;
    state.deep.followupResult = null;
    state.deep.loading = false;
    state.deep.safety = null;
    $('deep-reset').hidden = true;
    $('result-deep').innerHTML = '';
    setStatus('deep-status', '', '');
    renderDeckDeep();
    renderDeepSlots();
  }

  /* ── 심층 풀이 실행 ── */
  function runDeep() {
    var q = $('q-deep').value.trim();
    if (!q) {
      setStatus('deep-status', '먼저 마음에 걸리는 일을 적어 주세요.', 'error');
      $('q-deep').focus();
      return;
    }
    // v16 안전 가드: 응급·위기 표현이 있으면 AI 호출·카드 풀이 없이 안전 안내를 먼저 보여 준다.
    var guard = E.detectSafety ? E.detectSafety(q) : null;
    if (guard && guard.active) {
      state.deep.requestId++;
      state.deep.loading = false;
      state.deep.safety = guard;
      state.deep.reading = null;
      state.deep.aiReading = null;
      state.deep.aiFollowups = null;
      state.deep.input = null;
      state.deep.source = null;
      state.deep.provider = null;
      state.deep.aiFallback = false;
      state.deep.fallback = false;
      state.deep.fallbackReason = '';
      state.deep.followupUsed = false;
      state.deep.followupLoading = false;
      state.deep.followupResult = null;
      setStatus('deep-status', '', '');
      updateDeepRunButton();
      renderDeckDeep();
      renderDeepSlots();
      renderDeepResult();
      scrollToEl($('result-deep'));
      return;
    }
    state.deep.safety = null;
    if (!passActive()) { renderDeepAccess(); return; }
    if (state.deep.picks.length !== 3) return;

    var picked = state.deep.picks.map(function (id) { return E.getCard(id); });
    var input = E.buildInput(q, state.deep.topic, picked);
    state.deep.input = input;
    state.deep.loading = true;
    state.deep.reading = null;
    state.deep.aiReading = null;
    state.deep.aiFollowups = null;
    state.deep.aiFallback = false;
    state.deep.fallback = false;
    state.deep.fallbackReason = '';
    state.deep.followupUsed = false;
    state.deep.followupLoading = false;
    state.deep.followupResult = null;

    var mode = AI.resolve().mode;
    if (AI.proxyEnabled()) {
      var reqId = ++state.deep.requestId;
      setStatus('deep-status', '카드를 읽으며 사연을 살펴보는 중이에요...', 'loading');
      updateDeepRunButton();
      renderDeckDeep();
      renderDeepSlots();
      AI.requestDeepViaProxy(input, {
        onRetry: function () {
          setStatus('deep-status', '잠시 연결이 불안정했어요. 한 번 더 시도하는 중이에요...', 'loading');
        }
      }).then(function (res) {
        if (reqId !== state.deep.requestId || !state.deep.loading) return;
        state.deep.loading = false;
        if (res && res.source === 'ai' && res.reading) {
          state.deep.aiReading = res.reading;
          state.deep.aiFollowups = computeDeepFollowups(input);
          state.deep.source = 'ai';
          state.deep.provider = 'worker';
          state.deep.reading = null;
        } else {
          var loc = E.localDeep(input);
          state.deep.reading = loc.reading;
          state.deep.sampleKey = loc.sampleKey || null;
          state.deep.source = loc.source;
          state.deep.provider = 'local';
          state.deep.aiFallback = true;
          state.deep.fallbackReason = (res && res.fallbackReason) || '';
        }
        setStatus('deep-status', '', '');
        renderDeckDeep();
        renderDeepSlots();
        renderDeepResult();
        scrollToEl($('result-deep'));
        recordDeep();
      });
      return;
    }

    setStatus('deep-status', mode === 'local' ? '카드 세 장을 읽고 있어요...' : 'AI와 함께 카드 세 장을 읽고 있어요...', 'loading');
    updateDeepRunButton();
    renderDeckDeep();
    renderDeepSlots();

    var finish = function (res) {
      state.deep.loading = false;
      state.deep.reading = res.reading;
      state.deep.sampleKey = res.sampleKey || null;
      state.deep.source = res.source;
      state.deep.provider = res.provider || 'local';
      state.deep.fallback = !!res.fallback;
      state.deep.fallbackReason = res.fallbackReason || '';
      setStatus('deep-status', '', '');
      renderDeckDeep();
      renderDeepSlots();
      renderDeepResult();
      scrollToEl($('result-deep'));
      recordDeep();
    };

    var p = AI.requestDeep(input);
    if (mode === 'local') {
      setTimeout(function () { p.then(finish); }, 250);
    } else {
      p.then(finish);
    }
  }

  function sourceLine() {
    var parts = [];
    var provider = state.deep.provider || 'local';
    if (state.deep.source === 'sample') {
      parts.push('기기 내 풀이 (스펙 샘플 조합 ' + state.deep.sampleKey + ')');
    } else if (state.deep.source === 'ai') {
      parts.push(AI.providerLabel(provider));
    } else {
      parts.push('기기 내 풀이');
    }
    return parts.join(' · ');
  }

  function computeDeepFollowups(input) {
    try {
      var local = E.localDeep(input);
      if (local && local.reading && Array.isArray(local.reading.suggested_followups)) {
        return local.reading.suggested_followups.slice(0, 3);
      }
    } catch (e) {}
    return [];
  }

  function renderDeepResult() {
    var out = $('result-deep');
    var r = state.deep.reading;
    var ar = state.deep.aiReading;
    if (!r && !ar) {
      out.innerHTML = '';
      if (state.deep.safety && state.deep.safety.active) {
        out.appendChild(buildSafetyGuard(state.deep.safety, 'deep'));
      }
      return;
    }
    out.innerHTML = '';

    var card = el('article', 'reading-card');
    card.appendChild(el('p', 'kicker', '심층 · 카드 세 장'));
    card.appendChild(el('h2', 'reading-headline', ar ? ar.summary : r.headline));

    if (state.deep.input && state.deep.input.question) {
      var qText = state.deep.input.question;
      if (qText.length > 150) qText = qText.slice(0, 149) + '…';
      card.appendChild(el('p', 'reading-question', '“' + qText + '”'));
    }

    var cardsRow = el('div', 'reading-cards');
    state.deep.input.cards.forEach(function (c, i) {
      var d = E.getCard(c.id);
      var mini = el('div', 'reading-card-mini');
      mini.appendChild(cardArtEl(d, 'mini'));
      mini.appendChild(el('span', 'rc-slot', (i + 1) + ' · ' + E.SLOT_LABELS[E.SLOTS[i]]));
      mini.appendChild(el('span', 'rc-name', d.name_ko));
      mini.appendChild(el('span', 'rc-en', d.name_en));
      mini.appendChild(el('span', 'rc-sym', d.symbols.slice(0, 2).join(' · ')));
      cardsRow.appendChild(mini);
    });
    card.appendChild(cardsRow);

    var metaText = '풀이 방식: ' + sourceLine() + ' · 주제: ' + state.deep.input.topic;
    card.appendChild(el('p', 'reading-meta', metaText));
    if (state.deep.aiFallback) {
      card.appendChild(aiFallbackBadge(state.deep.fallbackReason));
    } else if (state.deep.fallback) {
      card.appendChild(el('p', 'fine', 'AI 연결이 되지 않아 기기 안 풀이로 보여드렸어요.'));
    }

    if (ar) {
      var insightSec = el('section', 'reading-block');
      var ih = el('h3');
      ih.appendChild(el('span', 'num-badge', '1'));
      ih.appendChild(document.createTextNode('핵심 통찰'));
      insightSec.appendChild(ih);
      insightSec.appendChild(el('p', '', ar.insight));
      card.appendChild(insightSec);

      var num = 2;
      (ar.deepSections || []).forEach(function (sec) {
        var sb = el('section', 'reading-block');
        var sh = el('h3');
        sh.appendChild(el('span', 'num-badge', String(num++)));
        sh.appendChild(document.createTextNode(sec.title || ''));
        sb.appendChild(sh);
        if (Array.isArray(sec.items) && sec.items.length) {
          var list = el('ol', 'action-steps');
          sec.items.forEach(function (item) { list.appendChild(el('li', '', item)); });
          sb.appendChild(list);
        } else {
          sb.appendChild(el('p', '', sec.body || ''));
        }
        card.appendChild(sb);
      });

      var aiAct = el('section', 'reading-block action-block');
      var aih = el('h3');
      aih.appendChild(el('span', 'num-badge', String(num++)));
      aih.appendChild(document.createTextNode('지금 해볼 일'));
      aiAct.appendChild(aih);
      aiAct.appendChild(el('p', 'action-title', ar.action));
      card.appendChild(aiAct);

      card.appendChild(el('p', 'fine', ar.disclaimer));
      card.appendChild(el('p', 'fine', '선택하신 동의에 따라 입력한 고민·주제·카드로 정밀 맞춤 풀이를 만들었어요.'));
    } else {
      var sections = [
        ['1', '지금 반복되는 패턴', r.pattern],
        ['2', '놓친 점', r.blind_spot],
        ['3', '3장 연결 풀이', r.connection_story]
      ];
      sections.forEach(function (s) {
        var b = el('section', 'reading-block');
        var h = el('h3');
        h.appendChild(el('span', 'num-badge', s[0]));
        h.appendChild(document.createTextNode(s[1]));
        b.appendChild(h);
        b.appendChild(el('p', '', s[2]));
        card.appendChild(b);
      });

      var act = el('section', 'reading-block action-block');
      var ah = el('h3');
      ah.appendChild(el('span', 'num-badge', '4'));
      ah.appendChild(document.createTextNode('다음 행동'));
      act.appendChild(ah);
      act.appendChild(el('p', 'action-title', r.next_action.title));
      var ol = el('ol', 'action-steps');
      r.next_action.steps.forEach(function (step) { ol.appendChild(el('li', '', step)); });
      act.appendChild(ol);
      act.appendChild(el('p', 'card-basis', '카드 근거: ' + r.next_action.card_basis));
      card.appendChild(act);

      var wo = el('section', 'reading-block');
      var wh = el('h3');
      wh.appendChild(el('span', 'num-badge', '5'));
      wh.appendChild(document.createTextNode('주의할 점'));
      wo.appendChild(wh);
      wo.appendChild(el('p', '', r.watch_out));
      card.appendChild(wo);
    }

    // 꼬리질문 영역
    var fa = el('section', 'followup-area');
    fa.id = 'followup-area';
    if (state.deep.followupLoading) {
      fa.appendChild(el('h3', '', '꼬리질문'));
      fa.appendChild(el('div', 'end-note', '답을 정리하고 있어요...'));
    } else if (state.deep.followupUsed) {
      fa.appendChild(el('h3', '', '꼬리질문'));
      fa.appendChild(el('div', 'end-note', '이번 질문은 여기까지예요. 같은 고민으로 다시 뽑으면 다른 카드로 다음 행동을 볼 수 있어요.'));
      var again = el('button', 'btn outline small', '새 고민으로 다시 뽑기');
      again.type = 'button';
      again.setAttribute('data-action', 'deep-reset-again');
      again.style.marginTop = '10px';
      fa.appendChild(again);
    } else {
      fa.appendChild(el('h3', '', '같은 카드로 한 번 더 물어보기'));
      fa.appendChild(el('p', 'fine', '꼬리질문은 이 풀이에서 한 번만 할 수 있어요.'));
      var chips = el('div', 'followup-chips');
      var followups = ar ? (state.deep.aiFollowups || []) : (r.suggested_followups || []);
      followups.forEach(function (q) {
        var chip = el('button', 'followup-chip', q);
        chip.type = 'button';
        chip.setAttribute('data-followup', q);
        chips.appendChild(chip);
      });
      fa.appendChild(chips);

      var ta = document.createElement('textarea');
      ta.id = 'followup-input';
      ta.rows = 2;
      ta.maxLength = 300;
      ta.placeholder = '궁금한 것을 한 가지만 적어 보세요.';
      ta.setAttribute('aria-label', '꼬리질문 입력');
      fa.appendChild(ta);

      var submit = el('button', 'btn primary', '꼬리질문 보내기');
      submit.type = 'button';
      submit.id = 'followup-submit';
      fa.appendChild(submit);
      fa.appendChild(el('p', 'status-line', ''));
      fa.lastChild.id = 'followup-status';
      fa.lastChild.setAttribute('aria-live', 'polite');
    }
    card.appendChild(fa);

    if (state.deep.followupResult) {
      var fr = state.deep.followupResult;
      var ans = el('section', 'followup-answer');
      ans.id = 'followup-result';
      if (fr.safety && fr.safety.active) {
        ans.appendChild(buildSafetyGuard(fr.safety, 'deep'));
      } else {
      ans.appendChild(el('p', 'fa-q', '“' + fr.question + '”'));
      ans.appendChild(el('h4', '', fr.followup.headline));
      ans.appendChild(el('p', '', fr.followup.answer));
      ans.appendChild(el('p', 'fa-echo', fr.followup.card_echo));
      ans.appendChild(el('p', 'fa-step', fr.followup.next_step));
      ans.appendChild(el('p', 'fa-closing', fr.followup.closing_question));
      if (fr.fallback) ans.appendChild(el('p', 'fine', 'AI 연결이 되지 않아 기기 안 풀이로 답했어요.'));
      }
      card.appendChild(ans);
    }

    var deepCards = state.deep.input.cards.map(function (c) {
      var d = E.getCard(c.id);
      return { id: d.id, name_ko: d.name_ko, name_en: d.name_en, image: d.image };
    });
    state.share.deep = {
      scope: 'deep', badge: '심층 · 카드 세 장', date: formatDotDate(Date.now()),
      title: ar ? ar.summary : r.headline, subtitle: deepCards.map(function (c) { return c.name_ko; }).join(' · '),
      cards: deepCards,
      lines: ar
        ? [firstSentence(ar.insight, 72), '지금 해볼 일 · ' + ar.action]
        : [firstSentence(r.pattern, 72), '다음 행동 · ' + r.next_action.title],
      linkCards: deepCards.map(function (c) { return c.id; })
    };
    card.appendChild(shareBox('deep'));

    out.appendChild(card);
  }

  function recordDeep() {
    var r = state.deep.reading;
    var ar = state.deep.aiReading;
    var input = state.deep.input;
    if ((!r && !ar) || !input) return;
    addJournal({
      type: 'deep', typeLabel: '3장', topic: input.topic,
      question: questionSaveEnabled() ? input.question : '',
      cards: input.cards.map(function (c) {
        return { id: c.id, name_ko: c.name_ko, orientation: c.orientation || 'upright' };
      }),
      summary: ar ? ar.summary : r.headline
    });
  }

  function submitFollowup(text) {
    if (state.deep.followupUsed || state.deep.followupLoading || (!state.deep.reading && !state.deep.aiReading)) return;
    var q = (text !== undefined ? text : ($('followup-input') ? $('followup-input').value : '')).trim();
    if (!q) {
      var st = $('followup-status');
      if (st) { st.textContent = '궁금한 것을 한 줄로 적어 주세요.'; st.className = 'status-line is-error'; }
      return;
    }
    var guard = E.detectSafety ? E.detectSafety(q) : null;
    if (guard && guard.active) {
      state.deep.followupUsed = true;
      state.deep.followupResult = { safety: guard };
      renderDeepResult();
      scrollToEl($('followup-result'));
      return;
    }
    state.deep.followupLoading = true;
    renderDeepResult();

    var mode = AI.resolve().mode;
    var finish = function (res) {
      state.deep.followupLoading = false;
      state.deep.followupUsed = true;
      state.deep.followupResult = {
        question: q,
        followup: res.followup,
        source: res.source,
        provider: res.provider || 'local',
        fallback: !!res.fallback,
        fallbackReason: res.fallbackReason || ''
      };
      renderDeepResult();
      scrollToEl($('followup-result'));
    };
    var p;
    if (AI.proxyEnabled() || !state.deep.reading) {
      // 무료 AI 풀이 뒤 꼬리질문은 기기 안 로컬 엔진으로 답합니다.
      var localFu = E.localFollowup(state.deep.input, state.deep.reading, q);
      localFu.provider = 'local';
      p = Promise.resolve(localFu);
      mode = 'local';
    } else {
      p = AI.requestFollowup(state.deep.input, state.deep.reading, q);
    }
    if (mode === 'local') {
      setTimeout(function () { p.then(finish); }, 250);
    } else {
      p.then(finish);
    }
  }

  /* ── 모드 전환 ── */
  function setMode(mode) {
    state.mode = mode;
    var free = mode === 'free';
    $('tab-free').classList.toggle('is-active', free);
    $('tab-deep').classList.toggle('is-active', !free);
    $('tab-free').setAttribute('aria-selected', String(free));
    $('tab-deep').setAttribute('aria-selected', String(!free));
    $('flow-free').hidden = !free;
    $('flow-deep').hidden = free;
    if (!free) {
      if (!$('q-deep').value.trim() && $('q-free').value.trim()) {
        $('q-deep').value = $('q-free').value;
      }
      syncQuickChips($('q-deep'));
      renderDeepAccess();
    }
  }

  /* ── 이용권 코드 ── */
  function renderPassStatus() {
    var active = passActive();
    var text, cls;
    if (active) {
      text = '심층 패스 이용 중이에요 · ' + formatDate(state.pass.expiresAt) + '까지 (D-' + daysLeft() + ')';
      cls = 'is-ok';
    } else {
      text = '';
      cls = '';
    }
    ['gate-status', 'deep-pass-note'].forEach(function (id) {
      var node = $(id);
      if (node) { node.textContent = text; node.className = 'status-line' + (cls ? ' ' + cls : ''); }
    });
  }

  function redeemCode(inputEl, statusId) {
    var raw = (inputEl.value || '').trim();
    if (!raw) { setStatus(statusId, '이용권 코드를 입력해 주세요.', 'error'); return; }
    var code = raw.toUpperCase().replace(/\s+/g, '');
    var codes = CFG.PASS_CODES || {};
    var entry = codes[code];
    if (!entry) {
      setStatus(statusId, '코드를 확인하지 못했어요. 코드를 다시 확인해 주세요.', 'error');
      return;
    }
    var days = entry.days || CFG.PASS_DAYS || 30;
    savePass({ code: code, unlockedAt: Date.now(), expiresAt: Date.now() + days * DAY_MS, label: entry.label || '' });
    inputEl.value = '';
    renderDeepAccess();
    renderPassStatus();
    setStatus(statusId, '코드가 적용됐어요. ' + days + '일 동안 심층 풀이가 열려요.', 'ok');
    if (state.mode === 'deep') {
      renderDeepAccess();
      setStatus('deep-status', '30일 심층 패스가 열렸어요. 질문을 적고 카드 세 장을 골라보세요.', 'ok');
      scrollToEl($('deep-body'));
    }
  }

  /* ── AI 맞춤 풀이 동의(페이지 새로고침 시 기본 해제) ── */
  function syncConsentUI() {
    document.querySelectorAll('[data-ai-consent]').forEach(function (n) { n.checked = AI.getConsent(); });
    document.querySelectorAll('.ai-consent-card').forEach(function (card) { card.classList.toggle('is-checked', AI.getConsent()); });
  }

  function initConsent() {
    document.querySelectorAll('[data-ai-consent]').forEach(function (n) {
      n.checked = false;
      n.addEventListener('change', function () {
        AI.setConsent(n.checked);
        syncConsentUI();
      });
    });
    syncConsentUI();
  }

  /* ── 오늘의 카드 (하루 1장 고정) ── */
  function dailyCardIdFor(key) {
    // 날짜 문자열을 시드로 22장 중 한 장을 고정 선택 (FNV-1a)
    var h = 2166136261;
    for (var i = 0; i < key.length; i++) {
      h ^= key.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    var ids = CARDS.map(function (c) { return c.id; });
    return ids.length ? ids[h % ids.length] : null;
  }

  function loadDaily() {
    try {
      var raw = localStorage.getItem(DAILY_KEY);
      if (!raw) return null;
      var d = JSON.parse(raw);
      if (d && d.date && d.cardId && E.getCard(d.cardId)) return d;
    } catch (e) {}
    return null;
  }

  function drawDaily() {
    var today = dateKey();
    var saved = loadDaily();
    var isNew = !(saved && saved.date === today);
    var entry = isNew ? { date: today, cardId: dailyCardIdFor(today) } : saved;
    if (isNew) {
      try { localStorage.setItem(DAILY_KEY, JSON.stringify(entry)); } catch (e) {}
    }
    state.daily = entry;
    renderDaily();
    if (isNew) {
      var card = E.getCard(entry.cardId);
      if (card) {
        addJournal({
          type: 'daily', typeLabel: '오늘의 카드', topic: '오늘',
          question: '',
          cards: [{ id: card.id, name_ko: card.name_ko, orientation: 'upright' }],
          summary: card.free.act
        });
      }
    }
    scrollToEl($('daily-result'));
  }

  function renderDaily() {
    var wrap = $('daily-result');
    if (!wrap) return;
    if (!state.daily) { wrap.hidden = true; wrap.innerHTML = ''; return; }
    var card = E.getCard(state.daily.cardId);
    if (!card) { wrap.hidden = true; return; }
    var res = E.localFree(card, '', '오늘');
    wrap.innerHTML = '';
    var grid = el('div', 'reveal-grid');
    grid.appendChild(cardArtEl(card, 'big'));
    var info = el('div', 'reveal-info');
    info.appendChild(el('p', 'reveal-eyebrow', '오늘의 카드 · ' + state.daily.date));
    var name = el('h2', 'reveal-name', card.name_ko);
    name.appendChild(el('small', '', card.name_en));
    info.appendChild(name);
    info.appendChild(el('p', 'reveal-symbols', card.symbols.join(' · ')));
    grid.appendChild(info);
    wrap.appendChild(grid);
    wrap.appendChild(el('p', 'daily-note', res.view));
    wrap.appendChild(el('p', 'daily-note', '오늘 해볼 일 · ' + res.act));
    state.share.daily = {
      scope: 'daily', badge: '오늘의 카드', date: formatDotDate(Date.now()),
      title: card.name_ko, subtitle: card.name_en,
      cards: [{ id: card.id, name_ko: card.name_ko, name_en: card.name_en, image: card.image }],
      lines: [firstSentence(res.view, 72), '오늘 해볼 일 · ' + res.act],
      linkCards: [card.id]
    };
    wrap.appendChild(shareBox('daily'));
    wrap.hidden = false;
    $('daily-draw').textContent = '오늘의 카드 다시 보기';
  }

  /* ── 내 타로 기록장 (localStorage) ── */
  function loadJournal() {
    try {
      var raw = localStorage.getItem(JOURNAL_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) arr = [];
      return arr.filter(function (e) { return e && e.id && Array.isArray(e.cards); }).slice(0, JOURNAL_MAX);
    } catch (e) { return []; }
  }
  function saveJournal() {
    try { localStorage.setItem(JOURNAL_KEY, JSON.stringify(state.journal.slice(0, JOURNAL_MAX))); } catch (e) {}
  }
  function addJournal(data) {
    var now = Date.now();
    var entry = {
      id: 'j' + now + '-' + Math.floor(Math.random() * 1000),
      createdAt: now,
      day: dateKey(new Date(now)),
      type: data.type,
      typeLabel: data.typeLabel,
      topic: data.topic || '',
      question: (data.question || '').slice(0, 500),
      cards: data.cards || [],
      summary: (data.summary || '').slice(0, 220),
      memo: ''
    };
    state.journal.unshift(entry);
    state.journal = state.journal.slice(0, JOURNAL_MAX);
    saveJournal();
    renderJournal();
    return entry;
  }
  function findJournal(id) {
    for (var i = 0; i < state.journal.length; i++) if (state.journal[i].id === id) return state.journal[i];
    return null;
  }
  function updateJournalMemo(id, text) {
    var entry = findJournal(id);
    if (!entry) return;
    entry.memo = String(text || '').slice(0, 120);
    saveJournal();
    var inputs = document.querySelectorAll('[data-journal-memo]');
    for (var i = 0; i < inputs.length; i++) {
      if (inputs[i].getAttribute('data-journal-memo') === id && inputs[i].value !== entry.memo) inputs[i].value = entry.memo;
    }
  }
  function deleteJournal(id) {
    state.journal = state.journal.filter(function (e) { return e.id !== id; });
    saveJournal();
    renderJournal();
    showToast('기록을 삭제했어요.');
  }
  function clearJournal() {
    state.journal = [];
    saveJournal();
    renderJournal();
    showToast('기록장을 비웠어요.');
  }

  var clearTimer = null;
  function resetClearConfirm() {
    var btn = $('journal-clear');
    if (!btn) return;
    btn.classList.remove('is-confirm');
    btn.textContent = '전체 지우기';
    btn.removeAttribute('data-confirm');
    if (clearTimer) { clearTimeout(clearTimer); clearTimer = null; }
  }

  function journalEntryEl(entry, isLatest) {
    var art = el('article', 'journal-entry' + (isLatest ? ' is-latest' : ''));
    art.setAttribute('data-journal-id', entry.id);
    var head = el('header', 'je-head');
    var label = entry.typeLabel || (entry.type === 'deep' ? '3장' : entry.type === 'daily' ? '오늘의 카드' : '1장');
    head.appendChild(el('span', 'je-badge je-badge-' + entry.type, label));
    head.appendChild(el('span', 'je-date', formatStamp(entry.createdAt) + (entry.topic ? ' · ' + entry.topic : '')));
    var del = el('button', 'je-del', '삭제');
    del.type = 'button';
    del.setAttribute('data-journal-delete', entry.id);
    del.setAttribute('aria-label', '이 기록 삭제');
    head.appendChild(del);
    art.appendChild(head);

    if (isLatest && entry.cards && entry.cards.length) {
      var arts = el('div', 'je-arts');
      entry.cards.slice(0, 3).forEach(function (c) {
        var card = E.getCard(c.id);
        if (card) {
          var a = cardArtEl(card, 'thumb');
          a.style.width = '64px';
          arts.appendChild(a);
        }
      });
      art.appendChild(arts);
    }

    if (entry.question) {
      var q = entry.question.length > 120 ? entry.question.slice(0, 119) + '…' : entry.question;
      art.appendChild(el('p', 'je-q', '“' + q + '”'));
    }
    var names = (entry.cards || []).map(function (c) {
      return (c.name_ko || c.id) + (c.orientation === 'reversed' ? '(역방향)' : '(정방향)');
    }).join(' · ');
    if (names) art.appendChild(el('p', 'je-cards', names));
    if (entry.summary) art.appendChild(el('p', 'je-summary', entry.summary));

    var row = el('div', 'je-memo-row');
    var inputId = 'memo-' + (isLatest ? 'latest-' : '') + entry.id;
    var lbl = el('label', 'sr-only', '한 줄 메모');
    lbl.setAttribute('for', inputId);
    row.appendChild(lbl);
    var inp = document.createElement('input');
    inp.type = 'text';
    inp.id = inputId;
    inp.className = 'je-memo';
    inp.maxLength = 120;
    inp.placeholder = '한 줄 메모 (예: 오늘 해볼 일)';
    inp.value = entry.memo || '';
    inp.setAttribute('data-journal-memo', entry.id);
    row.appendChild(inp);
    art.appendChild(row);

    if (isLatest && entry.question) {
      var reuse = el('button', 'je-reuse', '이 고민 다시 쓰기');
      reuse.type = 'button';
      reuse.setAttribute('data-journal-reuse', entry.id);
      art.appendChild(reuse);
    }
    return art;
  }

  function renderJournal() {
    var list = state.journal;
    var count = $('journal-count');
    if (!count) return;
    count.textContent = list.length + '개';
    var empty = $('journal-empty');
    if (empty) empty.hidden = list.length > 0;

    var latestBox = $('journal-latest');
    latestBox.innerHTML = '';
    if (list.length) {
      latestBox.appendChild(el('p', 'journal-latest-label', '최근 기록'));
      latestBox.appendChild(journalEntryEl(list[0], true));
      latestBox.hidden = false;
    } else {
      latestBox.hidden = true;
    }

    var summary = $('journal-all-summary');
    if (summary) summary.textContent = '전체 기록 보기 (' + list.length + ')';
    var filtered = list.filter(function (e) { return state.journalFilter === 'all' || e.type === state.journalFilter; });
    var box = $('journal-list');
    box.innerHTML = '';
    filtered.forEach(function (entry) { box.appendChild(journalEntryEl(entry, false)); });
    var le = $('journal-list-empty');
    if (le) le.hidden = filtered.length > 0;
    var clearBtn = $('journal-clear');
    if (clearBtn) {
      clearBtn.hidden = list.length === 0;
      if (!list.length) resetClearConfirm();
    }
  }

  /* ── 공유 (PNG 저장 · 링크 복사) ── */
  function firstSentence(text, max) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    var m = t.match(/^.*?[.!?。]\s?/);
    if (m && m[0].length >= 12) t = m[0].trim();
    if (max && t.length > max) t = t.slice(0, max - 1) + '…';
    return t;
  }

  function shareBox(scope) {
    var box = el('div', 'share-box');
    box.setAttribute('data-share-box', scope);
    var row = el('div', 'share-row');
    var png = el('button', 'btn outline small', '결과 이미지 저장 (PNG)');
    png.type = 'button';
    png.setAttribute('data-share-png', scope);
    var link = el('button', 'btn ghost small', '링크 복사');
    link.type = 'button';
    link.setAttribute('data-share-link', scope);
    row.appendChild(png);
    row.appendChild(link);
    box.appendChild(row);
    var status = el('p', 'share-status', '');
    status.setAttribute('data-share-status', scope);
    status.setAttribute('aria-live', 'polite');
    box.appendChild(status);
    return box;
  }

  function shareUrlFor(payload) {
    var ids = (payload && payload.linkCards ? payload.linkCards : []).join(',');
    return SITE_URL + '?cards=' + encodeURIComponent(ids);
  }

  var toastTimer = null;
  function showToast(msg) {
    var t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2400);
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand && document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  function copyText(text) {
    return new Promise(function (resolve) {
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(text).then(function () { resolve(true); }, function () { resolve(fallbackCopy(text)); });
          return;
        }
      } catch (e) {}
      resolve(fallbackCopy(text));
    });
  }

  function shareLink(scope) {
    var payload = state.share[scope];
    if (!payload) return;
    var url = shareUrlFor(payload);
    copyText(url).then(function (ok) {
      var st = document.querySelector('[data-share-status="' + scope + '"]');
      if (st) st.textContent = ok ? '링크를 복사했어요.' : '링크를 복사하지 못했어요. 주소창의 주소를 복사해 주세요.';
      showToast(ok ? '링크를 복사했어요.' : '링크 복사에 실패했어요.');
    });
  }

  function loadImage(src) {
    return new Promise(function (resolve) {
      try {
        var img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () { resolve(null); };
        img.src = src;
      } catch (e) { resolve(null); }
    });
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function wrapLines(ctx, text, maxWidth, maxLines) {
    var words = String(text || '').split(/\s+/).filter(Boolean);
    var lines = [];
    var cur = '';
    function pushChars(word) {
      var s = '';
      for (var i = 0; i < word.length; i++) {
        var test = s + word.charAt(i);
        if (ctx.measureText(test).width <= maxWidth || !s) { s = test; }
        else { lines.push(s); s = word.charAt(i); }
      }
      return s;
    }
    for (var i = 0; i < words.length; i++) {
      var test = cur ? cur + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width <= maxWidth) { cur = test; continue; }
      if (cur) lines.push(cur);
      if (ctx.measureText(words[i]).width > maxWidth) cur = pushChars(words[i]);
      else cur = words[i];
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
      lines[maxLines - 1] = last + '…';
    }
    return lines;
  }

  /* 결과 카드 PNG: 1080 × 1350 — 미드나잇 벨벳 & 앤티크 골드 */
  function buildShareCanvas(payload, images) {
    var W = 1080, H = 1350;
    var cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    var ctx = cv.getContext('2d');
    var serif = '"Noto Serif KR", "Gowun Batang", Georgia, "Times New Roman", serif';
    var sans = '"Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
    var GOLD_BRIGHT = '#f0d99f';
    var IVORY = '#f3eee3';
    var SOFT = '#bfb8cb';
    var FAINT = '#a6a0ba';
    var BODY = '#e2dcec';

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 배경 (미드나잇 벨벳 그라데이션)
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0b0a14');
    bg.addColorStop(0.46, '#141126');
    bg.addColorStop(1, '#1e1635');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 보라·인디고 라디얼 글로우
    var glow = ctx.createRadialGradient(W / 2, 120, 0, W / 2, 120, 760);
    glow.addColorStop(0, 'rgba(126, 92, 214, 0.34)');
    glow.addColorStop(0.55, 'rgba(90, 66, 170, 0.13)');
    glow.addColorStop(1, 'rgba(20, 17, 38, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // 앤티크 골드 글로우 (오른쪽 아래)
    var glowGold = ctx.createRadialGradient(W - 60, H - 80, 0, W - 60, H - 80, 420);
    glowGold.addColorStop(0, 'rgba(216, 181, 108, 0.14)');
    glowGold.addColorStop(1, 'rgba(216, 181, 108, 0)');
    ctx.fillStyle = glowGold;
    ctx.fillRect(0, 0, W, H);

    // 미세한 별빛 점 (고정 시드 → 매번 같은 별자리)
    var seed = 20261224;
    function rand() {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    }
    for (var s = 0; s < 110; s++) {
      var sx = 62 + rand() * (W - 124);
      var sy = 62 + rand() * (H - 124);
      var sr = 0.8 + rand() * 1.6;
      var sa = 0.16 + rand() * 0.5;
      ctx.beginPath();
      ctx.fillStyle = (s % 5 === 0)
        ? 'rgba(240, 217, 159, ' + sa.toFixed(2) + ')'
        : 'rgba(243, 238, 227, ' + sa.toFixed(2) + ')';
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // 앤티크 골드 이중 프레임
    ctx.strokeStyle = 'rgba(216, 181, 108, 0.8)';
    ctx.lineWidth = 3;
    roundRectPath(ctx, 26, 26, W - 52, H - 52, 34);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(216, 181, 108, 0.3)';
    ctx.lineWidth = 1.5;
    roundRectPath(ctx, 40, 40, W - 80, H - 80, 24);
    ctx.stroke();

    // 프레임 위·아래 중앙 다이아몬드 장식
    function diamond(cx, cy, r, fill, stroke) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
    }
    diamond(W / 2, 26, 12, '#141126', GOLD_BRIGHT);
    diamond(W / 2, H - 26, 12, '#1e1635', GOLD_BRIGHT);

    // 작은 별 장식 (✦)
    var sparkles = [[122, 172, 13], [958, 196, 12]];
    ctx.fillStyle = GOLD_BRIGHT;
    for (var k = 0; k < sparkles.length; k++) {
      ctx.font = '400 ' + sparkles[k][2] + 'px ' + serif;
      ctx.fillText('✦', sparkles[k][0], sparkles[k][1]);
    }

    // 상단 브랜드 + 좌우 헤어라인
    ctx.fillStyle = GOLD_BRIGHT;
    ctx.font = '600 27px ' + serif;
    var brandText = '타로노트 · 카드 한 장, 생각 한 줄';
    ctx.fillText(brandText, W / 2, 100);
    var brandHalf = ctx.measureText(brandText).width / 2 + 28;
    ctx.strokeStyle = 'rgba(216, 181, 108, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(108, 100); ctx.lineTo(W / 2 - brandHalf, 100); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W / 2 + brandHalf, 100); ctx.lineTo(W - 108, 100); ctx.stroke();

    // 배지 (골드 필)
    var badge = String(payload.badge || '');
    ctx.font = '700 25px ' + sans;
    var bw = ctx.measureText(badge).width + 60;
    ctx.fillStyle = 'rgba(216, 181, 108, 0.16)';
    roundRectPath(ctx, W / 2 - bw / 2, 130, bw, 52, 26);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240, 217, 159, 0.78)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, W / 2 - bw / 2, 130, bw, 52, 26);
    ctx.stroke();
    ctx.fillStyle = GOLD_BRIGHT;
    ctx.fillText(badge, W / 2, 157);

    // 날짜
    ctx.fillStyle = FAINT;
    ctx.font = '400 23px ' + sans;
    ctx.fillText(String(payload.date || ''), W / 2, 210);

    // 카드 그리기
    var cards = payload.cards || [];
    var n = Math.min(cards.length, 3);
    var cw = n <= 1 ? 320 : 262;
    var ch = Math.round(cw * 602 / 350);
    var gap = n <= 1 ? 0 : 36;
    var totalW = n * cw + (n - 1) * gap;
    var startX = Math.round((W - totalW) / 2);
    var cardY = n <= 1 ? 236 : 248;

    for (var i = 0; i < n; i++) {
      var c = cards[i];
      var x = startX + i * (cw + gap);
      var y = cardY;
      // 카드 뒤 앤티크 골드 프레임
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
      ctx.shadowBlur = 30;
      ctx.shadowOffsetY = 14;
      ctx.fillStyle = '#120f24';
      roundRectPath(ctx, x - 9, y - 9, cw + 18, ch + 18, 16);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(216, 181, 108, 0.8)';
      ctx.lineWidth = 2.5;
      roundRectPath(ctx, x - 9, y - 9, cw + 18, ch + 18, 16);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(240, 217, 159, 0.32)';
      ctx.lineWidth = 1;
      roundRectPath(ctx, x - 4, y - 4, cw + 8, ch + 8, 13);
      ctx.stroke();
      ctx.save();
      roundRectPath(ctx, x, y, cw, ch, 10);
      ctx.clip();
      var img = images[i];
      if (img && img.naturalWidth) {
        // cover crop
        var ir = img.naturalWidth / img.naturalHeight;
        var br = cw / ch;
        var sw, sh, sx0, sy0;
        if (ir > br) { sh = img.naturalHeight; sw = sh * br; sx0 = (img.naturalWidth - sw) / 2; sy0 = 0; }
        else { sw = img.naturalWidth; sh = sw / br; sx0 = 0; sy0 = (img.naturalHeight - sh) / 2; }
        ctx.drawImage(img, sx0, sy0, sw, sh, x, y, cw, ch);
      } else {
        var g2 = ctx.createLinearGradient(x, y, x + cw, y + ch);
        g2.addColorStop(0, '#2b2352');
        g2.addColorStop(1, '#120e24');
        ctx.fillStyle = g2;
        ctx.fillRect(x, y, cw, ch);
        ctx.fillStyle = GOLD_BRIGHT;
        ctx.font = '400 ' + Math.round(cw * 0.3) + 'px ' + serif;
        ctx.fillText('✦', x + cw / 2, y + ch / 2 - 20);
        ctx.font = '700 ' + Math.round(cw * 0.13) + 'px ' + serif;
        ctx.fillText(String(c.name_ko || ''), x + cw / 2, y + ch / 2 + cw * 0.22);
      }
      ctx.restore();
      ctx.strokeStyle = 'rgba(240, 217, 159, 0.6)';
      ctx.lineWidth = 2;
      roundRectPath(ctx, x, y, cw, ch, 10);
      ctx.stroke();
    }

    var afterCards = cardY + ch + 8;
    var isMulti = n > 1;
    var y0 = afterCards + (isMulti ? 46 : 52);

    // 제목
    var title = String(payload.title || '');
    ctx.fillStyle = IVORY;
    var titleSize = isMulti ? 42 : 60;
    ctx.font = '700 ' + titleSize + 'px ' + serif;
    var tLines = wrapLines(ctx, title, W - 180, isMulti ? 2 : 1);
    var ty = y0;
    tLines.forEach(function (line) {
      ctx.fillText(line, W / 2, ty);
      ty += titleSize + 14;
    });

    // 부제 (카드 이름들 / 영문명)
    if (payload.subtitle) {
      ctx.fillStyle = SOFT;
      ctx.font = isMulti ? '500 25px ' + sans : '400 27px ' + serif;
      var subLines = wrapLines(ctx, payload.subtitle, W - 200, 1);
      ctx.fillText(subLines[0] || '', W / 2, ty + 4);
      ty += isMulti ? 40 : 44;
    }

    // 핵심 문구 2줄 (둘째 줄까지 들어가도록 여유 있게 배치)
    var lines = (payload.lines || []).slice(0, 2);
    var lineSize = isMulti ? 28 : 30;
    var lineH = isMulti ? 42 : 46;
    var ly = ty + (isMulti ? 34 : 40);
    ctx.fillStyle = BODY;
    ctx.font = '500 ' + lineSize + 'px ' + sans;
    for (var li = 0; li < lines.length; li++) {
      var lw = wrapLines(ctx, lines[li], W - 190, 2);
      for (var lj = 0; lj < lw.length; lj++) {
        if (ly > 1186) break;
        ctx.fillText(lw[lj], W / 2, ly);
        ly += lineH;
      }
      ly += 8;
    }

    // 하단 구분 장식
    ctx.strokeStyle = 'rgba(216, 181, 108, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(W / 2 - 190, 1218); ctx.lineTo(W / 2 - 34, 1218); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W / 2 + 34, 1218); ctx.lineTo(W / 2 + 190, 1218); ctx.stroke();
    ctx.fillStyle = GOLD_BRIGHT;
    ctx.font = '400 15px ' + serif;
    ctx.fillText('✦', W / 2, 1218);

    // 하단 주소
    ctx.fillStyle = GOLD_BRIGHT;
    ctx.font = '700 30px ' + serif;
    ctx.fillText('tarotnotekr.github.io', W / 2, 1256);
    ctx.fillStyle = FAINT;
    ctx.font = '400 19px ' + sans;
    ctx.fillText('카드는 결론이 아니라 질문이에요', W / 2, 1290);
    return cv;
  }

  function sharePng(scope) {
    var payload = state.share[scope];
    if (!payload) return;
    var statusEl = document.querySelector('[data-share-status="' + scope + '"]');
    var setSt = function (msg) { if (statusEl) statusEl.textContent = msg; };

    var cv0;
    var ctx0;
    try {
      cv0 = document.createElement('canvas');
      ctx0 = cv0.getContext ? cv0.getContext('2d') : null;
    } catch (e) { ctx0 = null; }
    if (!ctx0) { setSt('이 브라우저에서는 이미지 저장을 지원하지 않아요.'); return; }

    setSt('이미지를 만들고 있어요...');
    Promise.all(payload.cards.map(function (c) { return c.image ? loadImage(c.image) : Promise.resolve(null); }))
      .then(function (imgs) {
        var cv = buildShareCanvas(payload, imgs);
        var name = 'tarotnote-' + dateKey().replace(/-/g, '') + '-' + scope + '.png';
        var trigger = function (href, revoke) {
          var a = document.createElement('a');
          a.href = href;
          a.download = name;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          if (revoke) setTimeout(function () { try { URL.revokeObjectURL(href); } catch (e) {} }, 4000);
        };
        try {
          if (typeof cv.toBlob === 'function') {
            cv.toBlob(function (blob) {
              if (!blob) { setSt('이미지를 저장하지 못했어요.'); return; }
              try { trigger(URL.createObjectURL(blob), true); } catch (e) { trigger(cv.toDataURL('image/png'), false); }
              setSt('결과 이미지를 저장했어요. (PNG)');
              showToast('결과 이미지를 저장했어요.');
            }, 'image/png');
          } else {
            trigger(cv.toDataURL('image/png'), false);
            setSt('결과 이미지를 저장했어요. (PNG)');
            showToast('결과 이미지를 저장했어요.');
          }
        } catch (e) {
          setSt('이미지를 저장하지 못했어요.');
        }
      });
  }

  /* ── 공유받은 카드 배너 (?cards=...) ── */
  function initSharedBanner() {
    var raw = '';
    try {
      var qs = new URLSearchParams(window.location.search || '');
      raw = qs.get('cards') || '';
    } catch (e) { return; }
    if (!raw) return;
    var ids = raw.split(',').map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 3);
    var cards = ids.map(function (id) { return E.getCard(id); }).filter(Boolean);
    if (!cards.length) return;
    var box = $('shared-cards');
    if (!box) return;
    box.innerHTML = '';
    cards.forEach(function (c) {
      var item = el('div', 'shared-card');
      var a = cardArtEl(c, 'thumb');
      a.style.width = '48px';
      item.appendChild(a);
      var txt = el('div');
      txt.appendChild(el('b', '', c.name_ko));
      txt.appendChild(el('small', '', c.name_en));
      item.appendChild(txt);
      box.appendChild(item);
    });
    $('shared-banner').hidden = false;
  }

  /* ── 초기화 ── */
  function applyConfig() {
    var links = document.querySelectorAll('.gumroad-link');
    var url = CFG.GUMROAD_URL || 'https://acadora.gumroad.com';
    for (var i = 0; i < links.length; i++) links[i].setAttribute('href', url);
    var prices = document.querySelectorAll('.price');
    var price = CFG.PASS_PRICE || '$2.99';
    for (var j = 0; j < prices.length; j++) prices[j].textContent = price;
  }

  function bindEvents() {
    $('tab-free').addEventListener('click', function () { setMode('free'); });
    $('tab-deep').addEventListener('click', function () { setMode('deep'); });

    // 고민별 빠른 시작 칩: 입력칸이 비어 있을 때만 예시 문장을 채운다.
    // 이미 적은 글이 있으면 덮어쓰지 않고 안내 문구만 보여준다.
    var chips = document.querySelectorAll('.quick-chip');
    for (var i = 0; i < chips.length; i++) {
      chips[i].addEventListener('click', function () {
        var target = $(this.getAttribute('data-target'));
        if (!target) return;
        var text = this.getAttribute('data-text') || '';
        var current = target.value.trim();
        target.focus();
        if (current && current !== text) {
          showQuickHint(target, '이미 적으신 고민이 있어 그대로 두었어요. 바꾸려면 지운 뒤 눌러 주세요.');
          return;
        }
        target.value = text;
        showQuickHint(target, '');
        syncQuickChips(target);
        try { target.setSelectionRange(target.value.length, target.value.length); } catch (e) {}
      });
    }
    ['q-free', 'q-deep'].forEach(function (id) {
      var ta = $(id);
      if (ta) ta.addEventListener('input', function () { syncQuickChips(ta); showQuickHint(ta, ''); });
    });
    syncQuickChips($('q-free'));
    syncQuickChips($('q-deep'));

    // 고민 문장 함께 저장 체크박스: 무료·심층 설정을 하나로 맞춘다.
    var saveBoxes = document.querySelectorAll('.save-question-toggle');
    for (var s = 0; s < saveBoxes.length; s++) {
      saveBoxes[s].addEventListener('change', function () {
        var on = !!this.checked;
        for (var k = 0; k < saveBoxes.length; k++) saveBoxes[k].checked = on;
      });
    }

    $('free-reset').addEventListener('click', resetFree);

    $('deep-reset').addEventListener('click', function () {
      resetDeep();
      scrollToEl($('deep-slots'));
    });
    $('deep-run').addEventListener('click', runDeep);

    $('gate-redeem').addEventListener('click', function () { redeemCode($('gate-code'), 'gate-status'); });
    $('gate-code').addEventListener('keydown', function (e) { if (e.key === 'Enter') redeemCode($('gate-code'), 'gate-status'); });

    $('daily-draw').addEventListener('click', drawDaily);

    $('shared-dismiss').addEventListener('click', function () { $('shared-banner').hidden = true; });
    $('shared-go').addEventListener('click', function () {
      setMode('free');
      scrollToEl($('deck-free'));
    });

    // 결과 안의 버튼(모드 전환·꼬리질문 칩·보내기·다시 뽑기·공유·기록장)
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var sw = t.closest('[data-switch]');
      if (sw) {
        var swMode = sw.getAttribute('data-switch');
        setMode(swMode);
        if (swMode === 'deep') scrollToEl(document.querySelector('.mode-tabs') || $('flow-deep'));
        return;
      }
      var chip = t.closest('[data-followup]');
      if (chip) { submitFollowup(chip.getAttribute('data-followup')); return; }
      if (t.closest('#followup-submit')) { submitFollowup(); return; }
      if (t.closest('[data-action="deep-reset-again"]')) {
        resetDeep();
        scrollToEl($('deep-slots'));
        return;
      }
      var sPng = t.closest('[data-share-png]');
      if (sPng) { sharePng(sPng.getAttribute('data-share-png')); return; }
      var sLink = t.closest('[data-share-link]');
      if (sLink) { shareLink(sLink.getAttribute('data-share-link')); return; }

      var jTab = t.closest('.journal-tab');
      if (jTab) {
        state.journalFilter = jTab.getAttribute('data-filter') || 'all';
        var tabs = document.querySelectorAll('.journal-tab');
        for (var i = 0; i < tabs.length; i++) {
          var on = tabs[i] === jTab;
          tabs[i].classList.toggle('is-active', on);
          tabs[i].setAttribute('aria-selected', String(on));
        }
        renderJournal();
        return;
      }
      var jDel = t.closest('[data-journal-delete]');
      if (jDel) { deleteJournal(jDel.getAttribute('data-journal-delete')); return; }
      var jReuse = t.closest('[data-journal-reuse]');
      if (jReuse) {
        var entry = findJournal(jReuse.getAttribute('data-journal-reuse'));
        if (entry && entry.question) {
          setMode('free');
          $('q-free').value = entry.question;
          syncQuickChips($('q-free'));
          showQuickHint($('q-free'), '');
          if (E.TOPICS_FREE.indexOf(entry.topic) >= 0) { state.free.topic = entry.topic; renderTopics('free'); }
          scrollToEl($('q-free'));
          try { $('q-free').focus(); } catch (err) {}
          showToast('최근 고민을 불러왔어요.');
        }
        return;
      }
      if (t.closest('#journal-clear')) {
        var btn = $('journal-clear');
        if (btn.getAttribute('data-confirm') === '1') {
          clearJournal();
          resetClearConfirm();
        } else {
          btn.setAttribute('data-confirm', '1');
          btn.classList.add('is-confirm');
          btn.textContent = '한 번 더 누르면 전체 삭제';
          if (clearTimer) clearTimeout(clearTimer);
          clearTimer = setTimeout(resetClearConfirm, 4000);
        }
        return;
      }
      var sEdit = t.closest('[data-safety-edit]');
      if (sEdit) {
        var sScope = sEdit.getAttribute('data-safety-edit');
        if (sScope === 'deep') {
          resetDeep();
          scrollToEl($('q-deep'));
          try { $('q-deep').focus(); } catch (err2) {}
        } else {
          resetFree();
          scrollToEl($('q-free'));
          try { $('q-free').focus(); } catch (err3) {}
        }
        return;
      }
    });

    document.addEventListener('input', function (e) {
      var t = e.target;
      if (t && t.getAttribute && t.getAttribute('data-journal-memo')) {
        updateJournalMemo(t.getAttribute('data-journal-memo'), t.value);
      }
    });

    var fu = $('result-deep');
    fu.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target && e.target.id === 'followup-input') {
        submitFollowup();
      }
    });
  }

  function init() {
    state.pass = loadPass();
    applyConfig();

    state.journal = loadJournal();
    var savedDaily = loadDaily();
    if (savedDaily && savedDaily.date === dateKey()) state.daily = savedDaily;

    state.free.shuffled = shuffle(CARDS.map(function (c) { return c.id; }));
    state.deep.shuffled = shuffle(CARDS.map(function (c) { return c.id; }));

    renderTopics('free');
    renderTopics('deep');
    renderDeckFree();
    renderDeepSlots();
    renderDeepAccess();
    renderPassStatus();
    setMode('free');
    renderJournal();
    if (state.daily) renderDaily();
    initSharedBanner();
    initConsent();
    bindEvents();
    if (window.TarotMetrics) window.TarotMetrics.init();
    window.TarotNoteApp = {
      dateKey: dateKey,
      dailyCardIdFor: dailyCardIdFor,
      shareUrlFor: shareUrlFor,
      aiProxyEnabled: AI.proxyEnabled,
      JOURNAL_KEY: JOURNAL_KEY,
      DAILY_KEY: DAILY_KEY
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
