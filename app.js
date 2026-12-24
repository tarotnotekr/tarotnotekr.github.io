/* 타로노트 · 화면 동작 */
(function () {
  'use strict';

  var E = window.TarotEngine;
  var AI = window.TarotAI;
  var CFG = window.TAROTNOTE_CONFIG || {};
  var CARDS = window.TAROT_CARDS || [];
  var PASS_KEY = 'tarotnote_pass_v1';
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
    free: { topic: E.TOPICS_FREE[0], card: null, shuffled: [] },
    deep: {
      topic: E.TOPICS_DEEP[0], picks: [], shuffled: [],
      reading: null, input: null, sampleKey: null, source: null, provider: null,
      fallback: false, fallbackReason: '', loading: false,
      followupUsed: false, followupLoading: false, followupResult: null
    },
    pass: null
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
    if (state.free.card) return;
    state.free.card = E.getCard(cardId);
    renderDeckFree();
    renderFreeResult();
    $('free-reset').hidden = false;
    scrollToEl($('free-picked'));
  }

  function resetFree() {
    state.free.card = null;
    state.free.shuffled = shuffle(CARDS.map(function (c) { return c.id; }));
    $('free-reset').hidden = true;
    $('free-picked').hidden = true;
    $('free-picked').innerHTML = '';
    $('result-free').innerHTML = '';
    renderDeckFree();
  }

  function renderFreeResult() {
    var card = state.free.card;
    if (!card) return;
    var question = $('q-free').value.trim();
    var topic = state.free.topic;
    var res = E.localFree(card, question, topic);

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

    var out = $('result-free');
    out.innerHTML = '';
    var cardWrap = el('article', 'reading-card');

    var b1 = el('section', 'reading-block');
    var h1 = el('h3');
    h1.appendChild(el('span', 'num-badge', '1'));
    h1.appendChild(document.createTextNode('오늘의 관점'));
    b1.appendChild(h1);
    b1.appendChild(el('p', '', res.view));
    cardWrap.appendChild(b1);

    var b2 = el('section', 'reading-block action-block');
    var h2 = el('h3');
    h2.appendChild(el('span', 'num-badge', '2'));
    h2.appendChild(document.createTextNode('오늘 해볼 일'));
    b2.appendChild(h2);
    b2.appendChild(el('p', 'action-title', res.act));
    cardWrap.appendChild(b2);

    cardWrap.appendChild(el('p', 'fine', '이 풀이는 이 기기 안에서만 만들었어요. 질문과 카드는 서버로 보내지 않았어요.'));

    var deepBtn = el('button', 'btn outline', '카드 세 장으로 더 깊이 보기 →');
    deepBtn.type = 'button';
    deepBtn.setAttribute('data-switch', 'deep');
    deepBtn.style.marginTop = '12px';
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

  function renderDeepSlots() {
    var box = $('deep-slots');
    box.innerHTML = '';
    var ol = el('ol', 'slot-steps');
    E.SLOTS.forEach(function (slot, i) {
      var done = state.deep.picks.length > i;
      var current = state.deep.picks.length === i && !state.deep.reading;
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
    if (state.deep.reading) {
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
    var locked = state.deep.picks.length >= 3 || !!state.deep.reading || state.deep.loading;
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
    var ready = passActive() && state.deep.picks.length === 3 && !state.deep.reading && !state.deep.loading;
    btn.disabled = !ready;
  }

  function pickDeep(cardId) {
    if (state.deep.reading || state.deep.loading) return;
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
    state.deep.picks = [];
    state.deep.shuffled = shuffle(CARDS.map(function (c) { return c.id; }));
    state.deep.reading = null;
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
    if (!passActive()) { renderDeepAccess(); return; }
    if (state.deep.picks.length !== 3) return;

    var picked = state.deep.picks.map(function (id) { return E.getCard(id); });
    var input = E.buildInput(q, state.deep.topic, picked);
    state.deep.input = input;
    state.deep.loading = true;
    state.deep.reading = null;
    state.deep.followupUsed = false;
    state.deep.followupLoading = false;
    state.deep.followupResult = null;

    var mode = AI.resolve().mode;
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
      parts.push('AI 풀이 · ' + AI.providerLabel(provider));
    } else {
      parts.push('기기 내 풀이');
    }
    return parts.join(' · ');
  }

  function renderDeepResult() {
    var out = $('result-deep');
    var r = state.deep.reading;
    if (!r) { out.innerHTML = ''; return; }
    out.innerHTML = '';

    var card = el('article', 'reading-card');
    card.appendChild(el('p', 'kicker', '심층 · 카드 세 장'));
    card.appendChild(el('h2', 'reading-headline', r.headline));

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
    if (state.deep.fallback) {
      card.appendChild(el('p', 'fine', 'AI 연결이 되지 않아 기기 안 풀이로 보여드렸어요.'));
    }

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
      (r.suggested_followups || []).forEach(function (q) {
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
      ans.appendChild(el('p', 'fa-q', '“' + fr.question + '”'));
      ans.appendChild(el('h4', '', fr.followup.headline));
      ans.appendChild(el('p', '', fr.followup.answer));
      ans.appendChild(el('p', 'fa-echo', fr.followup.card_echo));
      ans.appendChild(el('p', 'fa-step', fr.followup.next_step));
      ans.appendChild(el('p', 'fa-closing', fr.followup.closing_question));
      if (fr.fallback) ans.appendChild(el('p', 'fine', 'AI 연결이 되지 않아 기기 안 풀이로 답했어요.'));
      card.appendChild(ans);
    }

    out.appendChild(card);
  }

  function submitFollowup(text) {
    if (state.deep.followupUsed || state.deep.followupLoading || !state.deep.reading) return;
    var q = (text !== undefined ? text : ($('followup-input') ? $('followup-input').value : '')).trim();
    if (!q) {
      var st = $('followup-status');
      if (st) { st.textContent = '궁금한 것을 한 줄로 적어 주세요.'; st.className = 'status-line is-error'; }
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
    var p = AI.requestFollowup(state.deep.input, state.deep.reading, q);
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
      text = '아직 심층 패스가 열려 있지 않아요. 이용권 코드가 있다면 위에 입력해 주세요.';
      cls = '';
    }
    ['pass-status', 'gate-status'].forEach(function (id) {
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

  /* ── AI 설정 ── */
  function syncAIForm() {
    var p = $('ai-provider').value;
    var showKey = p === 'openai' || p === 'anthropic';
    var showModel = showKey;
    var showEndpoint = p === 'proxy';
    toggleRow('ai-key', 'ai-key-label', showKey);
    toggleRow('ai-model', 'ai-model-label', showModel);
    toggleRow('ai-endpoint', 'ai-endpoint-label', showEndpoint);
    if (showModel) {
      $('ai-model').placeholder = AI.defaultModel(p);
    }
  }
  function toggleRow(inputId, labelId, show) {
    $(inputId).classList.toggle('is-hidden', !show);
    $(labelId).classList.toggle('is-hidden', !show);
  }

  function initAISettings() {
    var s = AI.getSettings();
    $('ai-provider').value = s.provider;
    $('ai-key').value = s.key;
    $('ai-model').value = s.model;
    $('ai-endpoint').value = s.endpoint;
    syncAIForm();

    $('ai-provider').addEventListener('change', syncAIForm);
    $('ai-save').addEventListener('click', function () {
      var provider = $('ai-provider').value;
      var s2 = {
        provider: provider,
        key: $('ai-key').value.trim(),
        model: $('ai-model').value.trim(),
        endpoint: $('ai-endpoint').value.trim()
      };
      if ((provider === 'openai' || provider === 'anthropic') && !s2.key) {
        setStatus('ai-status', 'API 키를 입력해 주세요.', 'error');
        return;
      }
      if (provider === 'proxy' && !s2.endpoint) {
        setStatus('ai-status', '프록시 주소를 입력해 주세요.', 'error');
        return;
      }
      AI.saveSettings(s2);
      updateNoticeDynamic();
      var r = AI.resolve();
      if (r.mode === 'local') {
        setStatus('ai-status', '기기 안 풀이로 설정됐어요.', 'ok');
      } else {
        setStatus('ai-status', AI.providerLabel(r.provider) + (r.fromConfig ? ' (config.js 프록시)' : '') + ' 연결로 설정됐어요.', 'ok');
      }
    });
    $('ai-clear').addEventListener('click', function () {
      AI.clearSettings();
      $('ai-provider').value = 'local';
      $('ai-key').value = '';
      $('ai-model').value = '';
      $('ai-endpoint').value = '';
      syncAIForm();
      updateNoticeDynamic();
      setStatus('ai-status', 'AI 설정을 지웠어요. 기기 안 풀이로 동작해요.', 'ok');
    });
  }

  function updateNoticeDynamic() {
    var r = AI.resolve();
    var nodes = document.querySelectorAll('[data-notice-dynamic]');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (r.mode === 'ai') {
        n.textContent = '지금은 ' + AI.providerLabel(r.provider) + ' 연결이 켜져 있어요. 버튼을 누르면 적은 고민과 카드 3장이 그곳으로 전송돼요.';
        n.classList.add('is-ai');
      } else {
        n.textContent = '지금은 기기 안 풀이로 만들어요. 버튼을 눌러도 질문과 카드가 밖으로 전송되지 않아요. AI 연결을 켜면 그때만 선택한 AI 서비스로 전송돼요.';
        n.classList.remove('is-ai');
      }
    }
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

    // 고민별 빠른 시작 칩: 질문을 채우고 선택 상태를 표시한 뒤 입력창으로 포커스를 옮긴다.
    var chips = document.querySelectorAll('.quick-chip');
    for (var i = 0; i < chips.length; i++) {
      chips[i].addEventListener('click', function () {
        var target = $(this.getAttribute('data-target'));
        if (!target) return;
        target.value = this.getAttribute('data-text') || '';
        syncQuickChips(target);
        target.focus();
        try { target.setSelectionRange(target.value.length, target.value.length); } catch (e) {}
      });
    }
    ['q-free', 'q-deep'].forEach(function (id) {
      var ta = $(id);
      if (ta) ta.addEventListener('input', function () { syncQuickChips(ta); });
    });
    syncQuickChips($('q-free'));
    syncQuickChips($('q-deep'));

    $('free-reset').addEventListener('click', resetFree);

    $('deep-reset').addEventListener('click', function () {
      resetDeep();
      scrollToEl($('deep-slots'));
    });
    $('deep-run').addEventListener('click', runDeep);

    $('gate-redeem').addEventListener('click', function () { redeemCode($('gate-code'), 'gate-status'); });
    $('pass-redeem').addEventListener('click', function () { redeemCode($('pass-code'), 'pass-status'); });
    $('gate-code').addEventListener('keydown', function (e) { if (e.key === 'Enter') redeemCode($('gate-code'), 'gate-status'); });
    $('pass-code').addEventListener('keydown', function (e) { if (e.key === 'Enter') redeemCode($('pass-code'), 'pass-status'); });

    // 결과 안의 버튼(모드 전환·꼬리질문 칩·보내기·다시 뽑기)
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var sw = t.closest('[data-switch]');
      if (sw) { setMode(sw.getAttribute('data-switch')); return; }
      var chip = t.closest('[data-followup]');
      if (chip) { submitFollowup(chip.getAttribute('data-followup')); return; }
      if (t.closest('#followup-submit')) { submitFollowup(); return; }
      if (t.closest('[data-action="deep-reset-again"]')) {
        resetDeep();
        scrollToEl($('deep-slots'));
        return;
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

    state.free.shuffled = shuffle(CARDS.map(function (c) { return c.id; }));
    state.deep.shuffled = shuffle(CARDS.map(function (c) { return c.id; }));

    renderTopics('free');
    renderTopics('deep');
    renderDeckFree();
    renderDeepSlots();
    renderDeepAccess();
    renderPassStatus();
    updateNoticeDynamic();
    initAISettings();
    bindEvents();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
