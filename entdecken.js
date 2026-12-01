/* Oberfläche für "Entdecken" */
(() => {
  'use strict';
  const B = window.BAUSTEINE, K = window.Baukasten;
  const view = document.getElementById('view');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const STEPS = [
    ['base', 'Basis'], ['protein', 'Protein'], ['form', 'Form'], ['veg', 'Gemüse'],
    ['sauce', 'Soße'], ['toppings', 'Toppings'], ['rezept', 'Rezept']
  ];
  const empty = () => ({ base: undefined, protein: undefined, form: undefined, veg: [], sauce: undefined, toppings: [] });

  let sel = empty(), world = '', portions = 2, current = 'base';
  const rolled = new Set();     // vom Würfel gefüllt, darf neu gewürfelt werden
  const done = new Set();       // abgehakte Zeilen im Rezept
  let onSave = null;

  const go = step => { if (step === current) draw(); else location.hash = '#/entdecken/' + step; };
  const lists = { base: B.BASES, protein: B.PROTEINS, veg: B.VEG, sauce: B.SAUCES, toppings: B.TOPPINGS };
  const ready = () => sel.base && sel.form;

  function label(key) {
    if (key === 'form') return sel.form ? B.FORMS[sel.form][0] : '';
    const value = sel[key];
    if (value === '') return 'ohne';
    return [].concat(value || []).map(id => K.find(lists[key], id).name).join(', ');
  }

  // Was würde die Auswahl, wenn man diesen Baustein antippt?
  function withPick(key, id) {
    if (key !== 'veg' && key !== 'toppings') return { ...sel, [key]: id };
    return { ...sel, [key]: sel[key].includes(id) ? sel[key].filter(x => x !== id) : [...sel[key], id] };
  }
  const blocked = (key, id) => ['veg', 'sauce', 'toppings'].includes(key) && !!id &&
    ![].concat(sel[key] || []).includes(id) && K.tooLong(withPick(key, id));

  function tile(id, name, on, sub = '', star = false) {
    const long = blocked(current, id) && !(Array.isArray(sel[current]) && sel[current].length >= (current === 'veg' ? K.MAX_VEG : K.MAX_TOP));
    if (long) sub = 'über 60 Min.';
    return `<button data-bk="pick" data-id="${id}" aria-pressed="${on}" class="${star ? 'match' : ''}" ${long ? 'disabled' : ''}><span class="name">${esc(name)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}${star ? '<i aria-label="passt zur Richtung">★</i>' : ''}</button>`;
  }

  // Passendes zur Würzwelt nach vorn
  const sorted = list => world ? [...list].sort((a, b) => b.worlds.includes(world) - a.worlds.includes(world)) : list;
  const tiles = (list, selected, sub) => `<div class="tiles">${sorted(list).map(x =>
    tile(x.id, x.short || x.name, selected(x.id), sub ? sub(x) : '', !!world && x.worlds.includes(world))).join('')}</div>`;

  function body() {
    const is = key => id => [].concat(sel[key] === undefined ? [] : sel[key]).includes(id);
    const none = (key, text) => `<div class="tiles">${tile('', text, sel[key] === '')}</div>`;
    switch (current) {
      case 'base': return '<h2>Welche Basis?</h2>' + tiles(B.BASES, is('base'));
      case 'protein': {
        const base = K.find(B.BASES, sel.base);
        const open = B.PROTEINS.filter(p => !base || K.allowedForms({ base: base.id, protein: p.id }).length);
        return '<h2>Welches Protein?</h2>' + tiles(open, is('protein')) + none('protein', 'Ohne Protein');
      }
      case 'form': return '<h2>Was für ein Gericht?</h2><div class="tiles wide">' +
        K.allowedForms(sel).map(f => tile(f, B.FORMS[f][0], sel.form === f, B.FORMS[f][1])).join('') + '</div>';
      case 'veg': return `<h2>Gemüse <span class="muted">bis zu ${K.MAX_VEG}</span></h2>` +
        tiles(B.VEG.filter(v => K.vegAllowed(v, sel.form)), is('veg'));
      case 'sauce': {
        const open = B.SAUCES.filter(s => K.sauceAllowed(s, sel));
        return '<h2>Welche Soße?</h2>' + [...new Set(open.map(s => s.family))].map(f =>
          `<h3>${esc(f)}</h3>` + tiles(open.filter(s => s.family === f), is('sauce'), s => `ca. ${s.min} Min.`)).join('') +
          '<h3></h3>' + none('sauce', 'Ohne Soße');
      }
      default: {
        const open = B.TOPPINGS.filter(t => K.toppingAllowed(t, sel));
        return `<h2>Toppings <span class="muted">bis zu ${K.MAX_TOP}</span></h2><p class="muted">Faustregel: einmal knusprig, einmal frisch oder sauer.</p>` +
          [['knusprig', 'Knusprig'], ['frisch', 'Frisch'], ['wuerzig', 'Würzig & sauer']].filter(([g]) => open.some(t => t.group === g)).map(([g, n]) =>
            `<h3>${n}</h3>` + tiles(open.filter(t => t.group === g), is('toppings'))).join('');
      }
    }
  }

  function result() {
    const r = K.build(sel);
    const c = K.check(sel);
    const badge = r.total <= 30 ? 'unter 30 Min.' : 'unter 60 Min.';
    const suggest = [];
    if (!c.knusprig) suggest.push('knusprig');
    if (!c.frisch) suggest.push('frisch');
    const additions = sel.toppings.length < K.MAX_TOP ? suggest.map(g => {
      const open = B.TOPPINGS.filter(t => t.group === g && !sel.toppings.includes(t.id) && K.toppingAllowed(t, sel) && !K.tooLong(withPick('toppings', t.id)));
      return sorted(open)[0];
    }).filter(Boolean) : [];
    const factor = portions / 2;
    let n = 0;
    const li = (key, text, num) => `<li tabindex="0" data-key="${key}" data-n="${num || ''}" class="${done.has(key) ? 'done' : ''}"><span>${text}</span></li>`;
    return `<h1>${esc(r.title)}</h1>
      <div class="row labels"><span class="time">${badge}</span><span>${esc(B.FORMS[sel.form][0])}</span><span>geschätzt ${r.total} Min.</span></div>
      <div class="checkrow">${Object.entries(c).map(([k, v]) => `<span class="${v ? 'ok' : 'miss'}">${v ? '✓' : '✗'} ${k}</span>`).join('')}</div>
      ${!c.saftig ? '<p class="muted">Ohne Soße wird es leicht trocken.</p>' : ''}
      ${additions.length ? `<div class="row suggest">${additions.map(t => `<button data-bk="add" data-id="${t.id}">+ ${esc(t.name)}</button>`).join('')}</div>` : ''}
      <div class="row portions"><button data-bk="less" aria-label="Weniger Portionen">−</button><strong>${portions} ${portions === 1 ? 'Portion' : 'Portionen'}</strong><button data-bk="more" aria-label="Mehr Portionen">+</button></div>
      <h2>Zutaten</h2>${r.groups.map(([g, list], i) => `<h3>${esc(g)}</h3><ul class="check">${list.map((x, j) => li(`z${i}.${j}`, esc(RB.scaleLine(x, factor)))).join('')}</ul>`).join('')}
      <h2>Ablauf</h2><ol class="check timeline">${r.steps.map((s, i) => li('s' + i, (s.min === null ? '' : `<em>ab Minute ${s.min}</em>`) + esc(s.text), ++n)).join('')}</ol>
      <p class="muted">Zeiten sind Richtwerte. Garprobe geht vor Uhr.</p>
      <div class="row"><button class="primary" data-bk="save">In Sammlung übernehmen</button><button data-bk="dice">Neu würfeln</button></div>`;
  }

  function draw() {
    const isResult = current === 'rezept';
    const index = STEPS.findIndex(s => s[0] === current);
    const next = STEPS[index + 1];
    const canNext = current === 'veg' || current === 'toppings';
    view.innerHTML = `<header><a class="btn" href="#/">‹ Rezepte</a><span class="grow"></span><button data-bk="reset">Neu anfangen</button></header>
      <nav class="steps">${STEPS.map(([key, name]) => {
        const locked = (key !== 'base' && !sel.base) || (!['base', 'protein', 'form'].includes(key) && !sel.form);
        return `<button data-bk="step" data-id="${key}" ${locked ? 'disabled' : ''} ${key === current ? 'aria-current="step"' : ''}><small>${name}</small><span>${key === 'rezept' ? 'ansehen' : esc(label(key)) || '–'}</span></button>`;
      }).join('')}</nav>
      ${isResult ? '' : `<div class="chips tags worlds" aria-label="Würzwelt">${[['', 'Alle Richtungen'], ...Object.entries(B.WORLDS)].map(([id, n]) => `<button data-bk="world" data-id="${id}" aria-pressed="${world === id}">${esc(n)}</button>`).join('')}</div>`}
      ${isResult ? result() : body() + `<div class="bar">
        <button data-bk="dice">${rolled.size ? 'Neu würfeln' : 'Rest würfeln'}</button>
        ${canNext ? `<button class="primary" data-bk="step" data-id="${next[0]}">Weiter: ${next[1]}</button>` : ready() ? '<button class="primary" data-bk="step" data-id="rezept">Rezept ansehen</button>' : ''}</div>`}`;
    // Aktuellen Schritt in der Leiste mittig halten
    const here = view.querySelector('.steps [aria-current]');
    here.parentElement.scrollLeft = here.offsetLeft - (here.parentElement.clientWidth - here.offsetWidth) / 2;
  }

  // Unpassendes entfernen und unter einer Stunde bleiben
  function trim() {
    const before = sel;
    const cleaned = K.clean(sel);
    const { sel: next, removed } = K.fit(cleaned);
    sel = next;
    const gone = [
      before.protein && !cleaned.protein && K.find(B.PROTEINS, before.protein).name,
      before.sauce && !cleaned.sauce && K.find(B.SAUCES, before.sauce).name,
      ...before.toppings.filter(id => !cleaned.toppings.includes(id)).map(id => K.find(B.TOPPINGS, id).name)
    ].filter(Boolean);
    const notes = [gone.length && `${gone.join(', ')} passt nicht mehr dazu`, removed.length && `${removed.join(', ')} entfernt, sonst über 60 Min.`].filter(Boolean);
    if (notes.length) window.RezepteApp.toast(notes.join('. ') + '.');
  }

  function choose(id) {
    const key = current;
    rolled.delete(key);
    done.clear();
    if (key === 'veg' || key === 'toppings') {
      const max = key === 'veg' ? K.MAX_VEG : K.MAX_TOP;
      const list = sel[key];
      if (!list.includes(id) && list.length >= max) return window.RezepteApp.toast(`Höchstens ${max}. Tippe zuerst etwas ab.`);
      sel = withPick(key, id);
      return draw();
    }
    sel[key] = id;
    trim();
    // Weiter zum nächsten offenen Schritt
    const order = STEPS.map(s => s[0]);
    let next = order[order.indexOf(key) + 1];
    if (key === 'base' && sel.protein !== undefined && sel.form) next = 'rezept';
    go(next);
  }

  function dice() {
    // Nur Gewürfeltes verwerfen, eigene Wahl bleibt
    for (const key of rolled) sel[key] = key === 'veg' || key === 'toppings' ? [] : undefined;
    const open = STEPS.map(s => s[0]).filter(k => k !== 'rezept' && (Array.isArray(sel[k]) ? !sel[k].length : sel[k] === undefined));
    if (!open.length) return window.RezepteApp.toast('Alles selbst gewählt. Tippe "Neu anfangen" für eine neue Runde.');
    sel = K.roll(sel, world);
    open.forEach(k => rolled.add(k));
    done.clear();
    go('rezept');
    scrollTo(0, 0);
  }

  view.addEventListener('click', e => {
    const b = e.target.closest('[data-bk]');
    if (!b) return;
    const { bk, id } = b.dataset;
    if (bk === 'pick') choose(id);
    else if (bk === 'step') go(id);
    else if (bk === 'world') { world = id; draw(); }
    else if (bk === 'dice') dice();
    else if (bk === 'reset') { sel = empty(); rolled.clear(); done.clear(); portions = 2; world = ''; go('base'); }
    else if (bk === 'add') { sel.toppings = [...sel.toppings, id]; done.clear(); draw(); }
    else if (bk === 'less' || bk === 'more') { portions = Math.max(1, portions + (bk === 'more' ? 1 : -1)); draw(); }
    else if (bk === 'save') {
      const r = K.build(sel);
      // Gespeichert wird mit der gerade gewählten Portionszahl
      const ingredients = r.recipe.ingredients.split('\n').map(l => l.startsWith('###') ? l : RB.scaleLine(l, portions / 2)).join('\n');
      onSave({ title: r.title, category: r.category, tags: r.tags, servings: String(portions), time: r.time, effort: r.effort, hint: '', ingredients, steps: r.recipe.steps, notes: r.notes });
    }
  });

  // Abhaken im Ergebnis merken
  view.addEventListener('click', e => {
    const li = e.target.closest('.check li');
    if (!li || !location.hash.startsWith('#/entdecken')) return;
    if (!done.delete(li.dataset.key)) done.add(li.dataset.key);
  });

  window.Entdecken = {
    show(step, save) {
      onSave = save;
      trim();
      current = STEPS.some(s => s[0] === step) ? step : 'base';
      if (current !== 'base' && !sel.base) current = 'base';
      if (!['base', 'protein', 'form'].includes(current) && !sel.form) current = 'form';
      // Adresse an den angezeigten Schritt angleichen (z. B. nach Neuladen)
      if (step !== current) history.replaceState(null, '', '#/entdecken/' + current);
      draw();
    }
  };
})();
