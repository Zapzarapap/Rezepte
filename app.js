/* Oberfläche und Speicherung (localStorage auf diesem Gerät, optional Geräte-Sync) */
(() => {
  'use strict';
  const KEY = 'rezeptbuch.v1';
  const SYNC_KEY = 'rezeptbuch.sync';
  const SYNC_URL = 'https://rezepte-sync.justmyshittyaccoounts.workers.dev';
  const view = document.getElementById('view');
  const fileInput = document.getElementById('file');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lines = s => s.split('\n').map(x => x.trim()).filter(Boolean);
  const byTitle = (a, b) => a.title.localeCompare(b.title, 'de');

  let recipes = [], meta = {}, broken = false;
  let group = '', query = '';
  const picked = new Set();      // gewählte Tags
  const session = {};            // abgehakte Zeilen und Portionen je Rezept
  let dirty = false, lastHash = '';
  let filterOpen = false;
  let draft = null;              // Vorschlag aus "Entdecken"
  let cfg = {};                  // Sync-Einstellungen: { code, last }
  try { cfg = JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch (e) { cfg = {}; }
  let syncing = false, again = false, applying = false, syncTimer = 0, syncError = '';

  function load() {
    const raw = localStorage.getItem(KEY);
    if (!raw) { recipes = []; meta = {}; return; }
    try {
      const d = JSON.parse(raw);
      recipes = d.recipes.map(RB.normalize);
      meta = d.meta || {};
    } catch (e) {
      // Defekte Daten nie überschreiben, ohne eine Kopie zu behalten
      localStorage.setItem(KEY + '.defekt', raw);
      broken = true; recipes = []; meta = {};
    }
  }

  function save(next = recipes, nextMeta = { ...meta, changed: Date.now() }) {
    // Gelöschte Rezepte merken, damit der Sync die Löschung auf andere Geräte überträgt
    const gone = recipes.filter(r => !next.some(x => x.id === r.id));
    if (gone.length) nextMeta = { ...nextMeta, deleted: { ...Object.fromEntries(gone.map(r => [r.id, Date.now()])), ...nextMeta.deleted } };
    try {
      localStorage.setItem(KEY, JSON.stringify({ recipes: next, meta: nextMeta }));
    } catch (e) {
      toast('Speichern fehlgeschlagen: Browserspeicher voll oder gesperrt.');
      return false;
    }
    recipes = next; meta = nextMeta;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    if (!applying && cfg.code) { clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(), 2000); }
    return true;
  }

  let toastTimer;
  function toast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.className = 'show';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.className = '', 5000);
  }

  function ask(title, text, buttons) {
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.innerHTML = `<h2>${esc(title)}</h2><p class="notes">${esc(text)}</p><form method="dialog" class="row">
        <button value="">Abbrechen</button>${buttons.map(b => `<button value="${b[0]}" class="${b[2] || ''}">${esc(b[1])}</button>`).join('')}</form>`;
      document.body.append(d);
      d.addEventListener('close', () => { d.remove(); resolve(d.returnValue); });
      d.showModal();
    });
  }

  /* ---------- Übersicht ---------- */

  const categories = () => [...new Set(recipes.map(r => r.category))].sort(RB.compareCategories);

  const groups = () => [...RB.GROUPS.map(g => g[0]), RB.OTHER].filter(g => recipes.some(r => RB.groupOf(r.category) === g));
  const chip = (attr, value, label, on) => `<button data-${attr}="${esc(value)}" aria-pressed="${on}">${esc(label)}</button>`;

  function renderHome() {
    if (group && !groups().includes(group)) group = '';
    view.innerHTML = `<header><h1 class="grow">Rezepte</h1><a class="btn" href="#/daten">Import / Export</a></header>` +
      (broken ? `<p class="danger">Die gespeicherten Daten waren nicht lesbar. Eine Kopie liegt im Browserspeicher unter "${KEY}.defekt". Importiere dein letztes Backup.</p>` : '') +
      `<a class="discover" href="#/entdecken/base"><strong>Entdecken</strong><span>Neues Gericht zusammenklicken oder würfeln</span></a>` +
      (recipes.length ? `<input type="search" id="q" placeholder="Rezept, Zutat oder Tag suchen" aria-label="Suchen" value="${esc(query)}">
        <h3>Was willst du essen?</h3><div class="tiles groups" id="groups"></div>
        <details class="filter" id="filter" ${filterOpen ? 'open' : ''}><summary></summary><div id="tags"></div></details>
        <div id="list"></div>`
        : `<div class="empty"><h2>Noch keine Rezepte</h2><p class="muted">Leg ein Rezept an oder importiere eine Datei.</p>
           <button class="primary" data-act="import">Datei importieren</button></div>`) +
      `<a class="btn primary fab" href="#/neu">+ Neues Rezept</a>`;
    if (!recipes.length) return;
    const filter = document.getElementById('filter');
    filter.addEventListener('toggle', () => { filterOpen = filter.open; });
    renderList();
  }

  function renderList() {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const inGroup = recipes.filter(r => !group || RB.groupOf(r.category) === group);
    // Tags ohne Treffer in dieser Oberkategorie abwählen
    const present = new Set(inGroup.flatMap(r => RB.tagList(r.tags)));
    picked.forEach(t => present.has(t) || picked.delete(t));
    const hasAll = r => { const t = RB.tagList(r.tags); return [...picked].every(x => t.includes(x)); };
    const hits = inGroup.filter(r => hasAll(r) &&
      terms.every(t => (r.title + ' ' + r.category + ' ' + r.tags + ' ' + r.ingredients).toLowerCase().includes(t))).sort(byTitle);
    // Nur Tags anbieten, mit denen noch etwas übrig bleibt
    const offered = RB.tagList([...picked, ...hits.flatMap(r => RB.tagList(r.tags))]);
    const rank = t => { const i = RB.TAGS.indexOf(t); return i < 0 ? RB.TAGS.length : i; };
    offered.sort((x, y) => rank(x) - rank(y) || x.localeCompare(y, 'de'));

    const active = document.activeElement;
    const keepFocus = active && active.closest('#groups, #tags') ? { ...active.dataset } : null;
    document.getElementById('groups').innerHTML = ['', ...groups()].map(g => {
      const n = g ? recipes.filter(r => RB.groupOf(r.category) === g).length : recipes.length;
      return `<button data-group="${esc(g)}" aria-pressed="${g === group}"><span class="name">${esc(g || 'Alles')}</span><small>${n} ${n === 1 ? 'Rezept' : 'Rezepte'}</small></button>`;
    }).join('');

    // Eigene Tags kommen zur letzten Gruppe
    const rows = RB.TAG_GROUPS.map(([name, tags], i) => {
      const own = i === RB.TAG_GROUPS.length - 1 ? offered.filter(t => !RB.TAGS.includes(t)) : [];
      const here = offered.filter(t => tags.includes(t) || own.includes(t));
      return here.length ? `<h3>${esc(name)}</h3><div class="chips tags">${here.map(t => chip('tag', t, t, picked.has(t))).join('')}</div>` : '';
    }).join('');
    const filter = document.getElementById('filter');
    filter.hidden = !offered.length;
    filter.querySelector('summary').innerHTML = `<span><strong>Filtern</strong><small>${picked.size ? esc([...picked].join(', ')) : 'nach Basis, Protein und mehr'}</small></span>`;
    filter.classList.toggle('active', !!picked.size);
    document.getElementById('tags').innerHTML = rows + (picked.size ? '<button class="reset" data-act="clear">Filter zurücksetzen</button>' : '');
    if (keepFocus) {
      const again = [...view.querySelectorAll('#groups button, #tags button')].find(b => b.dataset.group === keepFocus.group && b.dataset.tag === keepFocus.tag);
      if (again) again.focus({ preventScroll: true });
    }

    const card = r => `<li><a href="#/r/${r.id}"><strong>${esc(r.title)}</strong><span class="muted">${esc([r.time, r.servings && portionLabel(r.servings), effortLabel(r.effort)].filter(Boolean).join(' · '))}</span>${r.tags ? `<span class="muted tagline">${esc(RB.tagList(r.tags).join(' · '))}</span>` : ''}</a></li>`;
    const count = (picked.size || terms.length) && hits.length ? `<p class="muted">${hits.length} Treffer</p>` : '';
    document.getElementById('list').innerHTML = hits.length
      ? count + groups().map(g => {
        const inside = hits.filter(r => RB.groupOf(r.category) === g);
        if (!inside.length) return '';
        const subs = categories().filter(c => inside.some(r => r.category === c));
        return (group ? '' : `<h2 class="group">${esc(g)}</h2>`) + subs.map(c => {
          const rs = inside.filter(r => r.category === c);
          return `${c === g ? '' : `<h3>${esc(c)} <span class="muted">${rs.length}</span></h3>`}<ul class="cards">${rs.map(card).join('')}</ul>`;
        }).join('');
      }).join('')
      : '<p class="empty muted">Nichts gefunden.</p>';
  }

  const effortLabel = e => e ? `Aufwand ${'●'.repeat(+e)}${'○'.repeat(5 - e)}` : '';

  const portionLabel = s => /^\d+$/.test(s) ? `${s} ${s === '1' ? 'Portion' : 'Portionen'}` : s;

  /* ---------- Rezeptansicht ---------- */

  function listHTML(text, tag, factor = 1, done = new Set(), prefix = '') {
    let html = '', open = false, n = 0;
    lines(text).forEach((l, i) => {
      const g = RB.groupName(l);
      if (g !== null) {
        if (open) html += `</${tag}>`;
        open = false; n = 0; html += `<h3>${esc(g)}</h3>`; return;
      }
      if (!open) { html += `<${tag} class="check">`; open = true; }
      const key = prefix + i;
      const sub = prefix === 's' && l.startsWith('- ');
      const shown = sub ? l.slice(2) : prefix === 'z' ? RB.scaleLine(l, factor) : l;
      html += `<li tabindex="0" data-key="${key}" data-n="${sub ? '' : ++n}" class="${sub ? 'sub ' : ''}${done.has(key) ? 'done' : ''}"><span>${esc(shown)}</span></li>`;
    });
    return html + (open ? `</${tag}>` : '');
  }

  function renderRecipe(r) {
    const s = session[r.id] || (session[r.id] = { done: new Set(), portions: null });
    const base = /^\d+$/.test(r.servings) && +r.servings > 0 ? +r.servings : null;
    const now = base ? s.portions || base : null;
    view.innerHTML = `<header><a class="btn" href="#/">‹ Zurück</a><span class="grow"></span><a class="btn" href="#/bearbeiten/${r.id}">Bearbeiten</a></header>
      <h1>${esc(r.title)}</h1>
      <div class="muted">${esc([r.category, r.time, !base && r.servings, effortLabel(r.effort)].filter(Boolean).join(' · '))}</div>
      ${r.tags ? `<div class="row labels">${RB.tagList(r.tags).map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      ${r.hint ? `<p class="hint"><strong>Wichtig:</strong> ${esc(r.hint)}</p>` : ''}
      ${base ? `<div class="row portions"><button data-act="less" aria-label="Weniger Portionen">−</button><strong>${portionLabel(String(now))}</strong><button data-act="more" aria-label="Mehr Portionen">+</button></div>` : ''}
      ${r.ingredients ? `<h2>Zutaten</h2>${listHTML(r.ingredients, 'ul', base ? now / base : 1, s.done, 'z')}` : ''}
      ${r.steps ? `<h2>Zubereitung</h2>${listHTML(r.steps, 'ol', 1, s.done, 's')}` : ''}
      ${r.notes ? `<h2>Notizen</h2><p class="notes">${esc(r.notes)}</p>` : ''}
      <h2>Exportieren</h2>
      <div class="row"><button data-act="md" data-id="${r.id}">Markdown</button><button data-act="json" data-id="${r.id}">JSON</button><button data-act="pdf" data-id="${r.id}">PDF / Drucken</button></div>`;
  }

  /* ---------- Editor ---------- */

  function categoryOptions(selected) {
    const custom = categories().filter(c => RB.groupOf(c) === RB.OTHER);
    return [...RB.GROUPS, ...(custom.length ? [[RB.OTHER, custom]] : [])].map(([g, subs]) =>
      `<optgroup label="${esc(g)}">${subs.map(c => `<option ${c === selected ? 'selected' : ''}>${esc(c)}</option>`).join('')}</optgroup>`).join('');
  }

  // Vorschlags-Buttons passend zum Textfeld markieren
  function markTags(form) {
    const on = RB.tagList(form.elements.tags.value);
    form.querySelectorAll('[data-add]').forEach(b => b.setAttribute('aria-pressed', on.includes(b.dataset.add)));
  }

  function renderEditor(r, draft) {
    const v = r || draft || { title: '', category: '', servings: '', time: '', effort: '', hint: '', tags: '', ingredients: '', steps: '', notes: '' };
    const field = (name, label, extra = '') => `<label>${label}<input type="text" name="${name}" value="${esc(v[name])}" ${extra}></label>`;
    const area = (name, label, hint, rows) => `<label>${label}<small>${hint}</small><textarea name="${name}" rows="${rows}">${esc(v[name])}</textarea></label>`;
    view.innerHTML = `<header><a class="btn" href="${r ? '#/r/' + r.id : '#/'}">‹ Abbrechen</a><span class="grow"></span><button class="primary" form="edit">Speichern</button></header>
      <h1>${r ? 'Rezept bearbeiten' : 'Neues Rezept'}</h1>
      <form id="edit" data-id="${r ? r.id : ''}">
        ${field('title', 'Titel', 'required')}
        <label>Kategorie<select name="category" required><option value="">Bitte wählen</option>${categoryOptions(v.category)}</select></label>
        ${field('tags', 'Tags', 'placeholder="z. B. Reis, Hähnchen" autocomplete="off"')}
        <div class="row suggest">${RB.tagList([...RB.TAGS, ...recipes.flatMap(x => RB.tagList(x.tags))]).map(t => chip('add', t, t, RB.tagList(v.tags).includes(t)).replace('<button', '<button type="button"')).join('')}</div>
        <div class="two">${field('servings', 'Portionen / Menge', 'placeholder="4"')}${field('time', 'Zeit', 'placeholder="30 Min."')}</div>
        <label>Aufwand<select name="effort">${['', '1', '2', '3', '4', '5'].map(e => `<option value="${e}" ${e === v.effort ? 'selected' : ''}>${e ? effortLabel(e).slice(8) + '  ' + e + ' von 5' : 'keine Angabe'}</option>`).join('')}</select></label>
        ${field('hint', 'Wichtiger Hinweis', 'placeholder="Optional"')}
        ${area('ingredients', 'Zutaten', 'Eine pro Zeile, Menge vorne. Zwischenüberschrift z. B. "### Basics" oder "Sauce:"', 9)}
        ${area('steps', 'Zubereitung', 'Ein Schritt pro Zeile. Unterschritt mit "- " am Zeilenanfang', 9)}
        ${area('notes', 'Notizen', 'Optional', 3)}
      </form>
      ${r ? `<button class="danger" data-act="delete" data-id="${r.id}">Rezept löschen</button>` : ''}`;
  }

  /* ---------- Import / Export ---------- */

  function renderData() {
    const date = t => t ? new Date(t).toLocaleDateString('de-DE') : 'noch nie';
    const stale = recipes.length && (!meta.backup || meta.changed > meta.backup);
    view.innerHTML = `<header><a class="btn" href="#/">‹ Zurück</a></header><h1>Import / Export</h1>
      <section class="panel"><h2>Importieren</h2>
        <p>Backup (.json), Markdown (.md) oder Notion-Export (.zip). Du siehst vor dem Übernehmen, was passiert.</p>
        <button class="primary" data-act="import">Datei wählen</button></section>
      <section class="panel"><h2>Gesamte Sammlung (${recipes.length})</h2>
        <p class="muted">Letztes Backup: ${date(meta.backup)}${stale ? '. Seitdem gibt es nicht gesicherte Änderungen.' : ''}</p>
        <div class="row"><button class="primary" data-act="json">Backup (JSON)</button><button data-act="md">Markdown</button><button data-act="pdf">PDF / Drucken</button></div></section>
      ${syncPanel()}
      <p class="muted">Ohne Geräte-Sync liegen die Rezepte nur in diesem Browser. Wenn du Websitedaten löschst, sind sie dort weg. Sichere die Sammlung nach Änderungen als JSON.</p>`;
  }

  /* ---------- Geräte-Sync (kleiner Cloudflare-Worker, ein geheimer Code pro Sammlung) ---------- */

  const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';   // 31 Zeichen, ohne verwechselbare
  const cleanCode = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const showCode = c => c.match(/.{1,5}/g).join('-');

  function newCode() {
    let out = '';
    while (out.length < 40) {
      for (const b of crypto.getRandomValues(new Uint8Array(64))) if (b < 248 && out.length < 40) out += ALPHABET[b % 31];
    }
    return out;
  }

  const saveCfg = () => localStorage.setItem(SYNC_KEY, JSON.stringify(cfg));

  function syncPanel() {
    if (!cfg.code) {
      return `<section class="panel"><h2>Geräte-Sync</h2>
        <p>Hält deine Rezepte auf mehreren Geräten gleich. Verbunden wird nur über einen langen geheimen Code.</p>
        <div class="row"><button class="primary" data-act="sync-new">Neuen Code erzeugen</button><button data-act="sync-join">Vorhandenen Code eingeben</button></div></section>`;
    }
    const status = syncError ? `Fehler: ${esc(syncError)}` : `Zuletzt synchronisiert: ${cfg.last ? new Date(cfg.last).toLocaleString('de-DE') : 'noch nie'}`;
    return `<section class="panel"><h2>Geräte-Sync</h2>
      <p class="muted">${status}</p>
      <div class="row"><button class="primary" data-act="sync-now">Jetzt synchronisieren</button><button data-act="sync-copy">Code kopieren</button><button class="danger" data-act="sync-off">Trennen</button></div>
      <details><summary class="muted">Code anzeigen</summary><p class="notes">${esc(showCode(cfg.code))}</p></details>
      <p class="muted">Mit dem Code verbindest du weitere Geräte. Wer ihn kennt, kann alle Rezepte lesen und ändern.</p></section>`;
  }

  async function syncApi(method, body) {
    const res = await fetch(SYNC_URL, {
      method,
      headers: { 'X-Sync-Code': cfg.code, 'X-App': 'rezepte', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 409) return { conflict: true };
    if (!res.ok) throw new Error(json.error || 'HTTP ' + res.status);
    return json;
  }

  // Server-Stand holen, mit dem lokalen zusammenführen, lokal übernehmen und zurückschreiben
  async function syncNow({ manual = false, join = false } = {}) {
    if (!cfg.code) return;
    if (syncing) { again = true; return; }
    syncing = true;
    let changedHere = false;
    try {
      for (let attempt = 0; attempt < 4; attempt++) {
        const remote = await syncApi('GET');
        if (join && attempt === 0 && !remote.data) {
          toast('Unter diesem Code liegen noch keine Daten. Falls du dich vertippt hast: Sync trennen und neu eingeben.');
        }
        const local = { recipes: [...recipes], deleted: meta.deleted || {} };
        const merged = RB.mergeData(local, remote.data || {});
        const sameRecipes = JSON.stringify(merged.recipes) === JSON.stringify([...recipes].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)));
        if (!sameRecipes || JSON.stringify(merged.deleted) !== JSON.stringify(meta.deleted || {})) {
          applying = true;
          try { save(merged.recipes, { ...meta, changed: sameRecipes ? meta.changed : Date.now(), deleted: merged.deleted }); } finally { applying = false; }
          changedHere = changedHere || !sameRecipes;
        }
        if (remote.data && JSON.stringify(merged) === JSON.stringify(remote.data)) break;
        const put = await syncApi('PUT', { data: merged, base: remote.updated_at });
        if (!put.conflict) break;
        if (attempt === 3) throw new Error('Gleichzeitige Änderungen, bitte nochmal versuchen');
      }
      cfg.last = Date.now(); saveCfg(); syncError = '';
      if (manual) toast('Synchronisiert.');
    } catch (e) {
      syncError = /Failed to fetch|NetworkError|Load failed/i.test(e.message) ? 'Keine Verbindung' : e.message;
      if (manual) toast('Sync fehlgeschlagen: ' + syncError);
    } finally {
      syncing = false;
      if (!dirty) { if (changedHere) route(); else if (location.hash === '#/daten') renderData(); }
      if (again) { again = false; syncNow(); }
    }
  }

  function askCode() {
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.innerHTML = `<h2>Sync-Code eingeben</h2><p class="notes">Den Code findest du auf dem anderen Gerät unter Import / Export. Die Rezepte dieses Geräts werden mit den gespeicherten zusammengeführt, nichts geht verloren.</p>
        <form method="dialog"><input type="text" name="code" autocomplete="off" autocapitalize="none" spellcheck="false" aria-label="Sync-Code">
        <div class="row"><button type="button" data-cancel>Abbrechen</button><button value="ok" class="primary">Verbinden</button></div></form>`;
      document.body.append(d);
      d.querySelector('[data-cancel]').addEventListener('click', () => d.close(''));
      d.addEventListener('close', () => {
        const v = d.returnValue === 'ok' ? cleanCode(d.querySelector('input').value) : '';
        d.remove(); resolve(v);
      });
      d.showModal();
    });
  }

  async function syncAction(act) {
    if (act === 'sync-new') {
      cfg = { code: newCode() }; saveCfg(); syncError = '';
      renderData();
      const copy = await ask('Dein Sync-Code', showCode(cfg.code) + '\n\nSpeichere ihn jetzt, z. B. im Passwortmanager. Mit ihm verbindest du weitere Geräte. Wer ihn kennt, hat Zugriff auf alle Rezepte.', [['copy', 'Kopieren', 'primary']]);
      if (copy) navigator.clipboard.writeText(showCode(cfg.code)).then(() => toast('Code kopiert.'), () => {});
      await syncNow({ manual: true });
    } else if (act === 'sync-join') {
      const code = await askCode();
      if (!code) return;
      if (code.length < 32) return toast('Der Code ist zu kurz. Bitte komplett eingeben.');
      cfg = { code }; saveCfg(); syncError = '';
      await syncNow({ manual: true, join: true });
    } else if (act === 'sync-now') {
      await syncNow({ manual: true });
    } else if (act === 'sync-copy') {
      navigator.clipboard.writeText(showCode(cfg.code)).then(() => toast('Code kopiert.'), () => toast('Kopieren nicht möglich. Code unter "Code anzeigen" abschreiben.'));
    } else if (act === 'sync-off') {
      if (!await ask('Sync trennen?', 'Die Rezepte bleiben auf diesem Gerät. Die gespeicherte Kopie bleibt erhalten und lässt sich mit dem Code jederzeit wieder verbinden.', [['yes', 'Trennen', 'danger']])) return;
      cfg = {}; localStorage.removeItem(SYNC_KEY); syncError = '';
      renderData();
    }
    if (location.hash === '#/daten') renderData();
  }

  function download(name, content, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }

  function exportFile(format, id) {
    const list = id ? recipes.filter(r => r.id === id) : [...recipes].sort((a, b) => RB.compareCategories(a.category, b.category) || byTitle(a, b));
    if (!list.length) return toast('Noch keine Rezepte zum Exportieren.');
    if (format === 'pdf') return printList(list);
    const slug = id ? list[0].title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'Rezept'
      : 'Rezeptsammlung-' + new Date().toLocaleDateString('sv-SE');
    if (format === 'md') download(slug + '.md', RB.toMarkdown(list), 'text/markdown;charset=utf-8');
    else {
      download(slug + '.json', RB.toJSON(list), 'application/json');
      if (!id) { save(recipes, { ...meta, backup: Date.now() }); renderData(); }
    }
  }

  function printList(list) {
    document.getElementById('print').innerHTML = list.map(r => `<article><h1>${esc(r.title)}</h1>
      <p class="muted">${esc([r.category, r.time, r.servings && portionLabel(r.servings), effortLabel(r.effort)].filter(Boolean).join(' · '))}</p>
      ${r.hint ? `<p><strong>Wichtig:</strong> ${esc(r.hint)}</p>` : ''}
      ${r.ingredients ? '<h2>Zutaten</h2>' + listHTML(r.ingredients, 'ul', 1, new Set(), 'z') : ''}
      ${r.steps ? '<h2>Zubereitung</h2>' + listHTML(r.steps, 'ol', 1, new Set(), 's') : ''}
      ${r.notes ? `<h2>Notizen</h2><p class="notes">${esc(r.notes)}</p>` : ''}</article>`).join('');
    window.print();
  }

  const nameKey = r => (r.title + '\u0000' + r.category).toLowerCase();
  const content = r => JSON.stringify([r.title, r.category, r.servings, r.time, r.effort, r.hint, r.tags, r.ingredients, r.steps, r.notes]);

  async function importFiles(files) {
    const incoming = [], skipped = [], failed = [];
    for (const f of files) {
      try {
        const docs = /\.zip$/i.test(f.name) ? await RB.unzip(await f.arrayBuffer()) : [{ name: f.name, text: await f.text() }];
        for (const d of docs) {
          const res = RB.parseFile(d.name, d.text);
          incoming.push(...res.recipes);
          skipped.push(...res.skipped);
          if (!res.recipes.length && !res.skipped.length) failed.push(d.name.split('/').pop());
        }
      } catch (e) { failed.push(f.name); }
    }
    const some = a => a.slice(0, 8).join(', ') + (a.length > 8 ? ` und ${a.length - 8} weitere` : '');
    const problems = (skipped.length ? `\n\nOhne "Zutaten" oder "Zubereitung", daher übersprungen: ${some(skipped)}` : '') +
      (failed.length ? `\n\nNicht erkannt: ${some(failed)}` : '');
    if (!incoming.length) return ask('Keine Rezepte gefunden', 'Jedes Rezept braucht eine Überschrift und darunter "Zutaten" oder "Zubereitung".' + problems, []);

    // Zuordnung: gleiche ID (Backup), sonst gleicher Titel in gleicher Kategorie
    const next = [...recipes];
    let added = 0, updated = 0, same = 0, older = 0;
    for (const r of incoming) {
      let i = r.id ? next.findIndex(x => x.id === r.id) : -1;
      if (i < 0) i = next.findIndex(x => nameKey(x) === nameKey(r) && (!r.id || !incoming.some(y => y.id === x.id)));
      if (i < 0) { next.push({ ...r, id: r.id || RB.newId() }); added++; }
      else if (content(next[i]) === content(r)) same++;
      else if (r.id && next[i].updatedAt > r.updatedAt) older++;
      else { next[i] = { ...r, id: next[i].id }; updated++; }
    }
    const summary = `${incoming.length} Rezepte in der Datei.\n\nNeu: ${added}\nAktualisiert: ${updated}\nUnverändert: ${same}` +
      (older ? `\nBehalten, weil hier neuer: ${older}` : '') + problems;
    const buttons = [['merge', 'Zusammenführen', 'primary']];
    if (recipes.length) buttons.unshift(['replace', 'Alles ersetzen', 'danger']);
    const choice = await ask('Import prüfen', summary, buttons);
    if (!choice) return;
    let result = next;
    if (choice === 'replace') {
      const sure = await ask('Alles ersetzen?', `Deine ${recipes.length} Rezepte auf diesem Gerät werden gelöscht und durch ${incoming.length} aus der Datei ersetzt. Das lässt sich nicht rückgängig machen.`, [['yes', 'Ersetzen', 'danger']]);
      if (!sure) return;
      result = incoming.map(r => ({ ...r, id: r.id || RB.newId() }));
    }
    // Früher gelöschte Rezepte, die wieder importiert werden, sollen der Sync nicht erneut löschen
    const gone = meta.deleted || {};
    result = result.map(r => (gone[r.id] >= r.updatedAt ? { ...r, updatedAt: Date.now() } : r));
    if (save(result)) {
      broken = false; group = ''; query = ''; picked.clear();
      toast('Import abgeschlossen.');
      if (location.hash === '#/' || !location.hash) route(); else location.hash = '#/';
    }
  }

  /* ---------- Display wach halten ---------- */

  let lock = null;
  async function wake() {
    const wanted = (location.hash.startsWith('#/r/') || location.hash === '#/entdecken/rezept') && document.visibilityState === 'visible';
    try {
      if (wanted && (!lock || lock.released) && navigator.wakeLock) lock = await navigator.wakeLock.request('screen');
      else if (!wanted && lock) { await lock.release(); lock = null; }
    } catch (e) { /* z. B. Energiesparmodus */ }
  }
  document.addEventListener('visibilitychange', wake);

  /* ---------- Navigation und Ereignisse ---------- */

  function route() {
    const [, page, id] = location.hash.split('/');
    const r = recipes.find(x => x.id === id);
    if (page === 'r' && r) renderRecipe(r);
    else if (page === 'bearbeiten' && r) renderEditor(r);
    else if (page === 'neu') { renderEditor(null, draft); dirty = !!draft; draft = null; }
    else if (page === 'entdecken') Entdecken.show(id, d => { draft = d; location.hash = '#/neu'; });
    else if (page === 'daten') renderData();
    else renderHome();
    lastHash = location.hash;
    wake();
  }

  addEventListener('hashchange', async () => {
    if (location.hash === lastHash) return;
    if (dirty) {
      const target = location.hash;
      history.replaceState(null, '', lastHash || '#/');
      if (!await ask('Änderungen verwerfen?', 'Das Rezept ist noch nicht gespeichert.', [['yes', 'Verwerfen', 'danger']])) return;
      dirty = false;
      history.replaceState(null, '', target || '#/');
    }
    route(); scrollTo(0, 0);
  });
  addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
  addEventListener('storage', e => { if (e.key === KEY) { load(); if (!dirty) route(); } });

  view.addEventListener('input', e => {
    if (e.target.id === 'q') { query = e.target.value; renderList(); }
    else if (e.target.closest('#edit')) { dirty = true; if (e.target.name === 'tags') markTags(e.target.form); }
  });

  view.addEventListener('submit', e => {
    e.preventDefault();
    const form = e.target;
    const data = Object.fromEntries(new FormData(form));
    if (!data.title.trim()) return toast('Bitte einen Titel eingeben.');
    if (!data.category) return toast('Bitte eine Kategorie wählen.');
    const r = RB.normalize({ ...data, id: form.dataset.id, updatedAt: Date.now() });
    const next = recipes.filter(x => x.id !== r.id).concat(r);
    if (!save(next)) return;
    dirty = false; delete session[r.id];
    location.replace('#/r/' + r.id);
  });

  view.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.check li')) { e.preventDefault(); e.target.click(); }
  });

  view.addEventListener('click', async e => {
    const id = location.hash.split('/')[2];
    const li = e.target.closest('.check li');
    if (li) {
      li.classList.toggle('done');
      if (session[id]) session[id].done[li.classList.contains('done') ? 'add' : 'delete'](li.dataset.key);
      return;
    }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.group !== undefined) { group = b.dataset.group; return renderList(); }
    if (b.dataset.tag !== undefined) {
      picked[picked.has(b.dataset.tag) ? 'delete' : 'add'](b.dataset.tag);
      return renderList();
    }
    if (b.dataset.add !== undefined) {
      const form = document.getElementById('edit');
      const tags = RB.tagList(form.elements.tags.value);
      const t = b.dataset.add;
      form.elements.tags.value = (tags.includes(t) ? tags.filter(x => x !== t) : [...tags, t]).join(', ');
      dirty = true;
      return markTags(form);
    }
    const act = b.dataset.act;
    if (act === 'import') fileInput.click();
    else if (act === 'clear') { picked.clear(); renderList(); }
    else if (act && act.startsWith('sync-')) syncAction(act);
    else if (act === 'md' || act === 'json' || act === 'pdf') exportFile(act, b.dataset.id);
    else if (act === 'less' || act === 'more') {
      const r = recipes.find(x => x.id === id);
      session[id].portions = Math.max(1, (session[id].portions || +r.servings) + (act === 'more' ? 1 : -1));
      renderRecipe(r);
    } else if (act === 'delete') {
      const r = recipes.find(x => x.id === b.dataset.id);
      if (await ask('Rezept löschen?', `"${r.title}" wird endgültig gelöscht.`, [['yes', 'Löschen', 'danger']])
        && save(recipes.filter(x => x !== r))) { dirty = false; location.replace('#/'); }
    }
  });

  fileInput.addEventListener('change', async () => {
    const files = [...fileInput.files];
    fileInput.value = '';
    if (files.length) await importFiles(files);
  });

  window.RezepteApp = { toast };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  addEventListener('online', () => syncNow());
  load();
  route();
  syncNow();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
