(async () => {
  const $ = (id) => document.getElementById(id);
  let s = await CIA.getSettings();

  let savedTimer = null;
  async function save(patch) {
    s = await CIA.saveSettings(patch);
    flashSaved();
  }

  function flashSaved() {
    const el = $('saved');
    el.textContent = 'Guardado';
    el.classList.add('on');
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => el.classList.remove('on'), 1400);
  }

  // Para listas: parte siempre del valor guardado, no de la copia de esta página
  async function changeList(field, change) {
    s = await CIA.updateSettings((cur) => Object.assign({}, cur, { [field]: change(cur[field]) }));
    flashSaved();
  }

  function setResult(el, ok, text) {
    el.textContent = text;
    el.className = 'result ' + (ok === true ? 'ok' : ok === false ? 'bad' : '');
  }

  function send(msg) {
    return new Promise((resolve) => chrome.runtime.sendMessage(msg, (r) => resolve(r || { ok: false, error: chrome.runtime.lastError ? chrome.runtime.lastError.message : 'Sin respuesta' })));
  }

  /* ---- General ---- */
  $('autoCorrect').checked = s.autoCorrect;
  $('showSelectionMenu').checked = s.showSelectionMenu;
  $('language').value = s.language;
  $('translateTo').value = s.translateTo;
  $('autoCorrect').addEventListener('change', (e) => save({ autoCorrect: e.target.checked }));
  $('showSelectionMenu').addEventListener('change', (e) => save({ showSelectionMenu: e.target.checked }));
  $('language').addEventListener('change', (e) => save({ language: e.target.value }));
  $('translateTo').addEventListener('change', (e) => save({ translateTo: e.target.value.trim() || 'inglés' }));

  /* ---- Motor de corrección ---- */
  const engines = $('engines');
  for (const [k, v] of Object.entries(CIA.CHECK_ENGINES)) {
    const lab = document.createElement('label');
    lab.className = 'radio';
    const inp = document.createElement('input');
    inp.type = 'radio'; inp.name = 'engine'; inp.value = k; inp.checked = s.checkEngine === k;
    inp.addEventListener('change', () => save({ checkEngine: k }));
    const tag = document.createElement('span');
    tag.className = 'tag' + (v.local ? ' local' : '');
    tag.textContent = v.local === true ? 'Local' : v.local === false ? 'En línea' : 'Según proveedor';
    lab.append(inp, document.createTextNode(v.name), tag);
    engines.appendChild(lab);
  }
  $('ltLocalUrl').value = s.ltLocalUrl;
  $('ltLocalUrl').addEventListener('change', (e) => save({ ltLocalUrl: e.target.value.trim() || 'http://localhost:8081' }));
  $('testLt').addEventListener('click', async () => {
    // Este botón está junto a la URL local: siempre prueba ese servidor
    const r = $('ltResult');
    setResult(r, null, 'Probando ' + CIA.CHECK_ENGINES['lt-local'].name + '…');
    const res = await send({ type: 'testLanguageTool', engine: 'lt-local', url: $('ltLocalUrl').value.trim() });
    if (res.ok) setResult(r, true, 'Funciona (' + res.ms + ' ms). Detectó ' + res.found + ' error(es) en la frase de prueba.');
    else setResult(r, false, res.error);
  });

  /* ---- Proveedor IA ---- */
  const provSel = $('aiProvider');
  for (const [k, v] of Object.entries(CIA.PROVIDERS)) {
    const o = document.createElement('option');
    o.value = k; o.textContent = v.name;
    provSel.appendChild(o);
  }

  function showProvider() {
    const id = s.aiProvider;
    const meta = CIA.PROVIDERS[id];
    const cfg = s.providers[id] || {};
    provSel.value = id;
    $('pUrl').value = cfg.url || meta.url;
    $('pKey').value = cfg.key || '';
    $('pModel').value = cfg.model || '';
    $('pModel').placeholder = id === 'lmstudio' ? 'Vacío = el modelo cargado en LM Studio' : 'Nombre del modelo';
    $('keyField').style.display = meta.needsKey || id === 'custom' ? '' : 'none';
    const b = $('localBadge');
    b.className = 'badge' + (meta.local ? ' local' : '');
    b.textContent = id === 'custom'
      ? 'Personalizado: es local si la URL es de tu PC (localhost) y en línea si es un servidor externo.'
      : meta.local ? 'Local: tu texto no sale de tu PC.' : 'En línea: el texto se envía a ' + meta.name + '.';
    $('ollamaHelp').style.display = id === 'ollama' ? '' : 'none';
    $('lmHelp').style.display = id === 'lmstudio' ? '' : 'none';
    $('modelList').replaceChildren();
    setResult($('aiResult'), null, '');
  }
  showProvider();

  provSel.addEventListener('change', async (e) => { await save({ aiProvider: e.target.value }); showProvider(); });
  const provPatch = (field, value) => save({ providers: { [s.aiProvider]: { [field]: value } } });
  $('pUrl').addEventListener('change', (e) => provPatch('url', e.target.value.trim()));
  $('pKey').addEventListener('change', (e) => provPatch('key', e.target.value.trim()));
  $('pModel').addEventListener('change', (e) => provPatch('model', e.target.value.trim()));
  $('showKey').addEventListener('click', () => {
    const k = $('pKey');
    k.type = k.type === 'password' ? 'text' : 'password';
    $('showKey').textContent = k.type === 'password' ? 'Mostrar' : 'Ocultar';
  });

  const currentOverride = () => ({ url: $('pUrl').value.trim(), key: $('pKey').value.trim(), model: $('pModel').value.trim() });

  $('detect').addEventListener('click', async () => {
    const r = $('aiResult');
    setResult(r, null, 'Buscando modelos…');
    const res = await send({ type: 'listModels', provider: s.aiProvider, override: currentOverride() });
    if (!res.ok) return setResult(r, false, res.error);
    const dl = $('modelList');
    dl.replaceChildren(...res.models.map((m) => { const o = document.createElement('option'); o.value = m; return o; }));
    if (!res.models.length) return setResult(r, false, 'No se encontraron modelos.');
    const current = $('pModel').value;
    if (res.models.includes(current)) {
      setResult(r, true, res.models.length + ' modelos encontrados. Haz clic en el campo Modelo para elegir.');
      return;
    }
    // El modelo actual no está disponible: se usa el recomendado o se vacía el campo para que se vea toda la lista
    const recommended = CIA.PROVIDERS[s.aiProvider].model;
    const next = res.models.includes(recommended) ? recommended : (current ? '' : res.models[0]);
    $('pModel').value = next;
    provPatch('model', next);
    setResult(r, true, res.models.length + ' modelos encontrados. ' + (next ? 'Se seleccionó ' + next + '.' : 'Haz clic en el campo Modelo para elegir.'));
  });

  $('testAi').addEventListener('click', async () => {
    const r = $('aiResult');
    const btn = $('testAi');
    btn.disabled = true;
    await save({ providers: { [s.aiProvider]: currentOverride() } });
    setResult(r, null, 'Probando conexión…');
    const res = await send({ type: 'testProvider', provider: s.aiProvider });
    btn.disabled = false;
    if (res.ok) setResult(r, true, 'Conectado (' + res.ms + ' ms). Respuesta: ' + res.reply);
    else setResult(r, false, res.error);
  });

  /* ---- Reescritura ---- */
  const modeSel = $('defaultMode');
  for (const [k, v] of Object.entries(CIA.MODES)) {
    const o = document.createElement('option'); o.value = k; o.textContent = v; modeSel.appendChild(o);
  }
  modeSel.value = s.defaultMode;
  modeSel.addEventListener('change', (e) => save({ defaultMode: e.target.value }));
  $('level').value = s.level;
  $('level').addEventListener('change', (e) => save({ level: Number(e.target.value) }));

  /* ---- Listas ---- */
  function renderList(ul, items, onRemove, emptyText) {
    if (!items.length) {
      const li = document.createElement('li'); li.className = 'none'; li.textContent = emptyText;
      ul.replaceChildren(li); return;
    }
    ul.replaceChildren(...items.map((w) => {
      const li = document.createElement('li');
      li.append(document.createTextNode(w));
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = '×'; b.setAttribute('aria-label', 'Quitar ' + w);
      b.addEventListener('click', () => onRemove(w));
      li.appendChild(b);
      return li;
    }));
  }

  function renderDict() {
    renderList($('dictList'), s.dictionary, async (w) => { await changeList('dictionary', (l) => l.filter((x) => x !== w)); renderDict(); }, 'Tu diccionario está vacío.');
  }
  function renderSites() {
    renderList($('siteList'), s.disabledSites, async (w) => { await changeList('disabledSites', (l) => l.filter((x) => x !== w)); renderSites(); }, 'Funciona en todos los sitios.');
  }
  renderDict(); renderSites();

  $('dictForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const w = $('dictWord').value.trim();
    if (w) await changeList('dictionary', (l) => (l.includes(w) ? l : l.concat([w])));
    $('dictWord').value = '';
    renderDict();
  });
  $('siteForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    let w = $('siteName').value.trim().toLowerCase();
    try { if (/^https?:\/\//.test(w)) w = new URL(w).hostname; } catch (err) { /* nada */ }
    w = w.replace(/^www\./, '').replace(/\/.*$/, '');
    if (w) await changeList('disabledSites', (l) => (l.includes(w) ? l : l.concat([w])));
    $('siteName').value = '';
    renderSites();
  });

  /* ---- Atajos ---- */
  $('shortcuts').addEventListener('click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));

  /* ---- Copia de seguridad ---- */
  $('export').addEventListener('click', () => {
    const data = Object.assign({}, s);
    delete data.stats;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'correctoria-config.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  $('importFile').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
      if (!Object.keys(data).some((k) => Object.prototype.hasOwnProperty.call(CIA.DEFAULTS, k))) throw new Error();
      const next = CIA.sanitizeSettings(data);
      // Un archivo ajeno podría desviar tu texto o tus claves a otro servidor
      const urls = Object.keys(next.providers).filter((id) => next.providers[id].url !== CIA.DEFAULTS.providers[id].url)
        .map((id) => CIA.PROVIDERS[id].name + ': ' + next.providers[id].url);
      if (urls.length && !confirm('Este archivo envía tu texto a estas direcciones:\n\n' + urls.join('\n') + '\n\n¿Importarlo?')) { e.target.value = ''; return; }
      await chrome.storage.local.set({ settings: next });
      location.reload();
    } catch (err) {
      e.target.value = '';
      alert('El archivo no es una configuración válida de CorrectorIA.');
    }
  });
  $('reset').addEventListener('click', async () => {
    if (!confirm('¿Restablecer toda la configuración? Se borrarán tus claves API, diccionario y sitios desactivados.')) return;
    await chrome.storage.local.set({ settings: CIA.DEFAULTS });
    location.reload();
  });
})();
