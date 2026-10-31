(async () => {
  const $ = (id) => document.getElementById(id);
  let host = '';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url && /^https?:/.test(tab.url)) host = new URL(tab.url).hostname;
  } catch (e) { /* sin pestaña */ }

  const fill = (sel, obj, val) => {
    sel.replaceChildren(...Object.entries(obj).map(([k, v]) => {
      const o = document.createElement('option');
      o.value = k; o.textContent = typeof v === 'string' ? v : v.name;
      return o;
    }));
    sel.value = val;
  };

  async function render() {
    const s = await CIA.getSettings();
    $('auto').checked = !!s.autoCorrect;
    const help = $('autoHelp');
    help.textContent = s.autoCorrect
      ? 'Encendida: corrige sola la ortografía mientras escribes. Puedes deshacer cada cambio.'
      : 'Apagada: solo subraya y te da opciones para escoger: corregir o reemplazar todo humanizado.';
    help.classList.toggle('on', !!s.autoCorrect);

    $('host').textContent = host || 'Página no compatible';
    $('site').checked = !!host && !CIA.isSiteDisabled(host, s.disabledSites);
    $('site').disabled = !host;

    fill($('engine'), CIA.CHECK_ENGINES, s.checkEngine);
    fill($('provider'), CIA.PROVIDERS, s.aiProvider);
    fill($('mode'), CIA.MODES, s.defaultMode);

    const st = CIA.statsToday(s);
    $('sc').textContent = st.corrections || 0;
    $('sh').textContent = st.humanized || 0;
  }

  $('auto').addEventListener('change', async (e) => { await CIA.saveSettings({ autoCorrect: e.target.checked }); render(); });
  $('site').addEventListener('change', async (e) => {
    const off = !e.target.checked;
    await CIA.updateSettings((s) => {
      // Al reactivar se quita también la regla del dominio padre; al desactivar se guarda sin "www."
      const list = s.disabledSites.filter((d) => !CIA.isSiteDisabled(host, [d]));
      if (off) list.push(host.replace(/^www\./, ''));
      return Object.assign({}, s, { disabledSites: list });
    });
    render();
  });
  $('engine').addEventListener('change', (e) => CIA.saveSettings({ checkEngine: e.target.value }));
  $('provider').addEventListener('change', (e) => CIA.saveSettings({ aiProvider: e.target.value }));
  $('mode').addEventListener('change', (e) => CIA.saveSettings({ defaultMode: e.target.value }));
  $('opts').addEventListener('click', (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); });

  $('version').textContent = 'v' + chrome.runtime.getManifest().version;
  render();
})();
