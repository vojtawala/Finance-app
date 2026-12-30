import * as M from './model.js';
import * as store from './store.js';

let state, tab = 'home', shownTotal = 0, budgetMonth = M.today().slice(0, 7);
let period = 'month', statMonth = M.today().slice(0, 7);
const filter = { month: M.today().slice(0, 7), account: '', category: '', q: '' };
const $ = s => document.querySelector(s);
const view = $('#view'), sheet = $('#sheet');
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = d => new Intl.NumberFormat('cs-CZ', { style: 'currency', currency: 'CZK', minimumFractionDigits: d, maximumFractionDigits: d });
const whole = fmt(0), cents = fmt(2);
const money = h => (h % 100 ? cents : whole).format(h / 100);
const input = h => (h / 100).toString().replace('.', ',');
const date = d => new Date(d + 'T12:00').toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' });
const monthName = m => new Date(m + '-15').toLocaleDateString('cs-CZ', { month: 'long', year: 'numeric' });
const acc = id => state.accounts.find(a => a.id === id);
const cat = id => state.categories.find(c => c.id === id);
const opts = (list, sel, first) => (first ? `<option value="">${first}</option>` : '') +
  list.map(x => `<option value="${x.id}"${x.id === sel ? ' selected' : ''}>${esc(x.name)}</option>`).join('');

function toast(text) {
  const t = $('#toast'); t.textContent = text; t.classList.add('on');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('on'), 2600);
}

// Změna se projeví až po úspěšném uložení.
async function commit(change) {
  const next = structuredClone(state);
  change(next);
  try { await store.save(next); } catch { toast('Uložení se nezdařilo'); return false; }
  state = next; render(); return true;
}

function txRow(t) {
  const c = cat(t.categoryId);
  const transfer = t.type === 'transfer';
  const sub = transfer ? `${acc(t.accountId).name} → ${acc(t.toId).name}` : `${c.name} · ${acc(t.accountId).name}`;
  const sign = transfer ? '' : t.type === 'income' ? '+' : '−';
  return `<button class="row" data-tx="${t.id}"><span class="ico" style="background:${transfer ? '#73758f' : c.color}22">${transfer ? '⇄' : esc(c.icon)}</span>
    <span class="grow">${esc(t.name || (transfer ? 'Převod' : c.name))}<br><span class="muted">${date(t.date)} · ${esc(sub)}</span></span>
    <span class="num ${t.type === 'income' ? 'good' : ''}">${sign}${money(t.amount)}</span></button>`;
}
const sorted = list => [...list].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
const accountRows = () => state.accounts.map(a => `<button class="row" data-account="${a.id}"><span class="grow">${esc(a.name)}</span><span class="num ${M.balance(state, a.id) < 0 ? 'bad' : ''}">${money(M.balance(state, a.id))}</span></button>`).join('');

function donut(cats) {
  const sum = cats.reduce((s, c) => s + c.sum, 0); let off = 25;
  return `<svg class="donut" viewBox="0 0 42 42">${cats.map(c => {
    const p = c.sum / sum * 100;
    const seg = `<circle cx="21" cy="21" r="15.915" fill="none" stroke="${c.color}" stroke-width="5" stroke-dasharray="${p} ${100 - p}" stroke-dashoffset="${off}"/>`;
    off -= p; return seg;
  }).join('')}<text x="21" y="23">${esc(money(sum))}</text></svg>`;
}

const freqName = { 1: 'měsíčně', 3: 'čtvrtletně', 12: 'ročně' };
const bar = (part, whole) => `<span class="bar"><i style="width:${Math.min(100, part / whole * 100)}%;background:${part > whole ? 'var(--bad)' : 'var(--accent)'}"></i></span>`;

function planItem(i, m) {
  const c = cat(i.categoryId), p = i.plan, now = M.today().slice(0, 7);
  const info = p.mode === 'limit'
    ? `utraceno ${money(i.spent)} · ${i.left < 0 ? `<span class="bad">překročeno o ${money(-i.left)}</span>` : `zbývá ${money(i.left)}`}`
    : `${freqName[p.freq]} · ${i.paid ? `<span class="good">zaplaceno ${money(i.spent)}</span>` : 'čeká na zaplacení'}`;
  const mark = p.mode === 'pay' ? `<button class="check ${i.paid ? 'on' : ''}" data-pay="${p.id}" ${!i.paid && m > now ? 'disabled' : ''} aria-label="${i.paid ? 'Zaplaceno' : 'Nezaplaceno'}">${i.paid ? '✓' : '✕'}</button>` : '';
  return `<div class="item"><div class="line">${mark}<button class="grow" data-plan="${p.id}">${esc(c.icon)} ${esc(p.name)}<br><span class="muted">${info}</span></button>
    <span class="num">${money(i.amount)}</span></div>
    ${p.mode === 'limit' ? bar(i.spent, i.amount) : ''}</div>`;
}

function incomeItem(i, m) {
  const p = i.plan;
  return `<div class="item line"><button class="grow" data-income="${p.id}">${esc(p.name)}<br><span class="muted">${p.end === p.start ? 'jednorázový' : 'pravidelný'} · ${esc(acc(i.accountId).name)}${i.done ? ' · <span class="good">přišlo</span>' : ''}</span></button>
    <span class="num">${money(i.done ? i.got : i.amount)}</span>${!i.done && m <= M.today().slice(0, 7) ? `<button class="pill" data-got="${p.id}">Přišlo</button>` : ''}</div>`;
}

