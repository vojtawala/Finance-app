// Datový model a výpočty. Částky jsou v haléřích (celá čísla), aby nevznikaly chyby v zaokrouhlení.
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

// Kategorie přidané v aktualizaci. Doplní se jednou, takže smazané se nevrací.
export function upgrade(s) {
  if (s.meta.cats2) return false;
  for (const [name, icon, color] of [['Investice', '📈', '#2b8fd6'], ['Kapesné', '👛', '#d6569f'], ['Tarify', '📱', '#12a5a5'], ['Internet', '🌐', '#4a72e0'], ['Pojištění', '🛡️', '#8a6d3b']])
    if (!s.categories.some(c => c.type === 'expense' && c.name.trim().toLocaleLowerCase('cs') === name.toLocaleLowerCase('cs')))
      s.categories.push({ id: uid(), name, type: 'expense', icon, color });
  s.meta.cats2 = true;
  return true;
}

export function emptyState() {
  const cat = (name, type, icon, color) => ({ id: uid(), name, type, icon, color });
  const state = {
    app: 'rozpocet', version: 1,
    accounts: [{ id: uid(), name: 'Běžný účet', initial: 0 }],
    categories: [
      cat('Potraviny', 'expense', '🛒', '#0f9d6e'), cat('Bydlení', 'expense', '🏠', '#6356e5'),
      cat('Doprava', 'expense', '⛽', '#e08a1e'), cat('Restaurace', 'expense', '🍽️', '#d9485f'),
      cat('Zábava', 'expense', '🎉', '#a256d8'), cat('Ostatní', 'expense', '📦', '#73758f'),
      cat('Výplata', 'income', '💼', '#0f9d6e'), cat('Jiný příjem', 'income', '💰', '#2b8fd6')
    ],
    transactions: [],
    // připraveno pro další části
    persons: [], incomes: [], recurring: [], goals: [],
    meta: { lastBackup: null }
  };
  upgrade(state);
  return state;
}

export function balance(state, accountId) {
  let sum = state.accounts.find(a => a.id === accountId).initial;
  for (const t of state.transactions) {
    if (t.accountId === accountId) sum += t.type === 'income' ? t.amount : -t.amount;
    if (t.type === 'transfer' && t.toId === accountId) sum += t.amount;
  }
  return sum;
}
export const total = state => state.accounts.reduce((s, a) => s + balance(state, a.id), 0);
export const sumType = (list, type) => list.filter(t => t.type === type).reduce((s, t) => s + t.amount, 0);

export function byCategory(state, list) {
  return state.categories.filter(c => c.type === 'expense')
    .map(c => ({ ...c, sum: list.filter(t => t.type === 'expense' && t.categoryId === c.id).reduce((s, t) => s + t.amount, 0) }))
    .filter(c => c.sum > 0).sort((a, b) => b.sum - a.sum);
}

