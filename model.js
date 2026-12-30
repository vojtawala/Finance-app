// Datový model a výpočty. Částky jsou v haléřích (celá čísla), aby nevznikaly chyby v zaokrouhlení.
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

export function emptyState() {
  const cat = (name, type, icon, color) => ({ id: uid(), name, type, icon, color });
  return {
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
  return s;
}