const shortMonth = m => `${Number(m.slice(5))}/${m.slice(2, 4)}`;
function columns(months, series) {
  const max = Math.max(1, ...months.flatMap(m => series.map(s => s.value(m))));
  return `<div class="chart">${months.map(m => `<div class="col"><div class="cols">${series.map(s => `<i class="${s.cls}" style="height:${s.value(m) / max * 100}%" title="${money(s.value(m))}"></i>`).join('')}</div>${shortMonth(m)}</div>`).join('')}</div>`;
}
const categoryRows = cats => cats.map(c => `<button class="row" data-category="${c.id}"><span class="ico" style="background:${c.color}22">${esc(c.icon)}</span><span class="grow">${esc(c.name)}<span class="bar"><i style="width:${c.sum / cats[0].sum * 100}%;background:${c.color}"></i></span></span><span class="num">${money(c.sum)}</span></button>`).join('');

function goalCard(g) {
  const have = M.goalSaved(g), rest = g.target - have, pct = Math.floor(have / g.target * 100), per = M.monthly(g);
  const hint = rest <= 0 ? '<span class="good">🎉 Cíl splněn!</span>'
    : per ? `Odkládej <b>${money(per)}</b> měsíčně do ${monthName(g.deadline)}.`
    : g.deadline ? '<span class="bad">Termín už uplynul.</span>' : 'Bez termínu.';
  return `<div class="card"><div class="line"><button class="grow" data-goal="${g.id}"><b>${esc(g.name)}</b><br><span class="muted">${esc(acc(g.accountId).name)} · upravit</span></button><span class="num">${pct} %</span></div>
    <span class="bar" style="height:12px"><i style="width:${Math.min(100, pct)}%;background:${rest <= 0 ? 'var(--good)' : 'var(--accent)'}"></i></span>
    <p>${money(have)} <span class="muted">z ${money(g.target)} · chybí ${money(Math.max(0, rest))}</span></p><p class="muted">${hint}</p>
    <div class="split"><button class="btn" data-add="${g.id}">Přidat</button><button class="btn ghost" data-take="${g.id}">Vybrat</button></div></div>`;
}

