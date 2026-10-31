/* CorrectorIA — content script: detección de campos, subrayado, sugerencias, autocorrección y panel */
(() => {
  'use strict';
  if (window.__correctoriaLoaded) return;
  window.__correctoriaLoaded = true;

  const IS_TOP = window === window.top;
  const HOST = location.hostname;
  let settings = CIA.DEFAULTS;
  let siteEnabled = false;    // hasta leer los ajustes no se revisa nada

  // Este marco y todos sus padres: desactivar un sitio también cubre sus iframes
  const FRAME_HOSTS = [HOST].concat(Array.from(location.ancestorOrigins || []).map((o) => {
    try { return new URL(o).hostname; } catch (e) { return ''; }
  })).filter(Boolean);

  /* =====================================================================
   * Utilidades
   * ===================================================================*/

  function send(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          if (chrome.runtime.lastError) {
            // Sin runtime.id el contexto quedó invalidado; si existe, solo se interrumpió el servicio de fondo
            resolve({ ok: false, error: chrome.runtime.id ? 'Se interrumpió la petición. Inténtalo de nuevo.' : 'La extensión se actualizó. Recarga la página.' });
          }
          else resolve(res || { ok: false, error: 'Sin respuesta' });
        });
      } catch (e) {
        resolve({ ok: false, error: 'La extensión se actualizó. Recarga la página.' });
      }
    });
  }

  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k of Object.keys(attrs)) {
        const v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'style') el.style.cssText = v;
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const c of [].concat(children || [])) {
      if (c === null || c === undefined || c === false) continue;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return el;
  }

  function svg(path, size) {
    const s = size || 16;
    const wrap = document.createElement('span');
    wrap.className = 'ico';
    wrap.innerHTML = '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
    return wrap;
  }
  const ICONS = {
    check: '<path d="M20 6 9 17l-5-5"/>',
    close: '<path d="M18 6 6 18M6 6l12 12"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
    sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
    alert: '<path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/>'
  };

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TYPE_LABEL = { ortografia: 'Ortografía', gramatica: 'Gramática', estilo: 'Estilo' };

  /* =====================================================================
   * Configuración
   * ===================================================================*/

  function applySettings(s) {
    const prevEngine = settings.checkEngine + settings.aiProvider + settings.language;
    settings = s;
    siteEnabled = !FRAME_HOSTS.some((f) => CIA.isSiteDisabled(f, s.disabledSites));
    if (prevEngine !== s.checkEngine + s.aiProvider + s.language) cache.clear();
    if (!siteEnabled) deactivate();
    else if (active) { errors = filterErrors(rawErrors); render(); }
    if (panelState.open) renderPanel();
  }

  // Los ajustes llegan sin claves API: las páginas nunca las reciben
  send({ type: 'getPublicSettings' }).then((res) => { if (res.ok) applySettings(res.settings); });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === 'session' && ch.publicSettings && ch.publicSettings.newValue) applySettings(ch.publicSettings.newValue);
  });

  /* =====================================================================
   * Interfaz (Shadow DOM)
   * ===================================================================*/

  const CSS = `
:host{all:initial}
*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Inter,sans-serif}
.root{--g:#16a34a;--g-d:#15803d;--g-bg:#f0fdf4;--g-bd:#bbf7d0;--bg:#ffffff;--bg2:#f3f4f6;--fg:#1f2937;--fg2:#4b5563;--bd:#e5e7eb;--bd2:#d1d5db;
  --red:#dc2626;--blue:#2563eb;--purple:#7c3aed;--del-bg:#fee2e2;--del-fg:#991b1b;--ins-bg:#dcfce7;--ins-fg:#166534;--shadow:0 12px 36px rgba(15,23,42,.18)}
@media (prefers-color-scheme: dark){
  .root{--bg:#1f2329;--bg2:#2a2f37;--fg:#f3f4f6;--fg2:#c4c9d1;--bd:#363c46;--bd2:#4b5260;--g-bg:#14301f;--g-bd:#1e5a35;
    --del-bg:#4a1d1d;--del-fg:#fecaca;--ins-bg:#173a25;--ins-fg:#bbf7d0;--shadow:0 12px 36px rgba(0,0,0,.5)}
}
.ico{display:inline-flex;align-items:center;justify-content:center;line-height:0}
.layer{position:fixed;overflow:hidden;pointer-events:none;z-index:2147483640}
.ul{position:absolute;height:3px;border-radius:2px;pointer-events:none;opacity:.9}
.ul.ortografia{background:var(--red)}.ul.gramatica{background:var(--blue)}.ul.estilo{background:var(--purple)}
.hl{position:absolute;pointer-events:none;border-radius:3px;background:rgba(220,38,38,.14)}
.badge{position:fixed;z-index:2147483645;height:26px;min-width:26px;padding:0 8px;border:none;border-radius:13px;background:var(--g);color:#fff;
  font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:4px;cursor:pointer;box-shadow:0 2px 8px rgba(22,163,74,.4);
  transition:transform .12s ease,opacity .12s ease;pointer-events:auto}
.badge:hover{transform:scale(1.08)}
.badge.zero{padding:0;width:26px}
.badge.busy{background:#6b7280;box-shadow:none}
.badge.err{background:#9ca3af;box-shadow:none}
.badge.busy .ico{animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.card,.panel,.menu,.toast{position:fixed;z-index:2147483647;background:var(--bg);color:var(--fg);border:1px solid var(--bd);box-shadow:var(--shadow);pointer-events:auto}
.card{width:300px;border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:10px;animation:pop .12s ease}
@keyframes pop{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.type{display:flex;align-items:center;gap:7px;font-size:12px;font-weight:700}
.dot{width:8px;height:8px;border-radius:4px;display:block}
.type.ortografia{color:var(--red)}.type.ortografia .dot{background:var(--red)}
.type.gramatica{color:var(--blue)}.type.gramatica .dot{background:var(--blue)}
.type.estilo{color:var(--purple)}.type.estilo .dot{background:var(--purple)}
.fix{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:15px}
.strike{text-decoration:line-through;color:var(--fg2)}
.sug{border:1px solid var(--g-bd);background:var(--g-bg);color:var(--g-d);font-weight:700;font-size:14px;border-radius:7px;padding:4px 9px;cursor:pointer}
@media (prefers-color-scheme: dark){.sug{color:#86efac}}
.sug:hover{border-color:var(--g)}
.msg{font-size:13px;color:var(--fg2);line-height:1.5}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
button{font:inherit}
.btn{height:34px;padding:0 14px;border-radius:8px;border:1px solid var(--bd2);background:var(--bg);color:var(--fg);font-size:13px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:6px}
.btn:hover{background:var(--bg2)}
.btn.pri{background:var(--g);border-color:var(--g);color:#fff}
.btn.pri:hover{background:var(--g-d)}
.btn.link{border:none;background:transparent;color:var(--g-d);padding:0 6px}
@media (prefers-color-scheme: dark){.btn.link{color:#86efac}}
.btn:disabled{opacity:.5;cursor:default}
.panel{width:390px;border-radius:16px;display:flex;flex-direction:column;overflow:hidden;animation:pop .14s ease}
.ph{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;border-bottom:1px solid var(--bd)}
.brand{display:flex;align-items:center;gap:9px;font-size:15px;font-weight:800}
.logo{width:26px;height:26px;border-radius:7px;background:var(--g);color:#fff;display:flex;align-items:center;justify-content:center}
.pill{font-size:11px;color:var(--fg2);background:var(--bg2);padding:4px 8px;border-radius:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:170px}
.x{width:30px;height:30px;border-radius:8px;border:none;background:transparent;color:var(--fg2);cursor:pointer;display:flex;align-items:center;justify-content:center}
.x:hover{background:var(--bg2)}
.pb{padding:14px;display:flex;flex-direction:column;gap:14px;overflow:auto}
.big{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.bigbtn{min-height:46px;border-radius:10px;border:1px solid var(--bd2);background:var(--bg);color:var(--fg);font-size:13px;font-weight:700;cursor:pointer;padding:6px 8px;line-height:1.25}
.bigbtn:hover{background:var(--bg2)}
.bigbtn.wide{grid-column:1/-1}
.bigbtn.hum{border:2px solid var(--g);background:var(--g-bg);color:var(--g-d)}
@media (prefers-color-scheme: dark){.bigbtn.hum{color:#86efac}}
.lbl{font-size:11px;font-weight:700;color:var(--fg2);text-transform:uppercase;letter-spacing:.04em}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{height:28px;padding:0 11px;border-radius:14px;border:1px solid var(--bd2);background:var(--bg);color:var(--fg);font-size:12px;cursor:pointer}
.chip:hover{border-color:var(--g)}
.chip.on{background:var(--g);border-color:var(--g);color:#fff;font-weight:700}
.lvl{display:flex;align-items:center;gap:10px;font-size:12px;color:var(--fg2)}
.lvl input{flex:1;accent-color:var(--g)}
.errs{display:flex;flex-direction:column;gap:6px;max-height:190px;overflow:auto}
.erri{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--bd);border-radius:9px;background:var(--bg);color:var(--fg);cursor:pointer;text-align:left;font-size:13px;width:100%}
.erri:hover{border-color:var(--g)}
.erri .dot{flex:none}
.erri .o{color:var(--fg2);text-decoration:line-through;max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.erri .n{font-weight:700;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.empty{font-size:13px;color:var(--fg2);display:flex;align-items:center;gap:8px}
.preview{border:1px solid var(--bd);border-radius:10px;padding:12px;font-size:14px;line-height:1.7;background:var(--bg2);white-space:pre-wrap;word-break:break-word;max-height:260px;overflow:auto}
.del{background:var(--del-bg);color:var(--del-fg);text-decoration:line-through;border-radius:3px}
.ins{background:var(--ins-bg);color:var(--ins-fg);border-radius:3px}
.legend{display:flex;gap:12px;font-size:11px;color:var(--fg2)}
.legend span{display:flex;align-items:center;gap:5px}
.sw{width:11px;height:11px;border-radius:3px;display:block}
.pf{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;padding:12px 14px;border-top:1px solid var(--bd)}
.loading{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--fg2);padding:14px 2px}
.spinner{width:18px;height:18px;border-radius:9px;border:2.5px solid var(--bd2);border-top-color:var(--g);animation:spin .8s linear infinite}
.error{font-size:13px;color:var(--del-fg);background:var(--del-bg);border-radius:9px;padding:10px 12px;line-height:1.5}
.menu{border-radius:10px;padding:4px;display:flex;gap:2px;animation:pop .1s ease}
.menu button{height:30px;padding:0 10px;border:none;border-radius:7px;background:transparent;color:var(--fg);font-size:12px;font-weight:600;cursor:pointer;white-space:nowrap}
.menu button:hover{background:var(--g-bg);color:var(--g-d)}
.menu .first{color:#fff;background:var(--g);display:flex;align-items:center;gap:4px}
.menu .first:hover{background:var(--g-d);color:#fff}
.toast{left:50%;bottom:24px;transform:translateX(-50%);border-radius:12px;padding:10px 12px 10px 14px;display:flex;align-items:center;gap:12px;font-size:13px;max-width:min(560px,calc(100vw - 32px));animation:pop .14s ease}
.toast .btn{height:30px}
.hidden{display:none!important}
`;

  let ui = null;
  function ensureUI() {
    if (ui) return ui;
    const host = document.createElement('correctoria-ui');
    host.style.cssText = 'all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;';
    const shadow = host.attachShadow({ mode: 'closed' });
    shadow.appendChild(h('style', { text: CSS }));
    const rootEl = h('div', { class: 'root' });
    shadow.appendChild(rootEl);
    const layer = h('div', { class: 'layer' });
    const badge = h('button', { class: 'badge hidden', type: 'button', 'aria-label': 'Abrir CorrectorIA' });
    const card = h('div', { class: 'card hidden', role: 'dialog' });
    const panel = h('div', { class: 'panel hidden', role: 'dialog', 'aria-label': 'CorrectorIA' });
    const menu = h('div', { class: 'menu hidden', role: 'toolbar' });
    const toast = h('div', { class: 'toast hidden', role: 'status' });
    rootEl.append(layer, badge, card, panel, menu, toast);
    badge.addEventListener('mousedown', (e) => e.preventDefault());
    badge.addEventListener('click', () => openPanel(null));
    (document.documentElement || document.body).appendChild(host);
    ui = { host, shadow, rootEl, layer, badge, card, panel, menu, toast };
    return ui;
  }

  function isOurs(e) {
    return ui && e.composedPath().includes(ui.host);
  }

  /* =====================================================================
   * Campos editables
   * ===================================================================*/

  // Se comparan palabras ya normalizadas: "codigo_seguridad", "pinCode" y "Contraseña" quedan como "codigo seguridad", "pin code" y "contrasena"
  const SENSITIVE_WORDS = /\b(pass|passwd|password|passcode|passphrase|pwd|pswd|contrasena|clave|nip|pin|pincode|otp|totp|mfa|2fa|captcha|cvv|cvc|csc|cc|ccnum|ccnumber|cardnumber|credit card|card number|tarjeta|iban|clabe|swift|routing|ssn|curp|rfc|dni|nie|nif|cuit|cuil|rut|cedula|pasaporte|passport|cuenta|account number|token|secret|api key|apikey|security code|verification code|sms code|codigo( de)? (seguridad|verificacion|sms|acceso))\b/;
  const SENSITIVE_NAME_ONLY = /\bcard\b/;   // en un placeholder "card" suele ser otra cosa ("título de la card")
  const CODE_EDITORS = '.CodeMirror,.cm-editor,.monaco-editor,.ace_editor,.kix-appview-editor,[data-correctoria-ignore]';

  function normalizeWords(s) {
    return String(s || '').replace(/([a-z])([A-Z])/g, '$1 $2').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ').replace(/palabras? clave/g, ' ');
  }

  function isSensitive(el) {
    const names = normalizeWords((el.getAttribute('name') || '') + ' ' + (el.id || ''));
    if (SENSITIVE_WORDS.test(names) || SENSITIVE_NAME_ONLY.test(names)) return true;
    const labels = Array.from(el.labels || []).map((l) => l.textContent).join(' ');
    const texts = ['aria-label', 'placeholder', 'aria-placeholder', 'title'].map((a) => el.getAttribute(a) || '').join(' ');
    return SENSITIVE_WORDS.test(normalizeWords(labels + ' ' + texts));
  }

  function resolveEditable(node) {
    if (node && node.nodeType !== 1) node = node.parentElement;
    if (!node || !node.tagName) return null;
    if (ui && node === ui.host) return null;
    if (node.closest && node.closest(CODE_EDITORS)) return null;
    const tag = node.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') {
      if (node.disabled || node.readOnly) return null;
      if (tag === 'INPUT') {
        const t = (node.getAttribute('type') || 'text').toLowerCase();
        if (t !== 'text' && t !== 'search') return null;
      }
      const ac = (node.getAttribute('autocomplete') || '').toLowerCase();
      if (/cc-|one-time-code|password|username/.test(ac)) return null;
      if (isSensitive(node)) return null;
      return { el: node, kind: 'input' };
    }
    if (node.isContentEditable) {
      let el = node;
      while (el.parentElement && el.parentElement.isContentEditable) el = el.parentElement;
      if (isSensitive(el)) return null;
      return { el, kind: 'ce' };
    }
    return null;
  }

  function deepActiveElement() {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }

  function isFocused(t) {
    const a = deepActiveElement();
    return document.hasFocus() && !!a && (a === t.el || t.el.contains(a));
  }

  function getSel(el) {
    const r = el.getRootNode && el.getRootNode();
    if (r && r !== document && typeof r.getSelection === 'function') return r.getSelection();
    return window.getSelection();
  }

  /* --- Mapa de texto para contenteditable --- */
  const BLOCK = /^(DIV|P|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE|TR|TABLE|SECTION|ARTICLE|HEADER|FOOTER|FIGURE|DD|DT)$/;
  const NOT_USER_TEXT = 'blockquote,.gmail_quote,.gmail_signature,[data-smartmail="gmail_signature"]';   // hilo citado y firma
  const RICH_CONTENT = 'img,a,blockquote,table,video,audio,iframe,hr,ul,ol,pre,.gmail_quote,.gmail_signature,[data-smartmail="gmail_signature"]';

  function buildMap(root) {
    const segs = [];
    let text = '';
    const nl = () => {
      if (text.length && !text.endsWith('\n')) { segs.push({ node: null, start: text.length, len: 1 }); text += '\n'; }
    };
    (function walk(n) {
      for (let c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) {
          const v = c.nodeValue;
          if (v.length) { segs.push({ node: c, start: text.length, len: v.length }); text += v; }
        } else if (c.nodeType === 1) {
          const t = c.tagName;
          if (t === 'BR') { segs.push({ node: null, start: text.length, len: 1 }); text += '\n'; continue; }
          if (t === 'SCRIPT' || t === 'STYLE' || t === 'CORRECTORIA-UI' || c.matches(NOT_USER_TEXT)) continue;
          const block = BLOCK.test(t);
          if (block) nl();
          walk(c);
          if (block) nl();
        }
      }
    })(root);
    return { text, segs };
  }

  function posAt(map, off, isEnd) {
    let last = null;
    for (const s of map.segs) {
      if (!s.node) continue;
      last = s;
      const a = s.start, b = s.start + s.len;
      if (isEnd ? (off > a && off <= b) : (off >= a && off < b)) return { node: s.node, offset: off - a };
    }
    for (const s of map.segs) if (s.node && s.start >= off) return { node: s.node, offset: 0 };
    return last ? { node: last.node, offset: last.len } : null;
  }

  function rangeFor(map, start, end) {
    const a = posAt(map, start, false);
    const b = posAt(map, end, true);
    if (!a || !b) return null;
    const r = document.createRange();
    try { r.setStart(a.node, a.offset); r.setEnd(b.node, b.offset); } catch (e) { return null; }
    return r;
  }

  function pointOffset(map, node, off) {
    if (node.nodeType === 3) {
      const s = map.segs.find((x) => x.node === node);
      if (s) return s.start + Math.min(off, s.len);
    }
    const r = document.createRange();
    try { r.setStart(node, off); r.collapse(true); } catch (e) { return -1; }
    for (const s of map.segs) {
      if (!s.node) continue;
      try { if (r.comparePoint(s.node, 0) >= 0) return s.start; } catch (e) { /* sigue */ }
    }
    return map.text.length;
  }

  function getText(t) {
    return t.kind === 'input' ? t.el.value : buildMap(t.el).text;
  }

  function getSelectionOffsets(t) {
    if (t.kind === 'input') {
      try { return { start: t.el.selectionStart, end: t.el.selectionEnd }; } catch (e) { return null; }
    }
    const sel = getSel(t.el);
    if (!sel || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!t.el.contains(r.startContainer)) return null;
    const map = buildMap(t.el);
    const s = pointOffset(map, r.startContainer, r.startOffset);
    const e = pointOffset(map, r.endContainer, r.endOffset);
    if (s < 0 || e < 0) return null;
    return { start: Math.min(s, e), end: Math.max(s, e) };
  }

  function setCaret(t, off) {
    if (t.kind === 'input') { try { t.el.setSelectionRange(off, off); } catch (e) { /* nada */ } return; }
    const map = buildMap(t.el);
    const p = posAt(map, off, true) || posAt(map, off, false);
    if (!p) return;
    const sel = getSel(t.el);
    const r = document.createRange();
    try { r.setStart(p.node, p.offset); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); } catch (e) { /* nada */ }
  }

  function setNativeValue(el, v) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    desc.set.call(el, v);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }));
  }

  // Editores que guardan su propio estado: tocar su HTML directamente los desincroniza
  const MANAGED_EDITOR = '[data-lexical-editor],[data-slate-editor],.public-DraftEditor-content,.ProseMirror,.ql-editor';

  // Lexical y otros leen el cursor en selectionchange, que llega después, y aplican los cambios también después
  const settle = () => new Promise((resolve) => setTimeout(resolve, 40));

  const sameText = (a, b) => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();

  // Lexical descarta los saltos de línea de insertText: con varias líneas se le entrega como un pegado
  async function insertText(el, text) {
    if (!el.matches(MANAGED_EDITOR) || !text.includes('\n')) return document.execCommand('insertText', false, text);
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', text);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true, composed: true }));
    await settle();
    return true;
  }

  /** Reemplaza [start,end) por newText de forma compatible con React, Draft.js, Lexical, etc. Devuelve si quedó bien. */
  async function replaceRange(t, start, end, newText) {
    const el = t.el;
    suppressInput = true;
    try {
      el.focus({ preventScroll: true });
      if (t.kind === 'input') {
        const before = el.value;
        el.setSelectionRange(start, end);
        let ok = false;
        try { ok = document.execCommand('insertText', false, newText); } catch (e) { ok = false; }
        const expected = before.slice(0, start) + newText + before.slice(end);
        if (!ok || el.value !== expected) {
          setNativeValue(el, expected);
          el.setSelectionRange(start + newText.length, start + newText.length);
        }
        return true;
      }
      const map = buildMap(el);
      const r = rangeFor(map, start, end);
      if (!r) return false;
      const sel = getSel(el);
      sel.removeAllRanges();
      sel.addRange(r);
      await settle();
      let ok = false;
      try { ok = await insertText(el, newText); } catch (e) { ok = false; }
      if (!ok) {
        if (el.matches(MANAGED_EDITOR)) return false;
        r.deleteContents();
        r.insertNode(document.createTextNode(newText));
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: newText }));
      }
      await settle();
      return sameText(getText(t), map.text.slice(0, start) + newText + map.text.slice(end));
    } finally {
      setTimeout(() => { suppressInput = false; }, 0);
    }
  }

  async function replaceAllText(t, newText) {
    const el = t.el;
    if (t.kind === 'input') return replaceRange(t, 0, el.value.length, newText);
    suppressInput = true;
    try {
      el.focus({ preventScroll: true });
      const sel = getSel(el);
      const r = document.createRange();
      r.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(r);
      await settle();
      let ok = false;
      try { ok = await insertText(el, newText); } catch (e) { ok = false; }
      if (!ok) {
        if (el.matches(MANAGED_EDITOR)) return false;
        el.textContent = newText;
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertReplacementText' }));
      }
      await settle();
      return sameText(getText(t), newText);
    } finally {
      setTimeout(() => { suppressInput = false; }, 0);
    }
  }

  const EDITOR_REJECTED = 'Este editor no aceptó el cambio. Revisa el texto; Ctrl+Z puede recuperarlo.';

  function snapshot(t) {
    return { text: getText(t), html: t.kind === 'ce' ? t.el.innerHTML : null };
  }

  /** Vuelve al estado guardado conservando formato: primero el deshacer del navegador, luego el HTML. */
  async function restoreSnapshot(t, snap, steps) {
    if (t.kind === 'input') return replaceAllText(t, snap.text);
    const el = t.el;
    suppressInput = true;
    try {
      el.focus({ preventScroll: true });
      for (let i = 0; i < steps + 2 && getText(t) !== snap.text; i++) {
        try { document.execCommand('undo'); } catch (e) { break; }
        await settle();
      }
      if (getText(t) === snap.text) return true;
      if (el.matches(MANAGED_EDITOR)) return replaceAllText(t, snap.text);
      el.innerHTML = snap.html;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'historyUndo' }));
      return true;
    } finally {
      setTimeout(() => { suppressInput = false; }, 0);
    }
  }

  function undoAction(t, snap, steps) {
    const after = getText(t);
    return {
      text: 'Deshacer',
      fn: async () => {
        if (!t.el.isConnected) return;
        if (getText(t) !== after) { showToast('El texto cambió después; usa Ctrl+Z.', null, 3000); return; }
        if (!(await restoreSnapshot(t, snap, steps))) showToast(EDITOR_REJECTED, null, 4000);
        scheduleCheck(100);
      }
    };
  }

  /* =====================================================================
   * Estado y comprobación
   * ===================================================================*/

  let active = null;          // { el, kind }
  let rawErrors = [];         // errores sin filtrar del texto actual
  let errors = [];            // errores visibles
  let checkedText = null;
  let status = 'idle';        // idle | busy | error
  let statusMsg = '';
  let seq = 0;
  let debounceTimer = null;
  let composing = false;
  let suppressInput = false;
  let lastFallbackNote = 0;
  const ignored = new Set();
  const reverted = new Set();
  const cache = new Map();
  let resizeObs = null;

  function cacheGet(k) { const v = cache.get(k); if (v) { cache.delete(k); cache.set(k, v); } return v; }
  function cacheSet(k, v) { cache.set(k, v); if (cache.size > 400) cache.delete(cache.keys().next().value); }

  function filterErrors(list) {
    const dict = new Set((settings.dictionary || []).map((w) => w.toLowerCase()));
    return list.filter((e) => {
      const o = e.original.trim().toLowerCase();
      if (dict.has(o) || ignored.has(o)) return false;
      if (/^[@#]/.test(e.original) || /https?:\/\//.test(e.original)) return false;
      return true;
    });
  }

  function activate(t) {
    if (!siteEnabled) return;
    if (active && active.el === t.el) return;
    deactivate();
    active = t;
    ensureUI();
    rawErrors = []; errors = []; checkedText = null; status = 'idle';
    if (window.ResizeObserver) {
      resizeObs = new ResizeObserver(() => schedulePosition());
      resizeObs.observe(t.el);
    }
    // Enfocar un campo no envía su contenido a un servicio en línea: eso espera a que escribas o lo pidas
    if (getText(t).trim() && engineIsLocal()) scheduleCheck(50);
    render();
  }

  function deactivate() {
    active = null;
    rawErrors = []; errors = [];
    if (resizeObs) { resizeObs.disconnect(); resizeObs = null; }
    clearTimeout(debounceTimer);
    seq++;
    if (ui) {
      ui.layer.replaceChildren();
      ui.badge.classList.add('hidden');
      hideCard();
      hideMenu();
      if (panelState.open && panelState.target) closePanel();
    }
  }

  function scheduleCheck(ms) {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(runCheck, ms == null ? 600 : ms);
  }

  function engineIsLocal() {
    const s = settings;
    if (s.checkEngine === 'ai') return (CIA.PROVIDERS[s.aiProvider] || {}).local === true;
    return (CIA.CHECK_ENGINES[s.checkEngine] || {}).local === true;
  }

  async function runCheck() {
    const t = active;
    if (!t || composing || !siteEnabled) return;
    if (!t.el.isConnected || !resolveEditable(t.el)) { deactivate(); return; }   // p. ej. pasó a type="password"
    const text = getText(t);
    const my = ++seq;
    if (!text.trim()) { rawErrors = []; errors = []; checkedText = text; status = 'idle'; render(); return; }
    if (text.length > 20000) { checkedText = text; status = 'error'; statusMsg = 'El texto es demasiado largo para revisarlo (máx. 20.000 caracteres).'; render(); return; }

    // Párrafos: solo se revisan los que no están en caché
    const paras = [];
    let i = 0;
    for (const part of text.split('\n')) { paras.push({ start: i, text: part }); i += part.length + 1; }
    const keyBase = settings.checkEngine + '|' + settings.aiProvider + '|' + settings.language + '|';
    const missing = paras.filter((p) => p.text.trim() && !cacheGet(keyBase + p.text));
    const uniq = [];
    const seen = new Set();
    for (const p of missing) if (!seen.has(p.text)) { seen.add(p.text); uniq.push(p.text); }

    const fallbackResults = new Map();   // lo del respaldo no se guarda como si fuera del motor elegido
    if (uniq.length) {
      status = 'busy'; render();
      const joined = uniq.join('\n');
      const res = await send({ type: 'check', text: joined });
      if (my !== seq || active !== t) return;
      if (!res.ok) {
        status = 'error'; statusMsg = res.error || 'Error al revisar el texto.';
        render();
        return;
      }
      if (res.fallbackFrom && Date.now() - lastFallbackNote > 60000) {
        lastFallbackNote = Date.now();
        showToast('El motor elegido no respondió; se usó ' + ((CIA.CHECK_ENGINES[res.engine] || {}).name || res.engine) + '.', null, 5000);
      }
      let off = 0;
      for (const ptext of uniq) {
        const s = off, e = off + ptext.length;
        const list = res.errors.filter((x) => x.offset >= s && x.offset + x.length <= e).map((x) => Object.assign({}, x, { offset: x.offset - s }));
        if (res.fallbackFrom) fallbackResults.set(ptext, list);
        else cacheSet(keyBase + ptext, list);
        off = e + 1;
      }
    }

    const all = [];
    for (const p of paras) {
      if (!p.text.trim()) continue;
      const list = fallbackResults.get(p.text) || cacheGet(keyBase + p.text) || [];
      for (const e of list) all.push(Object.assign({}, e, { offset: e.offset + p.start }));
    }
    if (getText(t) !== text) { scheduleCheck(300); return; }
    rawErrors = all;
    errors = filterErrors(all);
    checkedText = text;
    status = 'idle';
    // Solo si sigues en el campo: cambiarlo le devolvería el foco mientras escribes en otro sitio
    if (settings.autoCorrect && lastInputWasTyping && isFocused(t)) {
      if (await autoCorrect(t, text)) return;
    }
    render();
    if (panelState.open) renderPanel();
  }

  /* =====================================================================
   * Autocorrección
   * ===================================================================*/

  let lastInputWasTyping = false;

  async function autoCorrect(t, text) {
    const sel = getSelectionOffsets(t);
    if (!sel || sel.start !== sel.end) return false;
    const caret = sel.start;
    const cands = errors.filter((e) => {
      if (e.type !== 'ortografia' || !e.suggestions.length || e.ambiguous) return false;
      const end = e.offset + e.length;
      if (end >= caret) return false;                       // no tocar la palabra que se está escribiendo
      if (!/[\s.,;:!?¡¿)"'»\]]/.test(text.charAt(end))) return false;
      if (reverted.has(e.original.toLowerCase())) return false;
      if (text.substr(e.offset, e.length) !== e.original) return false;
      return true;
    }).sort((a, b) => b.offset - a.offset);
    if (!cands.length) return false;

    let newCaret = caret;
    const done = [];
    for (const e of cands) {
      const rep = e.suggestions[0];
      if (!(await replaceRange(t, e.offset, e.offset + e.length, rep))) break;
      newCaret += rep.length - e.length;
      done.push({ original: e.original, rep, offset: e.offset });
    }
    setCaret(t, newCaret);
    if (!done.length) return false;
    send({ type: 'stat', field: 'corrections', n: done.length });
    // Ajustar offsets para el botón deshacer (aplicados de derecha a izquierda)
    done.sort((a, b) => a.offset - b.offset);
    let shift = 0;
    for (const d of done) { d.offset += shift; shift += d.rep.length - d.original.length; }
    const label = done.length === 1 ? done[0].original + ' → ' + done[0].rep : done.length + ' palabras corregidas';
    showToast(label, {
      text: 'Deshacer',
      fn: async () => {
        const cur = getText(t);
        for (const d of done.slice().reverse()) {
          if (cur.substr(d.offset, d.rep.length) === d.rep) await replaceRange(t, d.offset, d.offset + d.rep.length, d.original);
          reverted.add(d.original.toLowerCase());
        }
        scheduleCheck(100);
      }
    }, 4500);
    scheduleCheck(150);
    return true;
  }

  /* =====================================================================
   * Dibujo: subrayados y botón
   * ===================================================================*/

  let rects = [];   // { err, x, y, w, h } en coordenadas de ventana

  function mirrorRects(el, errs) {
    const cs = getComputedStyle(el);
    const m = document.createElement('correctoria-mirror');
    m.style.cssText = 'all:initial;display:block;position:absolute;top:0;left:-99999px;visibility:hidden;overflow:hidden;pointer-events:none;';
    const props = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant', 'fontStretch', 'letterSpacing', 'lineHeight',
      'textTransform', 'textIndent', 'textAlign', 'wordSpacing', 'tabSize', 'direction',
      'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth'];
    for (const p of props) m.style[p] = cs[p];
    m.style.borderStyle = 'solid';
    m.style.borderColor = 'transparent';
    m.style.boxSizing = 'border-box';
    const isInput = el.tagName === 'INPUT';
    m.style.whiteSpace = isInput ? 'pre' : 'pre-wrap';
    m.style.overflowWrap = 'break-word';
    m.style.wordBreak = cs.wordBreak;
    const bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
    if (isInput) m.style.width = '99999px';
    else m.style.width = (el.clientWidth + bl + br) + 'px';
    const text = el.value;
    let pos = 0;
    const spans = [];
    for (const e of errs) {
      if (e.offset < pos) continue;
      m.appendChild(document.createTextNode(text.slice(pos, e.offset)));
      const sp = document.createElement('correctoria-span');
      sp.style.cssText = 'all:unset;display:inline;';
      sp.textContent = text.substr(e.offset, e.length);
      m.appendChild(sp);
      spans.push([e, sp]);
      pos = e.offset + e.length;
    }
    m.appendChild(document.createTextNode(text.slice(pos) + '​'));
    (document.body || document.documentElement).appendChild(m);
    const mr = m.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    let dy = 0;
    if (isInput) {
      const pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
      const bt = parseFloat(cs.borderTopWidth) || 0;
      const inner = el.clientHeight - pt - pb;
      const lineH = m.getBoundingClientRect().height - pt - pb - bt - (parseFloat(cs.borderBottomWidth) || 0);
      dy = Math.max(0, (inner - lineH) / 2);
    }
    const out = [];
    for (const [e, sp] of spans) {
      for (const r of sp.getClientRects()) {
        out.push({
          err: e,
          x: er.left + (r.left - mr.left) - el.scrollLeft,
          y: er.top + (r.top - mr.top) - el.scrollTop + dy,
          w: r.width, h: r.height
        });
      }
    }
    m.remove();
    return out;
  }

  function ceRects(el, errs) {
    const map = buildMap(el);
    const out = [];
    for (const e of errs) {
      if (map.text.substr(e.offset, e.length) !== e.original) continue;
      const r = rangeFor(map, e.offset, e.offset + e.length);
      if (!r) continue;
      for (const c of r.getClientRects()) {
        if (c.width < 1) continue;
        out.push({ err: e, x: c.left, y: c.top, w: c.width, h: c.height });
      }
    }
    return out;
  }

  function fieldBox(el) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const bl = parseFloat(cs.borderLeftWidth) || 0, bt = parseFloat(cs.borderTopWidth) || 0;
    return { outer: r, inner: { left: r.left + bl, top: r.top + bt, width: el.clientWidth || r.width, height: el.clientHeight || r.height } };
  }

  let posQueued = false;
  function schedulePosition() {
    if (posQueued) return;
    posQueued = true;
    requestAnimationFrame(() => { posQueued = false; render(true); });
  }

  function render(onlyPosition) {
    if (!ui) return;
    const t = active;
    if (!t || !siteEnabled || !t.el.isConnected) {
      ui.layer.replaceChildren();
      ui.badge.classList.add('hidden');
      return;
    }
    const box = fieldBox(t.el);
    const visible = box.outer.width > 4 && box.outer.height > 4 && box.outer.bottom > 0 && box.outer.top < innerHeight;
    const cur = getText(t);
    const valid = checkedText !== null && cur === checkedText ? errors : errors.filter((e) => cur.substr(e.offset, e.length) === e.original);

    // Subrayados
    rects = visible && valid.length ? (t.kind === 'input' ? mirrorRects(t.el, valid.slice().sort((a, b) => a.offset - b.offset)) : ceRects(t.el, valid)) : [];
    const L = ui.layer;
    const clip = t.kind === 'input' ? box.inner : box.outer;
    L.style.left = clip.left + 'px';
    L.style.top = clip.top + 'px';
    L.style.width = clip.width + 'px';
    L.style.height = clip.height + 'px';
    const frag = document.createDocumentFragment();
    for (const r of rects) {
      if (cardErr && r.err === cardErr) {
        frag.appendChild(h('div', { class: 'hl', style: `left:${r.x - clip.left}px;top:${r.y - clip.top}px;width:${r.w}px;height:${r.h}px` }));
      }
      frag.appendChild(h('div', { class: 'ul ' + r.err.type, style: `left:${r.x - clip.left}px;top:${r.y - clip.top + r.h - 2}px;width:${r.w}px` }));
    }
    L.replaceChildren(frag);

    // Botón flotante
    const B = ui.badge;
    if (!visible) { B.classList.add('hidden'); }
    else {
      B.classList.remove('hidden', 'busy', 'err', 'zero');
      B.replaceChildren();
      if (status === 'busy') { B.classList.add('busy', 'zero'); B.appendChild(svg(ICONS.refresh, 14)); B.title = 'Revisando…'; }
      else if (status === 'error') { B.classList.add('err', 'zero'); B.appendChild(svg(ICONS.alert, 15)); B.title = statusMsg; }
      else if (checkedText === null && cur.trim()) { B.classList.add('zero'); B.appendChild(svg(ICONS.sparkle, 14)); B.title = 'Sin revisar · abrir CorrectorIA'; }
      else if (!valid.length) { B.classList.add('zero'); B.appendChild(svg(ICONS.check, 14)); B.title = 'Sin errores · abrir CorrectorIA'; }
      else { B.textContent = String(valid.length); B.title = valid.length + ' sugerencias · abrir CorrectorIA'; }
      const bw = B.getBoundingClientRect().width || 26;
      const single = box.outer.height < 44;
      const x = box.outer.right - bw - (single ? 6 : 8);
      const y = single ? box.outer.top + (box.outer.height - 26) / 2 : box.outer.bottom - 26 - 8;
      B.style.left = clamp(x, 2, innerWidth - bw - 2) + 'px';
      B.style.top = clamp(y, 2, innerHeight - 28) + 'px';
    }
    if (!ui.card.classList.contains('hidden') && cardErr) positionCard();
    if (panelState.open) positionPanel();
  }

  /* =====================================================================
   * Tarjeta de sugerencia
   * ===================================================================*/

  let cardErr = null;

  function hideCard() {
    if (!ui) return;
    cardErr = null;
    ui.card.classList.add('hidden');
  }

  function positionCard() {
    const r = rects.find((x) => x.err === cardErr);
    if (!r) { hideCard(); return; }
    const C = ui.card;
    const ch = C.offsetHeight || 160;
    let top = r.y + r.h + 8;
    if (top + ch > innerHeight - 8) top = r.y - ch - 8;
    C.style.left = clamp(r.x, 8, innerWidth - 308) + 'px';
    C.style.top = clamp(top, 8, innerHeight - ch - 8) + 'px';
  }

  async function applyError(e, suggestion) {
    const t = active;
    const rep = suggestion || e.suggestions[0];
    if (!t || !rep) return false;
    const cur = getText(t);
    if (cur.substr(e.offset, e.length) !== e.original) return false;
    if (!(await replaceRange(t, e.offset, e.offset + e.length, rep))) {
      showToast(EDITOR_REJECTED, null, 4000);
      return false;
    }
    send({ type: 'stat', field: 'corrections', n: 1 });
    return true;
  }

  function showCard(e) {
    cardErr = e;
    const C = ui.card;
    C.replaceChildren();
    C.append(
      h('div', { class: 'type ' + e.type }, [h('span', { class: 'dot' }), TYPE_LABEL[e.type] || 'Sugerencia']),
      h('div', { class: 'fix' }, [
        h('span', { class: 'strike', text: e.original }),
        svg(ICONS.arrow, 15),
        ...(e.suggestions.length
          ? e.suggestions.slice(0, 4).map((s) => h('button', {
              class: 'sug', type: 'button', text: s,
              onclick: async () => {
                hideCard();
                await applyError(e, s);
                scheduleCheck(100);
              }
            }))
          : [h('span', { class: 'msg', text: 'Sin sugerencia automática' })])
      ]),
      e.message ? h('div', { class: 'msg', text: e.message }) : null,
      h('div', { class: 'row' }, [
        e.suggestions.length ? h('button', { class: 'btn pri', type: 'button', onclick: async () => { hideCard(); await applyError(e); scheduleCheck(100); } }, [svg(ICONS.check, 14), 'Corregir']) : null,
        h('button', { class: 'btn', type: 'button', text: 'Ignorar', onclick: () => { ignored.add(e.original.trim().toLowerCase()); errors = filterErrors(rawErrors); hideCard(); render(); } }),
        e.type === 'ortografia' && !/\s/.test(e.original.trim())
          ? h('button', { class: 'btn link', type: 'button', text: 'Añadir al diccionario', onclick: async () => {
              const w = e.original.trim();
              await send({ type: 'addWord', word: w });
              hideCard();
              showToast('"' + w + '" añadida a tu diccionario', null, 2500);
            } })
          : null
      ])
    );
    C.querySelectorAll('button').forEach((b) => b.addEventListener('mousedown', (ev) => ev.preventDefault()));
    C.classList.remove('hidden');
    render(true);
    positionCard();
  }

  /* =====================================================================
   * Mini menú de selección
   * ===================================================================*/

  let lastMouse = { x: 0, y: 0 };

  function hideMenu() { if (ui) ui.menu.classList.add('hidden'); }

  function maybeShowMenu() {
    const t = active;
    if (!t || !settings.showSelectionMenu) return hideMenu();
    const so = getSelectionOffsets(t);
    if (!so || so.end - so.start < 3) return hideMenu();
    const text = getText(t).slice(so.start, so.end);
    if (!text.trim()) return hideMenu();
    let x = lastMouse.x, y = lastMouse.y;
    if (t.kind === 'ce') {
      const sel = getSel(t.el);
      if (sel && sel.rangeCount) {
        const r = sel.getRangeAt(0).getBoundingClientRect();
        if (r.width || r.height) { x = r.left + r.width / 2; y = r.top; }
      }
    } else if (!x && !y) {
      const r = t.el.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top;
    }
    const M = ui.menu;
    const mk = (label, fn, cls) => {
      const b = h('button', { type: 'button', class: cls || null }, cls ? [svg(ICONS.sparkle, 13), label] : [label]);
      b.addEventListener('mousedown', (ev) => ev.preventDefault());
      b.addEventListener('click', () => { hideMenu(); fn(); });
      return b;
    };
    const target = { el: t.el, kind: t.kind, scope: 'sel', start: so.start, end: so.end, original: text };
    M.replaceChildren(
      mk('Humanizar', () => openPanel(target, 'humanizar'), 'first'),
      mk('Corregir', () => correctSelection(t, so)),
      mk('Parafrasear', () => openPanel(target, 'estandar')),
      mk('Formal', () => openPanel(target, 'formal')),
      mk('Resumir', () => openPanel(target, 'resumir')),
      mk('Traducir', () => openPanel(target, 'traducir'))
    );
    M.classList.remove('hidden');
    const mw = M.offsetWidth, mh = M.offsetHeight;
    M.style.left = clamp(x - mw / 2, 8, innerWidth - mw - 8) + 'px';
    M.style.top = clamp(y - mh - 10, 8, innerHeight - mh - 8) + 'px';
  }

  async function correctSelection(t, so) {
    const list = errors.filter((e) => e.offset >= so.start && e.offset + e.length <= so.end && e.type !== 'estilo' && e.suggestions.length)
      .sort((a, b) => b.offset - a.offset);
    if (!list.length) {
      const target = { el: t.el, kind: t.kind, scope: 'sel', start: so.start, end: so.end, original: getText(t).slice(so.start, so.end) };
      if (settings.checkEngine !== 'ai') return showToast('No hay errores en la selección.', null, 2500);
      return openPanel(target, 'corregir');
    }
    let n = 0;
    for (const e of list) {
      if (!(await applyError(e))) break;
      n++;
    }
    if (n === 0) return;
    showToast(n + (n === 1 ? ' corrección aplicada' : ' correcciones aplicadas'), null, 2500);
    scheduleCheck(100);
  }

  /* =====================================================================
   * Panel: corregir todo / reemplazar todo humanizado
   * ===================================================================*/

  const panelState = { open: false, target: null, mode: null, level: null, result: null, loading: false, error: null, req: 0 };

  function currentTarget() {
    const t = active;
    if (!t) return null;
    const text = getText(t);
    return { el: t.el, kind: t.kind, scope: 'all', start: 0, end: text.length, original: text };
  }

  function openPanel(target, autoMode) {
    ensureUI();
    hideCard();
    hideMenu();
    panelState.open = true;
    panelState.target = target || currentTarget();
    // Traducir, resumir y corregir son acciones puntuales: no se quedan como modo para la próxima vez
    panelState.mode = autoMode || (CIA.MODES[panelState.mode] ? panelState.mode : settings.defaultMode);
    panelState.level = panelState.level || settings.level;
    panelState.result = null;
    panelState.error = null;
    panelState.loading = false;
    renderPanel();
    if (autoMode) runRewrite();
  }

  function closePanel() {
    panelState.open = false;
    panelState.req++;
    if (ui) ui.panel.classList.add('hidden');
  }

  function positionPanel() {
    const P = ui.panel;
    const t = panelState.target;
    const pw = 390;
    const ph = Math.min(P.offsetHeight || 480, innerHeight - 16);
    P.style.maxHeight = (innerHeight - 16) + 'px';
    let left, top;
    if (t && t.el && t.el.isConnected) {
      const r = t.el.getBoundingClientRect();
      if (r.right + 12 + pw < innerWidth) { left = r.right + 12; top = r.top; }
      else if (r.left - 12 - pw > 0) { left = r.left - 12 - pw; top = r.top; }
      else { left = r.right - pw; top = r.bottom + 10; if (top + ph > innerHeight - 8) top = r.top - ph - 10; }
    } else { left = innerWidth - pw - 16; top = 16; }
    P.style.left = clamp(left, 8, innerWidth - pw - 8) + 'px';
    P.style.top = clamp(top, 8, innerHeight - ph - 8) + 'px';
  }

  function providerLabel() {
    const p = CIA.PROVIDERS[settings.aiProvider] || {};
    const cfg = (settings.providers || {})[settings.aiProvider] || {};
    return (p.name || 'IA').replace(/ \(.*\)/, '') + (cfg.model ? ' · ' + cfg.model : '') + (p.local ? ' · local' : '');
  }

  async function runRewrite() {
    const st = panelState;
    const t = st.target;
    if (t && t.scope === 'all' && t.el.isConnected) {
      // Siempre el texto actual, no el de cuando se abrió el panel
      t.original = getText({ el: t.el, kind: t.kind });
      t.end = t.original.length;
      if (t.kind === 'ce' && t.el.querySelector(RICH_CONTENT)) {
        st.result = null;
        st.error = 'Este campo tiene imágenes, enlaces, listas, firma o texto citado que se perderían. Selecciona solo el texto que quieres reescribir.';
        renderPanel();
        return;
      }
    }
    if (!t || !t.original.trim()) { st.error = 'No hay texto para reescribir.'; renderPanel(); return; }
    const my = ++st.req;
    st.loading = true; st.error = null; st.result = null;
    renderPanel();
    const res = await send({ type: 'rewrite', text: t.original, mode: st.mode, level: st.level });
    if (my !== st.req || !st.open) return;
    st.loading = false;
    if (!res.ok) st.error = res.error;
    else st.result = res.text;
    renderPanel();
  }

  async function acceptRewrite() {
    const st = panelState;
    const t = st.target;
    if (!t || st.result == null) return;
    const live = { el: t.el, kind: t.kind };
    if (!t.el.isConnected) { showToast('El campo de texto ya no existe en la página.', null, 3000); return; }
    const cur = getText(live);
    const before = snapshot(live);
    if (t.scope === 'all') {
      if (cur !== t.original) {
        st.result = null;
        st.error = 'El texto cambió mientras se reescribía y no se reemplazó, para no perder lo nuevo. Pulsa Reintentar para reescribir la versión actual.';
        renderPanel();
        return;
      }
      closePanel();
      if (!(await replaceAllText(live, st.result))) { showToast(EDITOR_REJECTED, undoAction(live, before, 1), 8000); scheduleCheck(200); return; }
    } else {
      let s = t.start;
      if (cur.slice(t.start, t.end) !== t.original) {
        s = cur.indexOf(t.original);
        if (s < 0) { showToast('El texto cambió; vuelve a seleccionarlo.', null, 3000); return; }
      }
      closePanel();
      if (!(await replaceRange(live, s, s + t.original.length, st.result))) { showToast(EDITOR_REJECTED, undoAction(live, before, 1), 8000); scheduleCheck(200); return; }
    }
    send({ type: 'stat', field: 'humanized', n: 1 });
    showToast('Texto reemplazado', undoAction(live, before, 1), 6000);
    scheduleCheck(200);
  }

  async function correctAll() {
    const t = active || (panelState.target && panelState.target.el.isConnected ? { el: panelState.target.el, kind: panelState.target.kind } : null);
    if (!t) return;
    const before = snapshot(t);
    const list = errors.filter((e) => e.type !== 'estilo' && e.suggestions.length).sort((a, b) => b.offset - a.offset);
    if (!list.length) { showToast('No hay errores de ortografía o gramática.', null, 2500); return; }
    let n = 0;
    for (const e of list) {
      const cur = getText(t);
      if (cur.substr(e.offset, e.length) !== e.original) continue;
      if (!(await replaceRange(t, e.offset, e.offset + e.length, e.suggestions[0]))) {
        showToast(EDITOR_REJECTED, undoAction(t, before, n + 1), 8000);
        scheduleCheck(150);
        return;
      }
      n++;
    }
    send({ type: 'stat', field: 'corrections', n });
    showToast(n + (n === 1 ? ' corrección aplicada' : ' correcciones aplicadas'), undoAction(t, before, n), 6000);
    scheduleCheck(150);
    if (panelState.open) renderPanel();
  }

  function tokenize(s) { return s.match(/\s+|[^\s]+/g) || []; }

  function diffNodes(a, b) {
    const A = tokenize(a), B = tokenize(b);
    if (A.length * B.length > 1500000) return [h('span', { class: 'ins', text: b })];
    const n = A.length, m = B.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
    const out = [];
    let i = 0, j = 0, bufType = null, buf = '';
    const push = (type, s) => {
      if (type !== bufType) { flush(); bufType = type; }
      buf += s;
    };
    const flush = () => {
      if (!buf) return;
      out.push(bufType === 'same' ? document.createTextNode(buf) : h('span', { class: bufType, text: buf }));
      buf = '';
    };
    while (i < n && j < m) {
      if (A[i] === B[j]) { push('same', A[i]); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { push('del', A[i]); i++; }
      else { push('ins', B[j]); j++; }
    }
    while (i < n) push('del', A[i++]);
    while (j < m) push('ins', B[j++]);
    flush();
    return out;
  }

  function renderPanel() {
    if (!ui) return;
    const st = panelState;
    const P = ui.panel;
    const t = st.target;
    const btn = (label, cls, fn, icon, disabled) => {
      const b = h('button', { class: cls, type: 'button', disabled: !!disabled }, icon ? [svg(icon, 15), label] : [label]);
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', fn);
      return b;
    };

    const header = h('div', { class: 'ph' }, [
      h('div', { class: 'brand' }, [h('span', { class: 'logo' }, [svg(ICONS.check, 16)]), 'CorrectorIA']),
      h('span', { class: 'pill', title: providerLabel(), text: providerLabel() }),
      btn('', 'x', closePanel, ICONS.close)
    ]);
    header.lastChild.setAttribute('aria-label', 'Cerrar');

    const body = h('div', { class: 'pb' });
    const isSel = t && t.scope === 'sel';
    const modeName = st.mode === 'humanizar' ? 'humanizado' : (CIA.MODES[st.mode] || st.mode).toLowerCase();

    if (!isSel) {
      const fixable = errors.filter((e) => e.type !== 'estilo' && e.suggestions.length).length;
      body.appendChild(h('div', { class: 'big' }, [
        btn('Corregir todo (' + fixable + ')', 'bigbtn', correctAll, null, !fixable),
        btn('Reemplazar todo (' + modeName + ')', 'bigbtn hum', runRewrite),
        btn('Traducir todo (' + settings.translateTo + ')', 'bigbtn wide', () => { st.mode = 'traducir'; runRewrite(); })
      ]));
    } else {
      body.appendChild(h('div', { class: 'msg', text: 'Texto seleccionado: “' + (t.original.length > 80 ? t.original.slice(0, 80) + '…' : t.original) + '”' }));
    }

    // Modos
    const modes = Object.assign({}, CIA.MODES);
    if (isSel) { modes.resumir = 'Resumir'; modes.traducir = 'Traducir'; modes.corregir = 'Corregir'; }
    const chips = h('div', { class: 'chips' }, Object.entries(modes).map(([k, v]) => btn(v, 'chip' + (st.mode === k ? ' on' : ''), () => {
      st.mode = k;
      if (st.result || st.loading || st.error || isSel) runRewrite(); else renderPanel();
    })));
    body.append(h('div', { class: 'lbl', text: 'Modo' }), chips);

    const range = h('input', { type: 'range', min: '1', max: '3', step: '1', value: String(st.level || 2), 'aria-label': 'Nivel de cambio' });
    range.addEventListener('change', () => { st.level = Number(range.value); if (st.result) runRewrite(); });
    body.appendChild(h('div', { class: 'lvl' }, [h('span', { class: 'lbl', text: 'Cambio' }), 'Poco', range, 'Mucho']));

    if (st.loading) {
      body.appendChild(h('div', { class: 'loading' }, [h('span', { class: 'spinner' }), 'Reescribiendo con ' + providerLabel() + '…']));
    } else if (st.error) {
      body.appendChild(h('div', { class: 'error', text: st.error }));
      body.appendChild(h('div', { class: 'row' }, [btn('Abrir opciones', 'btn', () => send({ type: 'openOptions' })), btn('Reintentar', 'btn pri', runRewrite, ICONS.refresh)]));
    } else if (st.result != null) {
      body.append(
        h('div', { class: 'lbl', text: 'Vista previa de cambios' }),
        h('div', { class: 'preview' }, diffNodes(t.original, st.result)),
        h('div', { class: 'legend' }, [
          h('span', {}, [h('span', { class: 'sw', style: 'background:var(--del-bg)' }), 'Se quita']),
          h('span', {}, [h('span', { class: 'sw', style: 'background:var(--ins-bg)' }), 'Se añade'])
        ])
      );
    } else if (!isSel) {
      // Lista de sugerencias
      body.appendChild(h('div', { class: 'lbl', text: 'Sugerencias' }));
      if (status === 'error') body.appendChild(h('div', { class: 'error', text: statusMsg }));
      else if (status === 'busy') body.appendChild(h('div', { class: 'loading' }, [h('span', { class: 'spinner' }), 'Revisando…']));
      else if (checkedText === null && active && getText(active).trim()) {
        body.appendChild(h('div', { class: 'msg', text: 'Tu motor de corrección está en línea: este texto aún no se ha enviado.' }));
        body.appendChild(h('div', { class: 'row' }, [btn('Revisar ahora', 'btn pri', () => runCheck(), ICONS.check)]));
      }
      else if (!errors.length) body.appendChild(h('div', { class: 'empty' }, [svg(ICONS.check, 16), 'Todo bien: no se encontraron errores.']));
      else {
        body.appendChild(h('div', { class: 'errs' }, errors.slice().sort((a, b) => a.offset - b.offset).slice(0, 40).map((e) => btn('', 'erri', async () => {
          if (await applyError(e)) { scheduleCheck(100); }
        }))));
        const items = body.querySelectorAll('.erri');
        errors.slice().sort((a, b) => a.offset - b.offset).slice(0, 40).forEach((e, k) => {
          const b = items[k];
          b.replaceChildren(
            h('span', { class: 'dot', style: 'background:var(--' + (e.type === 'ortografia' ? 'red' : e.type === 'gramatica' ? 'blue' : 'purple') + ')' }),
            h('span', { class: 'o', text: e.original }),
            svg(ICONS.arrow, 13),
            h('span', { class: 'n', text: e.suggestions[0] || '—' })
          );
          b.title = e.message || '';
        });
      }
      body.appendChild(h('div', { class: 'msg', text: 'Autocorrección ' + (settings.autoCorrect ? 'encendida' : 'apagada') + ' · Alt+Shift+A para cambiar' }));
    }

    const footer = h('div', { class: 'pf' });
    if (st.result != null && !st.loading) {
      footer.append(
        btn('Cancelar', 'btn link', closePanel),
        btn('Regenerar', 'btn', runRewrite, ICONS.refresh),
        btn('Aceptar y reemplazar', 'btn pri', acceptRewrite, ICONS.check)
      );
    } else {
      footer.append(btn('Opciones', 'btn link', () => send({ type: 'openOptions' })), btn('Cerrar', 'btn', closePanel));
    }

    P.replaceChildren(header, body, footer);
    P.classList.remove('hidden');
    positionPanel();
  }

  /* =====================================================================
   * Avisos
   * ===================================================================*/

  let toastTimer = null;
  function showToast(text, action, ms) {
    ensureUI();
    const T = ui.toast;
    const parts = [h('span', { text })];
    if (action) {
      const b = h('button', { class: 'btn', type: 'button', text: action.text });
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => { T.classList.add('hidden'); action.fn(); });
      parts.push(b);
    }
    T.replaceChildren(...parts);
    T.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => T.classList.add('hidden'), ms || 3500);
  }

  /* =====================================================================
   * Eventos
   * ===================================================================*/

  document.addEventListener('focusin', (e) => {
    if (isOurs(e)) return;
    const t = resolveEditable(e.composedPath()[0]);
    if (t) activate(t);
  }, true);

  document.addEventListener('input', (e) => {
    if (suppressInput || isOurs(e)) return;
    const t = resolveEditable(e.composedPath()[0]);
    if (!t) return;
    if (!active || active.el !== t.el) activate(t);
    // Lo pegado se subraya pero no se autocorrige: suele traer nombres, enlaces o texto ajeno
    lastInputWasTyping = !e.inputType || /^insert(Text|CompositionText|LineBreak|Paragraph)?$/.test(e.inputType);
    hideCard();
    hideMenu();
    render(true);
    scheduleCheck();
  }, true);

  document.addEventListener('compositionstart', () => { composing = true; }, true);
  document.addEventListener('compositionend', () => { composing = false; scheduleCheck(); }, true);

  document.addEventListener('mousedown', (e) => {
    if (isOurs(e)) return;
    lastMouse = { x: e.clientX, y: e.clientY };
    hideMenu();
    if (ui && !ui.card.classList.contains('hidden')) hideCard(), render(true);
    if (panelState.open && !(active && e.composedPath().includes(active.el))) {
      if (panelState.result == null && !panelState.loading) closePanel();
    }
  }, true);

  document.addEventListener('mouseup', (e) => {
    if (isOurs(e) || !active) return;
    lastMouse = { x: e.clientX, y: e.clientY };
    if (!e.composedPath().includes(active.el)) return;
    // ¿Clic sobre un subrayado?
    const hit = rects.find((r) => e.clientX >= r.x - 1 && e.clientX <= r.x + r.w + 1 && e.clientY >= r.y - 2 && e.clientY <= r.y + r.h + 3);
    setTimeout(() => {
      if (!active) return;
      const so = getSelectionOffsets(active);
      if (so && so.end - so.start >= 3) { hideCard(); maybeShowMenu(); }
      else if (hit) showCard(hit.err);
    }, 10);
  }, true);

  document.addEventListener('keyup', (e) => {
    if (!active || isOurs(e)) return;
    if (e.shiftKey && /Arrow|Home|End/.test(e.key)) maybeShowMenu();
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && ui) {
      if (!ui.card.classList.contains('hidden')) { hideCard(); render(true); }
      else if (panelState.open) closePanel();
      hideMenu();
    }
  }, true);

  window.addEventListener('scroll', () => { hideMenu(); schedulePosition(); }, true);
  window.addEventListener('resize', schedulePosition);

  // Mensajes del service worker (atajos y avisos)
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'toast') {
      if (IS_TOP) showToast(msg.text, null, 2500);
      return;
    }
    if (msg.type !== 'command' || !document.hasFocus()) return;
    // hasFocus también es cierto en la página padre: si el foco está en un iframe, responde solo ese marco
    if (/^I?FRAME$/.test((document.activeElement || {}).tagName || '')) return;
    let t = active && (isFocused(active) || (panelState.open && panelState.target && panelState.target.el === active.el)) ? active : null;
    if (!t) {
      t = resolveEditable(deepActiveElement());
      if (t) { activate(t); t = active; }
    }
    if (!t) { showToast('Haz clic en un campo de texto primero.', null, 2500); return; }
    if (msg.name === 'correct-all') { correctAll(); return; }
    if (msg.name === 'humanize') {
      const so = getSelectionOffsets(t);
      const text = getText(t);
      if (so && so.end - so.start >= 3) openPanel({ el: t.el, kind: t.kind, scope: 'sel', start: so.start, end: so.end, original: text.slice(so.start, so.end) }, 'humanizar');
      else openPanel(currentTarget(), 'humanizar');
    }
  });

  // Seguir campos que desaparecen o se mueven
  setInterval(() => {
    if (active && !active.el.isConnected) deactivate();
    else if (active) schedulePosition();
  }, 1500);
})();
