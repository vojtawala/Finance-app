import * as M from './model.js';
import * as store from './store.js';

let state, tab = 'home', shownTotal = 0;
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

const views = {
  home() {
    const m = M.today().slice(0, 7), list = state.transactions.filter(t => t.date.startsWith(m));
    const cats = M.byCategory(state, list), last = state.meta.lastBackup;
    const overdue = state.transactions.length && (!last || Date.now() - last > 30 * 864e5);
    return `<h1>Přehled</h1>
    <div class="card hero"><div>Všechny peníze</div><div class="big" id="total">${money(shownTotal)}</div></div>
    ${overdue ? `<div class="card warn">${last ? 'Poslední záloha je starší než 30 dní.' : 'Data ještě nemáš zálohovaná.'}<button class="btn" data-act="backup">Zálohovat teď</button></div>` : ''}
    <div class="muted">${monthName(m)}</div>
    <div class="split"><div class="card"><div class="muted">Příjmy</div><div class="num good">${money(M.sumType(list, 'income'))}</div></div>
    <div class="card"><div class="muted">Výdaje</div><div class="num bad">${money(M.sumType(list, 'expense'))}</div></div></div>
    <h2>Účty</h2><div class="card">${accountRows()}</div>
    <h2>Výdaje podle kategorií</h2><div class="card">${cats.length ? donut(cats) + cats.map(c => `<button class="row" data-category="${c.id}"><span class="ico" style="background:${c.color}22">${esc(c.icon)}</span><span class="grow">${esc(c.name)}<span class="bar"><i style="display:block;width:${c.sum / cats[0].sum * 100}%;background:${c.color}"></i></span></span><span class="num">${money(c.sum)}</span></button>`).join('') : '<p class="muted">Tento měsíc zatím žádné výdaje. Přidej první tlačítkem +.</p>'}</div>`;
  },
  tx() {
    const months = [...new Set([M.today().slice(0, 7), ...state.transactions.map(t => t.date.slice(0, 7))])].sort().reverse();
    return `<h1>Transakce</h1><div class="filters">
      <select data-f="month">${opts(months.map(m => ({ id: m, name: monthName(m) })), filter.month, 'Celá historie')}</select>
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
  form(t ? 'Upravit' : 'Nová transakce', `<div class="seg">${Object.entries(names).map(([k, n]) => `<button type="button" data-type="${k}" class="${k === type ? 'on' : ''}">${n}</button>`).join('')}</div>
    <label>Částka (Kč)<input name="amount" inputmode="decimal" value="${t ? input(t.amount) : ''}" placeholder="0"></label>
    <label>Název<input name="name" maxlength="60" value="${esc(t?.name || '')}" placeholder="např. nákup"></label>
    ${type === 'transfer' ? '' : `<label>Kategorie<select name="categoryId">${opts(cats, t?.categoryId)}</select></label>`}
    <label>${type === 'transfer' ? 'Z účtu' : 'Účet'}<select name="accountId">${opts(state.accounts, from)}</select></label>
    ${type === 'transfer' ? `<label>Na účet<select name="toId">${opts(state.accounts, t?.toId || state.accounts.find(a => a.id !== from).id)}</select></label>` : ''}
    <label>Datum<input name="date" type="date" max="${M.today()}" value="${t?.date || M.today()}"></label>`,
    async v => {
      const amount = M.parseAmount(v.amount);
      if (!amount || amount < 0) return 'Zadej částku větší než nula, např. 850 nebo 49,90.';
      if (!v.date || v.date > M.today()) return 'Zadej datum, nejpozději dnešní.';
      if (type === 'transfer' && v.accountId === v.toId) return 'Vyber dva různé účty.';
      if (type !== 'transfer' && !v.categoryId) return 'Nejdřív vytvoř kategorii.';
      const item = { id: t?.id || M.uid(), type, amount, name: v.name.trim(), date: v.date, accountId: v.accountId,
        ...(type === 'transfer' ? { toId: v.toId } : { categoryId: v.categoryId }) };
      return saved(await commit(s => { s.transactions = s.transactions.filter(x => x.id !== item.id).concat(item); }));
    },
    t && (async () => confirm('Smazat transakci?') ? saved(await commit(s => { s.transactions = s.transactions.filter(x => x.id !== t.id); })) : false));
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
      if (state.transactions.some(t => t.categoryId === c.id)) return 'Kategorie má transakce, nejde smazat.';
      if (!confirm('Smazat kategorii?')) return false;
      if (filter.category === c.id) filter.category = '';
      return saved(await commit(s => { s.categories = s.categories.filter(x => x.id !== c.id); }));
    }));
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
  else if (d.tx) txForm(state.transactions.find(t => t.id === d.tx));
  else if (d.account) { Object.assign(filter, { account: d.account, category: '', month: '', q: '' }); tab = 'tx'; render(); }
  else if (d.category) { Object.assign(filter, { category: d.category, account: '', month: M.today().slice(0, 7), q: '' }); tab = 'tx'; render(); }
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
