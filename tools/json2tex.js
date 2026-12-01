#!/usr/bin/env node
/* Macht aus einem JSON-Export der App eine druckbare TeX-Datei.
   Aufruf: node tools/json2tex.js export.json [ausgabe.tex] [--autor Name]
   Danach zweimal mit pdflatex kompilieren (Inhaltsverzeichnis). */
'use strict';
const fs = require('fs');
const path = require('path');
const RB = require('../data.js');

function tex(text) {
  const special = { '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', $: '\\$', '&': '\\&', '#': '\\#', '%': '\\%',
    _: '\\_', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}', '"': '\\textquotedbl{}' };
  const unicode = { '⅓': '1/3', '⅔': '2/3', '⅛': '1/8', '→': '$\\rightarrow$', '≈': '$\\approx$', '–': '--', '—': '---' };
  return String(text)
    .replace(/[\\{}$&#%_~^"]/g, c => special[c])
    .replace(/[⅓⅔⅛→≈–—]/g, c => unicode[c])
    // Emojis und andere Zeichen, die pdfLaTeX nicht kennt, entfernen
    .replace(/[^\n\x20-\x7E\u00A0-\u017F\u2018-\u201E\u2022\u2026\u20AC]/g, '')
    // schmales Leerzeichen zwischen Zahl und Einheit
    .replace(/(\d) (g|kg|ml|L|l|cm|mm|\\%)(?![\p{L}])/gu, '$1\\,$2')
    .replace(/(\d) ?°/g, '$1\\,°')
    .replace(/\b(ca|Ca|Ital|ital|Pck)\. /g, '$1.\\ ');
}

const lines = s => s.split('\n').map(x => x.trim()).filter(Boolean);
const item = t => '\\item ' + (t.startsWith('[') ? '{}' : '') + tex(t);

function ingredients(text) {
  const out = lines(text).map(l => {
    const g = RB.groupName(l);
    if (g === null) return '  ' + item(l);
    return g === 'Basics' ? '  \\basics' : `  \\zutatengruppe{${tex(g)}}`;
  });
  return out.length ? out : ['  \\item[]'];
}

function steps(text) {
  const out = [];
  let sub = false, count = 0;
  const closeSub = () => { if (sub) out.push('    \\end{enumerate}'); sub = false; };
  for (const l of lines(text)) {
    const g = RB.groupName(l);
    if (g !== null) { closeSub(); out.push(`  \\item[] \\textbf{${tex(g)}}`); continue; }
    if (l.startsWith('- ') && count) {
      if (!sub) out.push('    \\begin{enumerate}');
      sub = true; out.push('      ' + item(l.slice(2)));
    } else {
      closeSub(); count++; out.push('  ' + item(l.replace(/^- /, '')));
    }
  }
  closeSub();
  return out.length ? out : ['  \\item[]'];
}

function recipe(r) {
  const amount = /^\d+$/.test(r.servings) ? `${r.servings} ${r.servings === '1' ? 'Portion' : 'Portionen'}` : r.servings;
  const out = [`\\rezeptkopf{${tex(r.title)}}{${tex(r.time) || '--'}}{${r.effort || 0}}{${tex(amount)}}`];
  if (r.hint) out.push(`\\hinweis{${tex(r.hint)}}`);
  out.push('\\begin{zutaten}', ...ingredients(r.ingredients), '\\end{zutaten}',
    '\\begin{zubereitung}', ...steps(r.steps), '\\end{zubereitung}');
  if (r.notes) out.push('\\par\\bigskip\\textbf{Notizen:} ' + lines(r.notes).map(tex).join('\\par '));
  return out.join('\n');
}

function build(list, author = '') {
  const cats = [...new Set(list.map(r => r.category))].sort(RB.compareCategories);
  const groups = [...new Set(cats.map(RB.groupOf))];
  const body = groups.map(g => `\\kategorie{${tex(g)}}\n` + cats.filter(c => RB.groupOf(c) === g).map(c =>
    (c === g ? '' : `\\unterkategorie{${tex(c)}}\n`) +
    list.filter(r => r.category === c).map(recipe).join('\n\n')).join('\n\n')).join('\n\n\n');
  const template = fs.readFileSync(path.join(__dirname, 'vorlage.tex'), 'utf8');
  return template.replace('%%AUTOR%%', () => tex(author) || '~').replace('%%REZEPTE%%', () => body);
}

if (require.main === module) {
  const args = process.argv.slice(2);
  let author = '';
  const i = args.indexOf('--autor');
  if (i >= 0) author = args.splice(i, 2)[1] || '';
  const [input, output = 'Rezeptbuch.tex'] = args;
  if (!input) { console.error('Aufruf: node tools/json2tex.js export.json [ausgabe.tex] [--autor Name]'); process.exit(1); }
  const { recipes } = RB.parseJSON(fs.readFileSync(input, 'utf8'));
  fs.writeFileSync(output, build(recipes, author));
  console.log(`${recipes.length} Rezepte nach ${output} geschrieben.`);
}
module.exports = { build, tex };
