/* 타로노트 · AI 연결 (선택)
   우선순위: config.js의 API_ENDPOINT(프록시) > 사용자가 설정에서 입력한 API 키(OpenAI/Anthropic/프록시) > 기기 안 로컬 엔진
   API가 실패하거나 검증을 통과하지 못하면 조용히 로컬 엔진으로 대체합니다. */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'tarotnote_ai_v1';
  var TIMEOUT_MS = 20000;
  var PROXY_TIMEOUT_MS = 28000;

  function config() { return global.TAROTNOTE_CONFIG || {}; }
  function engine() { return global.TarotEngine; }

  function normalizeSettings(raw) {
    raw = raw || {};
    var provider = ['local', 'openai', 'anthropic', 'proxy'].indexOf(raw.provider) >= 0 ? raw.provider : 'local';
    return {
      provider: provider,
      key: typeof raw.key === 'string' ? raw.key : '',
      model: typeof raw.model === 'string' ? raw.model : '',
      endpoint: typeof raw.endpoint === 'string' ? raw.endpoint : ''
    };
  }

  function getSettings() {
    try {
      var raw = global.localStorage.getItem(STORAGE_KEY);
      if (raw) return normalizeSettings(JSON.parse(raw));
    } catch (e) {}
    return normalizeSettings(null);
  }

  function saveSettings(s) {
    var clean = normalizeSettings(s);
    try { global.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean)); } catch (e) {}
    return clean;
  }

  function clearSettings() {
    try { global.localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  }

  function defaultModel(provider) {
    if (provider === 'openai') return 'gpt-4o-mini';
    if (provider === 'anthropic') return 'claude-3-5-sonnet-latest';
    return '';
  }

  function resolve() {
    var cfg = config();
    var s = getSettings();
    if (cfg.API_ENDPOINT) {
      return { mode: 'ai', provider: 'proxy', endpoint: cfg.API_ENDPOINT, fromConfig: true };
    }
    if (s.provider === 'openai' && s.key) {
      return { mode: 'ai', provider: 'openai', key: s.key, model: s.model || defaultModel('openai') };
    }
    if (s.provider === 'anthropic' && s.key) {
      return { mode: 'ai', provider: 'anthropic', key: s.key, model: s.model || defaultModel('anthropic') };
    }
    if (s.provider === 'proxy' && s.endpoint) {
      return { mode: 'ai', provider: 'proxy', endpoint: s.endpoint };
    }
    return { mode: 'local' };
  }

  function providerLabel(provider) {
    if (provider === 'openai') return 'OpenAI';
    if (provider === 'anthropic') return 'Anthropic Claude';
    if (provider === 'proxy') return '프록시 서버';
    if (provider === 'worker') return 'Gemini (무료 체험)';
    return '기기 내 풀이';
  }

  /* ── 무료 Gemini Worker 연결 (config.js의 AI_PROXY_URL) ──
     비어 있으면 아무 것도 바뀌지 않고 기존 로컬 엔진·개인 AI 설정이 그대로 동작합니다. */
  function proxyEndpoint() {
    var raw = config().AI_PROXY_URL;
    if (typeof raw !== 'string') return '';
    var base = raw.trim();
    if (!base) return '';
    if (/\/reading\/?$/i.test(base)) return base.replace(/\/+$/, '');
    return base.replace(/\/+$/, '') + '/reading';
  }

  function proxyEnabled() { return !!proxyEndpoint(); }

  function fetchRawWithTimeout(url, options, ms) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, ms || PROXY_TIMEOUT_MS);
    var opts = Object.assign({}, options, { signal: controller.signal });
    return fetch(url, opts).then(function (res) {
      return res.text().then(function (body) {
        clearTimeout(timer);
        return { ok: !!res.ok, status: res.status, text: body };
      });
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  function trimText(v, max) { return typeof v === 'string' ? v.trim().slice(0, max || 1200) : ''; }

  function sanitizeFreeReading(obj) {
    if (!obj || typeof obj !== 'object') return null;
    var summary = trimText(obj.summary, 200);
    var insight = trimText(obj.insight, 2000);
    var action = trimText(obj.action, 500);
    var disclaimer = trimText(obj.disclaimer, 240) || '이 풀이는 참고용이며, 최종 선택은 본인 몫이에요.';
    if (summary.length < 2 || insight.length < 20 || action.length < 5) return null;
    return { summary: summary, insight: insight, action: action, disclaimer: disclaimer };
  }

  function sanitizeDeepReading(obj) {
    if (!obj || typeof obj !== 'object') return null;
    var summary = trimText(obj.summary, 200);
    var insight = trimText(obj.insight, 2000);
    var action = trimText(obj.action, 500);
    var disclaimer = trimText(obj.disclaimer, 240) || '이 풀이는 참고용이며, 최종 선택과 책임은 본인에게 있어요.';
    if (summary.length < 2 || insight.length < 20 || action.length < 5) return null;
    if (!Array.isArray(obj.deepSections) || obj.deepSections.length < 3) return null;
    var sections = [];
    var checklist = null;
    obj.deepSections.forEach(function (s) {
      if (!s || typeof s !== 'object') return;
      var title = trimText(s.title, 60);
      var body = trimText(s.body, 1500);
      var items = Array.isArray(s.items) ? s.items.map(function (x) { return trimText(x, 240); }).filter(Boolean) : [];
      if (items.length >= 2) {
        if (!checklist) checklist = { title: title || '현실 체크리스트', items: items.slice(0, 3) };
      } else if (body) {
        sections.push({ title: title, body: body });
      }
    });
    if (sections.length < 3 || !checklist || checklist.items.length < 3) return null;
    var titles = ['상황 진단', '숨은 변수와 주의점', '흐름과 선택 기준'];
    var out = sections.slice(0, 3).map(function (s, i) { return { title: s.title || titles[i], body: s.body }; });
    out.push({ title: checklist.title || '현실 체크리스트', items: checklist.items.slice(0, 3) });
    return { summary: summary, insight: insight, action: action, deepSections: out, disclaimer: disclaimer };
  }

  function postReadingProxy(payload) {
    var url = proxyEndpoint();
    if (!url) return Promise.reject(new Error('AI_PROXY_URL이 비어 있어요.'));
    return fetchRawWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, PROXY_TIMEOUT_MS).then(function (res) {
      var obj = null;
      try { obj = JSON.parse(res.text); } catch (e) {}
      if (!res.ok || !obj || obj.fallback === true || obj.error) {
        var code = (obj && obj.error) || ('http_' + res.status);
        var err = new Error(code);
        err.code = code;
        err.fallback = true;
        throw err;
      }
      return obj;
    });
  }

  function proxyErrorResult(err) {
    return {
      reading: null, source: 'local', provider: 'local', fallback: true,
      fallbackReason: String((err && (err.code || err.message)) || err || 'upstream_error').slice(0, 120)
    };
  }

  function requestFree(card, question, topic) {
    var payload = {
      mode: 'free',
      topic: topic || '',
      question: String(question || '').trim().slice(0, 500),
      cards: [{
        id: card.id,
        nameKo: card.name_ko,
        nameEn: card.name_en,
        reversed: false,
        positionLabel: '오늘의 한 장'
      }]
    };
    return postReadingProxy(payload).then(function (obj) {
      var reading = sanitizeFreeReading(obj);
      if (!reading) {
        var err = new Error('invalid_response');
        err.code = 'invalid_response';
        throw err;
      }
      return { reading: reading, source: 'ai', provider: 'worker', fallback: false };
    }).catch(function (err) {
      return proxyErrorResult(err);
    });
  }

  function requestDeepViaProxy(input) {
    var E = engine();
    var payload = {
      mode: 'deep',
      topic: input.topic || '',
      question: String(input.question || '').trim().slice(0, 500),
      cards: input.cards.map(function (c, i) {
        var d = E.getCard(c.id);
        return {
          id: c.id,
          nameKo: d ? d.name_ko : (c.name_ko || ''),
          nameEn: d ? d.name_en : '',
          reversed: c.orientation === 'reversed',
          positionLabel: E.SLOT_LABELS[E.SLOTS[i]] || ''
        };
      })
    };
    return postReadingProxy(payload).then(function (obj) {
      var reading = sanitizeDeepReading(obj);
      if (!reading) {
        var err = new Error('invalid_response');
        err.code = 'invalid_response';
        throw err;
      }
      return { reading: reading, source: 'ai', provider: 'worker', fallback: false };
    }).catch(function (err) {
      return proxyErrorResult(err);
    });
  }

  function fetchWithTimeout(url, options, ms) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, ms || TIMEOUT_MS);
    var opts = Object.assign({}, options, { signal: controller.signal });
    return fetch(url, opts).then(function (res) {
      clearTimeout(timer);
      return res.text().then(function (body) {
        if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + body.slice(0, 200));
        return body;
      });
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  function extractJson(text) {
    if (typeof text !== 'string') throw new Error('빈 응답');
    var t = text.trim();
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    try { return JSON.parse(t); } catch (e) {}
    var start = t.indexOf('{');
    var end = t.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(t.slice(start, end + 1));
    }
    throw new Error('JSON을 찾지 못했어요');
  }

  function callOpenAI(r, systemPrompt, userContent, schemaName, schema) {
    var body = {
      model: r.model,
      temperature: 0.7,
      max_tokens: 1500,
      response_format: {
        type: 'json_schema',
        json_schema: { name: schemaName, strict: true, schema: schema }
      },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent }
      ]
    };
    return fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + r.key },
      body: JSON.stringify(body)
    }).then(function (raw) {
      var data = JSON.parse(raw);
      var content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (Array.isArray(content)) content = content.map(function (p) { return p.text || ''; }).join('');
      return content;
    });
  }

  function callAnthropic(r, systemPrompt, userContent) {
    var body = {
      model: r.model,
      max_tokens: 1500,
      temperature: 0.7,
      system: systemPrompt,
      messages: [
        { role: 'user', content: userContent },
        { role: 'assistant', content: '{' }
      ]
    };
    return fetchWithTimeout('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': r.key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify(body)
    }).then(function (raw) {
      var data = JSON.parse(raw);
      var blocks = (data && data.content) || [];
      var text = blocks.filter(function (b) { return b && b.type === 'text'; }).map(function (b) { return b.text; }).join('');
      return '{' + text;
    });
  }

  function callProxy(r, payload, kind) {
    var headers = { 'Content-Type': 'application/json' };
    if (kind) headers['X-Tarotnote-Mode'] = kind;
    return fetchWithTimeout(r.endpoint, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(payload)
    }).then(function (raw) { return raw; });
  }

  function deepUserContent(input, repairNote) {
    var s = '다음 입력으로 3장 심층 풀이를 작성해 주세요.\n\n' + JSON.stringify(input);
    if (repairNote) {
      s += '\n\n이전 응답은 스키마에 맞지 않았습니다. 설명 없이 스키마에 맞는 JSON 객체 하나만 다시 출력하세요.\n검증 오류: ' + repairNote;
    }
    return s;
  }

  function followupUserContent(payload, repairNote) {
    var s = '다음 입력으로 꼬리질문 답변을 작성해 주세요.\n\n' + JSON.stringify(payload);
    if (repairNote) {
      s += '\n\n이전 응답은 스키마에 맞지 않았습니다. 설명 없이 스키마에 맞는 JSON 객체 하나만 다시 출력하세요.\n검증 오류: ' + repairNote;
    }
    return s;
  }

  function requestDeepOnce(r, input, repairNote) {
    var E = engine();
    if (r.provider === 'openai') {
      return callOpenAI(r, E.DEEP_SYSTEM_PROMPT, deepUserContent(input, repairNote), 'tarotnote_deep_reading', E.DEEP_SCHEMA)
        .then(extractJson);
    }
    if (r.provider === 'anthropic') {
      return callAnthropic(r, E.DEEP_SYSTEM_PROMPT, deepUserContent(input, repairNote)).then(extractJson);
    }
    return callProxy(r, input, 'deep').then(function (raw) {
      var obj = extractJson(raw);
      if (obj && obj.reading && typeof obj.reading === 'object') obj = obj.reading;
      return obj;
    });
  }

  function requestFollowupOnce(r, payload, repairNote) {
    var E = engine();
    if (r.provider === 'openai') {
      return callOpenAI(r, E.FOLLOWUP_SYSTEM_PROMPT, followupUserContent(payload, repairNote), 'tarotnote_followup', E.FOLLOWUP_SCHEMA)
        .then(extractJson);
    }
    if (r.provider === 'anthropic') {
      return callAnthropic(r, E.FOLLOWUP_SYSTEM_PROMPT, followupUserContent(payload, repairNote)).then(extractJson);
    }
    return callProxy(r, payload, 'followup').then(function (raw) {
      var obj = extractJson(raw);
      if (obj && obj.followup && typeof obj.followup === 'object') obj = obj.followup;
      return obj;
    });
  }

  function attemptWithRepair(callOnce, validate) {
    var repairPrefix = '이전 응답은 스키마에 맞지 않았습니다. 설명 없이 스키마에 맞는 JSON 객체 하나만 다시 출력하세요. ';
    return callOnce(null).then(function (obj) {
      var issues = validate(obj);
      if (!issues.length) return obj;
      var firstIssues = issues.join('; ');
      return callOnce(repairPrefix + firstIssues).then(function (obj2) {
        var issues2 = validate(obj2);
        if (!issues2.length) return obj2;
        throw new Error('검증 실패: ' + issues2.slice(0, 2).join('; '));
      });
    }, function (err) {
      // 요청·파싱 오류도 스펙에 따라 1회만 다시 시도합니다.
      return callOnce(repairPrefix + String(err && err.message || err)).then(function (obj2) {
        var issues2 = validate(obj2);
        if (!issues2.length) return obj2;
        throw new Error('검증 실패: ' + issues2.slice(0, 2).join('; '));
      });
    });
  }

  function requestDeep(input) {
    var E = engine();
    var r = resolve();
    if (r.mode === 'local') {
      var local = E.localDeep(input);
      local.provider = 'local';
      return Promise.resolve(local);
    }
    return attemptWithRepair(function (repairNote) {
      return requestDeepOnce(r, input, repairNote);
    }, function (obj) {
      return E.checkReadingQuality(obj, input);
    }).then(function (obj) {
      return { reading: obj, source: 'ai', provider: r.provider, sampleKey: null };
    }).catch(function (err) {
      var fallback = E.localDeep(input);
      fallback.provider = 'local';
      fallback.fallback = true;
      fallback.fallbackReason = String(err && err.message || err).slice(0, 120);
      return fallback;
    });
  }

  function requestFollowup(input, firstReading, followupQuestion) {
    var E = engine();
    var r = resolve();
    if (r.mode === 'local') {
      var local = E.localFollowup(input, firstReading, followupQuestion);
      local.provider = 'local';
      return Promise.resolve(local);
    }
    var payload = {
      question: input.question,
      topic: input.topic,
      cards: input.cards,
      profile: input.profile,
      first_reading: firstReading,
      followup_question: followupQuestion
    };
    return attemptWithRepair(function (repairNote) {
      return requestFollowupOnce(r, payload, repairNote);
    }, function (obj) {
      return E.checkFollowupQuality(obj);
    }).then(function (obj) {
      return { followup: obj, source: 'ai', provider: r.provider };
    }).catch(function (err) {
      var fallback = E.localFollowup(input, firstReading, followupQuestion);
      fallback.provider = 'local';
      fallback.fallback = true;
      fallback.fallbackReason = String(err && err.message || err).slice(0, 120);
      return fallback;
    });
  }

  global.TarotAI = {
    getSettings: getSettings,
    saveSettings: saveSettings,
    clearSettings: clearSettings,
    resolve: resolve,
    providerLabel: providerLabel,
    defaultModel: defaultModel,
    extractJson: extractJson,
    proxyEndpoint: proxyEndpoint,
    proxyEnabled: proxyEnabled,
    sanitizeFreeReading: sanitizeFreeReading,
    sanitizeDeepReading: sanitizeDeepReading,
    requestFree: requestFree,
    requestDeepViaProxy: requestDeepViaProxy,
    requestDeep: requestDeep,
    requestFollowup: requestFollowup
  };
})(window);
