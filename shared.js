/* CorrectorIA — configuración compartida (background, content, popup, opciones) */
(function (root) {
  'use strict';

  const PROVIDERS = {
    ollama:     { name: 'Ollama (local)',            local: true,  url: 'http://localhost:11434', model: 'qwen2.5:7b',            needsKey: false },
    lmstudio:   { name: 'LM Studio (local)',         local: true,  url: 'http://localhost:1234/v1', model: '',                    needsKey: false },
    openai:     { name: 'OpenAI',                    local: false, url: 'https://api.openai.com/v1', model: 'gpt-4o-mini',        needsKey: true },
    anthropic:  { name: 'Anthropic Claude',          local: false, url: 'https://api.anthropic.com/v1', model: 'claude-haiku-5-5', needsKey: true },
    gemini:     { name: 'Google Gemini',             local: false, url: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash', needsKey: true },
    openrouter: { name: 'OpenRouter',                local: false, url: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini', needsKey: true },
    groq:       { name: 'Groq',                      local: false, url: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile', needsKey: true },
    custom:     { name: 'Personalizado (compatible OpenAI)', local: false, url: 'http://localhost:8000/v1', model: '', needsKey: false }
  };

  const CHECK_ENGINES = {
    'offline':   { name: 'Diccionario interno (gratis, sin internet)', local: true },
    'lt-public': { name: 'LanguageTool (gratis, en línea)', local: false },
    'lt-local':  { name: 'LanguageTool local (gratis, sin internet)', local: true },
    'ai':        { name: 'IA (el proveedor elegido)', local: null }
  };

  const MODES = {
    humanizar: 'Humanizar',
    estandar: 'Estándar',
    fluido: 'Fluido',
    formal: 'Formal',
    informal: 'Informal',
    simple: 'Simple',
    creativo: 'Creativo',
    acortar: 'Acortar',
    expandir: 'Expandir'
  };

  const DEFAULTS = {
    autoCorrect: false,
    checkEngine: 'offline',
    ltLocalUrl: 'http://localhost:8081',
    language: 'auto',
    aiProvider: 'ollama',
    providers: Object.fromEntries(Object.entries(PROVIDERS).map(([k, p]) => [k, { url: p.url, key: '', model: p.model }])),
    defaultMode: 'humanizar',
    level: 2,
    translateTo: 'inglés',
    disabledSites: [],
    dictionary: [],
    showSelectionMenu: true,
    stats: { date: '', corrections: 0, humanized: 0 }
  };

  function deepMerge(base, over) {
    if (!over || typeof over !== 'object' || Array.isArray(over)) return over === undefined ? base : over;
    const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    for (const k of Object.keys(over)) {
      const b = base ? base[k] : undefined;
      out[k] = (b && typeof b === 'object' && !Array.isArray(b)) ? deepMerge(b, over[k]) : over[k];
    }
    return out;
  }

  /** Copia limpia de unos ajustes: descarta claves desconocidas y tipos incorrectos. */
  function sanitizeSettings(raw) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
    const known = (table, v, fallback) => (typeof v === 'string' && Object.prototype.hasOwnProperty.call(table, v) ? v : fallback);
    const text = (v, fallback) => (typeof v === 'string' && v.trim() ? v : fallback);
    const providers = {};
    for (const id of Object.keys(PROVIDERS)) {
      const cfg = src.providers && typeof src.providers === 'object' && src.providers[id] && typeof src.providers[id] === 'object' ? src.providers[id] : {};
      const base = DEFAULTS.providers[id];
      providers[id] = {
        url: typeof cfg.url === 'string' ? cfg.url : base.url,
        key: typeof cfg.key === 'string' ? cfg.key : base.key,
        model: typeof cfg.model === 'string' ? cfg.model : base.model
      };
    }
    const st = src.stats && typeof src.stats === 'object' ? src.stats : {};
    return {
      autoCorrect: typeof src.autoCorrect === 'boolean' ? src.autoCorrect : DEFAULTS.autoCorrect,
      checkEngine: known(CHECK_ENGINES, src.checkEngine, DEFAULTS.checkEngine),
      ltLocalUrl: text(src.ltLocalUrl, DEFAULTS.ltLocalUrl),
      language: text(src.language, DEFAULTS.language),
      aiProvider: known(PROVIDERS, src.aiProvider, DEFAULTS.aiProvider),
      providers,
      defaultMode: known(MODES, src.defaultMode, DEFAULTS.defaultMode),
      level: [1, 2, 3].includes(src.level) ? src.level : DEFAULTS.level,
      translateTo: text(src.translateTo, DEFAULTS.translateTo),
      disabledSites: strings(src.disabledSites),
      dictionary: strings(src.dictionary),
      showSelectionMenu: typeof src.showSelectionMenu === 'boolean' ? src.showSelectionMenu : DEFAULTS.showSelectionMenu,
      stats: {
        date: typeof st.date === 'string' ? st.date : '',
        corrections: Number.isFinite(st.corrections) ? st.corrections : 0,
        humanized: Number.isFinite(st.humanized) ? st.humanized : 0
      }
    };
  }

  /** Lo que pueden ver los content scripts: todo menos las claves API. */
  function publicSettings(s) {
    const out = Object.assign({}, s, { providers: {} });
    for (const id of Object.keys(s.providers)) out.providers[id] = { url: s.providers[id].url, model: s.providers[id].model };
    return out;
  }

  function isSiteDisabled(host, list) {
    return (list || []).some((d) => host === d || host.endsWith('.' + d));
  }

  async function getSettings() {
    const data = await chrome.storage.local.get('settings');
    return sanitizeSettings(data.settings);
  }

  // Leer, cambiar y guardar es un solo paso, también entre páginas de la extensión y el service worker
  let localQueue = Promise.resolve();
  function withSettingsLock(fn) {
    if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request('correctoria-settings', fn);
    const run = localQueue.then(fn, fn);
    localQueue = run.catch(() => {});
    return run;
  }

  function updateSettings(change) {
    return withSettingsLock(async () => {
      const next = change(await getSettings());
      await chrome.storage.local.set({ settings: next });
      return next;
    });
  }

  function saveSettings(patch) {
    return updateSettings((cur) => deepMerge(cur, patch));
  }

  function today() {
    const d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  function bumpStat(field, n) {
    return updateSettings((s) => {
      const st = s.stats && s.stats.date === today() ? Object.assign({}, s.stats) : { date: today(), corrections: 0, humanized: 0 };
      st[field] = (st[field] || 0) + (n || 1);
      return Object.assign({}, s, { stats: st });
    });
  }

  function statsToday(s) {
    return s.stats && s.stats.date === today() ? s.stats : { corrections: 0, humanized: 0 };
  }

  root.CIA = { PROVIDERS, CHECK_ENGINES, MODES, DEFAULTS, getSettings, saveSettings, updateSettings, bumpStat, statsToday, deepMerge, sanitizeSettings, publicSettings, isSiteDisabled };
})(typeof self !== 'undefined' ? self : this);