export function parseAmount(text) {
  const clean = String(text).replace(/\s|Kč/g, '').replace(',', '.').replace('−', '-');
  if (!/^-?\d{1,11}(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

// Kontrola zálohy před obnovením: poškozený soubor nesmí přepsat data.
export function validate(s) {
  const fail = () => { throw new Error('Soubor není platná záloha této aplikace.'); };
  if (!s || s.app !== 'rozpocet' || s.version !== 1) fail();
  for (const k of ['accounts', 'categories', 'transactions', 'persons', 'incomes', 'recurring', 'goals'])
    if (!Array.isArray(s[k])) fail();
  const id = v => typeof v === 'string' && /^[a-z0-9]+$/.test(v);
  const str = v => typeof v === 'string';
  const int = v => Number.isSafeInteger(v);
  if (!s.accounts.length || !s.accounts.every(a => id(a.id) && str(a.name) && int(a.initial))) fail();
  if (!s.categories.every(c => id(c.id) && str(c.name) && str(c.icon) && /^#[0-9a-f]{6}$/i.test(c.color) && ['expense', 'income'].includes(c.type))) fail();
  const acc = new Set(s.accounts.map(a => a.id)), cats = new Map(s.categories.map(c => [c.id, c.type]));
  for (const t of s.transactions) {
    if (!id(t.id) || !int(t.amount) || t.amount <= 0 || !str(t.name) || !/^\d{4}-\d{2}-\d{2}$/.test(t.date) || !acc.has(t.accountId)) fail();
    if (t.type === 'transfer') { if (!acc.has(t.toId) || t.toId === t.accountId) fail(); }
    else if (!['expense', 'income'].includes(t.type) || cats.get(t.categoryId) !== t.type) fail();
  }
  if (!s.meta || typeof s.meta !== 'object') fail();
  if (!s.persons.every(p => id(p.id) && str(p.name))) fail();
  const month = v => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
  const persons = new Set(s.persons.map(p => p.id));
  const plan = (p, type) => id(p.id) && str(p.name) && month(p.start) && (p.end === null || month(p.end)) && [1, 3, 12].includes(p.freq) &&
    Array.isArray(p.versions) && p.versions.length && p.versions.every(v => month(v.from) && int(v.amount) && v.amount > 0 && acc.has(v.accountId) && cats.get(v.categoryId) === type);
  if (!s.incomes.every(p => plan(p, 'income') && persons.has(p.personId))) fail();
  if (!s.recurring.every(p => plan(p, 'expense') && ['pay', 'limit'].includes(p.mode))) fail();
  if (!s.goals.every(g => id(g.id) && str(g.name) && int(g.target) && g.target > 0 && (g.deadline === '' || month(g.deadline)) && acc.has(g.accountId) &&
    Array.isArray(g.moves) && g.moves.every(v => int(v.amount) && /^\d{4}-\d{2}-\d{2}$/.test(v.date) && (v.txId === undefined || id(v.txId))))) fail();
  for (const t of s.transactions) {
    if (t.planId !== undefined && !(id(t.planId) && month(t.planMonth))) fail();
    if (t.personId !== undefined && !persons.has(t.personId)) fail();
  }
  return s;
}

export const monthDiff = (a, b) => (b.slice(0, 4) - a.slice(0, 4)) * 12 + (b.slice(5) - a.slice(5));
export function addMonths(m, n) {
  const x = Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1 + n;
  return `${Math.floor(x / 12)}-${String(x % 12 + 1).padStart(2, '0')}`;
}
export const isDue = (p, m) => m >= p.start && (!p.end || m <= p.end) && monthDiff(p.start, m) % p.freq === 0;
// Verze platná pro daný měsíc. Změna od určitého měsíce tak nepřepíše historii.
export const versionAt = (p, m) => p.versions.filter(v => v.from <= m).at(-1) || p.versions[0];

export function budget(state, m) {
  const list = state.transactions.filter(t => t.date.startsWith(m));
  const fixed = new Set(state.recurring.filter(p => p.mode === 'pay').map(p => p.id));
  const items = state.recurring.filter(p => isDue(p, m)).map(p => {
    const v = versionAt(p, m);
    // Pevná platba se páruje přes planId, limit sčítá nákupy v kategorii (bez pevných plateb).
    const own = p.mode === 'pay'
      ? state.transactions.filter(t => t.planId === p.id && t.planMonth === m)
      : list.filter(t => t.type === 'expense' && t.categoryId === v.categoryId && !fixed.has(t.planId));
    const spent = own.reduce((s, t) => s + t.amount, 0);
    const paid = p.mode === 'pay' && own.length > 0;
    return { plan: p, ...v, spent, paid, left: paid ? 0 : v.amount - spent };
  });
  const incomes = state.incomes.filter(p => isDue(p, m)).map(p => {
    const own = state.transactions.filter(t => t.planId === p.id && t.planMonth === m);
    return { plan: p, ...versionAt(p, m), got: own.reduce((s, t) => s + t.amount, 0), done: own.length > 0 };
  });
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  // Výsledek měsíce = příjmy − (pravidelné výdaje + ostatní výdaje). Potvrzení platby ho nemění.
  const limited = new Set(items.filter(i => i.plan.mode === 'limit').map(i => i.categoryId));
  const regular = sum(items, i => i.plan.mode === 'limit' ? Math.max(i.amount, i.spent) : i.paid ? i.spent : i.amount);
  const extra = sum(list.filter(t => t.type === 'expense' && !fixed.has(t.planId) && !limited.has(t.categoryId)), t => t.amount);
  const planIds = new Set(state.incomes.map(p => p.id));
  const income = sum(incomes, i => i.done ? i.got : i.amount) + sum(list.filter(t => t.type === 'income' && !planIds.has(t.planId)), t => t.amount);
  return {
    items, incomes, regular, extra, income, result: income - regular - extra,
    planned: sum(items, i => i.amount), spent: sum(items, i => i.spent),
    left: sum(items, i => Math.max(0, i.left)), over: sum(items, i => Math.max(0, -i.left)),
    expected: sum(incomes, i => i.done ? i.got : i.amount)
  };
}

export const goalSaved = (g, month) => Math.max(0, g.moves.filter(v => !month || v.date.slice(0, 7) <= month).reduce((s, v) => s + v.amount, 0));
export const reserved = (state, month) => state.goals.reduce((s, g) => s + goalSaved(g, month), 0);
export function monthly(g) {
  const rest = g.target - goalSaved(g), now = today().slice(0, 7);
  if (rest <= 0 || !g.deadline || g.deadline < now) return null;
  return Math.ceil(rest / (monthDiff(now, g.deadline) + 1) / 100) * 100;
}
// Po úpravě nebo smazání převodu srovná částky přiřazené k cílům.
export function syncMoves(state, txId) {
  const t = state.transactions.find(x => x.id === txId);
  for (const g of state.goals) g.moves = g.moves.flatMap(v => {
    if (v.txId !== txId) return [v];
    if (!t || t.type !== 'transfer' || (v.amount > 0 ? t.toId : t.accountId) !== v.accountId) return [];
    return [{ ...v, amount: Math.sign(v.amount) * t.amount, date: t.date }];
  });
}