const views = {
  goals() {
    const held = M.reserved(state);
    const short = state.accounts.filter(a => state.goals.filter(g => g.accountId === a.id).reduce((s, g) => s + M.goalSaved(g), 0) > Math.max(0, M.balance(state, a.id)));
    return `<h1>Spořicí cíle</h1><div class="card hero"><div>Odloženo na cíle</div><div class="big">${money(held)}</div><div>volné peníze ${money(M.total(state) - held)}</div></div>
    ${short.map(a => `<div class="card warn">Na účtu ${esc(a.name)} je méně peněz, než máš přiřazeno k cílům.</div>`).join('')}
    ${state.goals.map(goalCard).join('') || '<p class="muted">Zatím žádný cíl. Třeba dovolená nebo nové auto?</p>'}
    <button class="btn" data-act="goal">Nový cíl</button>`;
  },
  stats() {
    const now = M.today().slice(0, 7);
    const first = [now, ...state.transactions.map(t => t.date.slice(0, 7)), ...state.goals.flatMap(g => g.moves.map(v => v.date.slice(0, 7)))].sort()[0];
    const prefix = period === 'month' ? statMonth : period === 'year' ? statMonth.slice(0, 4) : '';
    const list = state.transactions.filter(t => t.date.startsWith(prefix));
    const range = (a, b) => Array.from({ length: Math.max(0, M.monthDiff(a, b) + 1) }, (_, i) => M.addMonths(a, i));
    const months = period === 'month' ? range(M.addMonths(statMonth, -5), statMonth)
      : period === 'year' ? range(`${prefix}-01`, `${prefix}-12`) : range(first, now);
    const of = (m, type) => M.sumType(state.transactions.filter(t => t.date.startsWith(m)), type);
    const inc = M.sumType(list, 'income'), out = M.sumType(list, 'expense'), cats = M.byCategory(state, list);
    const table = months.filter(m => m >= first && m <= now).reverse().map(m => {
      const prev = M.addMonths(m, -1), diff = of(m, 'expense') - of(prev, 'expense');
      return `<tr><td>${shortMonth(m)}</td><td>${money(of(m, 'income'))}</td><td>${money(of(m, 'expense'))}</td><td class="${prev < first ? '' : diff > 0 ? 'bad' : 'good'}">${prev < first ? '–' : (diff > 0 ? '+' : '') + money(diff)}</td></tr>`;
    }).join('');
    const title = period === 'month' ? monthName(statMonth) : period === 'year' ? `rok ${prefix}` : 'celá historie';
    return `<h1>Statistiky</h1><div class="seg">${[['month', 'Měsíc'], ['year', 'Rok'], ['all', 'Vše']].map(([k, n]) => `<button data-period="${k}" class="${period === k ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="months">${period === 'all' ? '<span></span>' : '<button data-step="-1" aria-label="Zpět v čase">‹</button>'}<span>${title}</span>${period === 'all' ? '<span></span>' : '<button data-step="1" aria-label="Vpřed v čase">›</button>'}</div>
    <div class="split"><div class="card"><div class="muted">Příjmy</div><div class="num good">${money(inc)}</div></div><div class="card"><div class="muted">Výdaje</div><div class="num bad">${money(out)}</div></div></div>
    <div class="card row"><span class="grow">Rozdíl</span><span class="num ${inc < out ? 'bad' : 'good'}">${money(inc - out)}</span></div>
    <h2>Příjmy a výdaje</h2><div class="card">${columns(months, [{ cls: 'in', value: m => of(m, 'income') }, { cls: 'out', value: m => of(m, 'expense') }])}<p class="muted">zelená příjmy · červená výdaje</p></div>
    <h2>Kategorie</h2><div class="card">${cats.length ? donut(cats) + categoryRows(cats) : '<p class="muted">V tomto období nejsou výdaje.</p>'}</div>
    <h2>Vývoj úspor na cílech</h2><div class="card">${columns(months, [{ cls: 'save', value: m => m <= now ? M.reserved(state, m) : 0 }])}<p class="muted">teď ${money(M.reserved(state))}</p></div>
    <h2>Porovnání měsíců</h2><div class="card">${table ? `<table><tr><th>Měsíc</th><th>Příjmy</th><th>Výdaje</th><th>Změna výdajů</th></tr>${table}</table>` : '<p class="muted">Zatím bez dat.</p>'}</div>`;
  },
  budget() {
    const m = budgetMonth, b = M.budget(state, m), next = M.addMonths(m, 1);
    const list = state.transactions.filter(t => t.date.startsWith(m));
    const soon = state.recurring.filter(p => p.freq > 1 && M.isDue(p, next));
    const people = state.persons.map(person => {
      const rows = b.incomes.filter(i => i.plan.personId === person.id);
      const got = M.sumType(list.filter(t => t.personId === person.id), 'income');
      return `<div class="card"><div class="line"><button class="grow" data-person="${person.id}"><b>${esc(person.name)}</b><br><span class="muted">skutečně přišlo ${money(got)}</span></button><button class="muted" data-new-income="${person.id}">+ příjem</button></div>${rows.map(i => incomeItem(i, m)).join('')}</div>`;
    }).join('');
    return `<h1>Rozpočet</h1><div class="months"><button data-month="-1" aria-label="Předchozí měsíc">‹</button><span>${monthName(m)}</span><button data-month="1" aria-label="Další měsíc">›</button></div>
    <div class="card hero"><div>Z rozpočtu zbývá</div><div class="big">${money(b.left)}</div><div>plán ${money(b.planned)} · utraceno ${money(b.spent)}${b.over ? ` · překročeno o ${money(b.over)}` : ''}</div></div>
    <div class="split"><div class="card"><div class="muted">Očekávané příjmy</div><div class="num good">${money(b.expected)}</div></div>
    <div class="card"><div class="muted">Příjmy minus plán</div><div class="num ${b.expected < b.planned ? 'bad' : ''}">${money(b.expected - b.planned)}</div></div></div>
    ${soon.length ? `<div class="card warn">Příští měsíc tě čeká:<br>${soon.map(p => `${esc(p.name)} – <b>${money(M.versionAt(p, next).amount)}</b>`).join('<br>')}</div>` : ''}
    <h2>Pravidelné výdaje</h2>${b.items.some(i => i.plan.mode === 'pay') ? `<p class="muted">Zaplaceno ${b.items.filter(i => i.paid).length} z ${b.items.filter(i => i.plan.mode === 'pay').length} pevných plateb</p>` : ''}<div class="card">${b.items.length ? b.items.map(i => planItem(i, m)).join('') : '<p class="muted">Zatím nic. Přidej třeba nájem nebo limit na potraviny.</p>'}</div>
    <button class="btn" data-act="plan">Nový pravidelný výdaj</button>
    <h2>Příjmy a osoby</h2>${people || '<p class="muted">Nejdřív přidej osobu, pak její příjmy.</p>'}
    ${state.persons.length < 3 ? '<button class="btn ghost" data-act="person">Přidat osobu</button>' : ''}`;
  },
  home() {
    const m = M.today().slice(0, 7), list = state.transactions.filter(t => t.date.startsWith(m));
    const cats = M.byCategory(state, list), last = state.meta.lastBackup;
    const overdue = state.transactions.length && (!last || Date.now() - last > 30 * 864e5);
    const b = M.budget(state, m);
    return `<div class="top"><h1>Přehled</h1><button data-tab="settings" aria-label="Nastavení">⚙</button></div>
    <div class="card hero"><div>Všechny peníze</div><div class="big" id="total">${money(shownTotal)}</div>${state.goals.length ? `<div>volné ${money(M.total(state) - M.reserved(state))} · na cílech ${money(M.reserved(state))}</div>` : ''}</div>
    ${overdue ? `<div class="card warn">${last ? 'Poslední záloha je starší než 30 dní.' : 'Data ještě nemáš zálohovaná.'}<button class="btn" data-act="backup">Zálohovat teď</button></div>` : ''}
    <div class="muted">${monthName(m)}</div>
    <div class="split"><div class="card"><div class="muted">Příjmy</div><div class="num good">${money(M.sumType(list, 'income'))}</div></div>
    <div class="card"><div class="muted">Výdaje</div><div class="num bad">${money(M.sumType(list, 'expense'))}</div></div></div>
    ${b.items.length ? `<button class="card row" data-tab="budget"><span class="grow">Zbývá z rozpočtu${b.over ? `<br><span class="bad">překročeno o ${money(b.over)}</span>` : ''}</span><span class="num">${money(b.left)}</span></button>` : ''}
    <h2>Účty</h2><div class="card">${accountRows()}</div>
    <h2>Výdaje podle kategorií</h2><div class="card">${cats.length ? donut(cats) + categoryRows(cats) : '<p class="muted">Tento měsíc zatím žádné výdaje. Přidej první tlačítkem +.</p>'}</div>`;
  },
  tx() {
    const months = [...new Set([M.today().slice(0, 7), ...state.transactions.map(t => t.date.slice(0, 7))])].sort().reverse();
    return `<h1>Transakce</h1><div class="filters">
      <select data-f="month">${opts([...new Set(months.map(m => m.slice(0, 4)))].map(y => ({ id: y, name: `rok ${y}` })).concat(months.map(m => ({ id: m, name: monthName(m) }))), filter.month, 'Celá historie')}</select>
      <select data-f="account">${opts(state.accounts, filter.account, 'Všechny účty')}</select>
      <select data-f="category">${opts(state.categories, filter.category, 'Všechny kategorie')}</select>
      <input data-f="q" type="search" placeholder="Hledat" value="${esc(filter.q)}"></div><div id="list">${txList()}</div>`;
  },
  accounts() {
    return `<h1>Účty</h1><div class="card hero"><div>Celkem</div><div class="big">${money(M.total(state))}</div></div>
    <div class="card">${state.accounts.map(a => `<div class="row"><button class="grow" style="text-align:left" data-account="${a.id}">${esc(a.name)}<br><span class="num">${money(M.balance(state, a.id))}</span></button><button class="muted" data-edit-account="${a.id}">Upravit</button></div>`).join('')}</div>
    <button class="btn" data-act="account">Nový účet</button><button class="btn ghost" data-act="transfer">Převod mezi účty</button>`;
  },
  settings() {
    const last = state.meta.lastBackup;
    return `<h1>Nastavení</h1><h2>Záloha</h2><div class="card"><p class="muted">Poslední záloha: ${last ? new Date(last).toLocaleDateString('cs-CZ') : 'nikdy'}</p>
    <button class="btn" data-act="backup">Vytvořit zálohu</button><label class="btn ghost">Obnovit ze zálohy<input type="file" id="restore" accept=".json,application/json" hidden></label></div>
    <h2>Kategorie</h2><div class="card">${state.categories.map(c => `<button class="row" data-edit-category="${c.id}"><span class="ico" style="background:${c.color}22">${esc(c.icon)}</span><span class="grow">${esc(c.name)}</span><span class="muted">${c.type === 'income' ? 'příjem' : 'výdaj'}</span></button>`).join('')}</div>
    <button class="btn ghost" data-act="category">Nová kategorie</button>`;
  }
};

function txList() {
  const q = filter.q.toLocaleLowerCase('cs');
  const list = sorted(state.transactions.filter(t =>
    (!filter.month || t.date.startsWith(filter.month)) &&
    (!filter.account || t.accountId === filter.account || t.toId === filter.account) &&
    (!filter.category || t.categoryId === filter.category) &&
    (!q || t.name.toLocaleLowerCase('cs').includes(q))));
  return list.length ? `<p class="muted">Příjmy ${money(M.sumType(list, 'income'))} · Výdaje ${money(M.sumType(list, 'expense'))}</p><div class="card">${list.map(txRow).join('')}</div>` : '<p class="muted">Nic tu není.</p>';
}

function render() {
  view.innerHTML = views[tab]();
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (tab === 'home') animateTotal();
}

function animateTotal() {
  const from = shownTotal, to = M.total(state), start = performance.now();
  const step = now => {
    const el = $('#total'); if (!el) return;
    const p = Math.min(1, (now - start) / 600);
    shownTotal = p === 1 ? to : Math.round((from + (to - from) * (1 - (1 - p) ** 3)) / 100) * 100;
    el.textContent = money(shownTotal);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Obecný formulář ve spodním panelu.
function form(title, body, onSave, onDelete) {
  sheet.innerHTML = `<form novalidate><header><h2 style="margin:0">${title}</h2><button type="button" data-close>Zavřít</button></header>${body}
    <p class="bad" id="err" role="alert"></p><button class="btn">Uložit</button>${onDelete ? '<button type="button" class="btn danger" data-del>Smazat</button>' : ''}</form>`;
  const el = sheet.querySelector('form'), err = m => sheet.querySelector('#err').textContent = m;
  let busy = false;
  el.onsubmit = async e => {
    e.preventDefault(); if (busy) return; busy = true;
    const problem = await onSave(Object.fromEntries(new FormData(el)));
    busy = false;
    if (problem) err(problem); else { sheet.close(); toast('Uloženo'); }
  };
  sheet.querySelector('[data-close]').onclick = () => sheet.close();
  if (onDelete) sheet.querySelector('[data-del]').onclick = async () => {
    const problem = await onDelete();
    if (problem) err(problem); else if (problem !== false) { sheet.close(); toast('Smazáno'); }
  };
  if (!sheet.open) sheet.showModal();
}
const saved = ok => ok ? null : 'Uložení se nezdařilo.';

function txForm(t, type = t?.type || 'expense') {
  if (type === 'transfer' && state.accounts.length < 2) { toast('Na převod potřebuješ dva účty'); return; }
  const cats = state.categories.filter(c => c.type === type);
  const names = { expense: 'Výdaj', income: 'Příjem', transfer: 'Převod' };
  const from = t?.accountId || filter.account || state.accounts[0].id;
  form(t?.id ? 'Upravit' : t ? 'Potvrzení' : 'Nová transakce', `<div class="seg">${Object.entries(names).map(([k, n]) => `<button type="button" data-type="${k}" class="${k === type ? 'on' : ''}">${n}</button>`).join('')}</div>
    <label>Částka (Kč)<input name="amount" inputmode="decimal" value="${t ? input(t.amount) : ''}" placeholder="0"></label>
    <label>Název<input name="name" maxlength="60" value="${esc(t?.name || '')}" placeholder="např. nákup"></label>
    ${type === 'transfer' ? '' : `<label>Kategorie<select name="categoryId">${opts(cats, t?.categoryId)}</select></label>`}
    <label>${type === 'transfer' ? 'Z účtu' : 'Účet'}<select name="accountId">${opts(state.accounts, from)}</select></label>
    ${type === 'transfer' ? `<label>Na účet<select name="toId">${opts(state.accounts, t?.toId || state.accounts.find(a => a.id !== from).id)}</select></label>` : ''}
    ${type === 'income' && state.persons.length ? `<label>Osoba<select name="personId">${opts(state.persons, t?.personId, 'Nikdo konkrétní')}</select></label>` : ''}
    <label>Datum<input name="date" type="date" max="${M.today()}" value="${t?.date || M.today()}"></label>`,
    async v => {
      const amount = M.parseAmount(v.amount);
      if (!amount || amount < 0) return 'Zadej částku větší než nula, např. 850 nebo 49,90.';
      if (!v.date || v.date > M.today()) return 'Zadej datum, nejpozději dnešní.';
      if (type === 'transfer' && v.accountId === v.toId) return 'Vyber dva různé účty.';
      if (type !== 'transfer' && !v.categoryId) return 'Nejdřív vytvoř kategorii.';
      const item = { id: t?.id || M.uid(), type, amount, name: v.name.trim(), date: v.date, accountId: v.accountId,
        ...(type === 'transfer' ? { toId: v.toId } : { categoryId: v.categoryId }),
        ...(type === 'income' && v.personId ? { personId: v.personId } : {}),
        ...(t?.planId && t.type === type ? { planId: t.planId, planMonth: t.planMonth } : {}) };
      return saved(await commit(s => { s.transactions = s.transactions.filter(x => x.id !== item.id).concat(item); M.syncMoves(s, item.id); }));
    },
    t?.id && (async () => confirm('Smazat transakci?') ? saved(await commit(s => { s.transactions = s.transactions.filter(x => x.id !== t.id); M.syncMoves(s, t.id); })) : false));
  sheet.querySelectorAll('[data-type]').forEach(b => b.onclick = () => txForm(t, b.dataset.type));
}

function accountForm(a) {
  form(a ? 'Upravit účet' : 'Nový účet', `<label>Název<input name="name" maxlength="40" value="${esc(a?.name || '')}"></label>
    <label>Počáteční zůstatek (Kč)<input name="initial" value="${a ? input(a.initial) : '0'}"></label>`,
    async v => {
      const initial = M.parseAmount(v.initial);
      if (!v.name.trim()) return 'Zadej název.';
      if (initial === null) return 'Zadej zůstatek číslem.';
      const item = { id: a?.id || M.uid(), name: v.name.trim(), initial };
      return saved(await commit(s => { const i = s.accounts.findIndex(x => x.id === item.id); if (i < 0) s.accounts.push(item); else s.accounts[i] = item; }));
    },
    a && (async () => {
      if (state.accounts.length === 1) return 'Aspoň jeden účet musí zůstat.';
      if ([...state.incomes, ...state.recurring].some(p => p.versions.some(v => v.accountId === a.id))) return 'Účet používá pravidelná položka.';
      if (state.goals.some(g => g.accountId === a.id)) return 'Na účtu je spořicí cíl.';
      if (state.transactions.some(t => t.accountId === a.id || t.toId === a.id)) return 'Účet má transakce, nejdřív je smaž nebo přesuň.';
      if (!confirm('Smazat účet?')) return false;
      if (filter.account === a.id) filter.account = '';
      return saved(await commit(s => { s.accounts = s.accounts.filter(x => x.id !== a.id); }));
    }));
}

function categoryForm(c) {
  form(c ? 'Upravit kategorii' : 'Nová kategorie', `<label>Název<input name="name" maxlength="30" value="${esc(c?.name || '')}"></label>
    <label>Ikona (emoji)<input name="icon" maxlength="8" value="${esc(c?.icon || '🏷️')}"></label>
    <label>Barva<input name="color" type="color" style="height:48px" value="${c?.color || '#6356e5'}"></label>
    ${c ? '' : '<label>Druh<select name="type"><option value="expense">Výdaj</option><option value="income">Příjem</option></select></label>'}`,
    async v => {
      if (!v.name.trim()) return 'Zadej název.';
      const item = { id: c?.id || M.uid(), type: c?.type || v.type, name: v.name.trim(), icon: v.icon.trim() || '🏷️', color: v.color };
      return saved(await commit(s => { const i = s.categories.findIndex(x => x.id === item.id); if (i < 0) s.categories.push(item); else s.categories[i] = item; }));
    },
    c && (async () => {
      if ([...state.incomes, ...state.recurring].some(p => p.versions.some(v => v.categoryId === c.id))) return 'Kategorii používá pravidelná položka.';
      if (state.transactions.some(t => t.categoryId === c.id)) return 'Kategorie má transakce, nejde smazat.';
      if (!confirm('Smazat kategorii?')) return false;
      if (filter.category === c.id) filter.category = '';
      return saved(await commit(s => { s.categories = s.categories.filter(x => x.id !== c.id); }));
    }));
}

function personForm(p) {
  form(p ? 'Upravit osobu' : 'Nová osoba', `<label>Jméno<input name="name" maxlength="30" value="${esc(p?.name || '')}"></label>`,
    async v => {
      if (!v.name.trim()) return 'Zadej jméno.';
      const item = { id: p?.id || M.uid(), name: v.name.trim() };
      return saved(await commit(s => { const i = s.persons.findIndex(x => x.id === item.id); if (i < 0) s.persons.push(item); else s.persons[i] = item; }));
    },
    p && (async () => {
      if (state.incomes.some(x => x.personId === p.id) || state.transactions.some(t => t.personId === p.id)) return 'Osoba má příjmy, nejde smazat.';
      if (!confirm('Smazat osobu?')) return false;
      return saved(await commit(s => { s.persons = s.persons.filter(x => x.id !== p.id); }));
    }));
}

// Společný formulář pro pravidelný výdaj (key 'recurring') a příjem (key 'incomes').
function planForm(key, p, personId) {
  const income = key === 'incomes', now = M.today().slice(0, 7);
  const cats = state.categories.filter(c => c.type === (income ? 'income' : 'expense'));
  if (!cats.length) { toast('Nejdřív vytvoř kategorii'); return; }
  const minFrom = p && p.start > now ? p.start : now;
  let from = budgetMonth > minFrom ? budgetMonth : minFrom;
  if (p?.end && from > p.end) from = p.end >= minFrom ? p.end : null;
  if (p && !from) { toast('Tato položka už skončila, historie se nemění'); return; }
  const v0 = p ? M.versionAt(p, from) : null;
  const once = p && p.end === p.start;
  const select = (name, list, sel) => `<select name="${name}">${list.map(([k, n]) => `<option value="${k}"${String(k) === String(sel) ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
  form(p ? 'Upravit' : income ? 'Nový příjem' : 'Nový pravidelný výdaj',
    `<label>Název<input name="name" maxlength="40" value="${esc(p?.name || '')}" placeholder="${income ? 'např. výplata' : 'např. nájem'}"></label>
    <label>Částka (Kč)<input name="amount" inputmode="decimal" value="${v0 ? input(v0.amount) : ''}"></label>
    ${income ? `<label>Osoba<select name="personId">${opts(state.persons, p?.personId || personId)}</select></label>` : ''}
    <label>Kategorie<select name="categoryId">${opts(cats, v0?.categoryId)}</select></label>
    <label>${income ? 'Na účet' : 'Z účtu'}<select name="accountId">${opts(state.accounts, v0?.accountId)}</select></label>
    ${p ? '' : income ? `<label>Druh${select('once', [['', 'pravidelný (každý měsíc)'], ['1', 'jednorázový']], '')}</label>`
      : `<label>Jak se platí${select('mode', [['pay', 'pevná platba (nájem, internet)'], ['limit', 'měsíční limit (potraviny)']], 'pay')}</label>
         <label>Jak často (u pevné platby)${select('freq', [[1, 'měsíčně'], [3, 'čtvrtletně'], [12, 'ročně']], 1)}</label>`}
    ${once ? '' : `<label>${p ? 'Změna platí od' : income ? 'Měsíc (první)' : 'První měsíc platby'}<input name="from" type="month" min="${minFrom}" value="${from}"></label>`}`,
    async v => {
      const amount = M.parseAmount(v.amount), since = once ? p.start : v.from;
      if (!v.name.trim()) return 'Zadej název.';
      if (!amount || amount < 0) return 'Zadej částku větší než nula.';
      if (!/^\d{4}-\d{2}$/.test(since) || (!once && since < minFrom)) return 'Vyber tento nebo pozdější měsíc.';
      if (p?.end && since > p.end) return 'Položka v tom měsíci už neplatí.';
      if (income && !v.personId) return 'Vyber osobu.';
      const mode = p?.mode || v.mode, freq = p?.freq || (mode === 'limit' ? 1 : Number(v.freq || 1));
      if (income) {
        const active = state.incomes.filter(x => x.id !== p?.id && x.personId === v.personId && (!x.end || x.end >= since));
        if (active.length >= 3) return 'Osoba už má 3 příjmy.';
      }
      if (mode === 'limit' && state.recurring.some(x => x.id !== p?.id && x.mode === 'limit' && (!x.end || x.end >= since) && x.versions.some(y => y.categoryId === v.categoryId)))
        return 'Tahle kategorie už limit má.';
      const version = { from: since, amount, categoryId: v.categoryId, accountId: v.accountId };
      const item = { id: p?.id || M.uid(), name: v.name.trim(), freq, start: p?.start || since,
        end: p ? p.end : v.once ? since : null,
        versions: (p ? p.versions.filter(y => y.from < since) : []).concat(version),
        ...(income ? { personId: v.personId } : { mode }) };
      return saved(await commit(s => { const i = s[key].findIndex(x => x.id === item.id); if (i < 0) s[key].push(item); else s[key][i] = item; }));
    },
    p && (async () => {
      const m = from;
      if (!confirm(`Ukončit od měsíce ${monthName(m)}? Historie zůstane.`)) return false;
      // Už potvrzený měsíc v rozpočtu zůstává.
      const last = state.transactions.some(t => t.planId === p.id && t.planMonth === m) ? m : M.addMonths(m, -1);
      return saved(await commit(s => {
        if (last >= p.start) { s[key].find(x => x.id === p.id).end = last; return; }
        s[key] = s[key].filter(x => x.id !== p.id);
        s.transactions.forEach(t => { if (t.planId === p.id) { delete t.planId; delete t.planMonth; } });
      }));
    }));
  if (p) sheet.querySelector('[data-del]').textContent = 'Ukončit';
}

function confirmPlan(key, planId) {
  const p = state[key].find(x => x.id === planId), v = M.versionAt(p, budgetMonth), income = key === 'incomes';
  txForm({ type: income ? 'income' : 'expense', amount: v.amount, name: p.name, categoryId: v.categoryId, accountId: v.accountId,
    date: M.today(), planId: p.id, planMonth: budgetMonth, ...(income ? { personId: p.personId } : {}) });
}

function goalForm(g) {
  form(g ? 'Upravit cíl' : 'Nový cíl', `<label>Název<input name="name" maxlength="40" value="${esc(g?.name || '')}" placeholder="např. dovolená"></label>
    <label>Cílová částka (Kč)<input name="target" inputmode="decimal" value="${g ? input(g.target) : ''}"></label>
    ${g ? '' : '<label>Už mám naspořeno (Kč)<input name="start" inputmode="decimal" value="0"></label>'}
    <label>Na kterém účtu peníze leží<select name="accountId">${opts(state.accounts, g?.accountId)}</select></label>
    <label>Termín (nepovinný)<input name="deadline" type="month" value="${g?.deadline || ''}"></label>`,
    async v => {
      const target = M.parseAmount(v.target), start = g ? 0 : M.parseAmount(v.start || '0');
      if (!v.name.trim()) return 'Zadej název.';
      if (!target || target < 0) return 'Zadej cílovou částku větší než nula.';
      if (start === null || start < 0) return 'Naspořenou částku zadej číslem.';
      if (v.deadline && !/^\d{4}-\d{2}$/.test(v.deadline)) return 'Termín zadej jako měsíc.';
      const item = { id: g?.id || M.uid(), name: v.name.trim(), target, deadline: v.deadline, accountId: v.accountId,
        moves: g ? g.moves : start ? [{ amount: start, date: M.today(), accountId: v.accountId }] : [] };
      return saved(await commit(s => { const i = s.goals.findIndex(x => x.id === item.id); if (i < 0) s.goals.push(item); else s.goals[i] = item; }));
    },
    g && (async () => confirm('Smazat cíl? Peníze na účtu zůstanou a budou zase volné.') ? saved(await commit(s => { s.goals = s.goals.filter(x => x.id !== g.id); })) : false));
}

// Přiřazení nebo uvolnění peněz. Volitelně s převodem, nikdy jako příjem či výdaj.
function moveForm(g, sign) {
  const others = state.accounts.filter(a => a.id !== g.accountId), add = sign > 0;
  form(`${add ? 'Přidat na' : 'Vybrat z'}: ${esc(g.name)}`, `<label>Částka (Kč)<input name="amount" inputmode="decimal"></label>
    <label>${add ? 'Odkud peníze jdou' : 'Kam peníze jdou'}<select name="other">${opts(others, '', `zůstávají na účtu ${esc(acc(g.accountId).name)}`)}</select></label>`,
    async v => {
      const amount = M.parseAmount(v.amount), date = M.today();
      if (!amount || amount < 0) return 'Zadej částku větší než nula.';
      if (!add && amount > M.goalSaved(g)) return `Na cíli je jen ${money(M.goalSaved(g))}.`;
      const taken = state.goals.filter(x => x.accountId === g.accountId).reduce((s, x) => s + M.goalSaved(x), 0);
      if (add && !v.other && amount > M.balance(state, g.accountId) - taken) return 'Na účtu tolik volných peněz není. Vyber, odkud je převést.';
      const txId = v.other ? M.uid() : undefined;
      return saved(await commit(s => {
        if (txId) s.transactions.push({ id: txId, type: 'transfer', amount, name: g.name, date, accountId: add ? v.other : g.accountId, toId: add ? g.accountId : v.other });
        s.goals.find(x => x.id === g.id).moves.push({ amount: sign * amount, date, accountId: g.accountId, ...(txId ? { txId } : {}) });
      }));
    });
}

// Přepínač ✕ / ✓: zaplacení vytvoří transakci, zrušení ji smaže.
async function togglePaid(planId) {
  const m = budgetMonth, p = state.recurring.find(x => x.id === planId), v = M.versionAt(p, m);
  const linked = t => t.planId === planId && t.planMonth === m;
  const paid = state.transactions.filter(linked);
  if (paid.length) {
    if (!confirm(`Označit „${p.name}“ jako nezaplacené? Platba se smaže a peníze se vrátí na účet.`)) return;
    await commit(s => { s.transactions = s.transactions.filter(t => !linked(t)); });
    return;
  }
  if (!confirm(`Zaplaceno „${p.name}“ ${money(v.amount)} z účtu ${acc(v.accountId).name}?`)) return;
  const [y, mo] = m.split('-').map(Number);
  const date = m === M.today().slice(0, 7) ? M.today() : `${m}-${new Date(y, mo, 0).getDate()}`;
  if (await commit(s => { s.transactions.push({ id: M.uid(), type: 'expense', amount: v.amount, name: p.name, date,
    categoryId: v.categoryId, accountId: v.accountId, planId, planMonth: m }); })) toast('Zaplaceno ✓');
}

async function backup() {
  const now = Date.now(), data = structuredClone(state); data.meta.lastBackup = now;
  const file = new File([JSON.stringify(data)], `rozpocet-zaloha-${M.today()}.json`, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  } catch (e) { if (e.name !== 'AbortError') toast('Zálohu se nepodařilo vytvořit'); return; }
  if (await commit(s => { s.meta.lastBackup = now; })) toast('Záloha vytvořena, ulož ji do Souborů');
}

async function restore(file) {
  let data;
  try { data = M.validate(JSON.parse(await file.text())); }
  catch { alert('Soubor není platná záloha této aplikace. Data zůstala beze změny.'); return; }
  if (!confirm(`Obnovit zálohu (${data.transactions.length} transakcí)? Současná data se přepíšou.`)) return;
  try { await store.save(data); } catch { toast('Obnovení se nezdařilo'); return; }
  state = data; Object.assign(filter, { account: '', category: '', q: '', month: '' }); render(); toast('Obnoveno');
}

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !state || sheet.contains(b)) return;
  const d = b.dataset;
  if (b.id === 'fab') txForm();
  else if (d.tab) { tab = d.tab; render(); scrollTo(0, 0); }
  else if (d.period) { period = d.period; statMonth = M.today().slice(0, 7); render(); }
  else if (d.step) { statMonth = M.addMonths(statMonth, Number(d.step) * (period === 'year' ? 12 : 1)); render(); }
  else if (d.goal) goalForm(state.goals.find(g => g.id === d.goal));
  else if (d.add) moveForm(state.goals.find(g => g.id === d.add), 1);
  else if (d.take) moveForm(state.goals.find(g => g.id === d.take), -1);
  else if (d.act === 'goal') goalForm();
  else if (d.month) { budgetMonth = M.addMonths(budgetMonth, Number(d.month)); render(); }
  else if (d.pay) togglePaid(d.pay);
  else if (d.got) confirmPlan('incomes', d.got);
  else if (d.plan) planForm('recurring', state.recurring.find(p => p.id === d.plan));
  else if (d.income) planForm('incomes', state.incomes.find(p => p.id === d.income));
  else if (d.newIncome) planForm('incomes', null, d.newIncome);
  else if (d.person) personForm(state.persons.find(p => p.id === d.person));
  else if (d.act === 'person') personForm();
  else if (d.act === 'plan') planForm('recurring');
  else if (d.tx) txForm(state.transactions.find(t => t.id === d.tx));
  else if (d.account) { Object.assign(filter, { account: d.account, category: '', month: '', q: '' }); tab = 'tx'; render(); }
  else if (d.category) { Object.assign(filter, { category: d.category, account: '', month: tab !== 'stats' ? M.today().slice(0, 7) : period === 'month' ? statMonth : period === 'year' ? statMonth.slice(0, 4) : '', q: '' }); tab = 'tx'; render(); }
  else if (d.editAccount) accountForm(acc(d.editAccount));
  else if (d.editCategory) categoryForm(cat(d.editCategory));
  else if (d.act === 'account') accountForm();
  else if (d.act === 'category') categoryForm();
  else if (d.act === 'transfer') txForm(null, 'transfer');
  else if (d.act === 'backup') backup();
});
view.addEventListener('input', e => {
  const key = e.target.dataset.f; if (!key) return;
  filter[key] = e.target.value; $('#list').innerHTML = txList();
});
view.addEventListener('change', e => { if (e.target.id === 'restore' && e.target.files[0]) restore(e.target.files[0]); });

try {
  state = await store.load();
  if (state) M.validate(state);
  else { state = M.emptyState(); await store.save(state); }
  render();
  navigator.storage?.persist?.();
} catch {
  state = null;
  view.innerHTML = '<div class="card warn">Data se nepodařilo načíst. Nic jsem nepřepsal. Zkus aplikaci zavřít a otevřít znovu.</div>';
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
