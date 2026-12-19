/* Caderninho v6.4.1 — aplicativo (os 3 scripts da versão em arquivo único, mesma ordem) */
/* ===== 00-config.js ===== */
/* ==========================================================================
   CONFIG — ÚNICO lugar para ligar a conta/nuvem (opcional).
   Enquanto url e anonKey estiverem vazios, o app funciona 100% neste aparelho.

   Como ligar:
     1) Crie um projeto em supabase.com.
     2) No "SQL Editor", rode o SQL abaixo (cria a tabela com RLS: cada pessoa só enxerga a própria linha).
     3) Em Settings > API, copie "Project URL" e a chave "anon public" para cá.
        (A chave anon é pública por desenho. NUNCA use a service_role.)
     4) Em Authentication, deixe "Confirm email" ligado e coloque o endereço do app em "Site URL".

   --- SQL (rode uma vez) ---
   create table if not exists public.caderninho_data (
     user_id    uuid primary key references auth.users(id) on delete cascade,
     data       jsonb not null,
     version    integer not null default 1,
     updated_at timestamptz not null default now()
   );
   alter table public.caderninho_data enable row level security;
   create policy "le_propria_linha"   on public.caderninho_data for select using (auth.uid() = user_id);
   create policy "cria_propria_linha" on public.caderninho_data for insert with check (auth.uid() = user_id);
   create policy "muda_propria_linha" on public.caderninho_data for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
   create policy "apaga_propria_linha" on public.caderninho_data for delete using (auth.uid() = user_id);
   --- fim do SQL ---
   ========================================================================== */
(function (global) {
  'use strict';
  const C = (global.Caderninho = global.Caderninho || {});
  const defaults = {
    sync: {
      provider: 'supabase',
      url: 'https://brzigqqpqiycooycdubd.supabase.co',
      anonKey: 'sb_publishable_mukxIvKDZQkke2fUmkIQgg_AvITxnv9',
      table: 'caderninho_data',
    },
  };
  const extra = global.CADERNINHO_CONFIG || {};
  C.Config = { sync: Object.assign({}, defaults.sync, extra.sync || {}) };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 01-utils.js ===== */
/* ==========================================================================
   Utils — dinheiro (centavos), datas (ISO local), telefone, texto seguro
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});
  C.Views = C.Views || {};
  C.Actions = C.Actions || {};

  const MAX_CENTS = 99999999999; // R$ 999.999.999,99 (cabe no campo de valor do Pix)
  const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const VALID_DDD = new Set('11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99'.split(' '));

  const pad = (n) => String(n).padStart(2, '0');

  function escapeHTML(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ---------- Datas (sempre "AAAA-MM-DD" no horário local) ---------- */
  function toISO(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function today() { return toISO(new Date()); }

  /** true se for uma data ISO real (rejeita 2026-02-30, 2026-13-01, "abc"...). */
  function isValidISO(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    if (y < 1900 || y > 2200) return false;
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }
  function parseISO(s) {
    const [y, m, d] = String(s).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0); // meio-dia: imune a horário de verão
  }
  function addDays(iso, n) { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d); }
  /** dias de a até b (b - a). */
  function diffDays(a, b) { return Math.round((parseISO(b) - parseISO(a)) / 86400000); }
  /** Soma meses sem "escorregar" (31/jan + 1 mês = 28/fev, e depois volta ao dia 31 se anchorDay for passado). */
  function addMonths(iso, n, anchorDay) {
    const d = parseISO(iso);
    const day = anchorDay || d.getDate();
    const first = new Date(d.getFullYear(), d.getMonth() + n, 1, 12);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0, 12).getDate();
    first.setDate(Math.min(day, last));
    return toISO(first);
  }
  function formatDate(iso) {
    if (!isValidISO(iso)) return '';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }
  function formatDateLong(iso) {
    if (!isValidISO(iso)) return '';
    const d = parseISO(iso);
    return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`;
  }
  function dayHeading(iso) {
    const n = diffDays(today(), iso);
    if (n === 0) return 'Hoje';
    if (n === -1) return 'Ontem';
    const d = parseISO(iso);
    const cap = WEEKDAYS[d.getDay()].split('-')[0];
    return `${cap.charAt(0).toUpperCase() + cap.slice(1)}, ${d.getDate()} de ${MONTHS_SHORT[d.getMonth()]}`;
  }
  function monthKey(iso) { return String(iso).slice(0, 7); }
  function monthName(key) {
    const [y, m] = key.split('-').map(Number);
    const name = MONTHS[m - 1];
    return y === new Date().getFullYear() ? name : `${name} de ${y}`;
  }
  function monthLabelFull(key) {
    const [y, m] = key.split('-').map(Number);
    return `${MONTHS[m - 1].charAt(0).toUpperCase() + MONTHS[m - 1].slice(1)} de ${y}`;
  }
  function monthShort(key) { return MONTHS_SHORT[Number(key.split('-')[1]) - 1]; }
  function shiftMonth(key, n) {
    const [y, m] = key.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1, 12);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  }
  function monthRange(key) {
    const [y, m] = key.split('-').map(Number);
    const last = new Date(y, m, 0, 12).getDate();
    return { from: `${key}-01`, to: `${key}-${pad(last)}` };
  }
  function dueLabel(iso) {
    const n = diffDays(today(), iso);
    if (n < -1) return `Venceu há ${-n} dias (${formatDate(iso)})`;
    if (n === -1) return 'Venceu ontem';
    if (n === 0) return 'Vence hoje';
    if (n === 1) return 'Vence amanhã';
    if (n <= 7) return `Vence em ${n} dias (${formatDate(iso)})`;
    return `Vence em ${formatDate(iso)}`;
  }

  /* ---------- Dinheiro (centavos inteiros) ---------- */
  function formatMoney(cents) {
    let c = Math.round(Number(cents) || 0);
    const neg = c < 0;
    c = Math.abs(c);
    const reais = Math.floor(c / 100);
    const cc = pad(c % 100);
    const int = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${neg ? '-' : ''}R$ ${int},${cc}`;
  }
  /** "1250" -> "12,50" (valor para o campo de texto). */
  function centsToInput(cents) {
    const c = Math.max(0, Math.round(Number(cents) || 0));
    const reais = Math.floor(c / 100);
    return `${String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${pad(c % 100)}`;
  }
  /**
   * Texto -> centavos, sem usar ponto flutuante.
   * Aceita "12,50", "1.234,56", "12.50", "1234", "R$ 12,5". Nunca devolve NaN: texto inválido = 0.
   * Regra: o ÚLTIMO separador (, ou .) é decimal se vier seguido de 1 ou 2 dígitos; se vier
   * seguido de 3 dígitos é separador de milhar. Campos com máscara sempre usam "1.234,56".
   */
  function parseMoney(text) {
    if (typeof text === 'number') return Number.isFinite(text) ? Math.max(0, Math.min(MAX_CENTS, Math.round(text))) : 0;
    let s = String(text == null ? '' : text).replace(/[^\d.,]/g, '');
    if (!s) return 0;
    const lastSep = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
    let intPart = s, decPart = '';
    if (lastSep >= 0) {
      const after = s.slice(lastSep + 1);
      const before = s.slice(0, lastSep);
      if (after.length === 1 || after.length === 2) { intPart = before; decPart = after; }
      else if (after.length === 0) { intPart = before; }
      else { intPart = s; } // 3+ dígitos depois do separador: é milhar (1.234 = mil duzentos e trinta e quatro)
    }
    intPart = intPart.replace(/[.,]/g, '').replace(/^0+(?=\d)/, '');
    if (intPart.length > 11) return MAX_CENTS;
    const cents = Number(intPart || '0') * 100 + Number((decPart + '00').slice(0, 2));
    return Math.min(MAX_CENTS, cents);
  }
  /** Máscara estilo banco: só dígitos, preenchem da direita para a esquerda ("1250" -> "12,50"). */
  function maskMoney(raw) {
    const digits = String(raw || '').replace(/\D/g, '').replace(/^0+/, '').slice(0, 11);
    if (!digits) return '';
    const cents = Number(digits);
    return centsToInput(Math.min(cents, MAX_CENTS));
  }

  /* ---------- Telefone / nomes ---------- */
  /** Devolve "55DDDNUMERO" (só dígitos) ou null se o número não parecer de celular/fixo do Brasil. */
  function normalizePhoneBR(raw) {
    let d = String(raw || '').replace(/\D/g, '');
    if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2);
    if (d.length === 11 || d.length === 10) {
      if (!VALID_DDD.has(d.slice(0, 2))) return null;
      if (d.length === 11 && d[2] !== '9') return null;
      return '55' + d;
    }
    return null;
  }
  function formatPhoneBR(raw) {
    const n = normalizePhoneBR(raw);
    if (!n) return String(raw || '');
    const d = n.slice(2);
    return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  }
  function firstName(name) { return String(name || '').trim().split(/\s+/)[0] || ''; }
  function stripAccents(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, ''); }

  function sum(list, fn) { let t = 0; for (const x of list) t += fn(x); return t; }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }

  function uid() {
    try {
      if (global.crypto && global.crypto.randomUUID) return global.crypto.randomUUID().replace(/-/g, '').slice(0, 16);
      if (global.crypto && global.crypto.getRandomValues) {
        const a = new Uint8Array(8); global.crypto.getRandomValues(a);
        return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
      }
    } catch (e) { /* cai no Math.random */ }
    return (Date.now().toString(16) + Math.random().toString(16).slice(2)).slice(0, 16);
  }
  function randomAlnum(n) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = '';
    try {
      const a = new Uint8Array(n); global.crypto.getRandomValues(a);
      for (let i = 0; i < n; i++) out += chars[a[i] % chars.length];
    } catch (e) { for (let i = 0; i < n; i++) out += chars[Math.floor(Math.random() * chars.length)]; }
    return out;
  }
  function debounce(fn, ms) { let t; return function () { const a = arguments, c = this; clearTimeout(t); t = setTimeout(() => fn.apply(c, a), ms); }; }

  /** Evita injeção de fórmula ao abrir CSV no Excel/Planilhas. */
  function csvCell(v) {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function plural(n, a, b) { return n === 1 ? a : b; }

  C.Utils = {
    MAX_CENTS, escapeHTML, today, toISO, isValidISO, parseISO, addDays, diffDays, addMonths, formatDate, formatDateLong, dayHeading,
    monthKey, monthName, monthLabelFull, monthShort, shiftMonth, monthRange, dueLabel, plural,
    formatMoney, centsToInput, parseMoney, maskMoney, normalizePhoneBR, formatPhoneBR, firstName, stripAccents,
    sum, clamp, uid, randomAlnum, debounce, csvCell, pad, MONTHS,
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 02-qr.js ===== */
/* ==========================================================================
   QR Code — gerador próprio (modo byte, versões 1–40, correção de erro L/M/Q/H).
   Sem bibliotecas. Baseado na especificação ISO/IEC 18004.
   API: QR.encode(texto, 'M') -> { size, modules[][] }   QR.svg(texto, opts) -> string SVG
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});

  const ECL = { L: { ord: 0, bits: 1 }, M: { ord: 1, bits: 0 }, Q: { ord: 2, bits: 3 }, H: { ord: 3, bits: 2 } };

  const ECC_CODEWORDS_PER_BLOCK = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  ];
  const NUM_ERROR_CORRECTION_BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
  ];

  function numRawDataModules(ver) {
    let r = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const na = Math.floor(ver / 7) + 2;
      r -= (25 * na - 10) * na - 55;
      if (ver >= 7) r -= 36;
    }
    return r;
  }
  function numDataCodewords(ver, ecl) {
    return Math.floor(numRawDataModules(ver) / 8) - ECC_CODEWORDS_PER_BLOCK[ecl.ord][ver] * NUM_ERROR_CORRECTION_BLOCKS[ecl.ord][ver];
  }

  /* ---------- Reed–Solomon em GF(256) ---------- */
  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11d);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }
  function rsDivisor(degree) {
    const result = new Array(degree).fill(0);
    result[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < degree; j++) {
        result[j] = gfMul(result[j], root);
        if (j + 1 < degree) result[j] ^= result[j + 1];
      }
      root = gfMul(root, 0x02);
    }
    return result;
  }
  function rsRemainder(data, divisor) {
    const result = divisor.map(() => 0);
    for (const b of data) {
      const factor = b ^ result.shift();
      result.push(0);
      divisor.forEach((coef, i) => { result[i] ^= gfMul(coef, factor); });
    }
    return result;
  }

  function alignmentPositions(ver) {
    if (ver === 1) return [];
    const n = Math.floor(ver / 7) + 2;
    const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2;
    const size = ver * 4 + 17;
    const res = [6];
    for (let pos = size - 7; res.length < n; pos -= step) res.splice(1, 0, pos);
    return res;
  }

  function appendBits(val, len, bb) { for (let i = len - 1; i >= 0; i--) bb.push((val >>> i) & 1); }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(str));
    const s = unescape(encodeURIComponent(str)); const out = [];
    for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }

  function encode(text, eclName) {
    const ecl = ECL[eclName || 'M'] || ECL.M;
    const bytes = utf8Bytes(String(text));
    // menor versão que comporta os dados
    let ver = 1, capBits = 0, usedBits = 0;
    for (; ; ver++) {
      if (ver > 40) throw new Error('Texto grande demais para o QR Code');
      const ccBits = ver <= 9 ? 8 : 16;
      usedBits = 4 + ccBits + bytes.length * 8;
      capBits = numDataCodewords(ver, ecl) * 8;
      if (usedBits <= capBits && (ver > 9 || bytes.length < 256)) break;
    }
    const bb = [];
    appendBits(0x4, 4, bb);
    appendBits(bytes.length, ver <= 9 ? 8 : 16, bb);
    bytes.forEach((b) => appendBits(b, 8, bb));
    appendBits(0, Math.min(4, capBits - bb.length), bb);
    appendBits(0, (8 - (bb.length % 8)) % 8, bb);
    for (let pad = 0xec; bb.length < capBits; pad ^= 0xec ^ 0x11) appendBits(pad, 8, bb);
    const data = [];
    for (let i = 0; i < bb.length; i += 8) {
      let v = 0;
      for (let j = 0; j < 8; j++) v = (v << 1) | bb[i + j];
      data.push(v);
    }

    // ECC + intercalação
    const numBlocks = NUM_ERROR_CORRECTION_BLOCKS[ecl.ord][ver];
    const blockEccLen = ECC_CODEWORDS_PER_BLOCK[ecl.ord][ver];
    const rawCw = Math.floor(numRawDataModules(ver) / 8);
    const numShort = numBlocks - (rawCw % numBlocks);
    const shortLen = Math.floor(rawCw / numBlocks);
    const blocks = [];
    const div = rsDivisor(blockEccLen);
    for (let i = 0, k = 0; i < numBlocks; i++) {
      const dat = data.slice(k, k + shortLen - blockEccLen + (i < numShort ? 0 : 1));
      k += dat.length;
      const ecc = rsRemainder(dat, div);
      if (i < numShort) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    const all = [];
    for (let i = 0; i < blocks[0].length; i++) {
      blocks.forEach((blk, j) => { if (i !== shortLen - blockEccLen || j >= numShort) all.push(blk[i]); });
    }

    // matriz
    const size = ver * 4 + 17;
    const mod = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, dark) => { mod[y][x] = dark; fn[y][x] = true; };

    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    function finder(cx, cy) {
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        const x = cx + dx, y = cy + dy;
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, dist !== 2 && dist !== 4);
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    const ap = alignmentPositions(ver);
    ap.forEach((ax, i) => ap.forEach((ay, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === ap.length - 1) || (i === ap.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));

    function drawFormat(mask) {
      const d = (ecl.bits << 3) | mask;
      let rem = d;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const bits = ((d << 10) | rem) ^ 0x5412;
      const bit = (i) => ((bits >>> i) & 1) !== 0;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
      set(8, size - 8, true);
    }
    drawFormat(0);
    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const bits = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const dark = ((bits >>> i) & 1) !== 0;
        const a = size - 11 + (i % 3), b = Math.floor(i / 3);
        set(a, b, dark); set(b, a, dark);
      }
    }

    // zigue-zague
    let bitIdx = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - vert : vert;
          if (!fn[y][x] && bitIdx < all.length * 8) {
            mod[y][x] = ((all[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) !== 0;
            bitIdx++;
          }
        }
      }
    }

    function applyMask(mask) {
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        let inv;
        switch (mask) {
          case 0: inv = (x + y) % 2 === 0; break;
          case 1: inv = y % 2 === 0; break;
          case 2: inv = x % 3 === 0; break;
          case 3: inv = (x + y) % 3 === 0; break;
          case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
          case 5: inv = ((x * y) % 2) + ((x * y) % 3) === 0; break;
          case 6: inv = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break;
          default: inv = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
        }
        if (!fn[y][x] && inv) mod[y][x] = !mod[y][x];
      }
    }

    function penalty() {
      let score = 0;
      const line = (get) => {
        for (let a = 0; a < size; a++) {
          let run = 1;
          for (let b = 1; b < size; b++) {
            if (get(a, b) === get(a, b - 1)) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; } else run = 1;
          }
          // padrão tipo marcador de posição (1:1:3:1:1) com 4 claros ao lado
          for (let b = 0; b + 11 <= size; b++) {
            const p = [];
            for (let k = 0; k < 11; k++) p.push(get(a, b + k) ? 1 : 0);
            const s = p.join('');
            if (s === '10111010000' || s === '00001011101') score += 40;
          }
        }
      };
      line((a, b) => mod[a][b]);
      line((a, b) => mod[b][a]);
      for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) {
        const c = mod[y][x];
        if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) score += 3;
      }
      let dark = 0;
      for (const row of mod) for (const c of row) if (c) dark++;
      const total = size * size;
      score += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
      return score;
    }

    let best = 0, bestScore = Infinity;
    for (let m = 0; m < 8; m++) {
      applyMask(m); drawFormat(m);
      const p = penalty();
      if (p < bestScore) { best = m; bestScore = p; }
      applyMask(m); // desfaz
    }
    applyMask(best); drawFormat(best);
    return { size, version: ver, mask: best, modules: mod };
  }

  /** SVG pronto para colocar na tela (fundo branco + zona de silêncio de 4 módulos). */
  function svg(text, opts) {
    opts = opts || {};
    const qr = encode(text, opts.ecl || 'M');
    const quiet = 4;
    const dim = qr.size + quiet * 2;
    let d = '';
    for (let y = 0; y < qr.size; y++) {
      let x = 0;
      while (x < qr.size) {
        if (!qr.modules[y][x]) { x++; continue; }
        let w = 1;
        while (x + w < qr.size && qr.modules[y][x + w]) w++;
        d += `M${x + quiet} ${y + quiet}h${w}v1h-${w}z`;
        x += w;
      }
    }
    const label = opts.label || 'QR Code Pix';
    return `<svg class="qr" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg"><rect width="${dim}" height="${dim}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }

  C.QR = { encode, svg, _tables: { ECC_CODEWORDS_PER_BLOCK, NUM_ERROR_CORRECTION_BLOCKS, numRawDataModules, numDataCodewords } };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 03-pix.js ===== */
/* ==========================================================================
   Pix — "copia e cola" (BR Code estático, padrão do Banco Central) + QR Code
   Tudo é gerado no aparelho (funciona sem internet) e AUTO-VERIFICADO antes de
   ser mostrado: se o código gerado não passar na conferência, o app não exibe.

   API:
     Pix.build({ key, name, city, amountCents, txid })  -> "000201...6304ABCD"
     Pix.verify(code)                                  -> { ok, errors[], data }
     Pix.validateKey(type, texto)                      -> chave normalizada (ou lança Error amigável)
     Pix.forBill(bill, { qr })                         -> { code, svg, data }
     Pix.quick({ amountCents, description })           -> { code, svg, data }
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});
  const U = C.Utils;

  const GUI = 'br.gov.bcb.pix';
  const KEY_TYPES = [
    { id: 'cpf', label: 'CPF', placeholder: '000.000.000-00' },
    { id: 'cnpj', label: 'CNPJ', placeholder: '00.000.000/0000-00' },
    { id: 'phone', label: 'Celular', placeholder: '(81) 90000-0000' },
    { id: 'email', label: 'E-mail', placeholder: 'voce@exemplo.com' },
    { id: 'random', label: 'Aleatória', placeholder: 'cole a chave aleatória' },
  ];

  /* ---------- CRC16/CCITT-FALSE (poly 0x1021, init 0xFFFF) ---------- */
  function crc16(str) {
    let crc = 0xffff;
    for (let i = 0; i < str.length; i++) {
      crc ^= (str.charCodeAt(i) & 0xff) << 8;
      for (let b = 0; b < 8; b++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  /* ---------- Validação das chaves ---------- */
  function validCPF(d) {
    if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
    for (let t = 9; t < 11; t++) {
      let s = 0;
      for (let i = 0; i < t; i++) s += Number(d[i]) * (t + 1 - i);
      const dv = ((s * 10) % 11) % 10;
      if (dv !== Number(d[t])) return false;
    }
    return true;
  }
  /** CNPJ numérico OU alfanumérico (formato novo, a partir de 2026): 12 caracteres + 2 dígitos verificadores. */
  function validCNPJ(s) {
    if (!/^[0-9A-Z]{12}\d{2}$/.test(s) || /^(.)\1{13}$/.test(s)) return false;
    const val = (ch) => ch.charCodeAt(0) - 48;
    const dv = (base) => {
      const w = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
      let sum = 0;
      for (let i = 0; i < base.length; i++) sum += val(base[i]) * w[i];
      const r = sum % 11;
      return r < 2 ? 0 : 11 - r;
    };
    const d1 = dv(s.slice(0, 12));
    const d2 = dv(s.slice(0, 12) + d1);
    return s.slice(12) === `${d1}${d2}`;
  }
  const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

  /** Confere e normaliza a chave digitada. Lança Error com mensagem em português simples. */
  function validateKey(type, raw) {
    const text = String(raw == null ? '' : raw).trim();
    if (!text) throw new Error('Digite a sua chave Pix.');
    if (type === 'cpf') {
      const d = text.replace(/\D/g, '');
      if (d.length !== 11) throw new Error('O CPF precisa ter 11 números.');
      if (!validCPF(d)) throw new Error('Esse CPF não é válido. Confira os números.');
      return d;
    }
    if (type === 'cnpj') {
      const s = text.replace(/[.\-/\s]/g, '').toUpperCase();
      if (s.length !== 14) throw new Error('O CNPJ precisa ter 14 caracteres.');
      if (!validCNPJ(s)) throw new Error('Esse CNPJ não é válido. Confira os números.');
      return s;
    }
    if (type === 'phone') {
      const n = U.normalizePhoneBR(text);
      if (!n || n.length !== 13) throw new Error('Digite o celular com DDD, por exemplo (81) 90000-0000.');
      return '+' + n;
    }
    if (type === 'email') {
      const e = text.toLowerCase();
      if (e.length > 77) throw new Error('Esse e-mail é grande demais para uma chave Pix.');
      if (!EMAIL_RE.test(e)) throw new Error('Esse e-mail não parece certo. Confira se tem @ e o final (.com).');
      return e;
    }
    if (type === 'random') {
      const k = text.toLowerCase();
      if (!UUID_RE.test(k)) throw new Error('A chave aleatória tem 36 caracteres, assim: 123e4567-e12b-12d1-a456-426655440000.');
      return k;
    }
    throw new Error('Escolha o tipo da chave.');
  }
  /** Descobre o tipo só quando não há dúvida (e-mail, aleatória). CPF/celular/CNPJ numéricos o usuário escolhe. */
  function detectType(raw) {
    const t = String(raw || '').trim().toLowerCase();
    if (UUID_RE.test(t)) return 'random';
    if (t.includes('@')) return 'email';
    return null;
  }
  /** Versão para mostrar na tela (nunca mostra a chave inteira de CPF/celular). */
  function maskKey(type, key) {
    if (!key) return '';
    if (type === 'cpf') return `***.${key.slice(3, 6)}.${key.slice(6, 9)}-**`;
    if (type === 'cnpj') return `${key.slice(0, 2)}.***.***/${key.slice(8, 12)}-${key.slice(12)}`;
    if (type === 'phone') return `${key.slice(0, 5)}*****${key.slice(-4)}`;
    if (type === 'email') { const [u, d] = key.split('@'); return `${u.slice(0, 2)}***@${d}`; }
    return `${key.slice(0, 8)}…${key.slice(-4)}`;
  }

  /* ---------- Texto no padrão do BR Code (ASCII, sem acentos) ---------- */
  function clean(text, max) {
    return U.stripAccents(text).replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim();
  }
  const tlv = (id, value) => id + String(value.length).padStart(2, '0') + value;

  /** Monta o "Pix copia e cola". amountCents opcional (sem valor = o pagador digita). */
  function build(o) {
    o = o || {};
    const key = String(o.key || '').trim();
    if (!key) throw new Error('Falta a chave Pix.');
    if (key.length > 77) throw new Error('A chave Pix é grande demais.');
    const name = clean(o.name, 25);
    if (!name) throw new Error('Digite o seu nome (só letras e números, como aparece no banco).');
    const city = clean(o.city, 15);
    if (!city) throw new Error('Digite a sua cidade (só letras e números).');
    let amount = '';
    if (o.amountCents != null && o.amountCents !== '') {
      const c = Number(o.amountCents);
      if (!Number.isInteger(c) || c < 1) throw new Error('O valor do Pix precisa ser maior que zero.');
      if (c > U.MAX_CENTS) throw new Error('Esse valor é alto demais para um Pix.');
      amount = `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;
    }
    let txid = String(o.txid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25);
    if (!txid) txid = '***';

    const account = tlv('00', GUI) + tlv('01', key);
    let body = tlv('00', '01') + tlv('01', '11') + tlv('26', account) + tlv('52', '0000') + tlv('53', '986');
    if (amount) body += tlv('54', amount);
    body += tlv('58', 'BR') + tlv('59', name) + tlv('60', city) + tlv('62', tlv('05', txid));
    body += '6304';
    return body + crc16(body);
  }

  /** Lê o código de volta (campo a campo) e confere o CRC. Serve de "prova real" antes de mostrar. */
  function parse(code) {
    const out = {};
    let i = 0;
    while (i < code.length) {
      const id = code.slice(i, i + 2);
      const len = Number(code.slice(i + 2, i + 4));
      if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(code.slice(i + 2, i + 4))) throw new Error('Formato inválido');
      const val = code.slice(i + 4, i + 4 + len);
      if (val.length !== len) throw new Error('Tamanho de campo inválido');
      out[id] = val;
      i += 4 + len;
    }
    return out;
  }
  function verify(code) {
    const errors = [];
    let f = {};
    try {
      if (typeof code !== 'string' || code.length < 50) throw new Error('Código curto demais');
      if (!/^[\x20-\x7E]+$/.test(code)) errors.push('O código tem caracteres fora do padrão.');
      if (code.slice(-8, -4) !== '6304') errors.push('Falta o campo de conferência (CRC).');
      else if (crc16(code.slice(0, -4)) !== code.slice(-4)) errors.push('A conferência (CRC) não bate.');
      f = parse(code);
      if (f['00'] !== '01') errors.push('Versão do código inválida.');
      if (f['52'] !== '0000') errors.push('Categoria inválida.');
      if (f['53'] !== '986') errors.push('A moeda precisa ser o real (986).');
      if (f['58'] !== 'BR') errors.push('O país precisa ser BR.');
      if (!f['59'] || f['59'].length > 25) errors.push('Nome inválido.');
      if (!f['60'] || f['60'].length > 15) errors.push('Cidade inválida.');
      if (f['54'] != null && !/^\d{1,10}\.\d{2}$/.test(f['54'])) errors.push('Valor inválido.');
      const acc = f['26'] ? parse(f['26']) : null;
      if (!acc || (acc['00'] || '').toLowerCase() !== GUI) errors.push('Não é um Pix.');
      else if (!acc['01']) errors.push('Falta a chave.');
      const add = f['62'] ? parse(f['62']) : null;
      if (!add || !add['05']) errors.push('Falta o identificador.');
      const acct = acc || {};
      return {
        ok: errors.length === 0,
        errors,
        data: {
          key: acct['01'] || '', name: f['59'] || '', city: f['60'] || '',
          amountCents: f['54'] ? Math.round(parseFloat(f['54']) * 100) : null,
          txid: add && add['05'] || '',
        },
      };
    } catch (e) {
      errors.push(e.message || 'Código ilegível');
      return { ok: false, errors, data: null };
    }
  }

  function getConfig() {
    const p = C.Store && C.Store.get().profile.pix;
    if (!p || !p.key) return null;
    try {
      const key = validateKey(p.type, p.key);
      return { type: p.type, key, name: p.name || '', city: p.city || '' };
    } catch (e) { return null; }
  }

  /** Gera e CONFERE. Se algo não bater, lança erro em vez de mostrar um código errado. */
  function safeBuild(cfg, amountCents, txid, wantQR) {
    const code = build({ key: cfg.key, name: cfg.name, city: cfg.city, amountCents, txid });
    const v = verify(code);
    if (!v.ok) throw new Error('Não consegui gerar um Pix confiável. ' + v.errors[0]);
    if (v.data.key !== cfg.key || v.data.amountCents !== amountCents) throw new Error('O Pix gerado não bate com os dados. Tente de novo.');
    let svg = '';
    if (wantQR !== false) svg = C.QR.svg(code, { ecl: 'M' });
    return { code, svg, data: v.data };
  }

  function forBill(bill, opts) {
    const cfg = getConfig();
    if (!cfg) return null;
    if (!bill || bill.kind !== 'receive') return null;
    if (!(bill.amount >= 1)) throw new Error('Essa conta está sem valor. Edite a conta e coloque o valor.');
    const txid = bill.txid || ('CAD' + String(bill.id || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 12));
    return safeBuild(cfg, bill.amount, txid, !(opts && opts.qr === false));
  }
  function quick(o) {
    const cfg = getConfig();
    if (!cfg) return null;
    return safeBuild(cfg, o.amountCents, o.txid || ('CAD' + U.randomAlnum(12)), true);
  }

  /** Copia texto. Tenta a API moderna e, se falhar, o método antigo (funciona em mais celulares). */
  async function copyText(text) {
    try {
      if (global.navigator && global.navigator.clipboard && global.isSecureContext) {
        await global.navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* tenta o plano B */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
      document.body.appendChild(ta);
      ta.focus(); ta.select(); ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (e) { return false; }
  }

  C.Pix = { KEY_TYPES, crc16, build, parse, verify, validateKey, detectType, maskKey, getConfig, forBill, quick, copyText, validCPF, validCNPJ, clean };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 04-store.js ===== */
/* ==========================================================================
   Store — estado + salvamento seguro + regras de negócio + eventos

   Proteções contra perda de dados:
   • Todo registro é validado/reparado ao carregar (nada "quebra" a tela por um dado ruim).
   • Cada salvamento guarda também a versão anterior (:prev) e há uma cópia por dia (últimas 5).
   • Se o dado principal estiver corrompido, o app recupera sozinho da cópia mais recente e avisa.
   • Falha ao salvar (memória cheia, modo privado) é detectada e avisada — nunca em silêncio.
   • Antes de substituir tudo (restaurar, exemplo, apagar) fica uma "cópia de segurança" para voltar atrás.
   • Duas abas abertas se atualizam entre si.
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});
  const U = C.Utils;

  const KEY = 'caderninho:v3';
  const PREV = KEY + ':prev';
  const SNAP = 'caderninho:snap:';
  const SAFETY = 'caderninho:safety';
  const CORRUPT = 'caderninho:corrupt:';
  const SNAP_KEEP = 5;
  const TOMBSTONE_DAYS = 180;

  const CATEGORIES = {
    in: [
      { id: 'salario', label: 'Salário', icon: 'briefcase' },
      { id: 'vendas', label: 'Vendas e serviços', icon: 'tag' },
      { id: 'extra', label: 'Renda extra', icon: 'spark' },
      { id: 'presente', label: 'Presente', icon: 'gift' },
      { id: 'outros', label: 'Outros', icon: 'dots' },
    ],
    out: [
      { id: 'mercado', label: 'Mercado', icon: 'cart' },
      { id: 'comida', label: 'Comida', icon: 'utensils' },
      { id: 'transporte', label: 'Transporte', icon: 'car' },
      { id: 'moradia', label: 'Moradia', icon: 'home' },
      { id: 'contas', label: 'Contas', icon: 'receipt' },
      { id: 'saude', label: 'Saúde', icon: 'pulse' },
      { id: 'educacao', label: 'Estudos', icon: 'book' },
      { id: 'lazer', label: 'Lazer', icon: 'smile' },
      { id: 'compras', label: 'Compras', icon: 'bag' },
      { id: 'outros', label: 'Outros', icon: 'dots' },
    ],
  };
  const META_CAT = { id: 'meta', label: 'Guardado em meta', icon: 'target' };
  const META_BACK = { id: 'meta', label: 'Retirado de meta', icon: 'target' };
  /* ---------- 6.5.14: catálogo grande de categorias ----------
     Cada GRUPO é uma categoria "mãe" (as dez de sempre + algumas novas). Dentro de cada grupo ficam as categorias
     mais específicas. Relatórios e limites somam pelo grupo; a lista de anotações mostra o nome específico.
     Formato de cada linha: id|Nome|palavras que ajudam a achar (separadas por espaço). Os ids nunca mudam. */
  const CAT_RAW = {
    out: [
      { id: 'mercado', label: 'Mercado', icon: 'cart', color: '#2fa56b', items: `
supermercado|Supermercado|mercado hiper
compra_mes|Compra do mês|rancho
feira|Feira|feirinha barraca
hortifruti|Hortifruti e sacolão|frutas verduras legumes sacolao
acougue|Açougue|carne frango linguica
peixaria|Peixaria|peixe camarao
atacado|Atacado e atacarejo|atacadao assai makro
bebidas|Bebidas|refrigerante cerveja suco agua vinho
limpeza|Produtos de limpeza|detergente sabao desinfetante
higiene|Higiene pessoal|sabonete shampoo papel higienico pasta
emporio|Empório e produtos naturais|granel natural integral
congelados|Congelados|sorvete pizza congelada
mercadinho|Mercadinho do bairro|quitanda vendinha
cesta_basica|Cesta básica|arroz feijao
leite_ovos|Leite, ovos e frios|queijo presunto iogurte
padaria_mercado|Pães e bolos para casa|pao bolo` },
      { id: 'comida', label: 'Comida', icon: 'utensils', color: '#f59e0b', items: `
restaurante|Restaurante|almoco jantar self service
lanchonete|Lanchonete e lanche|lanche salgado
cafe|Café|cafezinho cafeteria expresso
padaria|Padaria|pao padoca
delivery|Delivery e aplicativos|ifood rappi entrega
pizza|Pizza|pizzaria
hamburguer|Hambúrguer|burger hotdog cachorro quente
marmita|Marmita e quentinha|quentinha prato feito pf
sushi|Japonês e sushi|sushi temaki
churrasco|Churrasco e carnes|churrascaria espeto
doces|Doces e chocolates|chocolate bombom bolo
sorvete|Sorvete e açaí|acai picole
pastelaria|Pastel e salgados|pastel coxinha esfiha
refeicao_trabalho|Almoço no trabalho|vale refeicao cantina
cantina|Cantina da escola|cantina
fast_food|Fast food|mcdonalds bk subway
agua_suco|Água, suco e refri na rua|garrafinha
sobremesa|Sobremesa|doce sobremesa` },
      { id: 'transporte', label: 'Transporte', icon: 'car', color: '#3b82f6', items: `
combustivel|Combustível|gasolina etanol diesel posto abastecer
gnv|GNV|gas veicular
app_transporte|Uber e 99|corrida aplicativo
taxi|Táxi|taxi
onibus|Ônibus|passagem busao
metro_trem|Metrô e trem|metro trem cptm
bilhete|Bilhete e recarga|bilhete unico recarga cartao transporte
estacionamento|Estacionamento|estacionar zona azul
pedagio|Pedágio|sem parar pedagio
lavagem|Lavagem do carro|lava rapido
manutencao_carro|Revisão e manutenção|revisao mecanico oficina oleo
pneus|Pneus e calibragem|pneu alinhamento balanceamento
pecas|Peças e acessórios|bateria peca
funilaria|Funilaria e pintura|lataria batida
seguro_carro|Seguro do veículo|seguro auto
ipva|IPVA e licenciamento|ipva licenciamento dpvat
multa|Multa de trânsito|multa transito
cnh|Carteira de motorista (CNH)|cnh habilitacao autoescola
guincho|Guincho e socorro|guincho reboque
financiamento_veiculo|Parcela do veículo|financiamento carro moto
aluguel_carro|Aluguel de carro|locadora
moto|Moto|capacete moto
bicicleta|Bicicleta e patinete|bike patinete
intermunicipal|Viagem de ônibus (intermunicipal)|rodoviaria
frete|Frete e carreto|carreto mudanca` },
      { id: 'moradia', label: 'Moradia', icon: 'home', color: '#8b5cf6', items: `
aluguel|Aluguel|aluguel
condominio|Condomínio|condominio taxa
iptu|IPTU|iptu
financiamento_imovel|Parcela da casa|financiamento imovel casa apartamento
reforma|Reforma e obra|reforma obra pedreiro
material_construcao|Material de construção|cimento tijolo tinta
pintura|Pintura|pintor tinta
encanador|Encanador|vazamento cano
eletricista|Eletricista|fiacao
moveis|Móveis|sofa cama guarda roupa mesa
eletrodomesticos|Eletrodomésticos|geladeira fogao maquina lavar microondas
decoracao|Decoração|quadro tapete cortina
utensilios|Utensílios de casa|panela prato copo talher
cama_banho|Cama, mesa e banho|lencol toalha edredom
jardinagem|Jardim e plantas|planta vaso jardineiro
dedetizacao|Dedetização|dedetizadora praga
diarista|Diarista|diarista faxineira
faxina|Faxina|limpeza pesada
seguro_residencial|Seguro residencial|seguro casa
mudanca|Mudança|mudanca carreto
chaveiro|Chaveiro|chave fechadura
conserto_casa|Consertos da casa|conserto manutencao
taxa_condominio_extra|Taxa extra do condomínio|rateio obra condominio
vidraceiro|Vidraceiro e marceneiro|vidro marcenaria` },
      { id: 'contas', label: 'Contas', icon: 'receipt', color: '#ef4444', items: `
luz|Conta de luz|energia eletrica enel cemig cpfl
agua|Conta de água|agua esgoto sabesp
gas|Gás|botijao gas encanado
internet|Internet|wifi fibra banda larga
celular|Plano do celular|celular chip recarga vivo claro tim
telefone_fixo|Telefone fixo|fixo
tv|TV por assinatura|tv cabo sky
streaming|Streaming|netflix spotify disney prime youtube globoplay
assinatura|Outras assinaturas|assinatura mensalidade app
fatura_cartao|Fatura do cartão|cartao fatura
anuidade_cartao|Anuidade do cartão|anuidade
tarifa_banco|Tarifa do banco|tarifa pacote banco
juros_multa|Juros e multa de atraso|atraso juros multa
seguro_vida|Seguro de vida|seguro vida
seguro_celular|Seguro do celular|seguro aparelho
correios|Correios e envios|correio sedex envio
cartorio|Cartório e documentos|cartorio reconhecer firma certidao
taxa_lixo|Taxa de lixo e serviços|lixo taxa
boleto|Boleto diverso|boleto` },
      { id: 'saude', label: 'Saúde', icon: 'pulse', color: '#ec4899', items: `
consulta|Consulta médica|medico consulta
especialista|Médico especialista|cardiologista dermatologista ortopedista ginecologista
pediatra|Pediatra|pediatra crianca
dentista|Dentista|dentista dente canal
aparelho_dental|Aparelho nos dentes|aparelho ortodontia
oculos|Óculos e lentes|oculos lente optica oftalmo
exames|Exames|exame laboratorio sangue
farmacia|Farmácia|remedio farmacia drogaria
remedio_continuo|Remédio de uso contínuo|continuo pressao diabetes
plano_saude|Plano de saúde|plano convenio unimed
psicologo|Psicólogo e terapia|terapia psicologa psiquiatra
fisioterapia|Fisioterapia|fisio
nutricionista|Nutricionista|nutri dieta
academia|Academia|academia musculacao crossfit
esporte|Esportes e aulas físicas|natacao yoga pilates futebol corrida
suplementos|Suplementos e vitaminas|whey vitamina creatina
vacina|Vacinas|vacina
hospital|Hospital e pronto-socorro|hospital pronto socorro upa
cirurgia|Cirurgia e internação|cirurgia internacao
massagem|Massagem terapêutica|massagem quiropraxia
aparelho_auditivo|Aparelho auditivo e ortopedia|ortopedia muleta auditivo
fono|Fonoaudiologia|fono
teleconsulta|Consulta online|telemedicina` },
      { id: 'educacao', label: 'Estudos', icon: 'book', color: '#14b8a6', items: `
mensalidade_escola|Mensalidade da escola|escola colegio mensalidade
faculdade|Faculdade|faculdade universidade
pos|Pós-graduação|pos mba mestrado
curso|Curso presencial|curso senai senac
curso_online|Curso online|udemy hotmart alura
idiomas|Idiomas|ingles espanhol cultura inglesa
material_escolar|Material escolar|caderno caneta lapis mochila
livros|Livros|livro apostila
uniforme|Uniforme escolar|uniforme
transporte_escolar|Transporte escolar|van escolar
reforco|Reforço escolar|reforco professor particular
cursinho|Cursinho e vestibular|cursinho enem vestibular
concurso|Concurso público|concurso inscricao
certificacao|Certificação e provas|certificado prova
matricula|Matrícula|matricula
musica|Aulas de música e arte|violao piano danca arte
intercambio|Intercâmbio|intercambio
tcc|Trabalhos e impressões|impressao xerox tcc` },
      { id: 'lazer', label: 'Lazer', icon: 'smile', color: '#f97316', items: `
cinema|Cinema|cinema filme pipoca
show|Show e festival|show festival
teatro|Teatro e exposição|teatro museu exposicao
bar|Bar e cerveja|bar chopp cerveja boteco
balada|Balada|balada boate
festa|Festa e confraternização|festa aniversario confraternizacao
jogos|Jogos e games|game jogo playstation xbox steam
parque|Parque e passeio|parque passeio zoologico
clube|Clube e mensalidade|clube piscina
futebol|Futebol e estádio|estadio futebol ingresso
hobby|Hobby e artesanato|hobby artesanato croche
camping|Camping e trilha|camping trilha pesca
brinquedoteca|Diversão das crianças|parquinho pula pula
karaoke|Karaokê e boliche|karaoke boliche sinuca
evento|Evento e ingresso|ingresso evento
churrasco_lazer|Churrasco com amigos|churrasco amigos
passeio_familia|Passeio em família|passeio familia
livro_lazer|Revistas e quadrinhos|revista gibi manga
jogo_aposta|Rifa e bolão|rifa bolao loteria` },
      { id: 'compras', label: 'Compras', icon: 'bag', color: '#d946ef', items: `
roupas|Roupas|roupa camisa calca vestido blusa
calcados|Calçados|sapato tenis sandalia chinelo bota
acessorios|Acessórios e bolsas|bolsa cinto mochila bone
roupa_intima|Roupa íntima e meias|cueca calcinha sutia meia pijama
roupa_infantil|Roupa de criança|roupa infantil
eletronicos|Eletrônicos|tv fone caixa de som
celular_aparelho|Celular novo|celular iphone samsung
computador|Computador e notebook|notebook computador tablet
joias|Joias e relógio|joia relogio alianca
perfumaria|Perfume e maquiagem|perfume maquiagem
presente_comprado|Presente para alguém|presente lembrancinha
papelaria|Papelaria|papelaria caderno
livraria|Livraria|livraria
esporte_artigos|Artigos esportivos|bola bicicleta equipamento esporte
loja_online|Compra online|shein shopee amazon mercado livre aliexpress
shopping|Shopping|shopping loja
enxoval|Enxoval|enxoval
artigos_festa|Artigos de festa|balao decoracao festa
ferramentas_casa|Ferramentas|furadeira ferramenta
utilidades|Utilidades e 1,99|utilidade bazar
usado|Compra de usado|olx usado brecho` },
      { id: 'familia', label: 'Família e filhos', icon: 'heart', color: '#f43f5e', items: `
fraldas|Fraldas e higiene do bebê|fralda lenco bebe
leite_bebe|Leite e papinha|leite formula papinha
roupa_bebe|Roupa de bebê|bodies macacao bebe
berco|Berço, carrinho e cadeirinha|berco carrinho cadeirinha
babysitter|Babá|baba
creche|Creche e berçário|creche bercario
atividades_criancas|Atividades das crianças|natacao judo ballet
mesada|Mesada|mesada filho
brinquedos|Brinquedos|brinquedo lego boneca
festa_infantil|Festa infantil|festa infantil aniversario crianca
pensao_paga|Pensão alimentícia|pensao
ajuda_pais|Ajuda aos pais|pai mae ajuda
ajuda_familia|Ajuda a um parente|parente ajuda familia
cuidador|Cuidador de idoso|cuidador idoso
presente_familia|Presente para a família|presente familia
dia_das_maes|Dia das Mães, Pais e Natal|natal dia das maes dia dos pais
plano_funerario|Plano funerário|funeral funerario
casamento|Casamento e noivado|casamento noivado cerimonia` },
      { id: 'pets', label: 'Pets', icon: 'sprout', color: '#a16207', items: `
racao|Ração|racao cachorro gato
petiscos|Petiscos e brinquedos|petisco osso brinquedo pet
veterinario|Veterinário|veterinario vet
vacina_pet|Vacina do pet|vacina pet
banho_tosa|Banho e tosa|banho tosa
remedio_pet|Remédio do pet|remedio pet vermifugo antipulgas
areia_gato|Areia do gato|areia gato
plano_pet|Plano de saúde pet|plano pet
hotel_pet|Hotel e creche do pet|hotel pet creche
adestramento|Adestramento|adestrador
acessorios_pet|Coleira, cama e acessórios|coleira cama pet
castracao|Castração|castracao
passeador|Passeador|passeador dog walker
aquario|Aquário e peixes|aquario peixe` },
      { id: 'beleza', label: 'Beleza e cuidados', icon: 'spark', color: '#c026d3', items: `
cabelo|Cabelo e salão|salao cabeleireiro corte escova tintura
barbeiro|Barbeiro|barba barbearia
manicure|Manicure e pedicure|unha manicure pedicure
sobrancelha|Sobrancelha e cílios|sobrancelha cilios design
depilacao|Depilação|depilacao cera laser
maquiagem|Maquiagem|maquiagem make
skincare|Cuidados com a pele|skincare hidratante protetor solar
estetica|Estética|estetica limpeza de pele
spa|Spa e relaxamento|spa
tatuagem|Tatuagem e piercing|tatuagem piercing
produtos_cabelo|Produtos de cabelo|shampoo condicionador creme
perfume|Perfume|perfume colonia` },
      { id: 'viagem', label: 'Viagem', icon: 'star', color: '#0284c7', items: `
passagem_aerea|Passagem de avião|passagem aviao voo
hospedagem|Hospedagem|hotel pousada hostel airbnb
passeios_turisticos|Passeios turísticos|passeio turismo guia
restaurante_viagem|Comida na viagem|comida viagem
seguro_viagem|Seguro viagem|seguro viagem
passaporte|Passaporte e visto|passaporte visto
cambio|Câmbio e dólar|dolar euro cambio
pacote|Pacote e excursão|pacote excursao cruzeiro
translado|Translado|translado transfer
souvenir|Lembranças|lembranca souvenir
bagagem|Mala e bagagem|mala bagagem
aluguel_viagem|Carro alugado na viagem|aluguel carro viagem
ingresso_parque|Ingresso de parque|parque ingresso disney
gasolina_viagem|Gasolina e pedágio da viagem|estrada gasolina pedagio` },
      { id: 'tecnologia', label: 'Tecnologia', icon: 'zap', color: '#7c3aed', items: `
apps|Aplicativos|app aplicativo
jogos_digitais|Jogos digitais|jogo digital steam
nuvem|Nuvem e armazenamento|icloud google drive nuvem
antivirus|Antivírus e programas|antivirus programa software
fone|Fone de ouvido|fone headset
carregador|Carregador e cabos|carregador cabo
capa_pelicula|Capinha e película|capinha pelicula
conserto_celular|Conserto de celular|conserto celular tela
conserto_pc|Conserto de computador|conserto computador formatar
impressora|Impressora e tinta|impressora tinta cartucho
perifericos|Teclado, mouse e monitor|teclado mouse monitor
smartwatch|Relógio inteligente|smartwatch
camera|Câmera e foto|camera foto
roteador|Roteador e wi-fi|roteador wifi` },
      { id: 'trabalho', label: 'Trabalho e negócio', icon: 'briefcase', color: '#0891b2', items: `
materia_prima|Matéria-prima|materia prima ingrediente insumo
mercadoria|Mercadoria para revender|mercadoria revenda estoque fornecedor
embalagens|Embalagens|embalagem caixa sacola etiqueta
frete_entrega|Frete e entregas|frete entrega motoboy
ferramentas_trab|Ferramentas de trabalho|ferramenta
equipamentos|Equipamentos e máquinas|maquina equipamento
uniforme_trab|Uniforme e EPI|uniforme epi
divulgacao|Divulgação e anúncios|anuncio instagram facebook ads panfleto
site|Site e domínio|site dominio hospedagem
sistema|Sistema e programas do negócio|sistema programa assinatura
contador|Contador|contador contabilidade
escritorio|Material de escritório|escritorio papel toner
aluguel_ponto|Aluguel do ponto|ponto sala loja aluguel
maquininha|Taxa da maquininha|maquininha taxa cartao
comissao_paga|Comissão paga|comissao
funcionario|Salário de funcionário|funcionario ajudante salario
terceiros|Pagamento a terceiros|freelancer terceiro
manutencao_equip|Manutenção de equipamentos|manutencao conserto
curso_trab|Curso para o negócio|curso negocio
cartao_visita|Cartão de visita e papelaria|cartao visita
alvara|Alvará e licenças|alvara licenca
seguro_negocio|Seguro do negócio|seguro negocio
marketplace_taxa|Taxa de marketplace|marketplace taxa mercado livre shopee
coworking|Coworking|coworking
combustivel_trab|Combustível do trabalho|gasolina trabalho` },
      { id: 'impostos', label: 'Impostos e taxas', icon: 'library', color: '#64748b', items: `
das|DAS do MEI|das mei simples
dasn|DASN (declaração anual do MEI)|dasn declaracao mei
irpf|Imposto de renda|irpf imposto renda darf
inss|INSS do autônomo|inss gps contribuicao
iss|ISS|iss
icms|ICMS|icms
taxas_governo|Taxas do governo|taxa governo detran prefeitura
certidoes|Certidões e documentos|certidao documento
conselho|Anuidade de conselho|conselho anuidade crea crc oab
sindicato|Contribuição sindical|sindicato
multa_imposto|Multa de imposto|multa imposto
itbi|ITBI e escritura|itbi escritura
darf|DARF e guias|darf guia` },
      { id: 'financeiro', label: 'Dívidas e financeiro', icon: 'wallet', color: '#4f46e5', items: `
emprestimo|Parcela de empréstimo|emprestimo parcela
financiamento|Outros financiamentos|financiamento
consorcio|Consórcio|consorcio
cheque_especial|Cheque especial|cheque especial
juros_cartao|Juros do cartão|juros cartao rotativo
iof|IOF e tarifas|iof tarifa
divida|Dívida e acordo|divida acordo renegociacao feirao
parcelamento|Parcelamento de conta|parcelamento
previdencia|Previdência privada|previdencia pgbl vgbl
seguro_outros|Outros seguros|seguro
emprestimo_dado|Dinheiro que emprestei|emprestei emprestimo amigo
caucao|Caução e fiança|caucao fianca deposito` },
      { id: 'doacoes', label: 'Doações e igreja', icon: 'gift', color: '#db2777', items: `
dizimo|Dízimo|dizimo
oferta|Oferta|oferta igreja
igreja|Igreja e comunidade|igreja culto
caridade|Caridade|caridade
ong|ONG e causas|ong causa
vaquinha|Vaquinha|vaquinha
agasalho|Campanha e cesta para alguém|campanha agasalho cesta
contribuicao|Contribuição mensal|contribuicao mensal` },
      { id: 'outros', label: 'Outros', icon: 'dots', color: '#8a98a8', items: `
imprevisto|Imprevisto|imprevisto emergencia
taxas_diversas|Taxas diversas|taxa
perda|Perda ou furto|perda furto roubo
presente_outros|Presente que dei|presente
troco|Troco e diferença|troco diferenca
nao_sei|Não sei bem em que gastei|esqueci` },
    ],
    in: [
      { id: 'salario', label: 'Salário', icon: 'briefcase', color: '#16a34a', items: `
decimo_terceiro|13º salário|decimo terceiro 13
ferias|Férias|ferias
adiantamento|Adiantamento de salário|adiantamento vale
comissao|Comissão|comissao
bonus|Bônus e prêmio|bonus premio
plr|PLR (participação nos lucros)|plr participacao lucros
hora_extra|Hora extra|hora extra
pro_labore|Pró-labore|pro labore
rescisao|Rescisão|rescisao acerto
fgts|FGTS|fgts saque
estagio|Bolsa de estágio|estagio bolsa
bolsa_estudo|Bolsa de estudos|bolsa estudos
salario_conjuge|Salário do cônjuge|marido esposa conjuge
segundo_emprego|Segundo emprego|segundo emprego` },
      { id: 'vendas', label: 'Vendas e serviços', icon: 'tag', color: '#0ea5e9', items: `
venda_produto|Venda de produtos|venda produto
servico|Serviço prestado|servico cliente
venda_online|Venda online|loja online instagram whatsapp
marketplace|Marketplace|mercado livre shopee amazon
delivery_venda|Delivery e encomendas|delivery encomenda
feira_venda|Venda na feira|feira barraca
artesanato|Artesanato|artesanato croche
comida_venda|Venda de comida e doces|marmita doce bolo salgado
revenda|Revenda de cosméticos e catálogo|avon natura revenda catalogo
aulas|Aulas e consultoria|aula consultoria mentoria
mensalidade_cliente|Mensalidade de cliente|mensalidade cliente
manutencao_servico|Manutenção e reparo|conserto reparo
frete_recebido|Frete recebido|frete
comissao_venda|Comissão de venda|comissao venda
aluguel_equipamento|Aluguel de equipamentos|aluguel equipamento
sinal_entrada|Sinal ou entrada de cliente|sinal entrada adiantamento` },
      { id: 'extra', label: 'Renda extra', icon: 'spark', color: '#f59e0b', items: `
bico|Bico|bico
freela|Freela|freela freelancer
corrida_app|Corridas de aplicativo|uber 99 motorista
entregas|Entregas|entregas motoboy
diaria|Diária|diaria
gorjeta|Gorjeta|gorjeta
cashback|Cashback|cashback
venda_usados|Venda de usados|usado olx desapego
premio|Prêmio ou sorteio|premio sorteio loteria
rifa_ganha|Rifa e bolão|rifa bolao
restituicao|Restituição|restituicao
programa_indicacao|Indicação|indicacao` },
      { id: 'presente', label: 'Presente', icon: 'gift', color: '#ec4899', items: `
presente_dinheiro|Presente em dinheiro|presente dinheiro
mesada_recebida|Mesada|mesada
pensao_recebida|Pensão recebida|pensao
ajuda_familia_rec|Ajuda da família|ajuda familia pai mae
aniversario|Aniversário|aniversario
casamento_rec|Casamento|casamento
heranca|Herança|heranca
doacao_recebida|Doação recebida|doacao
vaquinha_rec|Vaquinha|vaquinha` },
      { id: 'investimentos', label: 'Investimentos', icon: 'trending-up', color: '#059669', items: `
poupanca|Rendimento da poupança|poupanca rendimento
dividendos|Dividendos e proventos|dividendo provento fii jcp
juros_recebidos|Juros recebidos|juros
cdb|CDB e renda fixa|cdb lci lca tesouro renda fixa
acoes|Venda de ações|acoes bolsa
cripto|Criptomoedas|cripto bitcoin
resgate|Resgate de investimento|resgate investimento
aluguel_fii|Fundos imobiliários|fii fundo imobiliario` },
      { id: 'beneficios', label: 'Benefícios e governo', icon: 'banknote', color: '#0d9488', items: `
aposentadoria|Aposentadoria|aposentadoria inss
pensao_morte|Pensão por morte|pensao morte
bolsa_familia|Bolsa Família|bolsa familia auxilio brasil
auxilio|Auxílio do governo|auxilio governo
seguro_desemprego|Seguro-desemprego|seguro desemprego
auxilio_doenca|Auxílio-doença|auxilio doenca
bpc|BPC / LOAS|bpc loas
abono|Abono salarial (PIS)|abono pis
vale_alimentacao|Vale-alimentação|vale alimentacao vr va
restituicao_ir|Restituição do Imposto de Renda|restituicao imposto renda` },
      { id: 'reembolsos', label: 'Reembolsos e acertos', icon: 'refresh', color: '#6366f1', items: `
reembolso_empresa|Reembolso da empresa|reembolso empresa
reembolso_plano|Reembolso do plano de saúde|reembolso plano
estorno|Estorno|estorno
devolucao|Devolução de compra|devolucao
emprestimo_recebido|Empréstimo que recebi|emprestimo recebi
pagou_divida|Alguém me pagou o que devia|pagou divida devolveu
rateio|Rateio com amigos|racha rateio amigos
acerto|Acerto de contas|acerto` },
      { id: 'imoveis', label: 'Imóveis e bens', icon: 'home', color: '#8b5cf6', items: `
aluguel_recebido|Aluguel recebido|aluguel recebido inquilino
aluguel_temporada|Aluguel de temporada|temporada airbnb
venda_imovel|Venda de imóvel|venda imovel casa terreno
venda_veiculo|Venda de carro ou moto|venda carro moto veiculo
venda_bem|Venda de outros bens|venda bem` },
      { id: 'outros', label: 'Outros', icon: 'dots', color: '#8a98a8', items: `
troco_rec|Troco e diferença|troco
nao_sei_in|Não sei de onde veio|nao sei` },
    ],
  };
  const CAT_INDEX = { in: {}, out: {} }, CAT_GROUPS = { in: [], out: [] };
  ['in', 'out'].forEach((type) => CAT_RAW[type].forEach((g) => {
    const core = CATEGORIES[type].find((c) => c.id === g.id);
    const grp = { id: g.id, label: core ? core.label : g.label, icon: core ? core.icon : g.icon, color: g.color, items: [] };
    const self = { id: g.id, label: grp.label, icon: grp.icon, group: g.id, color: g.color, self: true, kw: '' };
    CAT_INDEX[type][g.id] = self; grp.items.push(self);
    g.items.split('\n').map((l) => l.trim()).filter(Boolean).forEach((line) => {
      const p = line.split('|');
      if (CAT_INDEX[type][p[0]]) return;
      const it = { id: p[0], label: p[1], icon: grp.icon, group: g.id, color: g.color, kw: p[2] || '' };
      CAT_INDEX[type][p[0]] = it; grp.items.push(it);
    });
    CAT_GROUPS[type].push(grp);
  }));
  const catType = (type) => (type === 'in' ? 'in' : 'out');
  /** Categorias que a própria pessoa criou (guardadas junto com as outras configurações). */
  function customCats(type) {
    try {
      const raw = state && state.kv && state.kv['cad:cats'];
      const o = raw ? JSON.parse(raw.v) : null;
      return o && Array.isArray(o[catType(type)]) ? o[catType(type)].filter((c) => c && /^c_[a-z0-9]{3,12}$/.test(c.id) && c.label) : [];
    } catch (e) { return []; }
  }
  /** Dados da categoria (nome, ícone, cor e grupo). Id desconhecido vira "Outros"; ids criados pela pessoa (c_...) nunca se perdem. */
  function categoryInfo(type, id) {
    if (id === 'meta') return type === 'in' ? META_BACK : META_CAT;
    const t = catType(type), hit = CAT_INDEX[t][id];
    if (hit) return hit;
    const cu = customCats(t).find((c) => c.id === id);
    if (cu) { const g = CAT_INDEX[t][cu.g] || CAT_INDEX[t].outros; return { id: cu.id, label: cu.label, icon: g.icon, group: g.id, color: g.color, custom: true, kw: '' }; }
    if (/^c_[a-z0-9]{3,12}$/.test(String(id))) return { id, label: 'Outros', icon: 'dots', group: 'outros', color: '#8a98a8', custom: true, unknown: true, kw: '' };
    return CAT_INDEX[t].outros;
  }
  const isCategory = (type, id) => { const i = categoryInfo(type, id); return id !== 'meta' && i.id === id; };
  /** Grupo ("categoria mãe") de uma categoria: é por ele que somam os relatórios e os limites. */
  const rootCat = (type, id) => (id === 'meta' ? 'meta' : categoryInfo(type, id).group);
  function addCustomCategory(type, label, group) {
    const t = catType(type), name = str(label, 30);
    if (name.length < 2) throw new Error('Escreva um nome com pelo menos 2 letras.');
    const plainName = U.stripAccents(name).toLowerCase();
    const all = [].concat(CAT_GROUPS[t].reduce((a, g) => a.concat(g.items), []), customCats(t));
    const same = all.find((c) => U.stripAccents(c.label).toLowerCase() === plainName);
    if (same) return same.id;
    const mine = customCats(t);
    if (mine.length >= 60) throw new Error('Você já criou 60 categorias. Apague alguma que não usa mais.');
    const id = 'c_' + U.randomAlnum(6).toLowerCase().replace(/[^a-z0-9]/g, 'x');
    const g = CAT_INDEX[t][group] ? group : 'outros';
    saveCustom(t, mine.concat([{ id, label: name, g }]));
    return id;
  }
  function saveCustom(t, list) {
    let o = {}; try { o = JSON.parse(kvGet('cad:cats', '{}')) || {}; } catch (e) { o = {}; }
    o[t] = list; kvSet('cad:cats', JSON.stringify(o));
  }
  function deleteCustomCategory(type, id) {
    const t = catType(type);
    if (state.transactions.some((x) => x.category === id && x.type === t) || state.transactions.some((x) => x.category === id)) return false;
    saveCustom(t, customCats(t).filter((c) => c.id !== id)); return true;
  }
  /** Palavras do texto que apontam para uma categoria do catálogo (usado quando não há histórico). */
  let kwIndex = null;
  function catalogGuess(type, note) {
    const t = catType(type);
    if (!kwIndex) { kwIndex = { in: new Map(), out: new Map() }; ['in', 'out'].forEach((tt) => CAT_GROUPS[tt].forEach((g) => g.items.forEach((it) => {
      if (it.self) return;
      it.kw.split(/[^a-z0-9]+/).filter((w) => w.length >= 4).forEach((w) => { if (!kwIndex[tt].has(w)) kwIndex[tt].set(w, it.id); });
    }))); }
    const words = String(note || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
    for (const w of words) { const id = kwIndex[t].get(w); if (id) return id; }
    return null;
  }

  function blank() {
    return {
      v: 3, transactions: [], bills: [], goals: [], deleted: [], agenda: [], stock: [], orders: [], bdays: [], kv: {},
      game: { xp: 0, achievements: {}, days: [], daily: { date: '', count: 0, deposits: 0 }, chargesSent: 0 },
      profile: { name: '', welcomed: false, sells: null, pix: null, hideHelp: false, theme: 'auto', hideValues: false, budget: 0, saveCap: 0, backupRemind: true, backupSnooze: '', lastBackupAt: 0, exp: '', expFrom: '', expAsk: '', lastBiz: false, ctx: '', updatedAt: 0 },
    };
  }

  /* ---------- Higienização: nenhum dado ruim entra no estado ---------- */
  const str = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
  const posInt = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : 0; };
  const ts = (v, fb) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : fb; };

  function cleanTx(t, now) {
    if (!t || typeof t !== 'object') return null;
    const amount = posInt(t.amount);
    if (amount < 1 || amount > U.MAX_CENTS) return null;
    const type = t.type === 'in' ? 'in' : 'out';
    const createdAt = ts(t.createdAt, now);
    const cat = categoryInfo(type, t.category);
    const o = {
      id: str(t.id, 40) || U.uid(), type, amount,
      category: t.category === 'meta' ? 'meta' : cat.id,
      note: str(t.note, 80),
      date: U.isValidISO(t.date) ? t.date : U.toISO(new Date(createdAt)),
      createdAt, updatedAt: ts(t.updatedAt, createdAt),
    };
    if (t.billId) o.billId = str(t.billId, 40);
    if (t.goalId) o.goalId = str(t.goalId, 40);
    if (t.inst && typeof t.inst === 'object' && str(t.inst.g, 40)) { const of = U.clamp(posInt(t.inst.of), 2, 60); o.inst = { g: str(t.inst.g, 40), n: Math.min(U.clamp(posInt(t.inst.n), 1, 60), of), of }; }
    if (t.biz) o.biz = true;
    if (posInt(t.cost) > 0) o.cost = posInt(t.cost);
    if (['pix', 'din', 'car'].includes(t.pm)) o.pm = t.pm; // 6.4.24: forma de pagamento
    return o;
  }
  function cleanBill(b, now) {
    if (!b || typeof b !== 'object') return null;
    const amount = posInt(b.amount);
    if (amount < 1 || amount > U.MAX_CENTS) return null;
    const createdAt = ts(b.createdAt, now);
    const dueDate = U.isValidISO(b.dueDate) ? b.dueDate : U.toISO(new Date(createdAt));
    const o = {
      id: str(b.id, 40) || U.uid(), kind: b.kind === 'receive' ? 'receive' : 'pay',
      title: str(b.title, 50) || 'Conta', amount, dueDate,
      sub: !!b.sub, recurring: !!b.recurring, recurDay: U.clamp(posInt(b.recurDay) || Number(dueDate.slice(8)), 1, 31),
      status: b.status === 'done' ? 'done' : 'open',
      person: str(b.person, 40), phone: str(b.phone, 20),
      txid: str(b.txid, 25).replace(/[^A-Za-z0-9]/g, ''),
      createdAt, updatedAt: ts(b.updatedAt, createdAt),
    };
    if (U.isValidISO(b.paidAt)) o.paidAt = b.paidAt; else if (o.status === 'done') o.paidAt = dueDate;
    if (U.isValidISO(b.lastChargeAt)) o.lastChargeAt = b.lastChargeAt;
    if (b.txId) o.txId = str(b.txId, 40);
    if (b.nextId) o.nextId = str(b.nextId, 40);
    if (b.inst && typeof b.inst === 'object' && str(b.inst.g, 40)) { const of = U.clamp(posInt(b.inst.of), 2, 60); o.inst = { g: str(b.inst.g, 40), n: Math.min(U.clamp(posInt(b.inst.n), 1, 60), of), of }; }
    if (b.xpAwarded) o.xpAwarded = true;
    if (b.biz) o.biz = true;
    if (b.ny) o.ny = str(b.ny, 20); // 6.5.0: não perder a marca de "Preparar janeiro" ao higienizar
    if (b.fiado) { o.fiado = true; if (posInt(b.orig) > 0) o.orig = posInt(b.orig); if (posInt(b.credit)) o.credit = posInt(b.credit); }
    return o;
  }
  function cleanGoal(g, now) {
    if (!g || typeof g !== 'object') return null;
    const target = posInt(g.target);
    if (target < 1 || target > U.MAX_CENTS) return null;
    const createdAt = ts(g.createdAt, now);
    const saved = U.clamp(posInt(g.saved), 0, U.MAX_CENTS);
    const o = { id: str(g.id, 40) || U.uid(), title: str(g.title, 40) || 'Minha meta', target, saved, createdAt, updatedAt: ts(g.updatedAt, createdAt) };
    if (U.isValidISO(g.doneAt)) o.doneAt = g.doneAt; else if (saved >= target) o.doneAt = U.toISO(new Date(o.updatedAt));
    if (U.isValidISO(g.due)) o.due = g.due;
    if (g.biz) o.biz = true; // 6.5.1: meta do negócio
    return o;
  }
  function cleanExtra(x, now) {
    if (!x || !x.id) return null;
    const o = { id: str(x.id, 40), del: !!x.del, qty: Math.max(0, posInt(x.qty)), cost: Math.max(0, posInt(x.cost)), createdAt: ts(x.createdAt, now), updatedAt: ts(x.updatedAt, now) };
    ['name', 'what', 'date', 'time', 'phone', 'billId', 'bill2', 'done'].forEach((k) => { o[k] = str(x[k], 50); });
    return o;
  }
  /** 6.5.0: "kv" guarda o que antes ficava solto no aparelho (chaves cad:*). Cada chave tem valor em texto e a hora da última mudança (v null = apagada). */
  const KV_MAX = 600000;
  function cleanKv(kv) {
    const out = {};
    if (!kv || typeof kv !== 'object' || Array.isArray(kv)) return out;
    Object.keys(kv).slice(0, 300).forEach((k) => {
      const e = kv[k];
      if (!/^cad:[\w:.\-]{1,80}$/.test(k) || !e || typeof e !== 'object') return;
      const v = e.v == null ? null : String(e.v);
      if (v !== null && v.length > KV_MAX) return;
      out[k] = { v, at: ts(e.at, 1) };
    });
    return out;
  }
  function dedupe(list) {
    const m = new Map();
    for (const x of list) { const p = m.get(x.id); if (!p || x.updatedAt >= p.updatedAt) m.set(x.id, x); }
    return Array.from(m.values());
  }
  function cleanPix(p) {
    if (!p || typeof p !== 'object' || !p.key) return null;
    return { type: ['cpf', 'cnpj', 'phone', 'email', 'random'].includes(p.type) ? p.type : 'random', key: str(p.key, 80), name: str(p.name, 40), city: str(p.city, 30) };
  }

  /** Recebe qualquer coisa (JSON lido do disco, nuvem, backup) e devolve um estado limpo + quantos itens foram descartados. */
  function sanitize(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Esse arquivo não é um backup do Caderninho.');
    if (raw.app === 'caderninho' && raw.data) raw = raw.data;
    if (!Array.isArray(raw.transactions) && !Array.isArray(raw.bills) && !Array.isArray(raw.goals)) throw new Error('Esse arquivo não parece um backup do Caderninho.');
    const now = Date.now();
    const out = blank();
    let dropped = 0;
    const take = (list, fn) => (Array.isArray(list) ? list : []).map((x) => { const c = fn(x, now); if (!c) dropped++; return c; }).filter(Boolean);
    out.transactions = dedupe(take(raw.transactions, cleanTx));
    out.bills = dedupe(take(raw.bills, cleanBill));
    out.goals = dedupe(take(raw.goals, cleanGoal));
    out.agenda = dedupe(take(raw.agenda, cleanExtra));
    out.stock = dedupe(take(raw.stock, cleanExtra));
    out.orders = dedupe(take(raw.orders, cleanExtra)); // 6.4.26: encomendas
    out.bdays = dedupe(take(raw.bdays, cleanExtra)); // 6.4.27
    out.kv = cleanKv(raw.kv); // 6.5.0: cartão, logo, listas e avisos do app entram no backup e na nuvem
    out.deleted = (Array.isArray(raw.deleted) ? raw.deleted : [])
      .filter((d) => d && ['t', 'b', 'g'].includes(d.k) && d.id && Number(d.at) > 0)
      .map((d) => ({ k: d.k, id: str(d.id, 40), at: Math.floor(Number(d.at)) }))
      .filter((d) => now - d.at < TOMBSTONE_DAYS * 86400000);
    const g = raw.game && typeof raw.game === 'object' ? raw.game : {};
    out.game.xp = Math.max(0, posInt(g.xp));
    out.game.achievements = {};
    if (g.achievements && typeof g.achievements === 'object') for (const k of Object.keys(g.achievements).slice(0, 100)) out.game.achievements[str(k, 40)] = U.isValidISO(g.achievements[k]) ? g.achievements[k] : U.today();
    out.game.days = Array.from(new Set((Array.isArray(g.days) ? g.days : []).filter(U.isValidISO))).sort().slice(-400);
    const d = g.daily || {};
    out.game.daily = { date: U.isValidISO(d.date) ? d.date : '', count: Math.max(0, posInt(d.count)), deposits: Math.max(0, posInt(d.deposits)) };
    out.game.chargesSent = Math.max(0, posInt(g.chargesSent));
    const p = raw.profile && typeof raw.profile === 'object' ? raw.profile : {};
    out.profile = {
      name: str(p.name, 30), welcomed: !!p.welcomed, sells: p.sells === true ? true : (p.sells === false ? false : null), pix: cleanPix(p.pix), hideHelp: !!p.hideHelp,
      theme: ['auto', 'light', 'dark'].includes(p.theme) ? p.theme : 'auto', hideValues: !!p.hideValues,
      budget: U.clamp(posInt(p.budget), 0, U.MAX_CENTS), saveCap: U.clamp(posInt(p.saveCap), 0, U.MAX_CENTS), backupRemind: p.backupRemind !== false, backupSnooze: U.isValidISO(p.backupSnooze) ? p.backupSnooze : '', lastBackupAt: ts(p.lastBackupAt, 0),
      exp: ['novato', 'mediano', 'veterano'].includes(p.exp) ? p.exp : '', expFrom: U.isValidISO(p.expFrom) ? p.expFrom : '', expAsk: ['novato', 'mediano', 'veterano'].includes(p.expAsk) ? p.expAsk : '', lastBiz: !!p.lastBiz, modeAsked: !!p.modeAsked, ctx: ['pessoal', 'negocio', 'all'].includes(p.ctx) ? p.ctx : '',
      taxMode: ['mei', 'pct'].includes(p.taxMode) ? p.taxMode : '', taxVal: posInt(p.taxVal), // 6.4.24: caixinha do imposto
      catBudget: Object.fromEntries(Object.entries(p.catBudget || {}).map(([k, v]) => [str(k, 30), posInt(v)])), // 6.4.26
      updatedAt: ts(p.updatedAt, 0),
    };
    return { state: out, dropped };
  }

  /* ---------- Armazenamento ---------- */
  let state = blank();
  let lastSavedJson = null, prevAt = 0, snapDay = '';
  const status = { ok: true, memoryOnly: false, error: null, recovered: null, dropped: 0, persisted: null, migrated: false };
  const subscribers = [];
  const handlers = {};

  function ls() { try { return global.localStorage || null; } catch (e) { return null; } }
  function safeGet(k) { try { const s = ls(); return s ? s.getItem(k) : null; } catch (e) { return null; } }
  function safeSet(k, v) { const s = ls(); if (!s) throw new Error('sem armazenamento'); s.setItem(k, v); }
  function safeDel(k) { try { const s = ls(); if (s) s.removeItem(k); } catch (e) { /* ignore */ } }
  function snapKeys() {
    const out = [];
    try { const s = ls(); for (let i = 0; s && i < s.length; i++) { const k = s.key(i); if (k && k.startsWith(SNAP)) out.push(k); } } catch (e) { /* ignore */ }
    return out.sort().reverse();
  }

  function persist() {
    const json = JSON.stringify(state);
    if (!ls()) { status.ok = false; status.memoryOnly = true; status.error = 'Este navegador não deixa o app guardar dados (talvez a aba privada).'; return false; }
    const write = () => {
      safeSet(KEY, json);
      if (lastSavedJson && lastSavedJson !== json && Date.now() - prevAt > 30000) { try { safeSet(PREV, lastSavedJson); prevAt = Date.now(); } catch (e) { /* a cópia anterior é um extra */ } }
      const snapKey = SNAP + U.today();
      const hasData = state.transactions.length || state.bills.length || state.goals.length;
      if (hasData && snapDay !== snapKey) {
        if (safeGet(snapKey) == null) {
          try { safeSet(snapKey, json); snapKeys().slice(SNAP_KEEP).forEach(safeDel); snapDay = snapKey; } catch (e) { /* idem */ }
        } else snapDay = snapKey;
      }
    };
    try { write(); status.ok = true; status.error = null; lastSavedJson = json; return true; } catch (e) {
      // sem espaço: libera as cópias extras e tenta de novo, só com o principal
      try { snapKeys().forEach(safeDel); safeDel(PREV); safeDel(SAFETY); safeSet(KEY, json); status.ok = true; status.error = null; lastSavedJson = json; return true; } catch (e2) {
        const first = status.ok;
        status.ok = false;
        status.error = 'O aparelho não deixou guardar os dados (memória cheia ou bloqueio do navegador).';
        if (first) emit('storage:error', status);
        return false;
      }
    }
  }

  function tryParse(raw) {
    if (!raw) return null;
    try { return sanitize(JSON.parse(raw)); } catch (e) { return null; }
  }

  function legacyScan() {
    try {
      const s = ls();
      for (let i = 0; s && i < s.length; i++) {
        const k = s.key(i);
        if (!k || !/^caderninho/i.test(k) || k === KEY || k.startsWith(KEY) || k.startsWith(SNAP) || k.startsWith(CORRUPT) || k === SAFETY || /session|owner|install/i.test(k)) continue;
        const r = tryParse(s.getItem(k));
        if (r && (r.state.transactions.length || r.state.bills.length || r.state.goals.length)) return { r, key: k };
      }
    } catch (e) { /* ignore */ }
    return null;
  }

  /** 6.5.0: uma vez só, traz para dentro do estado o que o app guardava solto no aparelho (cad:*). Os originais ficam como estão (cópia extra). */
  function importLegacyKv() {
    const st = ls();
    if (!st || safeGet('caderninho:kv-done')) return false;
    let n = 0;
    try {
      const t = Date.now();
      for (let i = 0; i < st.length; i++) {
        const k = st.key(i);
        if (!k || !k.startsWith('cad:') || state.kv[k]) continue;
        const v = st.getItem(k);
        if (v == null || v.length > KV_MAX || !/^cad:[\w:.\-]{1,80}$/.test(k)) continue;
        state.kv[k] = { v, at: t }; n++;
      }
      safeSet('caderninho:kv-done', '1');
    } catch (e) { /* tenta de novo na próxima abertura */ }
    return n > 0;
  }
  function kvGet(k, d) { const e = state.kv && state.kv[k]; return e && e.v != null ? e.v : (d === undefined ? null : d); }
  /** quiet: grava sem redesenhar a tela (use dentro de render). */
  function kvSet(k, v, quiet) {
    if (!/^cad:[\w:.\-]{1,80}$/.test(k)) return false;
    const val = v == null ? null : String(v);
    if (val !== null && val.length > KV_MAX) throw new Error('Isso é grande demais para guardar.');
    const cur = state.kv[k];
    if (cur && cur.v === val) return true;
    update((s) => { s.kv[k] = { v: val, at: now() }; }, { silent: !!quiet });
    return true;
  }
  const kvDel = (k) => kvSet(k, null);
  function load() {
    const rawMain = safeGet(KEY);
    let res = tryParse(rawMain);
    if (res) {
      state = res.state; status.dropped = res.dropped; lastSavedJson = rawMain;
      if (res.dropped > 0) { try { safeSet(CORRUPT + Date.now(), rawMain); } catch (e) { /* ignore */ } }
    } else {
      let found = null;
      if (rawMain) { try { safeSet(CORRUPT + Date.now(), rawMain); } catch (e) { /* ignore */ } }
      const prev = tryParse(safeGet(PREV));
      if (prev) found = { r: prev, label: 'a cópia anterior' };
      if (!found) for (const k of snapKeys()) { const r = tryParse(safeGet(k)); if (r) { found = { r, label: `a cópia de ${U.formatDate(k.slice(SNAP.length))}` }; break; } }
      if (found) { state = found.r.state; if (rawMain) status.recovered = found.label; }
      else if (!rawMain) {
        const leg = legacyScan();
        if (leg) { state = leg.r.state; status.migrated = true; }
      } else if (rawMain) { status.recovered = 'none'; }
    }
    // metadados que dependem de outras partes do estado
    state.profile.pix = cleanPix(state.profile.pix);
    const kvImported = importLegacyKv();
    if (rawMain || status.migrated || kvImported) persist();
    else lastSavedJson = null;
    try {
      if (global.navigator && global.navigator.storage && global.navigator.storage.persist) {
        global.navigator.storage.persist().then((ok) => { status.persisted = !!ok; }).catch(() => {});
      }
    } catch (e) { /* ignore */ }
    return state;
  }

  global.addEventListener && global.addEventListener('storage', (e) => {
    if (e.key !== KEY || !e.newValue) return;
    const r = tryParse(e.newValue);
    if (!r) return;
    state = r.state; lastSavedJson = e.newValue;
    notify(true);
  });

  /* ---------- Eventos ---------- */
  function subscribe(fn) { subscribers.push(fn); return () => { const i = subscribers.indexOf(fn); if (i >= 0) subscribers.splice(i, 1); }; }
  function notify(fromOutside) { subscribers.slice().forEach((fn) => { try { fn(fromOutside ? 'external' : 'local'); } catch (e) { console.error(e); } }); }
  function on(evt, fn) { (handlers[evt] = handlers[evt] || []).push(fn); }
  function emit(evt, payload) { (handlers[evt] || []).slice().forEach((fn) => { try { fn(payload); } catch (e) { console.error(e); } }); }

  function get() { return state; }
  function update(fn, opts) {
    fn(state);
    persist();
    if (!(opts && opts.silent)) notify(false);
  }
  const now = () => Date.now();
  function tomb(k, id) {
    state.deleted = state.deleted.filter((d) => !(d.k === k && d.id === id));
    state.deleted.push({ k, id, at: now() });
  }

  /* ---------- Anotações ---------- */
  function checkMoney(v, label) {
    const a = Math.round(Number(v));
    if (!Number.isFinite(a) || a < 1) throw new Error(`Digite ${label} maior que zero.`);
    if (a > U.MAX_CENTS) throw new Error('Esse valor é alto demais.');
    return a;
  }
  function addTransaction(d) {
    const type = d.type === 'in' ? 'in' : 'out';
    const amount = checkMoney(d.amount, 'um valor');
    if (!U.isValidISO(d.date)) throw new Error('Escolha uma data válida.');
    if (d.date > U.today()) throw new Error('A data não pode ser no futuro. Para o que vai vencer, use Contas.');
    const t = now();
    const tx = { id: U.uid(), type, amount, category: categoryInfo(type, d.category).id, note: str(d.note, 80), date: d.date, createdAt: t, updatedAt: t };
    if (d.billId) tx.billId = d.billId;
    if (d.goalId) tx.goalId = d.goalId;
    if (d.biz) tx.biz = true;
    if (d.category === 'meta' && type === 'out') tx.category = 'meta';
    update((s) => { s.transactions.push(tx); });
    emit('transaction:added', tx);
    return tx;
  }
  function updateTransaction(id, d) {
    const tx = state.transactions.find((x) => x.id === id);
    if (!tx) throw new Error('Essa anotação não existe mais.');
    const type = d.type === 'in' ? 'in' : 'out';
    const amount = checkMoney(d.amount, 'um valor');
    if (!U.isValidISO(d.date)) throw new Error('Escolha uma data válida.');
    if (d.date > U.today()) throw new Error('A data não pode ser no futuro.');
    update((s) => {
      Object.assign(tx, { type, amount, category: categoryInfo(type, d.category).id, note: str(d.note, 80), date: d.date, updatedAt: now() });
      if ('biz' in d) { if (d.biz) tx.biz = true; else delete tx.biz; }
    });
    return tx;
  }
  function deleteTransaction(id) {
    const tx = state.transactions.find((x) => x.id === id);
    if (!tx) return null;
    update((s) => { s.transactions = s.transactions.filter((x) => x.id !== id); tomb('t', id); });
    return tx;
  }
  function getTransaction(id) { return state.transactions.find((x) => x.id === id) || null; }
  const byDateDesc = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt);
  function recentTx(n) { return state.transactions.slice().sort(byDateDesc).slice(0, n); }
  function txInRange(from, to) { return state.transactions.filter((t) => t.date >= from && t.date <= to).sort(byDateDesc); }
  /** Entrou, Saiu (sem o que foi guardado em metas), Guardado e Sobrou. */
  function totals(list) {
    let inn = 0, out = 0, saved = 0;
    for (const t of list) {
      if (t.category === 'meta') saved += t.type === 'in' ? -t.amount : t.amount;
      else if (t.type === 'in') inn += t.amount;
      else out += t.amount;
    }
    return { in: inn, out, saved, net: inn - out - saved };
  }

  /* ---------- Contas ---------- */
  function cleanBillInput(d) {
    const kind = d.kind === 'receive' ? 'receive' : 'pay';
    const title = str(d.title, 50);
    if (!title) throw new Error(kind === 'pay' ? 'Dê um nome para a conta. Ex.: conta de luz.' : 'Diga o que você vendeu ou fez.');
    const amount = checkMoney(d.amount, 'o valor da conta');
    if (!U.isValidISO(d.dueDate)) throw new Error('Escolha uma data de vencimento válida.');
    let phone = '';
    if (kind === 'receive' && str(d.phone, 20)) {
      const n = U.normalizePhoneBR(d.phone);
      if (!n) throw new Error('Esse WhatsApp parece errado. Digite com DDD, por exemplo (81) 90000-0000.');
      phone = U.formatPhoneBR(d.phone);
    }
    return { kind, title, amount, dueDate: d.dueDate, recurring: !!d.recurring, biz: !!d.biz, ...(d.sub ? { sub: true } : {}), ...(d.ny ? { ny: str(d.ny, 20) } : {}), person: kind === 'receive' ? str(d.person, 40) : '', phone };
  }
  function addBill(d) {
    const c = cleanBillInput(d);
    const t = now();
    const bill = Object.assign({ id: U.uid(), status: 'open', recurDay: Number(c.dueDate.slice(8)), txid: 'CAD' + U.randomAlnum(12), createdAt: t, updatedAt: t }, c);
    update((s) => { s.bills.push(bill); });
    return bill;
  }
  /** Compra parcelada: cria uma conta por mês (mesmo dia, ajustado em meses curtos). */
  function addInstallments(d) {
    const count = U.clamp(posInt(d.count), 2, 48);
    const total = posInt(d.total);
    /* "valor total" divide igual à calculadora; os centavos que sobram vão uma a uma para as primeiras parcelas (a soma fecha certinho) */
    const base = total > 0 ? Math.floor(total / count) : 0;
    const rem = total > 0 ? total - base * count : 0;
    const c = cleanBillInput(Object.assign({}, d, { kind: 'pay', recurring: false, amount: total > 0 ? Math.max(1, base) : d.amount }));
    const t = now();
    const g = U.uid();
    const day = Number(c.dueDate.slice(8));
    const list = [];
    for (let i = 0; i < count; i++) {
      const amount = total > 0 ? base + (i < rem ? 1 : 0) : c.amount;
      list.push(Object.assign({ id: U.uid(), status: 'open', recurDay: day, txid: 'CAD' + U.randomAlnum(12), createdAt: t + i, updatedAt: t + i }, c, { amount, dueDate: U.addMonths(c.dueDate, i, day), inst: { g, n: i + 1, of: count } }));
    }
    update((s) => { list.forEach((b) => s.bills.push(b)); });
    return list;
  }
  /** Todas as parcelas da mesma compra (em ordem). */
  function installmentsOf(b) {
    if (!b || !b.inst) return [];
    return state.bills.filter((x) => x.inst && x.inst.g === b.inst.g).sort((p, q) => p.inst.n - q.inst.n);
  }
  function updateBill(id, d) {
    const b = state.bills.find((x) => x.id === id);
    if (!b) throw new Error('Essa conta não existe mais.');
    const c = cleanBillInput(d);
    update(() => { Object.assign(b, c, { recurDay: Number(c.dueDate.slice(8)), updatedAt: now() }); });
    return b;
  }
  function getBill(id) { return state.bills.find((x) => x.id === id) || null; }
  function openBills() { return state.bills.filter((b) => b.status === 'open').sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.createdAt - b.createdAt)); }
  function doneBills(n) { return state.bills.filter((b) => b.status === 'done').sort((a, b) => ((a.paidAt || '') < (b.paidAt || '') ? 1 : -1)).slice(0, n || 50); }
  function settleBill(id) {
    const b = getBill(id);
    if (!b || b.status !== 'open') return null; // clique duplo não paga duas vezes
    const t = now();
    const date = U.today();
    const isRecv = b.kind === 'receive';
    const ptxt = b.inst ? ` · parcela ${b.inst.n}/${b.inst.of}` : '';
    const tx = { id: U.uid(), type: isRecv ? 'in' : 'out', amount: b.amount, category: isRecv ? 'vendas' : 'contas', note: str(b.title + ptxt + (isRecv && b.person ? ' - ' + b.person : ''), 80), date, billId: b.id, createdAt: t, updatedAt: t };
    if (b.inst) tx.inst = { g: b.inst.g, n: b.inst.n, of: b.inst.of };
    if (b.biz) tx.biz = true;
    let next = null;
    const first = !b.xpAwarded;
    update((s) => {
      s.transactions.push(tx);
      b.status = 'done'; b.paidAt = date; b.txId = tx.id; b.updatedAt = t; b.xpAwarded = true;
      const liveNext = b.nextId && s.bills.some((x) => x.id === b.nextId && x.status === 'open');
      if (b.recurring && !liveNext) {
        next = Object.assign({}, b, { id: U.uid(), dueDate: U.addMonths(b.dueDate, 1, b.recurDay), status: 'open', txid: 'CAD' + U.randomAlnum(12), createdAt: t, updatedAt: t });
        delete next.paidAt; delete next.lastChargeAt; delete next.txId; delete next.nextId; delete next.xpAwarded;
        b.nextId = next.id;
        s.bills.push(next);
      }
    });
    emit('bill:settled', { bill: b, first });
    return { bill: b, tx, next };
  }
  function reopenBill(id) {
    const b = getBill(id);
    if (!b || b.status !== 'done') return null;
    update((s) => {
      if (b.txId) { s.transactions = s.transactions.filter((x) => x.id !== b.txId); tomb('t', b.txId); }
      if (b.nextId) {
        const nx = s.bills.find((x) => x.id === b.nextId);
        if (nx && nx.status === 'open' && nx.updatedAt === nx.createdAt) { s.bills = s.bills.filter((x) => x.id !== nx.id); tomb('b', nx.id); }
      }
      b.status = 'open'; b.paidAt = null; delete b.paidAt; delete b.txId; delete b.nextId; b.updatedAt = now();
    });
    return b;
  }
  function deleteBill(id) {
    const b = getBill(id);
    if (!b) return null;
    update((s) => { s.bills = s.bills.filter((x) => x.id !== id); tomb('b', id); });
    return b;
  }
  function markChargeSent(id) {
    const b = getBill(id);
    if (!b) return;
    const firstToday = b.lastChargeAt !== U.today();
    update((s) => { b.lastChargeAt = U.today(); b.updatedAt = now(); s.game.chargesSent = (s.game.chargesSent || 0) + 1; });
    emit('charge:sent', { bill: b, first: firstToday });
  }

  /* ---------- Metas ---------- */
  function addGoal(d) {
    const title = str(d.title, 40);
    if (!title) throw new Error('Dê um nome para a meta. Ex.: reserva de emergência.');
    const target = checkMoney(d.target, 'o valor da meta');
    const t = now();
    const g = { id: U.uid(), title, target, saved: 0, createdAt: t, updatedAt: t };
    if (U.isValidISO(d.due) && d.due >= U.today()) g.due = d.due;
    if (d.biz) g.biz = true;
    update((s) => { s.goals.push(g); });
    emit('goal:created', g);
    return g;
  }
  /** Retira dinheiro de uma meta: vira uma "entrada de meta" (volta ao saldo e não conta como renda). */
  function withdrawGoal(id, amount, why) {
    const g = getGoal(id);
    if (!g) throw new Error('Essa meta não existe mais.');
    const a = checkMoney(amount, 'o valor a retirar');
    if (a > g.saved) throw new Error('A meta só tem ' + U.formatMoney(g.saved) + ' guardados.');
    const t = now();
    const w = str(why, 30);
    const tx = { id: U.uid(), type: 'in', amount: a, category: 'meta', note: str('Retirada · ' + g.title + (w ? ' · ' + w : ''), 80), date: U.today(), goalId: g.id, createdAt: t, updatedAt: t, ...(g.biz ? { biz: true } : {}) };
    update((s) => {
      s.transactions.push(tx);
      g.saved = Math.max(0, g.saved - a); g.updatedAt = t;
      if (g.doneAt && g.saved < g.target) delete g.doneAt;
    });
    emit('goal:withdraw', { goal: g, tx });
    return { goal: g, tx };
  }
  /** Desfaz uma retirada: o dinheiro volta para a meta. */
  function undoWithdraw(txId) {
    const tx = state.transactions.find((x) => x.id === txId);
    if (!tx || tx.type !== 'in' || tx.category !== 'meta') return null;
    const g = getGoal(tx.goalId);
    update((s) => {
      s.transactions = s.transactions.filter((x) => x.id !== txId); tomb('t', txId);
      if (g) { g.saved = g.saved + tx.amount; g.updatedAt = now(); if (g.saved >= g.target && !g.doneAt) g.doneAt = U.today(); }
    });
    return g;
  }
  /** Desfaz um depósito numa meta: a anotação some e o valor sai do guardado da meta. */
  function undoDeposit(txId) {
    const tx = state.transactions.find((x) => x.id === txId);
    if (!tx || tx.type !== 'out' || tx.category !== 'meta') return null;
    const g = getGoal(tx.goalId);
    update((s) => {
      s.transactions = s.transactions.filter((x) => x.id !== txId); tomb('t', txId);
      if (g) { g.saved = Math.max(0, g.saved - tx.amount); g.updatedAt = now(); if (g.doneAt && g.saved < g.target) delete g.doneAt; }
    });
    return g;
  }
  /** Define (ou tira, com vazio) o prazo de uma meta. */
  function setGoalDue(id, due) {
    const g = getGoal(id);
    if (!g) return null;
    const ok = U.isValidISO(due);
    update((s) => { const x = s.goals.find((y) => y.id === id); if (!x) return; if (ok) x.due = due; else delete x.due; x.updatedAt = now(); });
    emit('goal:due', getGoal(id));
    return getGoal(id);
  }
  function getGoal(id) { return state.goals.find((x) => x.id === id) || null; }
  function depositGoal(id, amount) {
    const g = getGoal(id);
    if (!g) throw new Error('Essa meta não existe mais.');
    if (g.doneAt) throw new Error('Essa meta já foi batida.');
    const a = checkMoney(amount, 'um valor');
    const t = now();
    const tx = { id: U.uid(), type: 'out', amount: a, category: 'meta', note: str('Meta: ' + g.title, 80), date: U.today(), goalId: g.id, createdAt: t, updatedAt: t, ...(g.biz ? { biz: true } : {}) };
    update((s) => {
      s.transactions.push(tx);
      g.saved = Math.min(U.MAX_CENTS, g.saved + a); g.updatedAt = t;
      if (g.saved >= g.target) g.doneAt = U.today();
    });
    emit('goal:deposit', { goal: g, tx });
    return g;
  }
  function deleteGoal(id, opts) {
    const g = getGoal(id);
    if (!g) return null;
    let refund = null;
    if (opts && opts.refund && g.saved > 0) {
      const t = now();
      refund = { id: U.uid(), type: 'in', amount: g.saved, category: 'meta', note: str('Meta excluída · ' + g.title, 80), date: U.today(), goalId: g.id, createdAt: t, updatedAt: t, ...(g.biz ? { biz: true } : {}) };
    }
    update((s) => { if (refund) s.transactions.push(refund); s.goals = s.goals.filter((x) => x.id !== id); tomb('g', id); });
    return refund ? Object.assign({}, g, { _refundTx: refund.id }) : g;
  }

  /** Desfazer exclusão: devolve o registro e apaga a "lápide" para a sincronização não o remover de novo. */
  function restore(kind, rec) {
    const k = { tx: 't', bill: 'b', goal: 'g' }[kind];
    const list = { tx: 'transactions', bill: 'bills', goal: 'goals' }[kind];
    update((s) => {
      s.deleted = s.deleted.filter((d) => !(d.k === k && d.id === rec.id));
      if (kind === 'goal' && rec._refundTx) { s.transactions = s.transactions.filter((x) => x.id !== rec._refundTx); tomb('t', rec._refundTx); }
      if (!s[list].some((x) => x.id === rec.id)) { const o = Object.assign({}, rec, { updatedAt: now() }); delete o._refundTx; s[list].push(o); }
    });
  }

  /* ---------- Perfil ---------- */
  function setProfile(patch) {
    update((s) => {
      const p = Object.assign({}, patch);
      if ('name' in p) p.name = str(p.name, 30);
      if ('pix' in p) p.pix = cleanPix(p.pix);
      if ('budget' in p) p.budget = U.clamp(posInt(p.budget), 0, U.MAX_CENTS);
      if ('saveCap' in p) p.saveCap = U.clamp(posInt(p.saveCap), 0, U.MAX_CENTS);
      if ('sells' in p) p.sells = p.sells === true ? true : (p.sells === false ? false : null);
      if ('backupRemind' in p) p.backupRemind = !!p.backupRemind;
      if ('backupSnooze' in p) p.backupSnooze = U.isValidISO(p.backupSnooze) ? p.backupSnooze : '';
      if ('exp' in p) p.exp = ['novato', 'mediano', 'veterano'].includes(p.exp) ? p.exp : '';
      if ('expFrom' in p) p.expFrom = U.isValidISO(p.expFrom) ? p.expFrom : '';
      if ('expAsk' in p) p.expAsk = ['novato', 'mediano', 'veterano'].includes(p.expAsk) ? p.expAsk : '';
      if ('lastBiz' in p) p.lastBiz = !!p.lastBiz;
      if ('ctx' in p) p.ctx = ['pessoal', 'negocio', 'all'].includes(p.ctx) ? p.ctx : '';
      Object.assign(s.profile, p, { updatedAt: now() });
    });
  }

  /* ---------- Substituir tudo (restaurar, exemplo, apagar) ---------- */
  function safetyCopy() {
    try { safeSet(SAFETY, JSON.stringify({ at: now(), data: state })); } catch (e) { /* extra */ }
  }
  function safetyInfo() {
    try { const o = JSON.parse(safeGet(SAFETY) || 'null'); return o && o.data ? { at: o.at, counts: { t: (o.data.transactions || []).length, b: (o.data.bills || []).length, g: (o.data.goals || []).length } } : null; } catch (e) { return null; }
  }
  /** Troca os dados por `next`. Gera lápides do que sumiu e carimba o que entrou, para a nuvem refletir a troca. */
  function replaceAll(next, opts) {
    opts = opts || {};
    safetyCopy();
    const t = now();
    const keep = state;
    const nextIds = { t: new Set(next.transactions.map((x) => x.id)), b: new Set(next.bills.map((x) => x.id)), g: new Set(next.goals.map((x) => x.id)) };
    const deleted = keep.deleted.slice();
    [['t', keep.transactions], ['b', keep.bills], ['g', keep.goals]].forEach(([k, list]) => list.forEach((x) => { if (!nextIds[k].has(x.id)) deleted.push({ k, id: x.id, at: t }); }));
    next.transactions.forEach((x) => { x.updatedAt = t; }); next.bills.forEach((x) => { x.updatedAt = t; }); next.goals.forEach((x) => { x.updatedAt = t; });
    next.deleted = deleted.filter((d) => !nextIds[d.k].has(d.id) || d.at < t);
    if (opts.keepProfile) { next.profile = Object.assign({}, keep.profile, opts.profilePatch || {}); }
    next.profile.updatedAt = t;
    state = next;
    persist();
    notify(false);
  }
  function clearData() {
    const n = blank();
    n.profile = Object.assign({}, state.profile);
    replaceAll(n, { keepProfile: true });
  }
  /* 6.5.12: "Excluir meus dados": zera o app neste aparelho (anotações, perfil, PIN, cópias de segurança e ajustes guardados) */
  function eraseAll() {
    const store = ls();
    if (store) {
      Object.keys(store).filter((k) => k !== KEY && /^(caderninho:|cadLock)/.test(k)).forEach((k) => { try { store.removeItem(k); } catch (e) { /* segue */ } });
    }
    state = blank();
    persist();
  }
  function restoreSafety() {
    let o = null;
    try { o = JSON.parse(safeGet(SAFETY) || 'null'); } catch (e) { o = null; }
    if (!o || !o.data) throw new Error('Não há cópia de segurança guardada.');
    const r = sanitize(o.data);
    replaceAll(r.state, { keepProfile: true });
  }

  /* ---------- Backup ---------- */
  function exportJSON() {
    return JSON.stringify({ app: 'caderninho', version: 3, exportedAt: new Date().toISOString(), data: state }, null, 1);
  }
  function importJSON(text) {
    if (typeof text !== 'string' || text.length > 8 * 1024 * 1024) throw new Error('Arquivo grande demais ou ilegível.');
    let raw;
    try { raw = JSON.parse(text); } catch (e) { throw new Error('Esse arquivo está danificado ou não é um backup.'); }
    return sanitize(raw);
  }
  function exportCSV(list) {
    const rows = [['Data', 'Tipo', 'Categoria', 'Valor (R$)', 'Anotação', 'Lado']];
    list.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).forEach((t) => {
      rows.push([U.formatDate(t.date), t.category === 'meta' ? (t.type === 'in' ? 'Retirada de meta' : 'Guardado em meta') : t.type === 'in' ? 'Entrada' : 'Saída', categoryInfo(t.type, t.category).label, (t.type === 'in' ? '' : '-') + U.centsToInput(t.amount), t.note, t.biz ? 'Negócio' : 'Pessoal']);
    });
    return '﻿' + rows.map((r) => r.map(U.csvCell).join(';')).join('\r\n');
  }

  /* ---------- Mesclagem (nuvem x aparelho) ---------- */
  function merge(a, b) {
    const out = blank();
    const tombMap = new Map();
    [...a.deleted, ...b.deleted].forEach((d) => { const key = d.k + d.id; const p = tombMap.get(key); if (!p || d.at > p.at) tombMap.set(key, d); });
    const pick = (k, la, lb) => {
      const m = new Map();
      [...la, ...lb].forEach((x) => { const p = m.get(x.id); if (!p || x.updatedAt > p.updatedAt) m.set(x.id, x); });
      return Array.from(m.values()).filter((x) => { const t = tombMap.get(k + x.id); return !t || t.at < x.updatedAt; });
    };
    out.transactions = pick('t', a.transactions, b.transactions);
    out.bills = pick('b', a.bills, b.bills);
    out.goals = pick('g', a.goals, b.goals);
    out.agenda = pick('x', a.agenda || [], b.agenda || []);
    out.stock = pick('x', a.stock || [], b.stock || []);
    out.orders = pick('x', a.orders || [], b.orders || []);
    out.bdays = pick('x', a.bdays || [], b.bdays || []);
    const limit = now() - TOMBSTONE_DAYS * 86400000;
    out.deleted = Array.from(tombMap.values()).filter((d) => d.at > limit);
    const ga = a.game, gb = b.game;
    out.game.xp = Math.max(ga.xp, gb.xp);
    out.game.achievements = Object.assign({}, gb.achievements, ga.achievements);
    out.game.days = Array.from(new Set([...ga.days, ...gb.days])).sort().slice(-400);
    out.game.daily = (ga.daily.date || '') >= (gb.daily.date || '') ? ga.daily : gb.daily;
    out.game.chargesSent = Math.max(ga.chargesSent, gb.chargesSent);
    out.profile = Object.assign({}, a.profile.updatedAt >= b.profile.updatedAt ? a.profile : b.profile);
    const ka = a.kv || {}, kb = b.kv || {}; /* por chave, vale a mudança mais recente */
    Object.keys(Object.assign({}, ka, kb)).forEach((k) => { const x = ka[k], y = kb[k]; out.kv[k] = !x ? y : !y ? x : (x.at >= y.at ? x : y); });
    return out;
  }
  /** Aplica um estado vindo da nuvem sem bagunçar a ordem de salvar/sincronizar. */
  function applyMerged(next) { state = next; persist(); notify(true); }

  /* ---------- Dados de exemplo ---------- */
  function demoState() {
    const n = blank();
    const t0 = now();
    const today = U.today();
    const mk = (type, amount, category, note, daysAgo) => ({ id: U.uid(), type, amount, category, note, date: U.addDays(today, -daysAgo), createdAt: t0 - daysAgo * 1000, updatedAt: t0 });
    const tx = [
      mk('in', 320000, 'vendas', 'Faxinas da semana', 1), mk('out', 18450, 'mercado', 'Feira e mercado', 1), mk('out', 4200, 'transporte', 'Passagens', 2),
      mk('out', 6990, 'comida', 'Almoço de domingo', 3), mk('in', 15000, 'extra', 'Venda de bolo', 4), mk('out', 12000, 'saude', 'Farmácia', 5),
      mk('out', 3550, 'lazer', 'Cinema', 8), mk('out', 21000, 'compras', 'Tênis', 11),
    ];
    // histórico de meses anteriores para o gráfico do Resumo
    const hist = [[35, 410000, 255000], [65, 395000, 281000], [95, 430000, 300000], [125, 380000, 262000], [155, 405000, 290000]];
    hist.forEach(([d, inn, out], i) => {
      tx.push(mk('in', inn, i % 2 ? 'salario' : 'vendas', 'Renda do mês', d));
      tx.push(mk('out', Math.round(out * 0.45), 'moradia', 'Aluguel', d - 1));
      tx.push(mk('out', Math.round(out * 0.35), 'mercado', 'Mercado', d - 3));
      tx.push(mk('out', Math.round(out * 0.2), 'transporte', 'Transporte', d - 5));
    });
    n.transactions = tx;
    const bill = (kind, title, amount, days, extra) => Object.assign({ id: U.uid(), kind, title, amount, dueDate: U.addDays(today, days), recurring: false, recurDay: Number(U.addDays(today, days).slice(8)), status: 'open', person: '', phone: '', txid: 'CAD' + U.randomAlnum(12), createdAt: t0, updatedAt: t0 }, extra || {});
    n.bills = [
      bill('pay', 'Conta de luz', 14870, -2), bill('pay', 'Internet', 9990, 3, { recurring: true }), bill('pay', 'Aluguel', 85000, 6, { recurring: true }),
      bill('receive', 'Faxina - Dona Lúcia', 25000, 2, { person: 'Lúcia Almeida', phone: '(81) 99999-0001' }), bill('receive', 'Bolo de aniversário', 18000, -1, { person: 'Marcos', phone: '(81) 99999-0002' }),
    ];
    n.goals = [{ id: U.uid(), title: 'Reserva de emergência', target: 300000, saved: 90000, createdAt: t0, updatedAt: t0 }, { id: U.uid(), title: 'Celular novo', target: 150000, saved: 150000, doneAt: today, createdAt: t0, updatedAt: t0 }];
    n.game.days = [0, 1, 2, 3].map((d) => U.addDays(today, -d)).reverse();
    return n;
  }
  function loadDemo() {
    const d = demoState();
    d.profile = Object.assign({}, state.profile);
    d.kv = state.kv;
    replaceAll(d, { keepProfile: true });
  }

  function reload() { load(); notify(true); }


  /* ---------- Contas fixas e categoria sugerida ---------- */
  const normKey = (v) => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  /** Conta fixa vencida e sem baixa: já deixa a do mês seguinte criada (nunca no passado, nunca em dobro). */
  function spawnFixedBills() {
    const today = U.today();
    const heads = state.bills.filter((b) => b.status === 'open' && b.recurring && b.dueDate <= today && !(b.nextId && state.bills.some((x) => x.id === b.nextId)));
    if (!heads.length) return 0;
    const t = now();
    update((s) => {
      heads.forEach((b) => {
        let due = U.addMonths(b.dueDate, 1, b.recurDay), guard = 0;
        while (due < today && guard++ < 36) due = U.addMonths(due, 1, b.recurDay);
        const next = Object.assign({}, b, { id: U.uid(), dueDate: due, status: 'open', txid: 'CAD' + U.randomAlnum(12), createdAt: t, updatedAt: t });
        delete next.paidAt; delete next.lastChargeAt; delete next.txId; delete next.nextId; delete next.xpAwarded;
        b.nextId = next.id;
        s.bills.push(next);
      });
    });
    return heads.length;
  }
  /** Um lançamento vira conta fixa: no mês que vem a conta aparece sozinha. */
  function addFixedFromTx(tx) {
    if (!tx) return null;
    const day = Number(tx.date.slice(8)), today = U.today();
    let due = U.addMonths(tx.date, 1, day), guard = 0;
    while (due < today && guard++ < 36) due = U.addMonths(due, 1, day);
    const title = str(tx.note, 50) || categoryInfo(tx.type, tx.category).label;
    return addBill({ kind: tx.type === 'in' ? 'receive' : 'pay', title, amount: tx.amount, dueDate: due, recurring: true, biz: !!tx.biz });
  }
  /** Mesmo nome → mesma categoria de antes (ou a mais usada para a mesma 1ª palavra). */
  function suggestCategory(type, note) {
    const k = normKey(note);
    if (k.length < 3) return null;
    const list = state.transactions.filter((t) => t.type === type && t.category !== 'meta' && t.note).sort(byDateDesc);
    const hit = list.find((t) => normKey(t.note) === k);
    if (hit) return hit.category;
    const first = k.split(' ')[0];
    if (first.length < 4) return null;
    const count = new Map();
    list.forEach((t) => { if (normKey(t.note).split(' ')[0] === first) count.set(t.category, (count.get(t.category) || 0) + 1); });
    let best = null, n = 0;
    count.forEach((v, c) => { if (v > n) { best = c; n = v; } });
    return best;
  }

  /** Quem vende/cobra? Escolha da pessoa (Perfil) ou, se ainda não escolheu, quem já usa Pix ou contas a receber. */
  function sellsOn() {
    const p = state.profile || {};
    if (p.sells === true) return true;
    if (p.sells === false) return false;
    return !!p.pix || (state.bills || []).some((b) => b.kind === 'receive');
  }

  C.Store = {
    sellsOn, spawnFixedBills, addFixedFromTx, suggestCategory, normKey, CATEGORIES, CATEGORY_GROUPS: CAT_GROUPS, categoryInfo, isCategory, rootCat, customCats, addCustomCategory, deleteCustomCategory, catalogGuess, KEY, status, blank, sanitize, load, reload, get, update, subscribe, on, emit,
    addTransaction, updateTransaction, deleteTransaction, getTransaction, recentTx, txInRange, totals,
    addBill, addInstallments, installmentsOf, updateBill, getBill, openBills, doneBills, settleBill, reopenBill, deleteBill, markChargeSent,
    addGoal, getGoal, depositGoal, setGoalDue, withdrawGoal, undoWithdraw, undoDeposit, deleteGoal, restore, setProfile, replaceAll, clearData, eraseAll, restoreSafety, safetyInfo,
    exportJSON, importJSON, exportCSV, merge, applyMerged, loadDemo, kvGet, kvSet, kvDel, snapshots: () => snapKeys().map((k) => k.slice(SNAP.length)),
  };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 05-game.js ===== */
/* ==========================================================================
   Game — XP, níveis, sequência diária (streak) e conquistas.
   É a "marca" da NEKTRY no app: finanças com cara de jogo.
   Para criar uma conquista nova, basta adicionar um item em ACHIEVEMENTS.

   Anti-"farm": anotações valem XP só nas 5 primeiras do dia; baixa de conta e
   cobrança só valem XP na primeira vez (desfazer e refazer não rende XP);
   depósitos em metas valem XP em até 3 por dia.
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});
  const U = C.Utils;
  const Store = C.Store;

  const TITLES = ['Iniciante', 'Anotador', 'Organizado', 'Controlado', 'Craque do Caderno', 'Mestre das Contas', 'Lenda do Caderninho'];
  const XP = { transaction: 10, bill: 20, charge: 15, goalCreated: 10, goalDeposit: 10, achievement: 30 };
  const DAILY_TX_XP_CAP = 5;
  const DAILY_DEPOSIT_XP_CAP = 3;
  const DAILY_BILL_XP_CAP = 3;
  const DAILY_GOAL_XP_CAP = 2;

  const xpAt = (level) => 50 * level * (level - 1); // nível 2 = 100xp, 3 = 300xp, 4 = 600xp...

  function levelFor(xp) {
    xp = Math.max(0, Number(xp) || 0);
    let level = 1;
    while (xp >= xpAt(level + 1)) level += 1;
    const base = xpAt(level);
    const next = xpAt(level + 1);
    return { level, title: TITLES[Math.min(level, TITLES.length) - 1], xp, base, next, into: xp - base, span: next - base, progress: (xp - base) / (next - base) };
  }

  /** Dias seguidos em que a pessoa anotou algo (baseado no dia real, não na data do lançamento). */
  function streak(state) {
    const days = new Set(state.game.days || []);
    const today = U.today();
    const loggedToday = days.has(today);
    let cursor = loggedToday ? today : U.addDays(today, -1);
    let count = 0;
    while (days.has(cursor)) { count += 1; cursor = U.addDays(cursor, -1); }
    return { count, loggedToday, atRisk: !loggedToday && count > 0 };
  }

  const ACHIEVEMENTS = [
    { id: 'first_tx', icon: 'pencil', title: 'Primeira anotação', desc: 'Anote o primeiro ganho ou gasto.', check: (s) => s.transactions.length >= 1 },
    { id: 'tx_10', icon: 'notebook', title: 'Caderno cheio', desc: 'Chegue a 10 anotações.', check: (s) => s.transactions.length >= 10 },
    { id: 'tx_50', icon: 'library', title: 'Biblioteca', desc: 'Chegue a 50 anotações.', check: (s) => s.transactions.length >= 50 },
    { id: 'streak_3', icon: 'flame', title: 'Pegando o ritmo', desc: 'Anote 3 dias seguidos.', check: (s, x) => x.streak >= 3 },
    { id: 'streak_7', icon: 'bolt', title: 'Semana perfeita', desc: 'Anote 7 dias seguidos.', check: (s, x) => x.streak >= 7 },
    { id: 'streak_30', icon: 'crown', title: 'Hábito de ferro', desc: 'Anote 30 dias seguidos.', check: (s, x) => x.streak >= 30 },
    { id: 'first_paid', icon: 'check-circle', title: 'Conta em dia', desc: 'Pague uma conta pelo app.', check: (s) => s.bills.some((b) => b.status === 'done' && b.kind === 'pay') },
    { id: 'first_received', icon: 'banknote', title: 'Dinheiro na mão', desc: 'Receba uma conta pelo app.', check: (s) => s.bills.some((b) => b.status === 'done' && b.kind === 'receive') },
    { id: 'first_charge', icon: 'message', title: 'Cobrança enviada', desc: 'Cobre alguém pelo WhatsApp.', check: (s) => (s.game.chargesSent || 0) >= 1 },
    { id: 'first_pix', icon: 'qr', title: 'Pix configurado', desc: 'Cadastre sua chave Pix.', check: (s) => !!s.profile.pix },
    { id: 'first_goal', icon: 'target', title: 'Sonhando alto', desc: 'Crie sua primeira meta.', check: (s) => s.goals.length >= 1 },
    { id: 'goal_done', icon: 'trophy', title: 'Meta batida!', desc: 'Complete uma meta.', check: (s) => s.goals.some((g) => g.doneAt) },
    {
      id: 'blue_month', icon: 'heart', title: 'Mês no azul', desc: 'Ganhe mais do que gasta no mês (mín. 5 anotações).',
      check: (s) => {
        const list = s.transactions.filter((t) => t.date.startsWith(U.monthKey(U.today())));
        const t = Store.totals(list);
        return list.length >= 5 && t.in > t.out + t.saved;
      },
    },
  ];

  const api = { lastGain: 0, ACHIEVEMENTS, XP, TITLES };

  function gain(amount) {
    const before = levelFor(Store.get().game.xp);
    Store.update((s) => { s.game.xp += amount; });
    api.lastGain += amount;
    const after = levelFor(Store.get().game.xp);
    if (after.level > before.level && C.UI) C.UI.toast(`Nível ${after.level}: ${after.title}!`, 'gold', { key: 'level' });
  }
  function markActiveToday() {
    Store.update((s) => {
      const t = U.today();
      if (!s.game.days.includes(t)) s.game.days.push(t);
      s.game.days = s.game.days.slice(-400);
    }, { silent: true });
  }
  /** Contador por dia ("daily"), reiniciado sozinho quando o dia muda. Devolve o valor depois de somar 1. */
  function bump(field) {
    let n = 0;
    Store.update((s) => {
      const t = U.today();
      if (s.game.daily.date !== t) s.game.daily = { date: t, count: 0, deposits: 0 };
      s.game.daily[field] = (s.game.daily[field] || 0) + 1;
      n = s.game.daily[field];
    }, { silent: true });
    return n;
  }

  function evaluate(opts) {
    const silent = opts && opts.silent;
    const s = Store.get();
    const ctx = { streak: streak(s).count };
    const fresh = ACHIEVEMENTS.filter((a) => !s.game.achievements[a.id] && a.check(s, ctx));
    if (!fresh.length) return [];
    Store.update((st) => { fresh.forEach((a) => { st.game.achievements[a.id] = U.today(); }); });
    gain(fresh.length * XP.achievement);
    if (!silent && C.UI) fresh.forEach((a) => C.UI.toast(`Conquista: ${a.title} (${String(a.desc || '').replace(/\.$/, '')})`, 'gold', { key: 'ach-' + a.id }));
    return fresh;
  }

  function init() {
    Store.on('transaction:added', () => {
      markActiveToday();
      const n = bump('count');
      if (n <= DAILY_TX_XP_CAP) gain(XP.transaction);
      evaluate();
    });
    /* XP de conta só para quem usa o app de verdade: a conta precisa existir desde antes de hoje, não pode ser paga com mais de 5 dias de antecedência, e vale no máximo 3 por dia */
    Store.on('bill:settled', (p) => {
      markActiveToday();
      const b = p && p.bill;
      const early = b && U.diffDays(U.today(), b.dueDate) > 5;
      const fresh = b && U.toISO(new Date(b.createdAt)) === U.today();
      if (p && p.first && !early && !fresh && bump('bills') <= DAILY_BILL_XP_CAP) gain(XP.bill);
      evaluate();
    });
    Store.on('charge:sent', (p) => { if (p && p.first) gain(XP.charge); evaluate(); });
    Store.on('goal:created', () => { if (bump('goals') <= DAILY_GOAL_XP_CAP) gain(XP.goalCreated); evaluate(); });
    Store.on('goal:deposit', () => { markActiveToday(); if (bump('deposits') <= DAILY_DEPOSIT_XP_CAP) gain(XP.goalDeposit); evaluate(); });
    Store.on('pix:saved', () => { evaluate(); });
  }

  Object.assign(api, { levelFor, streak, evaluate, init, gain });
  C.Game = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 06-sync.js ===== */
/* ==========================================================================
   Sync — conta (e-mail + senha) e sincronização entre aparelhos (Supabase)
   Sem url/anonKey em CONFIG (início do arquivo) isso fica desligado e o app
   funciona 100% neste aparelho.

   Contrato de um adaptador (para outro servidor):
     adapter.signUp(email, pw) / signIn(email, pw) / refresh(session) / recover(email)
     adapter.pull(session) -> { data, version } | null
     adapter.push(session, data, version|null) -> { ok:true, version } | { conflict:true }
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});
  const Store = C.Store;
  const cfg = (C.Config && C.Config.sync) || {};

  const SESSION_KEY = 'caderninho:session';
  const OWNER_KEY = 'caderninho:owner';
  const TIMEOUT = 15000;

  let session = null;
  const st = { busy: false, online: true, lastSync: 0, error: null };
  let timer = null, interval = null, running = null;
  const listeners = [];
  const change = () => listeners.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });

  const isConfigured = () => cfg.provider === 'supabase' && /^https:\/\/[^\s]+$/.test(cfg.url || '') && String(cfg.anonKey || '').length > 20;
  const isLoggedIn = () => !!session;

  function lsGet(k) { try { return global.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { global.localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  function lsDel(k) { try { global.localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  /* 6.5.12: a hora da última cópia na nuvem fica guardada neste aparelho (por conta), para aparecer mesmo depois de fechar o app */
  const syncKey = () => 'caderninho:lastsync:' + (session && session.user ? session.user.id : '');
  function markSync() { st.lastSync = Date.now(); if (session) lsSet(syncKey(), String(st.lastSync)); }
  function lastKnown() { if (st.lastSync) return st.lastSync; if (!session) return 0; try { return Number(global.localStorage.getItem(syncKey())) || 0; } catch (e) { return 0; } }

  function friendly(status, msg) {
    const m = String(msg || '').toLowerCase();
    if (m.includes('invalid login')) return 'E-mail ou senha incorretos.';
    if (m.includes('not confirmed')) return 'Falta confirmar o e-mail. Abra o e-mail que enviamos e toque no link.';
    if (m.includes('already registered') || m.includes('already been registered')) return 'Esse e-mail já tem conta. Toque em Entrar.';
    if (m.includes('password should be') || m.includes('weak password')) return 'A senha precisa ter pelo menos 8 caracteres.';
    if (m.includes('rate limit') || status === 429) return 'Muitas tentativas. Aguarde um minuto e tente de novo.';
    if (m.includes('valid email') || m.includes('invalid email')) return 'Esse e-mail não parece certo.';
    if (status === 401 || status === 403) return 'Sua sessão venceu. Entre de novo na conta.';
    if (status >= 500) return 'O servidor está com problema agora. Tente de novo em instantes.';
    if (m.includes('signups not allowed') || m.includes('signups are disabled') || m.includes('signup is disabled')) return 'O cadastro está desligado no servidor. (Supabase: ative "Allow new users to sign up" e o provedor de e-mail.)';
    if (m.includes('provider is not enabled') || m.includes('email logins are disabled')) return 'O login por e-mail está desligado no servidor. (Supabase: ative o provedor Email.)';
    const why = String(msg || '').replace(/\s+/g, ' ').slice(0, 90);
    return 'Não deu certo. Tente de novo.' + (status || why ? ' (' + [status, why].filter(Boolean).join(': ') + ')' : '');
  }

  async function http(path, opts) {
    opts = opts || {};
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const to = setTimeout(() => ctl && ctl.abort(), TIMEOUT);
    try {
      const res = await fetch(cfg.url.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '') + path, {
        method: opts.method || 'GET',
        headers: Object.assign({ apikey: cfg.anonKey, 'Content-Type': 'application/json' }, opts.token ? { Authorization: 'Bearer ' + opts.token } : (/^eyJ/.test(cfg.anonKey) ? { Authorization: 'Bearer ' + cfg.anonKey } : {}), opts.headers || {}),
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        signal: ctl ? ctl.signal : undefined,
      });
      let json = null;
      const text = await res.text();
      if (text) { try { json = JSON.parse(text); } catch (e) { json = null; } }
      return { ok: res.ok, status: res.status, json };
    } catch (e) {
      const err = new Error(e && e.name === 'AbortError' ? 'A internet está lenta demais. Tente de novo.' : 'Sem conexão com a internet.');
      err.network = true;
      throw err;
    } finally { clearTimeout(to); }
  }
  const failMsg = (r) => friendly(r.status, r.json && (r.json.msg || r.json.error_description || r.json.message || r.json.error));

  /* ---------- Sessão ---------- */
  function saveSession(s) { session = s; if (s) lsSet(SESSION_KEY, JSON.stringify(s)); else lsDel(SESSION_KEY); change(); }
  function fromToken(j) {
    return { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at ? j.expires_at * 1000 : Date.now() + (Number(j.expires_in) || 3600) * 1000, user: { id: j.user && j.user.id, email: (j.user && j.user.email) || '' } };
  }
  async function ensureToken() {
    if (!session) throw Object.assign(new Error('Entre na sua conta.'), { auth: true });
    if (session.expires_at - 60000 > Date.now()) return session.access_token;
    const r = await http('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh_token } });
    if (!r.ok) {
      if (r.status === 400 || r.status === 401 || r.status === 403) { saveSession(null); throw Object.assign(new Error('Sua sessão venceu. Entre de novo na conta.'), { auth: true }); }
      throw new Error(failMsg(r));
    }
    saveSession(fromToken(Object.assign({ user: session.user }, r.json)));
    return session.access_token;
  }

  /* ---------- Conta ---------- */
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  function checkCreds(email, pw, creating) {
    const e = String(email || '').trim().toLowerCase();
    if (!EMAIL.test(e)) throw new Error('Digite um e-mail válido.');
    if (!pw) throw new Error('Digite a senha.');
    if (creating && String(pw).length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres.');
    return e;
  }
  function hasLocalData() { const s = Store.get(); return s.transactions.length + s.bills.length + s.goals.length > 0; }

  /** Antes de entrar: se o aparelho tem dados de OUTRA conta, avisa (nunca apaga sem a pessoa confirmar). */
  async function begin(sess) {
    const owner = lsGet(OWNER_KEY);
    if (owner && owner !== sess.user.id && hasLocalData()) {
      const err = new Error('Este aparelho tem dados de outra conta.');
      err.code = 'other-account'; err.pending = { session: sess, user: sess.user };
      throw err;
    }
    saveSession(sess); lsSet(OWNER_KEY, sess.user.id);
    return finishLogin();
  }
  async function finishLogin() {
    const r = await syncNow({ force: true });
    if (r && r.error && !r.offline) return { warning: r.error };
    return { ok: true };
  }
  async function continueWith(pending) {
    // troca de conta: limpa os dados locais da conta anterior (eles continuam na nuvem dela)
    const fresh = Store.blank();
    fresh.profile.welcomed = true;
    Store.applyMerged(fresh);
    saveSession(pending.session); lsSet(OWNER_KEY, pending.user.id);
    return finishLogin();
  }
  async function signIn(email, pw) {
    const e = checkCreds(email, pw, false);
    const r = await http('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: e, password: pw } });
    if (!r.ok || !r.json || !r.json.access_token) throw new Error(failMsg(r));
    return begin(fromToken(r.json));
  }
  async function signUp(email, pw) {
    const e = checkCreds(email, pw, true);
    const r = await http('/auth/v1/signup', { method: 'POST', body: { email: e, password: pw } });
    if (!r.ok) throw new Error(failMsg(r));
    if (r.json && r.json.access_token) { await begin(fromToken(r.json)); return { needsConfirm: false }; }
    return { needsConfirm: true };
  }
  async function recover(email) {
    const e = String(email || '').trim().toLowerCase();
    if (!EMAIL.test(e)) throw new Error('Digite o seu e-mail acima para receber o link.');
    const r = await http('/auth/v1/recover', { method: 'POST', body: { email: e } });
    if (!r.ok && r.status !== 200) throw new Error(failMsg(r));
    return true;
  }
  async function signOut() {
    clearTimeout(timer);
    saveSession(null);
  }
  /* Exclui a conta (login + dados da nuvem) pela função delete_my_account do banco. Os dados do aparelho ficam. */
  async function deleteAccount() {
    const token = await ensureToken();
    const r = await http('/rest/v1/rpc/delete_my_account', { method: 'POST', token, body: {} });
    if (!r.ok) throw new Error(r.status === 404 ? 'A exclusão de conta ainda não foi ativada no servidor.' : failMsg(r));
    clearTimeout(timer);
    lsDel(syncKey());
    saveSession(null);
  }

  /* ---------- Dados na nuvem ---------- */
  async function pull() {
    const token = await ensureToken();
    const r = await http(`/rest/v1/${cfg.table}?select=data,version&user_id=eq.${encodeURIComponent(session.user.id)}`, { token });
    if (!r.ok) throw new Error(failMsg(r));
    return Array.isArray(r.json) && r.json[0] ? r.json[0] : null;
  }
  async function push(data, version) {
    const token = await ensureToken();
    if (version == null) {
      const r = await http(`/rest/v1/${cfg.table}`, { method: 'POST', token, headers: { Prefer: 'return=minimal' }, body: { user_id: session.user.id, data, version: 1 } });
      if (r.status === 409 || (r.json && String(r.json.code) === '23505')) return { conflict: true };
      if (!r.ok) throw new Error(failMsg(r));
      return { ok: true, version: 1 };
    }
    const r = await http(`/rest/v1/${cfg.table}?user_id=eq.${encodeURIComponent(session.user.id)}&version=eq.${version}`, { method: 'PATCH', token, headers: { Prefer: 'return=representation' }, body: { data, version: version + 1 } });
    if (!r.ok) throw new Error(failMsg(r));
    if (!Array.isArray(r.json) || r.json.length === 0) return { conflict: true };
    return { ok: true, version: version + 1 };
  }

  function canon(v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
    return JSON.stringify(v);
  }

  /** Baixa a nuvem, junta com o aparelho, aplica e envia. Se outro aparelho gravou no meio, tenta de novo (até 4x). */
  function syncNow(opts) {
    if (!isConfigured() || !session) return Promise.resolve({ skipped: true });
    if (running) return running;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { st.online = false; change(); return Promise.resolve({ offline: true }); }
    st.busy = true; st.error = null; change();
    running = (async () => {
      try {
        for (let attempt = 0; attempt < 4; attempt++) {
          const row = await pull();
          const local = Store.get();
          let merged = local;
          if (row && row.data) {
            const remote = Store.sanitize(row.data).state;
            merged = Store.merge(local, remote);
            if (canon(merged) !== canon(local)) Store.applyMerged(merged);
            if (canon(merged) === canon(remote)) { markSync(); st.error = null; return { ok: true }; }
          }
          const res = await push(merged, row ? Number(row.version) : null);
          if (res.ok) { markSync(); st.error = null; return { ok: true }; }
        }
        throw new Error('Não consegui sincronizar agora (outro aparelho está gravando). Tente de novo.');
      } catch (e) {
        if (e && e.network) { st.online = false; st.error = null; return { offline: true, error: e.message }; }
        st.error = e.message || 'Não deu certo sincronizar.';
        return { error: st.error };
      } finally { st.busy = false; running = null; change(); }
    })();
    return running;
  }
  function schedule(ms) {
    if (!isConfigured() || !session) return;
    clearTimeout(timer);
    timer = setTimeout(() => syncNow(), ms == null ? 2500 : ms);
  }

  function init() {
    if (!isConfigured()) return;
    try { session = JSON.parse(lsGet(SESSION_KEY) || 'null'); } catch (e) { session = null; }
    if (session && !(session.access_token && session.user && session.user.id)) session = null;
    st.online = global.navigator ? global.navigator.onLine !== false : true;
    global.addEventListener('online', () => { st.online = true; change(); schedule(500); });
    global.addEventListener('offline', () => { st.online = false; change(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) schedule(800); });
    Store.subscribe((origin) => { if (origin === 'local') schedule(2500); });
    interval = setInterval(() => syncNow(), 5 * 60 * 1000);
    if (session) schedule(300);
    change();
  }

  C.Sync = {
    isConfigured, isLoggedIn, init, signIn, signUp, signOut, deleteAccount, recover, continueWith, syncNow, schedule, lastKnown,
    user: () => (session ? session.user : null),
    status: () => Object.assign({ configured: isConfigured(), loggedIn: !!session, email: session ? session.user.email : '' }, st),
    onChange: (fn) => listeners.push(fn),
  };
  // usado por "restaurar", "exemplo" e "apagar" para a nuvem refletir a troca
  C.prepareReplace = async function () { if (isConfigured() && session) { try { await syncNow({ force: true }); } catch (e) { /* segue */ } } };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 07-icons.js ===== */
/* ==========================================================================
   Icons — ícones SVG (traço). Sem emojis. Herdam cor e tamanho do texto.
   Uso: Caderninho.Icons.svg('flame')   ou   <i data-ic="home"></i>
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});

  const P = {
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/><path d="M10 19.5v-5h4v5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c0-3.8 3.4-6 7.5-6s7.5 2.2 7.5 6"/>',
    notebook: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v18M12.5 8h3.5M12.5 12h3.5"/>',
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9.5 8h5M9.5 12h5"/>',
    banknote: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 12h.01M18 12h.01" stroke-width="3"/>',
    chart: '<path d="M4 20h16"/><path d="M7 20v-6M12 20V6M17 20v-9"/>',
    pie: '<path d="M12 3v9h9"/><path d="M20.5 15A9 9 0 1 1 9 3.5"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>',
    flame: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.2 2-4 .3 1.4 1 2 2 2.2C10.5 8.6 11 5.5 12 3z"/>',
    sprout: '<path d="M12 21v-9"/><path d="M12 12c0-4 2.5-6 7-6 0 4-2.5 6-7 6z"/><path d="M12 15c0-3-2-5-6-5 0 3 2 5 6 5z"/>',
    bolt: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
    crown: '<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>',
    trophy: '<path d="M8 4h8v6a4 4 0 0 1-8 0z"/><path d="M8 6H4.5v1.5A3.5 3.5 0 0 0 8 11M16 6h3.5v1.5A3.5 3.5 0 0 1 16 11"/><path d="M12 14v4M8.5 20.5h7"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.5 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
    message: '<path d="M21 12a8 8 0 0 1-11.7 7L4 20.5l1.5-4.7A8 8 0 1 1 21 12z"/>',
    qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M20 20h-3v-3M14 20v.01"/>',
    copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M15.5 8.5V5.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/>',
    alert: '<path d="M12 3.5 22 20H2z"/><path d="M12 10v4.5M12 17.5v.01"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    'calendar-days': '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01" />',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
    book: '<path d="M5 4h14v14H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19"/>',
    pencil: '<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="m14.5 6.5 3 3"/>',
    library: '<rect x="4" y="4" width="4" height="16" rx="1"/><rect x="10" y="4" width="4" height="16" rx="1"/><path d="m16.5 5.5 3.5.9-3.5 13.6-3.5-.9z"/>',
    cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2.5 3.5H5l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h8.2a1.5 1.5 0 0 0 1.5-1.1L20.5 8H6"/>',
    car: '<path d="M4 17v-5l2-5h12l2 5v5z"/><path d="M4 12h16"/><path d="M7 17v2.5M17 17v2.5M7.5 14.5h.01M16.5 14.5h.01"/>',
    utensils: '<path d="M6 3v6a2 2 0 0 0 2 2v10M10 3v6a2 2 0 0 1-2 2M8 3v7"/><path d="M17 21V3c-2.5 1.5-3.5 4.5-3.5 8H17"/>',
    pulse: '<path d="M3 12h4l2.5-6 4 12 2.5-6H21"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',
    bag: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>',
    dots: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3 13h18"/>',
    tag: '<path d="M3.5 12.5V4.5h8l9 9-8 8z"/><path d="M8 8.5h.01" stroke-width="3"/>',
    spark: '<path d="m12 3 2.2 5.6L20 11l-5.8 2.4L12 19l-2.2-5.6L4 11l5.8-2.4z"/>',
    gift: '<rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12"/><path d="M12 8C10.5 8 8 7.5 8 5.8A1.9 1.9 0 0 1 10 4c1.6 0 2 2.5 2 4zm0 0c1.5 0 4-.5 4-2.2A1.9 1.9 0 0 0 14 4c-1.6 0-2 2.5-2 4z"/>',
    download: '<path d="M12 4v11M7.5 11 12 15.5 16.5 11M5 20h14"/>',
    upload: '<path d="M12 16V5M7.5 9 12 4.5 16.5 9M5 20h14"/>',
    trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/>',
    share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6"/>',
    settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    'wifi-off': '<path d="M3 3l18 18M8.5 16a5 5 0 0 1 7 0M5 12.5a10 10 0 0 1 4-2.4M19 12.5a10 10 0 0 0-4.7-2.6M2 9a15 15 0 0 1 4.5-2.8M22 9a15 15 0 0 0-8-3.8M12 20h.01"/>',
    cloud: '<path d="M7 18a4.5 4.5 0 1 1 1-8.9A6 6 0 0 1 19.5 11 3.5 3.5 0 0 1 18 18z"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4"/>',
    shield: '<path d="M12 3 4.5 6v6c0 4.5 3.2 7.8 7.5 9 4.3-1.2 7.5-4.5 7.5-9V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 21h4"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    'chevron-right': '<path d="m9 5 7 7-7 7"/>',
    'chevron-left': '<path d="m15 5-7 7 7 7"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5h.01"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.7.6 1 1.3 1 2.1h5c0-.8.3-1.5 1-2.1A6 6 0 0 0 12 3z"/>',
    repeat: '<path d="M17 3l3 3-3 3M4 11V9.5A3.5 3.5 0 0 1 7.5 6H20M7 21l-3-3 3-3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H4"/>',
    file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    'eye-off': '<path d="M3 3l18 18M10.6 6a9 9 0 0 1 1.4-.1c6 0 9.5 6.1 9.5 6.1a16 16 0 0 1-3 3.7M6.7 7.7A16 16 0 0 0 2.5 12S6 18.1 12 18.1c1.5 0 2.8-.4 4-.9M9.9 9.9a2.8 2.8 0 0 0 4.2 3.7"/>',
    history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1M3.5 4.5v4h4M12 7.5V12l3 2"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3M14 9l2 2"/>',
    wallet: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><path d="M4 7.5V17a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H6.5A2.5 2.5 0 0 1 4 7.5z"/><path d="M16 13.5h.01" stroke-width="3"/>',
    'trending-up': '<path d="m3 17 6-6 4 4 8-8M15 7h6v6"/>',
    'trending-down': '<path d="m3 7 6 6 4-4 8 8M15 17h6v-6"/>',
    calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>',
    undo: '<path d="M4 9h11a5 5 0 0 1 0 10H8M4 9l4-4M4 9l4 4"/>',
    star: '<path d="m12 3.5 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17.5 6.6 20.4l1-6.1L3.2 10l6.1-.9z"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    logout: '<path d="M10 4H5.5A1.5 1.5 0 0 0 4 5.5v13A1.5 1.5 0 0 0 5.5 20H10M15 8l4 4-4 4M19 12H9"/>',
    mail: '<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>',
    zap: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
  };

  function svg(name, cls) {
    const body = P[name] || P.dots;
    return `<svg class="ic${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
  }
  /** Troca <i data-ic="nome"></i> pelo SVG, dentro de um elemento. */
  function hydrate(root) {
    (root || document).querySelectorAll('i[data-ic]').forEach((el) => {
      const wrap = document.createElement('span');
      wrap.innerHTML = svg(el.dataset.ic, el.dataset.cls || '');
      el.replaceWith(wrap.firstChild);
    });
  }
  C.Icons = { svg, hydrate, names: Object.keys(P) };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 07b-level.js ===== */
/* ==========================================================================
   6.4.30: os níveis de experiência (Novato, Mediano, Veterano) saíram.
   O app é único para todo mundo e explica tudo em 1 linha (o jeito que
   era do Mediano). C.Level.get() devolve sempre 'mediano' para os lugares
   que usam ele não quebrarem; short() corta a explicação na 1ª frase.
   Não há mais troca de nível nem promoção automática.
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});

  /* Jeito único: todo mundo vê explicações curtas de 1 linha. */
  const isSet = () => true;
  const get = () => 'mediano';
  const set = () => { /* 6.4.30: sem troca de nível */ };
  const countDays = () => 0;
  const progress = () => ({ level: 'mediano', next: null, need: 0, have: 0, left: 0 });
  const leftText = () => '';
  const evaluate = () => { /* 6.4.30: sem promoção automática */ };

  /** Só a primeira frase de uma explicação (o jeito único do app). */
  function short(html) {
    let h = String(html || '').replace(/\s+/g, ' ').trim();
    const masked = h.replace(/<[^>]*>/g, (t) => ' '.repeat(t.length));
    const m = /[.!?](?=\s|$)/.exec(masked);
    if (m && m.index < h.length - 1) h = h.slice(0, m.index + 1);
    ['b', 'i', 'strong', 'em'].forEach((t) => {
      const o = (h.match(new RegExp('<' + t + '>', 'g')) || []).length;
      const c = (h.match(new RegExp('</' + t + '>', 'g')) || []).length;
      for (let k = c; k < o; k++) h += '</' + t + '>';
    });
    return h;
  }

  C.Level = { get, isSet, set, progress, leftText, countDays, short, evaluate };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 08-ui.js ===== */
/* ==========================================================================
   UI — toast, bottom-sheet, confirmação e pequenos componentes de HTML
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});
  const U = C.Utils;
  const esc = U.escapeHTML;
  const I = C.Icons.svg;

  /* ---------- Toast ---------- */
  /* Avisos em fila: um de cada vez (não empilham) e saem da frente do cartão do saldo. */
  const toastQ = []; let toastNow = null;
  function toast(msg, tone, opts) {
    opts = opts || {};
    if (opts.key) {
      for (let i = toastQ.length - 1; i >= 0; i--) if (toastQ[i].opts.key === opts.key) toastQ.splice(i, 1);
      if (toastNow && toastNow.key === opts.key) toastNow.end();
    }
    toastQ.push({ msg, tone, opts });
    toastPump();
  }
  function toastPump() {
    if (toastNow || !toastQ.length) return;
    const item = toastQ.shift(), msg = item.msg, tone = item.tone, opts = item.opts;
    let host = document.getElementById('toasts');
    if (!host) { host = document.createElement('div'); host.id = 'toasts'; host.className = 'toasts'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite'); document.body.appendChild(host); }
    const el = document.createElement('div');
    el.className = 'toast ' + (tone || '');
    const span = document.createElement('span');
    span.textContent = msg;
    el.appendChild(span);
    let timer = null;
    const cur = { key: opts.key, end() { clearTimeout(timer); el.remove(); if (toastNow === cur) toastNow = null; setTimeout(toastPump, 120); } };
    if (opts.action) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.textContent = opts.action.label;
      btn.addEventListener('click', () => { try { opts.action.run(); } finally { cur.end(); } });
      el.appendChild(btn);
    }
    toastNow = cur;
    host.appendChild(el);
    /* se o aviso ficaria em cima do cartão do saldo, sobe para baixo do cabeçalho */
    try {
      const bal = document.querySelector('main#view .balance');
      host.classList.remove('top');
      if (bal) {
        const hit = () => { const r1 = bal.getBoundingClientRect(), r2 = host.getBoundingClientRect(); return r2.bottom > r1.top && r2.top < r1.bottom; };
        if (hit()) { host.classList.add('top'); if (hit()) host.classList.remove('top'); }
      }
    } catch (e) { /* posição é só um capricho */ }
    const dur = opts.action ? 7000 : (tone === 'error' ? 5000 : (toastQ.length ? 2000 : 3200));
    timer = setTimeout(cur.end, dur);
  }

  /* ---------- Sheet (folha que sobe de baixo) ---------- */
  const stack = [];
  let skipPop = 0;

  function openSheet(o) {
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.innerHTML = `
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(o.titleText || String(o.title).replace(/<[^>]+>/g, ''))}">
        <div class="sheet-head"><h2>${o.title}</h2><button type="button" class="icon-btn" data-close aria-label="Fechar">${I('x')}</button></div>
        <div class="sheet-body">${o.html || ''}</div>
      </div>`;
    const sheet = { el: overlay, body: overlay.querySelector('.sheet-body'), closed: false, close };
    const opener = document.activeElement;
    function close(fromPop) {
      if (sheet.closed) return;
      sheet.closed = true;
      const i = stack.indexOf(sheet);
      if (i >= 0) stack.splice(i, 1);
      overlay.remove();
      if (!stack.length) document.body.classList.remove('sheet-open');
      if (!fromPop && global.history.state && global.history.state.cadSheet) { skipPop++; global.history.back(); }
      try { if (o.onClose) o.onClose(); } catch (e) { console.error(e); }
      try { if (opener && opener.focus && document.contains(opener)) opener.focus(); } catch (e) { /* ignore */ }
    }
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) sheet.down = true; });
    overlay.addEventListener('click', (e) => { if (e.target === overlay && sheet.down && !o.persistent) close(); sheet.down = false; });
    overlay.querySelector('[data-close]').addEventListener('click', () => close());
    document.body.appendChild(overlay);
    document.body.classList.add('sheet-open');
    stack.push(sheet);
    try { global.history.pushState({ cadSheet: stack.length }, '', global.location.href); } catch (e) { /* ignore */ }
    C.Icons.hydrate(overlay);
    try { if (o.onMount) o.onMount(sheet.body, sheet); } catch (e) { console.error(e); toast('Algo deu errado ao abrir', 'error'); close(); return sheet; }
    const first = sheet.body.querySelector('input:not([type=checkbox]):not([readonly]), textarea:not([readonly])');
    // só foca o primeiro campo se a pessoa ainda não tocou em nenhum (senão rouba o foco no meio da digitação)
    if (first && !o.noFocus) setTimeout(() => { try { if (!sheet.closed && !sheet.body.contains(document.activeElement)) first.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 60);
    return sheet;
  }
  global.addEventListener('popstate', () => {
    if (skipPop > 0) { skipPop--; return; }
    const top = stack[stack.length - 1];
    if (top) top.close(true);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const dlg = document.querySelector('.overlay.center');
    if (dlg) { dlg.dispatchEvent(new CustomEvent('cancel')); return; }
    const top = stack[stack.length - 1];
    if (top) top.close();
  });

  function confirmDialog(o) {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'overlay center';
      overlay.innerHTML = `
        <div class="dialog" role="alertdialog" aria-modal="true" aria-label="${esc(o.title)}">
          <h2>${esc(o.title)}</h2>
          <p>${o.html ? o.message : esc(o.message)}</p>
          <div class="actions">
            <button type="button" class="btn ghost grow" data-no>${esc(o.cancelLabel || 'Cancelar')}</button>
            <button type="button" class="btn ${o.danger ? 'danger' : 'primary'} grow" data-yes>${esc(o.okLabel || 'OK')}</button>
          </div>
        </div>`;
      let done = false;
      const prevFocus = document.activeElement;
      const end = (v) => { if (done) return; done = true; overlay.remove(); try { prevFocus && prevFocus.focus && prevFocus.focus(); } catch (e) { /* ignore */ } resolve(v); };
      overlay.querySelector('[data-yes]').addEventListener('click', () => end(true));
      overlay.querySelector('[data-no]').addEventListener('click', () => end(false));
      overlay.addEventListener('cancel', () => end(false));
      overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) end(false); });
      document.body.appendChild(overlay);
      overlay.querySelector(o.danger ? '[data-no]' : '[data-yes]').focus();
    });
  }

  /* ---------- Componentes de HTML ---------- */
  /** Cartãozinho de explicação. tone: info (azul) | tip (amarelo) | warn (vermelho) | ok (verde). force = aparece mesmo com explicações desligadas. */
  function help(html, o) {
    o = o || {};
    const tone = o.tone || 'info';
    /* 6.4.30: app único — toda explicação mostra só a 1ª frase. Avisos de cuidado (warn) e keep sempre aparecem. */
    const lv = C.Level ? C.Level.get() : 'mediano';
    let shortCls = '';
    if (!o.keep && tone !== 'warn') {
      if (lv === 'mediano') { html = C.Level.short(html); o = Object.assign({}, o, { title: '' }); shortCls = ' short'; }
    }
    const icon = o.icon || (tone === 'tip' ? 'bulb' : tone === 'warn' ? 'alert' : tone === 'ok' ? 'check-circle' : 'info');
    return `<div class="help ${tone}${o.force ? ' force' : ''}${shortCls}" role="note">${I(icon)}<div>${o.title ? `<span class="h-title">${esc(o.title)}</span>` : ''}${html}</div></div>`;
  }
  function progressBar(ratio, tone) {
    const r = U.clamp(Number.isFinite(ratio) ? ratio : 0, 0, 1);
    return `<div class="bar ${tone || ''}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(r * 100)}"><i style="width:${(r * 100).toFixed(1)}%"></i></div>`;
  }
  function emptyState(icon, title, text, extra) {
    return `<div class="empty">${I(icon)}<b>${esc(title)}</b><p>${esc(text)}</p>${extra || ''}</div>`;
  }
  /** Valor em dinheiro que pode ser escondido (modo "esconder valores"). */
  const money = (cents) => `<span class="money">${U.formatMoney(cents)}</span>`;

  function txRow(t) {
    const info = C.Store.categoryInfo(t.type, t.category);
    const isMeta = t.category === 'meta';
    const cls = t.type === 'in' ? 'in' : isMeta ? 'meta' : 'out';
    return `
      <button type="button" class="row" data-action="tx:edit" data-id="${esc(t.id)}" aria-label="${esc(t.note || info.label)}, ${U.formatMoney(t.amount)}">
        <span class="row-ico ${cls}" aria-hidden="true">${I(info.icon)}</span>
        <span class="row-main"><b>${esc(t.note || info.label)}</b><small>${isMeta ? (t.type === 'out' ? 'Guardado na meta' : 'Retirado da meta') : esc(info.label)} · ${U.formatDate(t.date)}</small></span>
        <span class="amount ${cls}">${isMeta && t.type === 'out' ? '' : (t.type === 'in' ? '+' : '-')}${money(t.amount)}</span>
      </button>`;
  }

  /** Campo de valor: digite 150 e vira R$ 150,00; digite 1,50 (ou 1.50) e vira R$ 1,50. Não salva nada: só formata o texto. */
  function bindMoney(input) {
    if (input.dataset.moneyBound) return;
    input.dataset.moneyBound = '1';
    try { input.setAttribute('inputmode', 'decimal'); input.setAttribute('autocomplete', 'off'); } catch (e) { /* ignore */ }
    const clean = (raw) => {
      const t = String(raw == null ? '' : raw).replace(/[^\d.,]/g, '');
      const seps = []; for (let i = 0; i < t.length; i++) if (t[i] === ',' || t[i] === '.') seps.push(i);
      let ip = t, dp = null;
      if (seps.length) { const last = seps[seps.length - 1]; ip = t.slice(0, last).replace(/[.,]/g, ''); dp = t.slice(last + 1).replace(/[.,]/g, '').slice(0, 2); }
      ip = ip.replace(/^0+(?=\d)/, '').slice(0, 11);
      return dp === null ? ip : (ip || '0') + ',' + dp;
    };
    const finish = () => {
      const v = clean(input.value);
      const c = v ? U.parseMoney(v) : 0;
      input.value = c > 0 ? U.centsToInput(c) : '';
    };
    input.addEventListener('input', () => { const v = clean(input.value); if (v !== input.value) input.value = v; });
    input.addEventListener('blur', finish);
    input.addEventListener('paste', (e) => {
      const txt = e.clipboardData && e.clipboardData.getData('text');
      if (txt == null) return;
      e.preventDefault();
      const c = U.parseMoney(txt);
      input.value = c > 0 ? U.centsToInput(c) : '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    input.addEventListener('focus', () => { setTimeout(() => { try { input.setSelectionRange(0, input.value.length); } catch (e) { /* ignore */ } }, 0); });
    if (input.value) finish();
  }

  /** Baixa um arquivo gerado no aparelho. */
  function download(filename, text, mime) {
    const NB = global.CaderninhoNative;   // dentro do app Android: a casca grava em Downloads
    if (NB && typeof NB.saveFile === 'function') {
      let ok = false;
      try { ok = NB.saveFile(String(filename), String(mime || 'text/plain'), String(text)); } catch (e) { ok = false; }
      if (!ok) throw new Error('o aparelho não deixou gravar em Downloads');
      return;
    }
    const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  C.UI = { toast, openSheet, confirmDialog, help, progressBar, emptyState, txRow, money, bindMoney, download, closeAll: () => stack.slice().forEach((s) => s.close()) };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 09-forms.js ===== */
/* ==========================================================================
   Forms — formulários em bottom-sheet e ações globais de criar/editar
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});
  const U = C.Utils;
  const Store = C.Store;
  const Game = C.Game;
  const UI = C.UI;
  const A = C.Actions;
  const esc = U.escapeHTML;
  const I = C.Icons.svg;

  /** Executa algo que pode lançar erro de validação e mostra a mensagem em toast. */
  function safely(fn) {
    try { return fn(); } catch (e) { UI.toast((e && e.message) || 'Algo deu errado', 'error'); return undefined; }
  }
  /** Marca o campo com erro e mostra a mensagem logo embaixo dele. */
  function fieldError(input, msg) {
    const f = input.closest('.field') || input.parentElement;
    f.classList.add('bad');
    let e = f.querySelector('.err');
    if (!e) { e = document.createElement('p'); e.className = 'err'; e.setAttribute('role', 'alert'); f.appendChild(e); }
    e.textContent = msg;
    try { input.focus(); } catch (x) { /* ignore */ }
  }
  function clearErrors(form) { form.querySelectorAll('.field.bad').forEach((f) => { f.classList.remove('bad'); const e = f.querySelector('.err'); if (e) e.remove(); }); }

  /* ======================================================================
     Anotação (entrada / saída)
     ====================================================================== */
  function openTransactionForm(opts) {
    opts = opts || {};
    const editing = opts.tx || null;
    const pf = !editing && opts.prefill ? opts.prefill : null;
    let type = editing ? editing.type : (pf ? pf.type : (opts.type === 'in' ? 'in' : 'out'));
    let category = editing ? editing.category : (pf ? pf.category : null);
    const today = U.today();
    const showScope = C.Ideas.scopeVisible() || !!(editing && editing.biz);
    let biz = editing ? !!editing.biz : (pf && pf.biz !== undefined ? !!pf.biz : C.Ideas.defaultBiz());
    const recents = editing ? [] : (() => {
      const seen = new Set();
      /* 6.5.10: primeiro o que você repete (café, ônibus...), depois os mais recentes */
      return C.Ideas.usualRepeats(3).concat(Store.recentTx(40)).filter((t) => t.category !== 'meta' && !t.inst).filter((t) => {
        const k = [t.type, Store.normKey(t.note), t.category, t.amount].join('|');
        if (seen.has(k)) return false; seen.add(k); return true;
      }).slice(0, 3);
    })();

    const html = `
      <form class="form form-tx" autocomplete="off" novalidate>
        <div class="seg" role="group" aria-label="Tipo de anotação">
          <button type="button" class="seg-btn" data-t="out">${I('minus')} Saída</button>
          <button type="button" class="seg-btn" data-t="in">${I('plus')} Entrada</button>
        </div>
        ${recents.length ? `<div class="field rep-field"><span>Repetir um recente</span><div class="chips chips-row">${recents.map((t, i) => `<button type="button" class="chip-b" data-rep="${i}">${I('repeat')} ${esc(t.note || Store.categoryInfo(t.type, t.category).label)} · ${U.formatMoney(t.amount)}</button>`).join('')}</div></div>` : ''}
        <label class="field"><span>Quanto foi?</span>
          <div class="money-input"><b>R$</b><input name="amount" inputmode="decimal" placeholder="0,00" aria-label="Valor em reais" value="${editing ? esc(U.centsToInput(editing.amount)) : (pf ? esc(U.centsToInput(pf.amount)) : '')}"><button type="button" class="calc-btn" data-calc-value aria-label="Abrir calculadora">${I('calc')}</button></div>
        </label>
        <div class="field"><span>Categoria</span><div class="chips" data-cats></div><small class="hint" data-suggest hidden></small></div>
        ${showScope ? `<div class="field" data-scope-wrap><span>De quem é esse dinheiro?</span><div class="chips"><button type="button" class="chip-b" data-sc="0">Pessoal</button><button type="button" class="chip-b" data-sc="1">Do negócio</button></div></div>` : ''}
        <details class="more-d"${editing ? ' open' : ''}><summary><span>Mais detalhes</span><small>Data, anotação e conta fixa</small></summary>
        <div class="field"><span>Quando?</span>
          <div class="chips" data-days>
            <button type="button" class="chip-b" data-d="0">Hoje</button><button type="button" class="chip-b" data-d="-1">Ontem</button>
          </div>
          <input type="date" name="date" max="${today}" min="2000-01-01" value="${editing ? editing.date : today}" aria-label="Data da anotação">
        </div>
        <label class="field"><span>Anotação <em>(opcional)</em></span>
          <input type="text" name="note" maxlength="80" placeholder="Ex.: feira da semana" value="${editing ? esc(editing.note) : (pf ? esc(pf.note || '') : '')}">
        </label>
        ${editing ? '' : `<label class="check" data-fixed><input type="checkbox" name="fixed"> <span data-fixed-t>É conta fixa (aluguel, internet…)</span></label><small class="hint exp-t">Marque e, no mês que vem, eu crio a conta sozinho e aviso você.</small>`}
        </details>
        ${editing ? '' : `<details class="more-d"><summary><span>Preencher mais rápido</span><small>Escrever do seu jeito, como “gastei 80 de gasolina”</small></summary>
          <label class="field quick-field"><span>Escreva do seu jeito</span><div class="quick-row"><input type="text" name="quick" maxlength="80" placeholder="Ex.: gastei 80 de gasolina" autocomplete="off"><button type="button" class="btn ghost small" data-quick-go>Preencher</button></div></label>
        </details>`}
        <div class="actions">
          ${editing ? '<button type="button" class="btn danger-ghost" data-del>Excluir</button><button type="button" class="btn ghost" data-again>' + I('repeat') + ' Repetir hoje</button>' : ''}
          <button type="button" class="btn primary grow" data-save>Salvar</button>
        </div>
      </form>`;


    UI.openSheet({
      title: editing ? 'Editar anotação' : 'Nova anotação',
      html,
      onMount(body, sheet) {
        const form = body.querySelector('form');
        const chips = body.querySelector('[data-cats]');
        const el = form.elements;
        UI.bindMoney(el.amount);
        const calcBtn = body.querySelector('[data-calc-value]');
        if (calcBtn) calcBtn.addEventListener('click', () => { if (C.Calc) C.Calc.openValue(el.amount); });

        let afterPaint = () => {};
        function paint() {
          afterPaint();
          body.querySelectorAll('.seg-btn').forEach((b) => { const on = b.dataset.t === type; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
          const list = Store.CATEGORIES[type].slice();
          if (!Store.isCategory(type, category)) category = list[list.length - 1].id;
          /* escolhida na caixinha (fora das principais): aparece como botão ativo antes de "Ver todas" */
          const extra = list.some((c) => c.id === category) ? null : Store.categoryInfo(type, category);
          if (extra) list.splice(list.length - 1, 0, extra);
          chips.innerHTML = list.map((c) => `<button type="button" class="chip-b ${c.id === category ? 'active' : ''}" data-cat="${c.id}" aria-pressed="${c.id === category}">${I(c.icon)} ${esc(c.label)}</button>`).join('')
            + `<button type="button" class="chip-b chip-more" data-cat-more aria-haspopup="dialog">${I('search')} Ver todas</button>`;
        }
        body.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => { type = b.dataset.t; paint(); suggestUsual(); }));
        chips.addEventListener('click', (e) => {
          if (e.target.closest('[data-cat-more]')) { C.Cats.pick({ type, current: category, onPick: (id) => { category = id; touched = true; if (sug) sug.hidden = true; paint(); } }); return; }
          const b = e.target.closest('[data-cat]'); if (b) { category = b.dataset.cat; touched = true; if (sug) sug.hidden = true; paint(); } });
        body.querySelector('[data-days]').addEventListener('click', (e) => {
          const b = e.target.closest('[data-d]');
          if (b) el.date.value = U.addDays(U.today(), Number(b.dataset.d));
        });
        let touched = !!editing || !!(pf && pf.category);
        const sug = body.querySelector('[data-suggest]');
        const scopeWrap = body.querySelector('[data-scope-wrap]');
        const fixedLbl = body.querySelector('[data-fixed-t]');
        function paintScope() { if (!scopeWrap) return; scopeWrap.querySelectorAll('[data-sc]').forEach((b) => { const on = (b.dataset.sc === '1') === biz; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }); }
        afterPaint = () => { if (fixedLbl) fixedLbl.textContent = type === 'in' ? 'Entra todo mês (salário, mensalidade…)' : 'É conta fixa (aluguel, internet…)'; };
        if (scopeWrap) scopeWrap.addEventListener('click', (e) => { const b = e.target.closest('[data-sc]'); if (b) { biz = b.dataset.sc === '1'; paintScope(); } });
        paint();
        paintScope();
        /* categoria sugerida pelo histórico (só enquanto a pessoa não escolheu uma na mão) */
        function suggest() {
          if (touched) return;
          const c = C.Ideas.guessCategory(type, el.note.value);
          if (!c || c === category) return;
          category = c; paint();
          if (sug) { sug.hidden = false; sug.textContent = 'Categoria escolhida sozinha: ' + Store.categoryInfo(type, c).label + '. Toque em outra se quiser trocar.'; }
        }
        el.note.addEventListener('input', suggest);
        /* 6.5.10: sem nome digitado, a categoria vem do que você mais usa (e do valor, se ele já apareceu antes) */
        function suggestUsual() {
          if (touched || editing || (el.note.value || '').trim().length >= 3) return;
          const c = C.Ideas.usualCategory(type, U.parseMoney(el.amount.value));
          if (!c || c === category || !Store.isCategory(type, c)) return;
          category = c; paint();
          if (sug) { sug.hidden = false; sug.textContent = 'Sugerida pelo que você mais usa. Toque em outra se quiser trocar.'; }
        }
        el.amount.addEventListener('input', suggestUsual);
        suggestUsual();
        /* repetir um lançamento recente: preenche tudo, o valor continua editável */
        body.querySelectorAll('[data-rep]').forEach((b) => b.addEventListener('click', () => {
          const t = recents[Number(b.dataset.rep)]; if (!t) return;
          type = t.type; category = t.category; touched = true; biz = !!t.biz;
          el.note.value = t.note || ''; el.amount.value = U.centsToInput(t.amount);
          if (sug) sug.hidden = true;
          paint(); paintScope();
          try { el.amount.focus(); el.amount.select(); } catch (e) { /* ignore */ }
        }));
        /* escrever do seu jeito: "gastei 80 de gasolina" */
        function applyQuick() {
          const q = C.Ideas.parseQuick(el.quick.value);
          if (!q) { UI.toast('Não achei o valor. Escreva assim: gastei 80 de gasolina', 'info'); return; }
          type = q.type; touched = false; el.amount.value = U.centsToInput(q.amount); el.note.value = q.note; el.date.value = q.date;
          paint(); suggest(); el.quick.value = '';
        }
        const qgo = body.querySelector('[data-quick-go]');
        if (qgo) { qgo.addEventListener('click', applyQuick); el.quick.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); applyQuick(); } }); }
        const again = body.querySelector('[data-again]');
        if (again) again.addEventListener('click', () => { sheet.close(); setTimeout(() => openTransactionForm({ prefill: { type: editing.type, amount: editing.amount, category: editing.category, note: editing.note, biz: !!editing.biz } }), 260); });

        /* Digitar nunca salva: o Enter/“Ir” do teclado não envia o formulário. Só o toque em Salvar grava. */
        form.addEventListener('submit', (e) => e.preventDefault());
        el.amount.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); el.amount.blur(); } });
        let saving = false;
        body.querySelector('[data-save]').addEventListener('click', async (e) => {
          e.preventDefault();
          if (sheet.closed || saving) return;
          clearErrors(form);
          const amount = U.parseMoney(el.amount.value);
          if (amount <= 0) return fieldError(el.amount, 'Digite quanto foi.');
          if (!U.isValidISO(el.date.value)) return fieldError(el.date, 'Escolha uma data válida.');
          if (el.date.value > U.today()) return fieldError(el.date, 'A data não pode ser no futuro. Para o que vai vencer, use Contas.');
          const data = { type, amount, category, date: el.date.value, note: el.note.value };
          if (scopeWrap) data.biz = biz;
          /* 6.5.13: já existe uma anotação igual neste dia? Pergunta antes de anotar de novo. */
          if (!editing) {
            const dup = C.Ideas.findDuplicate(data);
            if (dup) {
              saving = true;
              const when = dup.date === U.today() ? 'hoje' : 'em ' + U.formatDate(dup.date);
              const yes = await UI.confirmDialog({ title: 'Anotar de novo?', message: `Você já anotou ${U.formatMoney(dup.amount)} ${when}${dup.note ? ` com o nome “${dup.note}”` : ` em ${Store.categoryInfo(dup.type, dup.category).label}`}. Quer anotar outra igual?`, okLabel: 'Anotar de novo', cancelLabel: 'Voltar' });
              saving = false;
              if (!yes || sheet.closed) return;
            }
          }
          const ok = safely(() => {
            if (editing) { Store.updateTransaction(editing.id, data); UI.toast('Anotação alterada', 'success'); }
            else {
              Game.lastGain = 0;
              const tx = Store.addTransaction(data);
              const fixedOn = !!(el.fixed && el.fixed.checked);
              if (fixedOn) Store.addFixedFromTx(tx);
              const base = Game.lastGain ? `Anotado! +${Game.lastGain} XP` : 'Anotado!';
              UI.toast(fixedOn ? base + ' No mês que vem eu crio a conta sozinho.' : base, 'success', { key: 'xp' });
            }
            if (scopeWrap && !!Store.get().profile.lastBiz !== biz) Store.setProfile({ lastBiz: biz });
            return true;
          });
          if (ok) sheet.close();
        });

        const del = body.querySelector('[data-del]');
        if (del) del.addEventListener('click', () => {
          const tx = Store.deleteTransaction(editing.id);
          sheet.close();
          if (tx) UI.toast('Anotação excluída', 'info', { action: { label: 'Desfazer', run: () => { Store.restore('tx', tx); UI.toast('Anotação de volta', 'success'); } } });
        });
      },
    });
  }

  /* ======================================================================
     Conta (a pagar / a receber)
     ====================================================================== */
  function openBillForm(opts) {
    opts = opts || {};
    const editing = opts.bill || null;
    let kind = editing ? editing.kind : (opts.kind === 'receive' ? 'receive' : 'pay');
    const due = editing ? editing.dueDate : U.today();
    const inst = editing && editing.inst ? editing.inst : null;
    const instLeft = inst ? Store.installmentsOf(editing).filter((x) => x.status === 'open').length : 0;

    const html = `
      <form class="form" autocomplete="off" novalidate>
        ${UI.help('Cadastre uma conta para ser lembrado do vencimento. <b>A pagar</b> é uma conta sua; <b>A receber</b> é dinheiro que alguém vai te pagar. Marque <b>Repete todo mês</b> em contas fixas, como aluguel.', { title: 'Como cadastrar' })}
        ${inst ? `<div class="inst-head"><span class="bill-img">${C.Things.forTitle(editing.title, { fallback: true })}</span><div><b>Parcela ${inst.n} de ${inst.of}</b><small>${instLeft > 1 ? (instLeft - 1 === 1 ? 'Falta 1 depois desta' : `Faltam ${instLeft - 1} depois desta`) : 'É a última parcela'}</small></div></div>` : ''}
        <div class="seg" role="group" aria-label="Tipo de conta">
          <button type="button" class="seg-btn" data-k="pay">${I('receipt')} A pagar</button>
          <button type="button" class="seg-btn" data-k="receive">${I('banknote')} A receber</button>
        </div>
        <label class="field"><span data-title-label>Qual conta?</span>
          <input type="text" name="title" maxlength="50" value="${editing ? esc(editing.title) : ''}">
        </label>
        <label class="field"><span data-amount-label>Valor</span>
          <div class="money-input"><b>R$</b><input name="amount" inputmode="decimal" placeholder="0,00" aria-label="Valor em reais" value="${editing ? esc(U.centsToInput(editing.amount)) : ''}"></div>
        </label>
        <div class="field" data-boleto-wrap hidden><span>Colar o código do boleto <em>(opcional)</em></span>
          <div class="quick-row"><input type="text" name="boleto" inputmode="numeric" autocomplete="off" placeholder="Cole o número do boleto"><button type="button" class="btn ghost small" data-paste hidden>Colar</button></div>
          <small class="hint" data-boleto-msg>Eu leio o valor e o vencimento do código e preencho para você.</small><label class="btn ghost small">Ler foto ou PDF<input type="file" accept="image/*,application/pdf" data-boleto-file hidden></label></div>
        <label class="field"><span>Vence quando?</span>
          <input type="date" name="due" min="2000-01-01" value="${due}">
        </label>
        <div class="inst" data-inst ${editing ? 'hidden' : ''}>
          <label class="field"><span>Parcelado?</span>
            <select name="parcelas" aria-label="Número de parcelas">${Array.from({ length: 48 }, (_, i) => i + 1).map((n) => `<option value="${n}">${n === 1 ? 'À vista (1x)' : n + 'x'}</option>`).join('')}</select>
          </label>
          <div class="filters" data-im-box hidden role="group" aria-label="Como informar o valor"><button type="button" class="pill active" data-im="total" aria-pressed="true">Valor total</button><button type="button" class="pill" data-im="each" aria-pressed="false">Valor de cada parcela</button></div>
          <div class="inst-prev" data-prev hidden></div>
        </div>
        <label class="check" data-recur><input type="checkbox" name="recurring" ${editing && editing.recurring ? 'checked' : ''}> <span data-recur-t>Repete todo mês</span></label>
        ${C.Ideas.scopeVisible() || (editing && editing.biz) ? `<div class="field" data-scope-wrap><span>De quem é?</span><div class="chips"><button type="button" class="chip-b" data-sc="0">Pessoal</button><button type="button" class="chip-b" data-sc="1">Do negócio</button></div></div>` : ''}
        <div class="form" data-receive hidden>
          ${UI.help('Com o WhatsApp do cliente, o botão <b>Cobrar</b> abre a conversa já com a mensagem pronta. Se não tiver o número, pode deixar em branco.', { tone: 'tip' })}
          <label class="field"><span>Quem vai pagar você?</span>
            <input type="text" name="person" maxlength="40" placeholder="Nome do cliente" value="${editing ? esc(editing.person) : ''}">
          </label>
          <label class="field"><span>WhatsApp <em>(para cobrar com 1 toque)</em></span>
            <input type="tel" name="phone" inputmode="tel" maxlength="20" placeholder="(81) 90000-0000" value="${editing ? esc(editing.phone) : ''}">
          </label>
          <button type="button" class="btn ghost small block" data-quote>${I('message')} Mandar orçamento por WhatsApp</button>
        </div>
        ${editing && inst ? '<div class="actions"><button type="button" class="btn danger-ghost small" data-del-one>Excluir só esta</button><button type="button" class="btn danger-ghost small" data-del-next>Esta e as próximas</button></div>' : ''}
        <div class="actions">
          ${editing && !inst ? '<button type="button" class="btn danger-ghost" data-del>Excluir</button>' : ''}
          <button type="submit" class="btn primary grow">Salvar</button>
        </div>
      </form>`;

    UI.openSheet({
      title: editing ? 'Editar conta' : 'Nova conta',
      html,
      onMount(body, sheet) {
        const form = body.querySelector('form');
        const el = form.elements;
        const label = body.querySelector('[data-title-label]');
        const recv = body.querySelector('[data-receive]');
        UI.bindMoney(el.amount);
        const bw = body.querySelector('[data-boleto-wrap]');
        const scopeB = body.querySelector('[data-scope-wrap]');
        let biz = editing ? !!editing.biz : C.Ideas.defaultBiz(), bizTouched = !!editing;
        function paintScopeB() { if (!scopeB) return; scopeB.querySelectorAll('[data-sc]').forEach((b) => { const on = (b.dataset.sc === '1') === biz; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); }); }
        if (scopeB) scopeB.addEventListener('click', (e) => { const b = e.target.closest('[data-sc]'); if (b) { biz = b.dataset.sc === '1'; bizTouched = true; paintScopeB(); } });
        /* boleto: cole o número do boleto e eu preencho valor e vencimento */
        const bMsg = body.querySelector('[data-boleto-msg]'), pasteBtn = body.querySelector('[data-paste]');
        function readBoleto() {
          const raw = el.boleto ? el.boleto.value : ''; if (!raw) return;
          const r = C.Ideas.parseBoleto(raw);
          if (!r) { if (raw.replace(/\D/g, '').length >= 40 && bMsg) bMsg.textContent = 'Não reconheci esse código. Confira se copiou inteiro.'; return; }
          el.amount.value = U.centsToInput(r.amount);
          if (r.due) el.due.value = r.due;
          if (bMsg) bMsg.textContent = 'Achei ' + U.formatMoney(r.amount) + (r.due ? ' e vencimento em ' + U.formatDate(r.due) : ' (sem data de vencimento no código)') + '. Confira antes de salvar.';
        }
        if (el.boleto) el.boleto.addEventListener('input', readBoleto);
        const bf = body.querySelector('[data-boleto-file]');
        if (bf) bf.addEventListener('change', () => { if (!bf.files[0]) return; C.Ideas.boletoFile(bf.files[0]).then((code) => { el.boleto.value = code; readBoleto(); }).catch((e) => UI.toast(e.message || 'Não deu para ler o arquivo.', 'error')); });
        if (pasteBtn && global.navigator && global.navigator.clipboard && global.navigator.clipboard.readText) {
          pasteBtn.hidden = false;
          pasteBtn.addEventListener('click', () => { global.navigator.clipboard.readText().then((t) => { el.boleto.value = t; readBoleto(); }).catch(() => UI.toast('Não consegui colar. Cole no campo com um toque longo.', 'info')); });
        }
        const quoteBtn = body.querySelector('[data-quote]');
        if (quoteBtn) quoteBtn.addEventListener('click', () => {
          const amt = U.parseMoney(el.amount.value);
          if (!el.title.value.trim() || amt <= 0) { UI.toast('Diga o serviço e o valor para montar o orçamento.', 'info'); return; }
          C.Ideas.sendQuote({ title: el.title.value.trim(), amount: amt, person: el.person.value, phone: el.phone.value });
        });

        let imode = 'total';
        const imBox = body.querySelector('[data-im-box]');
        const instBox = body.querySelector('[data-inst]'), prev = body.querySelector('[data-prev]'), recur = body.querySelector('[data-recur]'), amtLabel = body.querySelector('[data-amount-label]');
        function paintInst() {
          const n = el.parcelas ? Number(el.parcelas.value) : 1;
          const many = !editing && kind === 'pay' && n > 1;
          if (instBox) instBox.hidden = !!editing || kind !== 'pay';
          if (imBox) { imBox.hidden = !many; imBox.querySelectorAll('[data-im]').forEach((x) => { const on = x.dataset.im === imode; x.classList.toggle('active', on); x.setAttribute('aria-pressed', String(on)); }); }
          if (recur) recur.hidden = many;
          if (many && el.recurring) el.recurring.checked = false;
          if (amtLabel) amtLabel.textContent = many ? (imode === 'total' ? 'Valor total da compra' : 'Valor de cada parcela') : 'Valor';
          if (!prev) return;
          if (!many) { prev.hidden = true; return; }
          const amt = U.parseMoney(el.amount.value);
          const total = imode === 'total' ? amt : amt * n;
          const each = imode === 'total' ? Math.floor(amt / n) : amt;
          const rem = imode === 'total' ? amt - each * n : 0;
          const last = U.isValidISO(el.due.value) ? U.addMonths(el.due.value, n - 1) : '';
          prev.hidden = false;
          prev.innerHTML = `<span class="bill-img">${C.Things.forTitle(el.title.value, { fallback: true })}</span><div><b>${n}× de ${rem ? '≈ ' : ''}${U.formatMoney(rem ? each + 1 : each)}</b><small>${amt > 0 ? `Total ${U.formatMoney(total)}` : (imode === 'total' ? 'Digite o valor total' : 'Digite o valor da parcela')}${last ? ` · última em ${C.Planner.label(last)}` : ''}</small></div>`;
        }
        if (imBox) imBox.addEventListener('click', (e) => { const x = e.target.closest('[data-im]'); if (x) { imode = x.dataset.im; paintInst(); } });
        function paint() {
          body.querySelectorAll('.seg-btn').forEach((b) => { const on = b.dataset.k === kind; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
          label.textContent = kind === 'pay' ? 'Qual conta?' : 'O que você vendeu ou fez?';
          el.title.placeholder = kind === 'pay' ? 'Ex.: conta de luz' : 'Ex.: faxina da Dona Lúcia';
          recv.hidden = kind !== 'receive';
          const rt = body.querySelector('[data-recur-t]');
          if (rt) rt.textContent = kind === 'receive' ? 'Cliente fixo: cobrar todo mês' : 'Repete todo mês (conta fixa)';
          if (bw) bw.hidden = kind !== 'pay' || !!editing;
          if (!bizTouched) biz = kind === 'receive' && C.Ideas.scopeNow() !== 'pessoal' ? true : C.Ideas.defaultBiz();
          paintScopeB();
          paintInst();
        }
        body.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => { kind = b.dataset.k; paint(); }));
        paint();
        /* 6.4.29: atalhos — cobrança fixa já vem marcada; ler boleto já abre no campo do código. */
        if (opts.recur && el.recurring) el.recurring.checked = true;
        if (opts.focusBoleto && el.boleto) setTimeout(() => { try { el.boleto.focus(); } catch (e) { /* ok */ } }, 150);
        ['input', 'change'].forEach((ev) => form.addEventListener(ev, paintInst));

        form.addEventListener('submit', (e) => {
          e.preventDefault();
          clearErrors(form);
          if (!el.title.value.trim()) return fieldError(el.title, kind === 'pay' ? 'Dê um nome para a conta.' : 'Diga o que você vendeu ou fez.');
          const amount = U.parseMoney(el.amount.value);
          if (amount <= 0) return fieldError(el.amount, 'Digite o valor da conta.');
          if (!U.isValidISO(el.due.value)) return fieldError(el.due, 'Escolha uma data de vencimento válida.');
          if (kind === 'receive' && el.phone.value.trim() && !U.normalizePhoneBR(el.phone.value)) return fieldError(el.phone, 'Número inválido. Use DDD + número, ex.: (81) 90000-0000.');
          const data = {
            kind, title: el.title.value, amount, dueDate: el.due.value, recurring: el.recurring.checked,
            person: kind === 'receive' ? el.person.value : '', phone: kind === 'receive' ? el.phone.value : '',
          };
          if (scopeB) data.biz = biz;
          const ok = safely(() => {
            const n = !editing && kind === 'pay' && el.parcelas ? Number(el.parcelas.value) : 1;
            if (editing) Store.updateBill(editing.id, data); else if (n > 1) Store.addInstallments(imode === 'total' ? Object.assign({}, data, { total: data.amount, count: n }) : Object.assign({}, data, { count: n })); else Store.addBill(data);
            UI.toast(n > 1 ? `${n} parcelas criadas` : 'Conta salva', 'success');
            return true;
          });
          if (ok) sheet.close();
        });

        const delOne = body.querySelector('[data-del-one]'), delNext = body.querySelector('[data-del-next]');
        if (delOne) delOne.addEventListener('click', () => {
          const b = Store.deleteBill(editing.id);
          sheet.close();
          if (b) UI.toast('Parcela excluída', 'info', { action: { label: 'Desfazer', run: () => { Store.restore('bill', b); UI.toast('Parcela de volta', 'success'); } } });
        });
        if (delNext) delNext.addEventListener('click', async () => {
          const list = Store.installmentsOf(editing).filter((x) => x.status === 'open' && x.inst.n >= editing.inst.n);
          const yes = await UI.confirmDialog({ title: 'Excluir parcelas?', message: `Serão excluídas ${list.length} ${list.length === 1 ? 'parcela' : 'parcelas'}, da ${editing.inst.n} à ${list[list.length - 1].inst.n}.`, okLabel: 'Excluir', cancelLabel: 'Cancelar', danger: true });
          if (!yes) return;
          const removed = list.map((x) => Store.deleteBill(x.id)).filter(Boolean);
          sheet.close();
          UI.toast(`${removed.length} ${removed.length === 1 ? 'parcela excluída' : 'parcelas excluídas'}`, 'info', { action: { label: 'Desfazer', run: () => { removed.forEach((x) => Store.restore('bill', x)); UI.toast('Parcelas de volta', 'success'); } } });
        });
        const del = body.querySelector('[data-del]');
        if (del) del.addEventListener('click', () => {
          const b = Store.deleteBill(editing.id);
          sheet.close();
          if (b) UI.toast('Conta excluída', 'info', { action: { label: 'Desfazer', run: () => { Store.restore('bill', b); UI.toast('Conta de volta', 'success'); } } });
        });
      },
    });
  }

  /* ======================================================================
     Meta
     ====================================================================== */
  const MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  /** Mês (YYYY-MM) → último dia do mês (ISO); vazio se não for um mês válido. */
  function monthToDue(v) { return /^\d{4}-\d{2}$/.test(v || '') ? U.monthRange(v).to : ''; }
  /** Dois menus (mês e ano) em português, no lugar do seletor do celular. */
  function dueFieldsHTML(cur, optional) {
    const y0 = Number(U.today().slice(0, 4));
    const [cy, cm] = cur ? cur.split('-').map(Number) : [y0, 0];
    const months = MONTH_NAMES.map((m, i) => `<option value="${String(i + 1).padStart(2, '0')}" ${cur && cm === i + 1 ? 'selected' : ''}>${m}</option>`).join('');
    const years = Array.from({ length: 31 }, (_, k) => y0 + k).map((y) => `<option value="${y}" ${cy === y ? 'selected' : ''}>${y}</option>`).join('');
    return `<div class="duepick"><select name="dueM" aria-label="Mês do prazo">${optional ? '<option value="">Sem prazo</option>' : ''}${months}</select><select name="dueY" aria-label="Ano do prazo">${years}</select></div>`;
  }
  const readDue = (el) => (el.dueM.value ? `${el.dueY.value}-${el.dueM.value}` : '');

  function openGoalForm() {
    UI.openSheet({
      title: 'Nova meta',
      html: `
        <form class="form" autocomplete="off" novalidate>
          ${UI.help('Pense em algo que você quer comprar ou ter. Se der um prazo, o Tim calcula quanto guardar por mês. Depois é só ir guardando e acompanhar.', { title: 'Criar uma meta' })}
          <label class="field"><span>Qual é o sonho?</span><input type="text" name="title" maxlength="40" placeholder="Ex.: reserva de emergência"></label>
          <label class="field"><span>Quanto você quer juntar?</span>
            <div class="money-input"><b>R$</b><input name="target" inputmode="decimal" placeholder="0,00" aria-label="Valor da meta"></div>
          </label>
          <div class="field"><span>Até quando? <small class="muted">(opcional)</small></span>${dueFieldsHTML('', true)}</div>
          ${C.Ideas.scopeVisible() ? `<label class="check"><input type="checkbox" name="biz" ${C.Ideas.defaultBiz() ? 'checked' : ''}> <span>Meta do meu negócio (o dinheiro sai do negócio)</span></label>` : ''}
          <div data-tip aria-live="polite"></div>
          <div class="actions"><button type="submit" class="btn primary grow">${I('target')} Criar meta</button></div>
        </form>`,
      onMount(body, sheet) {
        const form = body.querySelector('form');
        const el = form.elements;
        const tip = body.querySelector('[data-tip]');
        UI.bindMoney(el.target);
        let capDraft = null; /* só vai para o perfil quando clicar em "Criar meta" */
        let lastTip = '';
        const refresh = () => {
          const target = U.parseMoney(el.target.value), due = monthToDue(readDue(el));
          const html = !(el.biz && el.biz.checked) && target > 0 && due && due >= U.today() ? C.Planner.tip({ id: '_novo', target, saved: 0, due }, capDraft) : '';
          if (html !== lastTip) { lastTip = html; tip.innerHTML = html; } /* só redesenha se mudou: senão o toque no botão "Usar" se perde */
        };
        if (el.biz) el.biz.addEventListener('change', refresh);
        ['input', 'change'].forEach((ev) => { el.target.addEventListener(ev, refresh); el.dueM.addEventListener(ev, refresh); el.dueY.addEventListener(ev, refresh); });
        tip.addEventListener('click', (e) => { const b = e.target.closest('[data-use-due]'); if (b) { const k = b.dataset.useDue.slice(0, 7).split('-'); el.dueY.value = k[0]; el.dueM.value = k[1]; refresh(); } });
        tip.addEventListener('change', (e) => { const i = e.target.closest ? e.target.closest('[data-cap]') : null; if (i) { capDraft = U.parseMoney(i.value); refresh(); } });
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          clearErrors(form);
          if (!el.title.value.trim()) return fieldError(el.title, 'Dê um nome para a meta.');
          const target = U.parseMoney(el.target.value);
          if (target <= 0) return fieldError(el.target, 'Digite quanto você quer juntar.');
          const dueKey = readDue(el), due = monthToDue(dueKey);
          if (dueKey && (!due || due < U.today())) return fieldError(el.dueM, 'Escolha este mês ou um mês futuro.');
          const ok = safely(() => {
            Game.lastGain = 0;
            if (capDraft !== null) Store.setProfile({ saveCap: capDraft });
            Store.addGoal({ title: el.title.value, target, due, biz: !!(el.biz && el.biz.checked) });
            UI.toast(Game.lastGain ? `Meta criada! +${Game.lastGain} XP` : 'Meta criada!', 'success', { key: 'xp' });
            return true;
          });
          if (ok) sheet.close();
        });
      },
    });
  }

  /** Folha "Prazo da meta": define, muda ou tira o prazo, com a dica do Tim ao vivo. */
  function openDueForm(goalId) {
    const g = Store.getGoal(goalId);
    if (!g) return;
    const cur = g.due ? g.due.slice(0, 7) : U.shiftMonth(U.monthKey(U.today()), 1);
    UI.openSheet({
      title: 'Prazo da meta',
      html: `
        <form class="form" autocomplete="off" novalidate>
          <p class="hint"><b>${esc(g.title)}</b> · faltam ${U.formatMoney(Math.max(0, g.target - g.saved))}</p>
          <div class="field"><span>Até quando?</span>${dueFieldsHTML(cur, false)}</div>
          <div data-tip aria-live="polite"></div>
          <div class="actions">${g.due ? '<button type="button" class="btn danger-ghost" data-clear>Tirar prazo</button>' : ''}<button type="submit" class="btn primary grow">${I('calendar')} Salvar prazo</button></div>
        </form>`,
      onMount(body, sheet) {
        const form = body.querySelector('form');
        const el = form.elements;
        const tip = body.querySelector('[data-tip]');
        let capDraft = null; /* só vai para o perfil quando clicar em "Salvar prazo" */
        let lastTip = '';
        const refresh = () => {
          const due = monthToDue(readDue(el));
          const html = due && due >= U.today() ? C.Planner.tip({ id: g.id, target: g.target, saved: g.saved, due }, capDraft) : '';
          if (html !== lastTip) { lastTip = html; tip.innerHTML = html; }
        };
        ['input', 'change'].forEach((ev) => { el.dueM.addEventListener(ev, refresh); el.dueY.addEventListener(ev, refresh); });
        tip.addEventListener('click', (e) => { const b = e.target.closest('[data-use-due]'); if (b) { const k = b.dataset.useDue.slice(0, 7).split('-'); el.dueY.value = k[0]; el.dueM.value = k[1]; refresh(); } });
        tip.addEventListener('change', (e) => { const i = e.target.closest ? e.target.closest('[data-cap]') : null; if (i) { capDraft = U.parseMoney(i.value); refresh(); } });
        const clr = body.querySelector('[data-clear]');
        if (clr) clr.addEventListener('click', () => { Store.setGoalDue(g.id, ''); UI.toast('Prazo removido', 'info'); sheet.close(); });
        refresh();
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          clearErrors(form);
          const due = monthToDue(readDue(el));
          if (!due || due < U.today()) return fieldError(el.dueM, 'Escolha este mês ou um mês futuro.');
          if (capDraft !== null) Store.setProfile({ saveCap: capDraft });
          Store.setGoalDue(g.id, due);
          UI.toast(`Prazo salvo: ${C.Planner.label(due)}`, 'success');
          sheet.close();
        });
      },
    });
  }

  /** Folha "Retirar da meta": o dinheiro volta para o saldo livre; a meta fica com menos. */
  function openWithdrawForm(goalId, o) {
    o = o || {};
    const g = Store.getGoal(goalId);
    if (!g) return;
    if (g.saved <= 0) { UI.toast('Essa meta ainda não tem dinheiro guardado.', 'info'); return; }
    const start = o.amount ? Math.min(o.amount, g.saved) : 0;
    UI.openSheet({
      title: 'Retirar da meta',
      html: `
        <form class="form" autocomplete="off" novalidate>
          <p class="hint"><b>${esc(g.title)}</b> · guardado ${U.formatMoney(g.saved)}</p>
          ${UI.help('O dinheiro volta para o seu saldo livre. A meta fica com menos e o Tim refaz o plano.', { tone: 'tip' })}
          <label class="field"><span>Quanto você vai retirar?</span>
            <div class="money-input"><b>R$</b><input name="amount" inputmode="decimal" placeholder="0,00" value="${start ? U.centsToInput(start) : ''}" aria-label="Valor a retirar"></div>
          </label>
          <div class="chips"><button type="button" class="chip-b" data-fill="${g.saved}">Tudo (${U.formatMoney(g.saved)})</button></div>
          <label class="field"><span>Para quê? <small class="muted">(opcional)</small></span><input type="text" name="why" maxlength="30" placeholder="Ex.: conta de luz" value="${esc(o.note || '')}"></label>
          <div class="actions"><button type="submit" class="btn primary grow">${I('wallet')} Retirar</button></div>
        </form>`,
      onMount(body, sheet) {
        const form = body.querySelector('form');
        const el = form.elements;
        UI.bindMoney(el.amount);
        body.querySelector('[data-fill]').addEventListener('click', (e) => { el.amount.value = U.centsToInput(Number(e.currentTarget.dataset.fill)); });
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          clearErrors(form);
          const a = U.parseMoney(el.amount.value);
          if (a <= 0) return fieldError(el.amount, 'Digite quanto você vai retirar.');
          if (a > g.saved) return fieldError(el.amount, `A meta só tem ${U.formatMoney(g.saved)} guardados.`);
          let res;
          const ok = safely(() => { res = Store.withdrawGoal(g.id, a, el.why.value); return true; });
          if (!ok) return;
          sheet.close();
          UI.toast(`Retirado ${U.formatMoney(a)} da meta`, 'success', { action: { label: 'Desfazer', run: () => { Store.undoWithdraw(res.tx.id); UI.toast('O dinheiro voltou para a meta', 'success'); } } });
        });
      },
    });
  }

  function openDepositForm(goalId, preset) {
    const g = Store.getGoal(goalId);
    if (!g) return;
    const missing = Math.max(0, g.target - g.saved);
    UI.openSheet({
      title: 'Guardar dinheiro',
      html: `
        <form class="form" autocomplete="off" novalidate>
          <p class="hint">${esc(g.title)} — faltam <b>${UI.money(missing)}</b></p>
          ${UI.help('Digite o valor que você separou agora. Ele sai do seu saldo como uma anotação, mas <b>não conta como gasto</b> no resumo.')}
          <label class="field"><span>Quanto você guardou?</span>
            <div class="money-input"><b>R$</b><input name="amount" inputmode="decimal" placeholder="0,00" aria-label="Valor guardado"></div>
          </label>
          <div class="chips"><button type="button" class="chip-b" data-fill="${missing}">Completar a meta (${U.formatMoney(missing)})</button></div>
          <div class="actions"><button type="submit" class="btn primary grow">${I('heart')} Guardar</button></div>
        </form>`,
      onMount(body, sheet) {
        const form = body.querySelector('form');
        const el = form.elements;
        UI.bindMoney(el.amount);
        if (preset > 0) el.amount.value = U.centsToInput(preset);
        body.querySelector('[data-fill]').addEventListener('click', (e) => { el.amount.value = U.centsToInput(Number(e.currentTarget.dataset.fill)); });
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          clearErrors(form);
          const a = U.parseMoney(el.amount.value);
          if (a <= 0) return fieldError(el.amount, 'Digite quanto você guardou.');
          const free = Store.totals(Store.get().transactions).net;
          if (a > free && !form.dataset.ok) {
            UI.confirmDialog({
              title: 'Isso é mais do que você tem',
              message: free > 0 ? `Você tem ${UI.money(free)} livres. Guardar ${UI.money(a)} deixa o seu saldo negativo (${UI.money(free - a)}). Guardar assim mesmo?` : `Você não tem saldo livre agora (${UI.money(free)}). Guardar ${UI.money(a)} deixa o seu saldo mais negativo. Guardar assim mesmo?`,
              okLabel: 'Guardar assim mesmo', cancelLabel: 'Voltar', html: true,
            }).then((yes) => { if (yes) { form.dataset.ok = '1'; if (form.requestSubmit) form.requestSubmit(); else form.dispatchEvent(new Event('submit', { cancelable: true })); } });
            return;
          }
          const ok = safely(() => {
            Game.lastGain = 0;
            const wasOpen = !g.doneAt;
            Store.depositGoal(g.id, a);
            const reached = wasOpen && Store.getGoal(g.id).doneAt;
            UI.toast(reached ? 'Meta batida! Parabéns!' : (Game.lastGain ? `Guardado! +${Game.lastGain} XP` : 'Guardado!'), reached ? 'gold' : 'success', { key: reached ? 'goal-done' : (Game.lastGain ? 'xp' : undefined) });
            return true;
          });
          if (ok) sheet.close();
        });
      },
    });
  }

  /* ======================================================================
     Orçamento mensal (limite de gastos)
     ====================================================================== */
  function openBudgetForm() {
    const cur = Store.get().profile.budget || 0;
    UI.openSheet({
      title: 'Limite do mês',
      html: `
        <form class="form" autocomplete="off" novalidate>
          ${UI.help('<b>Limite</b> é o máximo que você quer gastar em um mês. Conta paga e gasto anotado entram nessa conta, inclusive as contas fixas (aluguel, luz). Dinheiro guardado em metas <b>não</b> conta como gasto. Na tela <b>Início</b> aparece uma barra mostrando quanto do limite você já usou. <b>Não sabe quanto colocar?</b> Deixe em branco e defina depois.', { title: 'Para que serve' })}
          <label class="field"><span>Quanto posso gastar por mês?</span>
            <div class="money-input"><b>R$</b><input name="budget" inputmode="decimal" placeholder="0,00" value="${cur ? esc(U.centsToInput(cur)) : ''}"></div>
          </label>
          <div class="actions">
            ${cur ? '<button type="button" class="btn danger-ghost" data-clear>Remover limite</button>' : ''}
            <button type="submit" class="btn primary grow">Salvar</button>
          </div>
        </form>`,
      onMount(body, sheet) {
        const form = body.querySelector('form');
        UI.bindMoney(form.elements.budget);
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          Store.setProfile({ budget: U.parseMoney(form.elements.budget.value) });
          UI.toast('Limite salvo', 'success');
          sheet.close();
        });
        const clr = body.querySelector('[data-clear]');
        if (clr) clr.addEventListener('click', () => { Store.setProfile({ budget: 0 }); UI.toast('Limite removido', 'info'); sheet.close(); });
      },
    });
  }

  /* ======================================================================
     Perfil / boas-vindas
     ====================================================================== */
  function openNameForm(opts) {
    opts = opts || {};
    const welcome = !!opts.welcome;
    UI.openSheet({
      title: welcome ? 'Bem-vindo(a) ao Caderninho!' : 'Seu nome',
      persistent: welcome,
      html: `
        <form class="form" autocomplete="off" novalidate>
          ${welcome ? [
            UI.help('Toque em <b>Entrou</b> ou <b>Saiu</b> sempre que receber ou gastar dinheiro.', { title: '1. Anote', icon: 'pencil', force: true }),
            UI.help('Cadastre suas contas e veja o que vence. Nós lembramos você.', { title: '2. Lembre das contas', icon: 'receipt', force: true }),
            UI.help('Veja o resumo, crie metas e ganhe pontos (XP) por manter o hábito.', { title: '3. Acompanhe', icon: 'chart', force: true }),
            UI.help('Seus dados ficam <b>só neste aparelho</b>. Em <b>Perfil</b> você faz cópia de segurança e, se quiser, liga uma conta para usar em outros aparelhos.', { tone: 'tip', force: true, icon: 'shield' }),
          ].join('') : UI.help('Seu nome aparece nas saudações do app. Fica só neste aparelho.')}
          <label class="field"><span>Como podemos te chamar?</span>
            <input type="text" name="name" maxlength="30" placeholder="Seu nome" value="${esc(Store.get().profile.name)}">
          </label>
          <div class="actions">
            ${welcome ? '<button type="button" class="btn ghost grow" data-demo>Ver com exemplo</button>' : ''}
            <button type="submit" class="btn primary grow">${welcome ? 'Começar' : 'Salvar'}</button>
          </div>
        </form>`,
      onMount(body, sheet) {
        const form = body.querySelector('form');
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          Store.setProfile({ name: form.elements.name.value.trim().slice(0, 30), welcomed: true });
          sheet.close();
        });
        const demo = body.querySelector('[data-demo]');
        if (demo) demo.addEventListener('click', () => {
          Store.setProfile({ name: form.elements.name.value.trim().slice(0, 30), welcomed: true });
          Store.loadDemo();
          Game.evaluate({ silent: true });
          UI.toast('Dados de exemplo carregados', 'success');
          sheet.close();
        });
      },
      onClose() { if (welcome && !Store.get().profile.welcomed) Store.setProfile({ welcomed: true }); },
    });
  }

  /* ======================================================================
     Meu Pix (chave para receber)
     ====================================================================== */
  function openPixForm() {
    const cur = Store.get().profile.pix || {};
    let type = cur.type || 'cpf';
    UI.openSheet({
      title: 'Meu Pix',
      html: `
        <form class="form" autocomplete="off" novalidate>
          ${UI.help('<b>Chave Pix</b> é o “endereço” da sua conta para receber dinheiro: pode ser o CPF, o celular, o e-mail ou uma chave aleatória do seu banco. <b>É opcional e só serve para quem vende ou cobra clientes.</b> Se você só controla o seu dinheiro, pode deixar em branco.', { tone: 'tip', title: 'O que é uma chave Pix?', force: true })}
        ${UI.help('Cadastre a chave em que você recebe. Nas contas <b>a receber</b>, o app cria o <b>Pix copia e cola</b> e o <b>QR Code</b> já com o valor certo. O nome e a cidade devem ser iguais aos do seu banco.', { title: 'Receber por Pix' })}
          ${UI.help('O app <b>não sabe</b> se o cliente pagou. Quando o dinheiro cair na sua conta, toque em <b>Recebi</b>. Confira sempre o nome que aparece no app do banco antes de confirmar.', { tone: 'warn', force: true })}
          <div class="field"><span>Tipo da chave</span><div class="chips" data-types></div></div>
          <label class="field"><span>Sua chave Pix</span>
            <input type="text" name="key" maxlength="80" autocapitalize="off" autocomplete="off" spellcheck="false" value="${esc(cur.key || '')}">
          </label>
          <label class="field"><span>Seu nome <em>(como aparece no banco, até 25 letras)</em></span>
            <input type="text" name="name" maxlength="40" placeholder="Ex.: Maria da Silva" value="${esc(cur.name || Store.get().profile.name || '')}">
          </label>
          <label class="field"><span>Sua cidade <em>(até 15 letras)</em></span>
            <input type="text" name="city" maxlength="30" placeholder="Ex.: Recife" value="${esc(cur.city || '')}">
          </label>
          <p class="hint" data-preview></p>
          <div class="actions">
            ${cur.key ? '<button type="button" class="btn danger-ghost" data-clear>Remover</button>' : ''}
            <button type="submit" class="btn primary grow">Salvar Pix</button>
          </div>
        </form>`,
      onMount(body, sheet) {
        const form = body.querySelector('form');
        const el = form.elements;
        const chips = body.querySelector('[data-types]');
        const preview = body.querySelector('[data-preview]');

        function updatePreview() {
          const n = C.Pix.clean(el.name.value, 25), c = C.Pix.clean(el.city.value, 15);
          const bits = [];
          if ((el.name.value.trim() && n !== el.name.value.trim()) || (el.city.value.trim() && c !== el.city.value.trim())) bits.push(`No QR Code vai aparecer: <b>${esc(n || '—')}</b> · <b>${esc(c || '—')}</b> (o padrão do Pix não aceita acentos).`);
          preview.innerHTML = bits.join(' ');
        }
        function paint() {
          const t = C.Pix.KEY_TYPES.find((x) => x.id === type);
          chips.innerHTML = C.Pix.KEY_TYPES.map((x) => `<button type="button" class="chip-b ${x.id === type ? 'active' : ''}" data-type="${x.id}" aria-pressed="${x.id === type}">${esc(x.label)}</button>`).join('');
          el.key.placeholder = t.placeholder;
          el.key.inputMode = type === 'email' ? 'email' : type === 'random' ? 'text' : 'numeric';
        }
        chips.addEventListener('click', (e) => { const b = e.target.closest('[data-type]'); if (b) { type = b.dataset.type; clearErrors(form); paint(); } });
        el.key.addEventListener('input', () => {
          const d = C.Pix.detectType(el.key.value);
          if (d && d !== type) { type = d; paint(); }
        });
        el.name.addEventListener('input', updatePreview); el.city.addEventListener('input', updatePreview);
        paint(); updatePreview();

        form.addEventListener('submit', (e) => {
          e.preventDefault();
          clearErrors(form);
          let key;
          try { key = C.Pix.validateKey(type, el.key.value); } catch (err) { return fieldError(el.key, err.message); }
          const name = el.name.value.trim();
          const city = el.city.value.trim();
          if (!C.Pix.clean(name, 25)) return fieldError(el.name, 'Digite o seu nome (letras e números).');
          if (!C.Pix.clean(city, 15)) return fieldError(el.city, 'Digite a sua cidade (letras e números).');
          // prova real: gera um código de teste e confere antes de salvar
          try {
            const test = C.Pix.build({ key, name, city, amountCents: 100, txid: 'TESTE' });
            const v = C.Pix.verify(test);
            if (!v.ok) throw new Error(v.errors[0]);
            C.QR.encode(test, 'M');
          } catch (err) { UI.toast('Não consegui gerar um Pix com esses dados: ' + err.message, 'error'); return; }
          Store.setProfile({ pix: { type, key, name, city } });
          Store.emit('pix:saved');
          UI.toast('Pix salvo! Toque em "Testar meu Pix" no Perfil para conferir o QR.', 'success');
          sheet.close();
        });

        const clear = body.querySelector('[data-clear]');
        if (clear) clear.addEventListener('click', async () => {
          const yes = await UI.confirmDialog({ title: 'Remover Pix?', message: 'As cobranças deixam de levar o Pix copia e cola.', okLabel: 'Remover', danger: true });
          if (!yes) return;
          Store.setProfile({ pix: null });
          UI.toast('Pix removido', 'info');
          sheet.close();
        });
      },
    });
  }

  /* ======================================================================
     Conta (entrar / criar conta) — sincronização na nuvem
     ====================================================================== */
  function openAccountForm() {
    const Sync = C.Sync;
    if (!Sync || !Sync.isConfigured()) { UI.toast('A conta ainda não está disponível neste app', 'info'); return; }
    let mode = 'in';

    UI.openSheet({
      title: 'Minha conta',
      html: `
        <form class="form" autocomplete="on" novalidate>
          ${UI.help('Com uma conta, seus dados ficam guardados na nuvem e você usa o Caderninho em outros aparelhos. <b>O app continua funcionando sem internet</b>: o que você anotar é enviado quando a internet voltar.', { title: 'Para que serve' })}
          <div class="seg" role="group" aria-label="Entrar ou criar conta">
            <button type="button" class="seg-btn" data-m="in">Entrar</button>
            <button type="button" class="seg-btn" data-m="up">Criar conta</button>
          </div>
          <label class="field"><span>Seu e-mail</span>
            <input type="email" name="email" inputmode="email" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="120" placeholder="voce@exemplo.com">
          </label>
          <label class="field"><span>Senha <em data-pw-hint></em></span>
            <input type="password" name="password" autocomplete="current-password" maxlength="72">
          </label>
          <label class="check"><input type="checkbox" name="show"> Mostrar a senha</label>
          <p class="form-msg" data-msg role="alert" hidden></p>
          <div class="actions"><button type="submit" class="btn primary grow" data-submit>Entrar</button></div>
          <button type="button" class="link" data-forgot style="text-align:center">Esqueci minha senha</button>
        </form>`,
      onMount(body, sheet) {
        const form = body.querySelector('form');
        const el = form.elements;
        const msg = body.querySelector('[data-msg]');
        const submit = body.querySelector('[data-submit]');
        const forgot = body.querySelector('[data-forgot]');
        let busy = false;
        let lastPending = null;

        function say(text, tone) { msg.hidden = !text; msg.textContent = text || ''; msg.className = 'form-msg' + (tone ? ' ' + tone : ''); }
        function label() { submit.textContent = mode === 'in' ? 'Entrar' : 'Criar minha conta'; }
        function paint() {
          body.querySelectorAll('.seg-btn').forEach((b) => { const on = b.dataset.m === mode; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
          label();
          el.password.autocomplete = mode === 'in' ? 'current-password' : 'new-password';
          body.querySelector('[data-pw-hint]').textContent = mode === 'up' ? '(mínimo 8 caracteres)' : '';
          forgot.hidden = mode !== 'in';
          say('');
        }
        function setBusy(on) { busy = on; submit.disabled = on; forgot.disabled = on; if (on) submit.textContent = 'Aguarde…'; else label(); }
        const cleanMail = (v) => String(v || '').trim().toLowerCase();

        body.querySelectorAll('.seg-btn').forEach((b) => b.addEventListener('click', () => { if (!busy) { mode = b.dataset.m; paint(); } }));
        el.show.addEventListener('change', () => { el.password.type = el.show.checked ? 'text' : 'password'; });
        paint();

        async function confirmSwitch(pending) {
          lastPending = pending;
          const yes = await UI.confirmDialog({
            title: 'Trocar de conta?',
            message: 'Este aparelho tem dados de outra conta. Para entrar nesta, esses dados serão removidos daqui (eles continuam salvos na outra conta). Deseja continuar?',
            okLabel: 'Trocar de conta', danger: true,
          });
          if (yes) return run(pending);
          return undefined;
        }
        async function run(pending) {
          setBusy(true); say('');
          try {
            if (pending) { await Sync.continueWith(pending); UI.toast('Conta conectada', 'success'); sheet.close(); }
            else if (mode === 'in') { await Sync.signIn(el.email.value, el.password.value); UI.toast('Conta conectada', 'success'); sheet.close(); }
            else {
              const r = await Sync.signUp(el.email.value, el.password.value);
              if (r.needsConfirm) { mode = 'in'; paint(); say('Enviamos um e-mail de confirmação. Abra o e-mail, toque no link e depois volte aqui para entrar.', 'ok'); }
              else { UI.toast('Conta criada e conectada', 'success'); sheet.close(); }
            }
          } catch (e) {
            if (e && e.code === 'other-account') { setBusy(false); return await confirmSwitch(e.pending); }
            say((e && e.message) || 'Não deu certo. Tente de novo.', 'bad');
          } finally { if (busy) setBusy(false); }
          return undefined;
        }
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          if (busy) return;
          if (lastPending && cleanMail(el.email.value) === lastPending.user.email) confirmSwitch(lastPending); else run(null);
        });
        forgot.addEventListener('click', async () => {
          if (busy) return;
          setBusy(true); say('');
          try { await Sync.recover(el.email.value); say('Se esse e-mail tiver conta, você vai receber um link para criar uma nova senha.', 'ok'); }
          catch (e) { say((e && e.message) || 'Não deu certo. Tente de novo.', 'bad'); }
          finally { setBusy(false); }
        });
      },
    });
  }

  /* ---------- Ações globais ---------- */
  A['pix:settings'] = () => openPixForm();
  A['account:open'] = () => openAccountForm();
  A['budget:edit'] = () => openBudgetForm();
  A['name:edit'] = () => openNameForm();
  A['account:sync'] = async () => {
    const r = await C.Sync.syncNow();
    if (r && r.offline) UI.toast('Sem internet. Sincroniza quando voltar.', 'info');
    else if (r && r.ok) UI.toast('Tudo sincronizado', 'success');
    else if (r && r.error) UI.toast(r.error, 'error');
  };
  A['account:signout'] = async () => {
    const yes = await UI.confirmDialog({ title: 'Sair da conta?', message: 'Seus dados continuam neste aparelho e na nuvem, mas param de sincronizar até você entrar de novo.', okLabel: 'Sair' });
    if (!yes) return;
    await C.Sync.signOut();
    UI.toast('Você saiu da conta', 'info');
  };
  A['account:delete'] = async () => {
    const yes = await UI.confirmDialog({ title: 'Excluir a sua conta?', message: 'Isso apaga o seu login e todos os seus dados da nuvem, e não dá para desfazer. Os dados que estão neste aparelho continuam aqui. Antes, se quiser, baixe uma cópia em "Baixar meus dados".', okLabel: 'Excluir minha conta', danger: true });
    if (!yes) return;
    try { await C.Sync.deleteAccount(); UI.toast('Conta excluída. Seus dados continuam neste aparelho.', 'success'); }
    catch (e) { UI.toast((e && e.message) || 'Não consegui excluir agora. Tente de novo.', 'error'); }
  };
  A['tx:new'] = (el) => openTransactionForm({ type: el.dataset.type });
  /* 6.5.10: "Anotar de novo hoje" — grava na hora a mesma anotação, com data de hoje, e dá para desfazer */
  let repLast = { id: '', at: 0 };
  A['tx:repeat'] = (el) => {
    const id = el.dataset.id, nowMs = Date.now();
    if (nowMs - repLast.at < 1200) return; // toque duplo não anota duas vezes (o botão é redesenhado depois do primeiro toque)
    repLast = { id, at: nowMs };
    const src = Store.get().transactions.find((t) => t.id === id);
    if (!src) { UI.toast('Essa anotação não existe mais.', 'info'); return; }
    try {
      Game.lastGain = 0;
      const tx = Store.addTransaction({ type: src.type, amount: src.amount, category: src.category, note: src.note, date: U.today(), biz: !!src.biz });
      const base = Game.lastGain ? `Anotado! +${Game.lastGain} XP` : 'Anotado!';
      UI.toast(base, 'success', { action: { label: 'Desfazer', run: () => { const old = Store.deleteTransaction(tx.id); if (old) UI.toast('Anotação desfeita', 'info'); } } });
    } catch (e) { UI.toast(e.message || 'Não deu para anotar.', 'error'); }
  };
  /* 6.4.29: anotação de meta (depósito, retirada ou reembolso) agora pode ser apagada. Apagar um depósito tira o valor do guardado da meta; apagar uma retirada devolve o valor. */
  function openMetaTxSheet(tx) {
    const g = tx.goalId ? Store.getGoal(tx.goalId) : null;
    const isOut = tx.type === 'out';
    const kind = isOut ? 'Guardado na meta' : (/^Meta excluída/.test(tx.note || '') ? 'Devolvido ao apagar a meta' : 'Retirado da meta');
    UI.openSheet({
      title: g ? esc(g.title) : 'Meta',
      html: `<p><b>${esc(tx.note || kind)}</b></p>
        <p class="hint">${kind} · ${U.formatMoney(tx.amount)} · ${U.formatDate(tx.date)}</p>
        ${g ? `<p class="hint">Guardado agora: <b>${U.formatMoney(g.saved)}</b> de ${U.formatMoney(g.target)}.</p>` : '<p class="hint">Essa meta não existe mais no app.</p>'}
        <p class="hint">Apagar tira só esta anotação do histórico. ${g ? (isOut ? 'O valor sai do guardado da meta.' : 'O valor volta para o guardado da meta.') : ''}</p>
        <div class="actions"><button type="button" class="btn danger-ghost grow" data-del>Excluir esta anotação</button></div>`,
      onMount(body, sheet) {
        body.querySelector('[data-del]').addEventListener('click', async () => {
          const yes = await UI.confirmDialog({ title: 'Excluir esta anotação?', message: `${tx.note || kind} · ${U.formatMoney(tx.amount)}.${g ? (isOut ? ' O valor sai do guardado da meta.' : ' O valor volta para o guardado da meta.') : ''}`, okLabel: 'Excluir', danger: true });
          if (!yes) return;
          if (isOut) Store.undoDeposit(tx.id); else Store.undoWithdraw(tx.id);
          UI.toast('Anotação apagada.', 'info');
          sheet.close(); C.App.render();
        });
      },
    });
  }
  A['tx:edit'] = (el) => {
    const tx = Store.getTransaction(el.dataset.id);
    if (!tx) return;
    if (tx.category === 'meta') return openMetaTxSheet(tx);
    if (tx.billId && Store.getBill(tx.billId)) { UI.toast('Esse valor veio de uma conta baixada. Para desfazer, abra a conta em Contas.', 'info'); return; }
    openTransactionForm({ tx });
  };
  A['bill:new'] = (el) => openBillForm({ kind: el.dataset.kind, recur: el.dataset.recur === '1', focusBoleto: el.dataset.boleto === '1' });
  A['goal:new'] = () => openGoalForm();
  A['goal:deposit'] = (el) => openDepositForm(el.dataset.id, Number(el.dataset.amount) || 0);
  A['goal:due'] = (el) => openDueForm(el.dataset.id);
  A['cap:edit'] = () => {
    const cur = Store.get().profile.saveCap || 0;
    UI.openSheet({
      title: 'Quanto dá para guardar por mês?',
      html: `<form class="form" autocomplete="off" novalidate>
        ${UI.help('Use um valor que sobra de verdade depois das suas contas. O Tim usa esse número quando ainda não tem anotações suficientes para calcular sozinho.', { tone: 'tip' })}
        <label class="field"><span>Por mês</span><div class="money-input"><b>R$</b><input name="cap" inputmode="decimal" placeholder="0,00" value="${cur ? U.centsToInput(cur) : ''}" aria-label="Quanto dá para guardar por mês"></div></label>
        <div class="actions">${cur ? '<button type="button" class="btn danger-ghost" data-clear>Limpar</button>' : ''}<button type="submit" class="btn primary grow">Salvar</button></div>
      </form>`,
      onMount(body, sheet) {
        const form = body.querySelector('form');
        UI.bindMoney(form.elements.cap);
        const clr = body.querySelector('[data-clear]');
        if (clr) clr.addEventListener('click', () => { Store.setProfile({ saveCap: 0 }); UI.toast('Valor removido', 'info'); sheet.close(); C.App.render(); });
        form.addEventListener('submit', (e) => { e.preventDefault(); Store.setProfile({ saveCap: U.parseMoney(form.elements.cap.value) }); UI.toast('Salvo', 'success'); sheet.close(); C.App.render(); });
      },
    });
  };
  A['goal:withdraw'] = (el) => openWithdrawForm(el.dataset.id, { amount: Number(el.dataset.amount) || 0, note: el.dataset.note || '' });
  A['goal:due-apply'] = (el) => {
    const g = Store.getGoal(el.dataset.id);
    if (!g || !U.isValidISO(el.dataset.due)) return;
    Store.setGoalDue(g.id, el.dataset.due);
    UI.toast(`Prazo ajustado para ${C.Planner.label(el.dataset.due)}`, 'success');
  };

  /* ======================================================================
     Calculadora (6.4.35) — a calculadora que a Maria mandou, numa folha.
     Desenho escuro dela, som "tic" próprio (calc-som, desligado por padrão).
     O "=" dispara "calculadora:resultado" com { valor } (número, em reais).
     Dois usos: (a) ao lado do campo de valor do formulário de anotar — o
     resultado preenche o campo; (b) no menu do "+" — uso livre, com o botão
     "Usar este valor" que abre o formulário com o resultado.
     ====================================================================== */
  const Calc = (() => {
    const SYM = { '*': '×', '/': '÷', '-': '−', '+': '+' };
    const isOp = (t) => t in SYM;
    let tokens = [], done = false, prevExpr = '', err = '';
    let mode = 'free', target = null, sheet = null, box = null, lastCents = 0;
    let $expr = null, $res = null, pad = null, sndBtn = null, keys = [], opKeys = [], byK = {};
    const calmo = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    let lastMain = '', som = false, ctx, rep, rep2, keyBound = false;
    try { som = localStorage.getItem('calc-som') === '1'; } catch (e) {}

    function evaluate(t) {
      const nums = [], ops = [];
      t.forEach((s, i) => {
        if (i % 2) ops.push(s);
        else { const pct = s.endsWith('%'); nums.push({ v: parseFloat(pct ? s.slice(0, -1) : s), pct }); }
      });
      const N = [nums[0]], O = [];
      ops.forEach((op, i) => {
        const b = nums[i + 1];
        if (op === '*' || op === '/') {
          const a = N.pop(), av = a.pct ? a.v / 100 : a.v, bv = b.pct ? b.v / 100 : b.v;
          if (op === '/' && bv === 0) throw new Error('Divisão por zero');
          N.push({ v: op === '*' ? av * bv : av / bv, pct: false });
        } else { O.push(op); N.push(b); }
      });
      let acc = N[0].pct ? N[0].v / 100 : N[0].v;
      O.forEach((op, i) => {
        const b = N[i + 1], bv = b.pct ? acc * b.v / 100 : b.v; /* 100 + 10% = 110 */
        acc = op === '+' ? acc + bv : acc - bv;
      });
      return +acc.toPrecision(12);
    }
    const num2str = (x) => (Math.abs(x) >= 1e15 || (x !== 0 && Math.abs(x) < 1e-9)) ? x.toExponential(6) : String(x);
    const fmtTok = (s) => {
      const pct = s.endsWith('%'); if (pct) s = s.slice(0, -1);
      if (/e/i.test(s)) return s.replace('.', ',') + (pct ? '%' : '');
      const parts = s.split('.');
      return parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (parts[1] !== undefined ? ',' + parts[1] : '') + (pct ? '%' : '');
    };
    const exprText = (t) => t.map((s) => isOp(s) ? SYM[s] : fmtTok(s)).join(' ');
    const stripTail = (t) => isOp(t[t.length - 1]) ? t.slice(0, -1) : t;

    function warn(t) { const w = box && box.querySelector('.calc-warn'); if (w) { w.textContent = t || ''; w.hidden = !t; } }
    function act(k) {
      warn('');
      if (err) { tokens = []; err = ''; done = false; if (k === 'ac' || k === 'del' || k === '=') return render(); }
      const last = tokens[tokens.length - 1];
      if (/^\d$/.test(k)) {
        if (done) { tokens = []; done = false; }
        const l = tokens[tokens.length - 1];
        if (l !== undefined && !isOp(l)) {
          if (l.endsWith('%') || l.replace(/\D/g, '').length >= 15) return;
          tokens[tokens.length - 1] = l === '0' ? k : l + k;
        } else tokens.push(k);
      } else if (k === ',') {
        if (done) { tokens = []; done = false; }
        const l = tokens[tokens.length - 1];
        if (l === undefined || isOp(l)) tokens.push('0.');
        else if (!l.includes('.') && !l.endsWith('%')) tokens[tokens.length - 1] = l + '.';
      } else if (isOp(k)) {
        if (done) done = false;
        if (!tokens.length) tokens = ['0', k];
        else if (isOp(last)) tokens[tokens.length - 1] = k;
        else tokens.push(k);
      } else if (k === '%') {
        if (done) done = false;
        if (last !== undefined && !isOp(last) && !last.endsWith('%')) tokens[tokens.length - 1] = last + '%';
      } else if (k === 'del') {
        if (done) { tokens = []; done = false; }
        else if (last !== undefined) {
          if (isOp(last) || last.length <= 1 || last === '0.') tokens.pop();
          else tokens[tokens.length - 1] = last.slice(0, -1);
        }
      } else if (k === 'ac') { tokens = []; done = false; prevExpr = ''; }
      else if (k === '=') {
        const t = stripTail(tokens);
        if (done || !t.length || (t.length === 1 && !t[0].endsWith('%'))) return render();
        try {
          const r = evaluate(t);
          prevExpr = exprText(t); tokens = [num2str(r)]; done = true;
          document.dispatchEvent(new CustomEvent('calculadora:resultado', { detail: { valor: r } }));
          if (parent !== window) parent.postMessage({ tipo: 'calculadora:resultado', valor: r }, '*');
        } catch (e) { err = e.message; prevExpr = exprText(t); tokens = []; }
      }
      render();
    }

    function render() {
      if (!$expr || !$res) return;
      let main = '0', top = '';
      if (err) { main = 'Erro'; top = err; }
      else if (done) { main = fmtTok(tokens[0]); top = prevExpr + ' ='; }
      else if (tokens.length) {
        top = exprText(tokens);
        const t = stripTail(tokens);
        if (t.length > 1) { try { main = fmtTok(num2str(evaluate(t))); } catch (e) { main = 'Erro'; } }
        else main = fmtTok(t[0]);
      }
      $expr.textContent = top; $expr.scrollLeft = $expr.scrollWidth;
      if ($res.textContent !== main) {
        $res.textContent = main;
        const base = global.innerWidth < 361 ? 48 : 56;
        $res.style.fontSize = base + 'px';
        const w = $res.clientWidth, sw = $res.scrollWidth; /* uma única medição, sem laço */
        if (sw > w) $res.style.fontSize = Math.max(20, Math.floor(base * w / sw) - 1) + 'px';
        if (!calmo && main !== lastMain) $res.animate([{ transform: 'translateY(3px)', opacity: .7 }, { transform: 'none', opacity: 1 }], { duration: 140, easing: 'ease-out' });
        lastMain = main;
      }
      const l = tokens[tokens.length - 1];
      opKeys.forEach((b) => b.classList.toggle('on', !done && !err && l === b.dataset.k));
    }

    /* Som "tic" das teclas (é o som da calculadora, não o "tim" da abertura). */
    function tic(f) {
      if (!som) return;
      ctx = ctx || new (global.AudioContext || global.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * .45, t + .035);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.13, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + .06);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + .07);
    }
    const pitch = (b) => b.classList.contains('eq') ? 1250 : b.classList.contains('op') ? 820 : b.classList.contains('fn') ? 640 : 1000;
    function feel(b, toque) {
      b.classList.add('down');
      if (toque && global.navigator && global.navigator.vibrate) global.navigator.vibrate(b.classList.contains('eq') ? 16 : 7);
      tic(pitch(b));
    }
    const release = (b) => b.classList.remove('down');
    const stopRep = () => { clearTimeout(rep); clearInterval(rep2); };

    function calcHTML(m) {
      return `<div class="calcbox">
    <button class="calc-snd" type="button" aria-pressed="false" aria-label="Som das teclas">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>
    </button>
    <div class="calc-screen" role="status" aria-live="polite">
      <div class="calc-expr"></div>
      <div class="calc-res">0</div>
    </div>
    <p class="calc-warn" role="alert" hidden></p>
    <div class="calc-pad">
      <button class="calc-key fn" data-k="ac" aria-label="Limpar tudo"><b>AC</b></button>
      <button class="calc-key fn" data-k="del" aria-label="Apagar"><b>DEL</b></button>
      <button class="calc-key fn" data-k="%" aria-label="Porcentagem"><b>%</b></button>
      <button class="calc-key op" data-k="/" aria-label="Dividir"><b>÷</b></button>
      <button class="calc-key" data-k="7"><b>7</b></button><button class="calc-key" data-k="8"><b>8</b></button><button class="calc-key" data-k="9"><b>9</b></button>
      <button class="calc-key op" data-k="*" aria-label="Multiplicar"><b>×</b></button>
      <button class="calc-key" data-k="4"><b>4</b></button><button class="calc-key" data-k="5"><b>5</b></button><button class="calc-key" data-k="6"><b>6</b></button>
      <button class="calc-key op" data-k="-" aria-label="Subtrair"><b>−</b></button>
      <button class="calc-key" data-k="1"><b>1</b></button><button class="calc-key" data-k="2"><b>2</b></button><button class="calc-key" data-k="3"><b>3</b></button>
      <button class="calc-key op" data-k="+" aria-label="Somar"><b>+</b></button>
      <button class="calc-key" data-k="0"><b>0</b></button>
      <button class="calc-key" data-k="," aria-label="Vírgula"><b>,</b></button>
      <button class="calc-key eq" data-k="=" aria-label="Igual"><b>=</b></button>
    </div>
    ${m === 'free' ? `<div class="calc-use" data-calc-use hidden><span data-calc-result></span><button type="button" class="btn primary" data-calc-use-btn>Usar este valor</button></div>` : ''}
  </div>`;
    }

    function wire(b) {
      box = b;
      $expr = b.querySelector('.calc-expr'); $res = b.querySelector('.calc-res'); pad = b.querySelector('.calc-pad');
      sndBtn = b.querySelector('.calc-snd');
      keys = Array.from(pad.querySelectorAll('.calc-key')); opKeys = keys.filter((el) => el.classList.contains('op'));
      byK = Object.fromEntries(keys.map((el) => [el.dataset.k, el]));
      sndBtn.setAttribute('aria-pressed', String(som));
      sndBtn.addEventListener('click', () => {
        som = !som; sndBtn.setAttribute('aria-pressed', String(som));
        try { localStorage.setItem('calc-som', som ? '1' : '0'); } catch (e) {}
        tic(900);
      });
      pad.addEventListener('pointerdown', (e) => {
        const btn = e.target.closest('.calc-key');
        if (!btn || e.button > 0) return;
        e.preventDefault(); btn.setPointerCapture(e.pointerId);
        feel(btn, e.pointerType !== 'mouse'); act(btn.dataset.k);
        if (btn.dataset.k === 'del') rep = setTimeout(() => { rep2 = setInterval(() => act('del'), 70); }, 420); /* segurar o DEL apaga em sequência */
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => pad.addEventListener(ev, (e) => {
        const btn = e.target.closest('.calc-key'); if (btn) release(btn); stopRep();
      }));
      pad.addEventListener('click', (e) => { /* Espaço/Enter numa tecla focada */
        const btn = e.target.closest('.calc-key');
        if (btn && e.detail === 0) { feel(btn, false); act(btn.dataset.k); setTimeout(() => release(btn), 110); }
      });
      const useBtn = b.querySelector('[data-calc-use-btn]');
      if (useBtn) useBtn.addEventListener('click', () => {
        if (!lastCents) return;
        const cents = lastCents;
        const s = sheet; sheet = null;
        if (s) s.close();
        setTimeout(() => { try { openTransactionForm({ type: 'out', prefill: { type: 'out', amount: cents } }); } catch (e) { console.error(e); } }, 60);
      });
      render();
    }

    function open(m, o) {
      o = o || {};
      mode = m; target = o.target || null; lastCents = 0;
      tokens = []; done = false; prevExpr = ''; err = '';
      if (document.activeElement && document.activeElement.blur) { try { document.activeElement.blur(); } catch (e) { /* ok */ } }
      sheet = UI.openSheet({
        title: 'Calculadora',
        html: calcHTML(m),
        onMount(body) { wire(body); },
        onClose() { sheet = null; box = null; },
      });
      return sheet;
    }

    /* O resultado chega pelo evento que o arquivo da calculadora já dispara. */
    document.addEventListener('calculadora:resultado', (e) => {
      const v = e && e.detail && typeof e.detail.valor === 'number' ? e.detail.valor : null;
      if (v === null || !sheet || sheet.closed) return;
      lastCents = Math.round(v * 100);
      const usable = lastCents >= 1 && lastCents <= U.MAX_CENTS; /* 6.5.0: resultado negativo ou zero não vira "0,00" em silêncio */
      if (mode === 'value' && target) {
        if (!usable) { const m = lastCents < 0 ? 'O resultado deu negativo. Anote só valores maiores que zero.' : 'O resultado deu zero. Confira a conta.'; warn(m); UI.toast(m, 'error'); return; }
        target.value = U.centsToInput(lastCents);
        target.dispatchEvent(new Event('input', { bubbles: true }));
        const s = sheet; sheet = null;
        setTimeout(() => s.close(), 450); /* dá tempo de ver o resultado antes de fechar */
      } else if (mode === 'free' && box) {
        const use = box.querySelector('[data-calc-use]');
        const txt = box.querySelector('[data-calc-result]');
        const btn = box.querySelector('[data-calc-use-btn]');
        if (use && txt) { txt.textContent = 'Resultado: ' + U.formatMoney(lastCents); use.hidden = false; if (btn) btn.hidden = !usable; }
      }
    });

    /* Teclado do computador — só vale com a calculadora aberta. */
    const MAP = { '.': ',', x: '*', X: '*', Enter: '=', Backspace: 'del', Escape: 'ac', Delete: 'ac', c: 'ac', C: 'ac' };
    if (!keyBound) {
      keyBound = true;
      document.addEventListener('keydown', (e) => {
        if (!sheet || sheet.closed) return;
        if (e.ctrlKey || e.metaKey || e.altKey || (e.repeat && e.key !== 'Backspace')) return;
        const k = MAP[e.key] || e.key, b = byK[k];
        if (!b) return;
        e.preventDefault(); feel(b, false); act(k); setTimeout(() => release(b), 110);
      });
    }

    return { open: () => open('free', {}), openValue: (input) => open('value', { target: input }) };
  })();
  C.Calc = Calc;
  C.Actions['calc:open'] = () => Calc.open();

  C.Forms = { openTransactionForm, openBillForm, openGoalForm, openDepositForm, openNameForm, openPixForm, openAccountForm, openBudgetForm, safely };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 10-views-a.js ===== */
/* ==========================================================================
   Telas: Início (#/home), Anotações (#/lancamentos), Contas (#/contas)
   Cada tela exporta { render() } que devolve uma string de HTML.
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});
  const U = C.Utils;
  const Store = C.Store;
  const Game = C.Game;
  const UI = C.UI;
  const esc = U.escapeHTML;
  const I = C.Icons.svg;
  const $money = UI.money;

  /* ======================================================================
     INÍCIO
     ====================================================================== */






  C.Actions['pref:hide'] = () => Store.setProfile({ hideValues: !Store.get().profile.hideValues });

  C.Actions['demo:load'] = async () => {
    const s = Store.get();
    const cloud = C.Sync && C.Sync.isLoggedIn();
    if (s.transactions.length || s.bills.length || s.goals.length || cloud) {
      const yes = await UI.confirmDialog({
        title: 'Carregar exemplo?',
        message: 'Isso substitui o que você já anotou por dados de exemplo. Dá para desfazer logo depois.' + (cloud ? ' Como você está conectado, os dados da sua conta na nuvem também seriam trocados.' : ''),
        okLabel: 'Carregar', danger: true,
      });
      if (!yes) return;
    }
    if (C.prepareReplace) await C.prepareReplace();
    Store.loadDemo();
    Game.evaluate({ silent: true });
    UI.toast('Dados de exemplo carregados', 'success', { action: { label: 'Desfazer', run: () => { Store.restoreSafety(); UI.toast('Voltou como estava', 'info'); } } });
  };


  /* ======================================================================
     ANOTAÇÕES
     ====================================================================== */
  const tl = { month: null, filter: 'all', q: '' };

  function filtered() {
    const mk = tl.month || U.monthKey(U.today());
    const r = U.monthRange(mk);
    const q = U.stripAccents(tl.q).toLowerCase().trim();
    return Store.txInRange(r.from, r.to).filter((t) => {
      if (tl.filter === 'in' && (t.type !== 'in' || t.category === 'meta')) return false;
      if (tl.filter === 'out' && (t.type !== 'out' || t.category === 'meta')) return false;
      if (tl.filter === 'meta' && t.category !== 'meta') return false;
      if (q) {
        const hay = U.stripAccents(t.note + ' ' + Store.categoryInfo(t.type, t.category).label).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }
  function listHTML() {
    const list = filtered();
    if (!list.length) {
      return `<section class="card">${UI.emptyState('notebook', tl.q || tl.filter !== 'all' ? 'Nada encontrado' : 'Nenhuma anotação neste mês', tl.q || tl.filter !== 'all' ? (tl.filter !== 'all' ? 'Nada encontrado com o filtro ligado. Toque em “Tudo” para limpar o filtro ou tente outra palavra.' : 'Tente outra palavra.') : 'Toque no botão + para anotar o que entrou ou saiu.')}</section>`;
    }
    const groups = [];
    list.forEach((t) => { const g = groups[groups.length - 1]; if (g && g.date === t.date) g.items.push(t); else groups.push({ date: t.date, items: [t] }); });
    return groups.map((g) => {
      const tt = Store.totals(g.items);
      return `<section class="card" style="padding:.4rem 1rem"><div class="day-head"><span>${U.dayHeading(g.date)}</span><span class="num">${$money(tt.in - tt.out)}${tt.saved !== 0 ? ` <span class="saved-tag">${tt.saved > 0 ? 'guardou ' : 'retirou '}${$money(Math.abs(tt.saved))}</span>` : ''}</span></div><div class="list">${g.items.map(UI.txRow).join('')}</div></section>`;
    }).join('');
  }

  C.Actions['tx:month'] = (el) => {
    const now = U.monthKey(U.today());
    const next = U.shiftMonth(tl.month || now, Number(el.dataset.n));
    if (next > now) return;
    tl.month = next; C.App.render();
  };
  C.Actions['tx:filter'] = (el) => { tl.filter = el.dataset.filter; C.App.render(); };
  document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'txSearch') {
      tl.q = e.target.value;
      const box = document.getElementById('txList');
      if (box) { box.innerHTML = listHTML(); C.Icons.hydrate(box); }
    }
  });

  /* ======================================================================
     CONTAS
     ====================================================================== */
  const bl = { filter: 'all', tab: 'contas' };



  /* ---------- Ações ---------- */
  C.Actions['bill:filter'] = (el) => { bl.filter = el.dataset.filter; C.App.render(); };

  C.Actions['bill:settle'] = (el) => {
    const b = Store.getBill(el.dataset.id);
    if (!b || b.status !== 'open') return;
    Game.lastGain = 0;
    const res = Store.settleBill(b.id);
    if (!res) return;
    const xp = Game.lastGain ? ` +${Game.lastGain} XP` : '';
    const nextTxt = res.next ? ` Próxima: ${U.formatDate(res.next.dueDate)}.` : '';
    UI.toast(`${b.kind === 'receive' ? 'Recebido!' : 'Conta paga!'}${xp}${nextTxt}`, 'success', { key: 'bill', action: { label: 'Desfazer', run: () => { Store.reopenBill(b.id); UI.toast('Voltou para as contas abertas', 'info'); } } });
  };

  C.Actions['bill:open'] = (el) => {
    const b = Store.getBill(el.dataset.id);
    if (!b) return;
    if (b.status === 'open') { C.Forms.openBillForm({ bill: b }); return; }
    UI.openSheet({
      title: esc(b.title),
      html: `
        <p>${b.kind === 'receive' ? 'Recebida' : 'Paga'} em <b>${U.formatDate(b.paidAt)}</b> · ${$money(b.amount)}${b.inst ? ` · parcela ${b.inst.n} de ${b.inst.of}` : ''}</p>
        ${UI.help('<b>Desfazer</b> devolve a conta para as abertas e remove a anotação criada ao dar baixa. <b>Excluir</b> apaga só a conta; a anotação do dinheiro continua.')}
        ${b.kind === 'receive' ? `<div class="actions"><button type="button" class="btn wa grow" data-receipt>${I('message')} Enviar recibo</button></div>` : ''}
        <div class="actions">
          <button type="button" class="btn danger-ghost" data-del>Excluir</button>
          <button type="button" class="btn ${b.kind === 'receive' ? 'ghost' : 'primary'} grow" data-undo>Desfazer</button>
        </div>`,
      onMount(body, sheet) {
        const rc = body.querySelector('[data-receipt]');
        if (rc) rc.addEventListener('click', () => { sendReceipt(b); sheet.close(); });
        body.querySelector('[data-undo]').addEventListener('click', () => { Store.reopenBill(b.id); UI.toast('Voltou para as contas abertas', 'info'); sheet.close(); });
        body.querySelector('[data-del]').addEventListener('click', () => {
          const old = Store.deleteBill(b.id);
          sheet.close();
          if (old) UI.toast('Conta excluída', 'info', { action: { label: 'Desfazer', run: () => Store.restore('bill', old) } });
        });
      },
    });
  };

  /** Recibo de uma conta a receber já recebida (WhatsApp). */
function receiptMessage(b) {
const me = Store.get().profile.name ? U.firstName(Store.get().profile.name) : '';
const hi = b.person ? `Olá, ${U.firstName(b.person)}!` : 'Olá!';
const when = b.paidAt ? ` em ${U.formatDate(b.paidAt)}` : '';
const msg = `${hi} Confirmando que recebi ${U.formatMoney(b.amount)} referente a "${b.title}"${when}. Está tudo certo por aqui, obrigado pelo pagamento!${me ? `\n\n— ${me}` : ''}`;
const pk = Store.get().profile.pix;
    return (pk ? `${msg}\nMinha chave Pix: ${pk.key}` : msg).replace(/\u00a0/g, ' ');
}
function sendReceipt(b) {
const phone = b.phone ? U.normalizePhoneBR(b.phone) : '';
if (b.phone && !phone) UI.toast('O número desse cliente parece errado; escolha o contato no WhatsApp.', 'info');
openWhatsApp(phone || '', receiptMessage(b));
}

function chargeMessage(b) {
    const n = U.diffDays(U.today(), b.dueDate);
    const hi = b.person ? `Olá, ${U.firstName(b.person)}! Tudo bem?` : 'Olá! Tudo bem?';
    const base = `Passando para lembrar do pagamento de "${b.title}", no valor de ${U.formatMoney(b.amount)}`;
    if (n < 0) return `${hi} ${base}, que venceu no dia ${U.formatDate(b.dueDate)}. Consegue me confirmar quando puder pagar? Obrigado!`;
    if (n === 0) return `${hi} Hoje vence o pagamento de "${b.title}", no valor de ${U.formatMoney(b.amount)}. Se já pagou, pode desconsiderar. Obrigado!`;
    if (n <= 3) return `${hi} Passando para avisar que o pagamento de "${b.title}", no valor de ${U.formatMoney(b.amount)}, vence ${n === 1 ? 'amanhã' : 'daqui a ' + n + ' dias'} (${U.formatDate(b.dueDate)}). Qualquer dúvida é só me chamar. Obrigado!`;
    return `${hi} ${base}, com vencimento em ${U.formatDate(b.dueDate)}. Qualquer dúvida é só me chamar. Obrigado!`;
  }
  /** Mensagem da cobrança + (se a pessoa cadastrou a chave) o Pix copia e cola. Se o Pix falhar, a cobrança vai sem ele. */
  function chargeText(b) {
    let msg = chargeMessage(b);
    let pix = null;
    try { pix = C.Pix.forBill(b, { qr: false }); } catch (e) { pix = null; }
    if (pix) msg += `\n\nPara pagar por Pix, copie o código abaixo e cole no app do seu banco (Pix copia e cola):\n${pix.code}`;
    return msg.replace(/ /g, ' ');
  }

  function openWhatsApp(phone, text) {
    const url = `https://wa.me/${phone || ''}?text=${encodeURIComponent(text)}`;
    // Atenção: com 'noopener' o navegador SEMPRE devolve null; por isso abrimos sem ele e soltamos o vínculo depois.
    let w = null;
    try { w = global.open(url, '_blank'); } catch (e) { w = null; }
    if (w) { try { w.opener = null; } catch (e) { /* ignore */ } return true; }
    // pop-up bloqueado: avisa e oferece o link, sem tirar a pessoa do app
    UI.toast('O navegador bloqueou a nova janela.', 'error', { action: { label: 'Abrir WhatsApp', run: () => { global.location.href = url; } } });
    return false;
  }

  /** Sheet com QR + copia e cola (usado pela conta e pelo Pix rápido). */
  function showPixSheet(pix, o) {
    UI.openSheet({
      title: o.title || 'Cobrar por Pix',
      html: `
        <div class="pix-box">
          <div class="qr-wrap">${pix.svg}</div>
          <p class="pix-amount">${U.formatMoney(o.amount)}</p>
          <p class="hint">${esc(o.subtitle || '')}</p>
          <p class="verified">${I('shield')} Código conferido pelo app</p>
        </div>
        <div class="pix-steps">
          <div><b class="n">1</b><span>O cliente abre o app do banco e escolhe <b>Pix</b>.</span></div>
          <div><b class="n">2</b><span><b>Ler QR Code</b> (aponta a câmera) ou <b>Pix copia e cola</b> (cola o código abaixo).</span></div>
          <div><b class="n">3</b><span>Ele confere o <b>nome</b> <b>${esc(pix.data.name)}</b> e confirma.</span></div>
        </div>
        ${UI.help('Quando o dinheiro <b>cair na sua conta</b>, volte e toque em <b>Recebi</b>. O app não consegue saber sozinho se o cliente pagou.', { tone: 'warn', force: true })}
        <label class="field"><span>Pix copia e cola</span><textarea class="pix-code" readonly rows="4" aria-label="Código Pix copia e cola">${esc(pix.code)}</textarea></label>
        <div class="actions">
          <button type="button" class="btn primary grow" data-copy>${I('copy')} Copiar código</button>
          <button type="button" class="btn wa grow" data-wa>${I('message')} WhatsApp</button>
        </div>`,
      onMount(body, sheet) {
        const ta = body.querySelector('textarea');
        ta.addEventListener('focus', () => ta.select());
        body.querySelector('[data-copy]').addEventListener('click', async () => {
          const ok = await C.Pix.copyText(pix.code);
          if (!ok) { ta.focus(); ta.select(); }
          UI.toast(ok ? 'Código copiado' : 'Não consegui copiar. O código está selecionado: segure e toque em Copiar.', ok ? 'success' : 'error');
        });
        body.querySelector('[data-wa]').addEventListener('click', () => { if (o.onWhatsApp) o.onWhatsApp(sheet); });
      },
    });
  }

  function needPixSheet() {
    UI.openSheet({
      title: 'Cobrar por Pix',
      html: `${UI.help('Para gerar o QR Code e o Pix copia e cola, cadastre primeiro a sua chave Pix, o nome e a cidade. É rápido e só precisa fazer uma vez.', { title: 'Falta a sua chave', force: true })}
        <div class="actions"><button type="button" class="btn primary grow" data-setup>${I('qr')} Cadastrar minha chave</button></div>`,
      onMount(body, sheet) { body.querySelector('[data-setup]').addEventListener('click', () => { sheet.close(); setTimeout(() => C.Forms.openPixForm(), 30); }); },
    });
  }

  C.Actions['pix:show'] = (el) => {
    const b = Store.getBill(el.dataset.id);
    if (!b) return;
    if (!C.Pix.getConfig()) { needPixSheet(); return; }
    let pix;
    try { pix = C.Pix.forBill(b); } catch (e) { UI.toast(e.message || 'Não consegui criar o Pix', 'error'); return; }
    if (!pix) { UI.toast('Esse Pix só funciona em contas a receber.', 'info'); return; }
    showPixSheet(pix, {
      amount: b.amount, subtitle: b.title + (b.person ? ' · ' + b.person : ''),
      onWhatsApp(sheet) { sheet.close(); C.Actions['bill:charge']({ dataset: { id: b.id } }); },
    });
  };

  C.Actions['pix:quick'] = () => {
    if (!C.Pix.getConfig()) { needPixSheet(); return; }
    UI.openSheet({
      title: 'Mostrar Pix',
      html: `
        <form class="form" autocomplete="off" novalidate>
          ${UI.help('Gera um QR Code e um copia e cola com o valor que você digitar, sem precisar cadastrar uma conta. Bom para vendas na hora.', { title: 'Cobrar na hora' })}
          <label class="field"><span>Quanto vai cobrar?</span><div class="money-input"><b>R$</b><input name="amount" inputmode="decimal" placeholder="0,00" aria-label="Valor"></div></label>
          <div class="actions"><button type="submit" class="btn primary grow">${I('qr')} Mostrar Pix</button></div>
        </form>`,
      onMount(body, sheet) {
        const form = body.querySelector('form');
        UI.bindMoney(form.elements.amount);
        form.addEventListener('submit', (e) => {
          e.preventDefault();
          const amount = U.parseMoney(form.elements.amount.value);
          if (amount <= 0) { UI.toast('Digite o valor a cobrar', 'error'); form.elements.amount.focus(); return; }
          let pix;
          try { pix = C.Pix.quick({ amountCents: amount }); } catch (err) { UI.toast(err.message || 'Não consegui criar o Pix', 'error'); return; }
          sheet.close();
          setTimeout(() => showPixSheet(pix, {
            amount, subtitle: 'Cobrança avulsa',
            onWhatsApp() { openWhatsApp('', `Segue o Pix de ${U.formatMoney(amount)}. Copie o código abaixo e cole no app do seu banco (Pix copia e cola):\n${pix.code}`); },
          }), 40);
        });
      },
    });
  };

  C.Actions['bill:charge'] = (el) => {
    const b = Store.getBill(el.dataset.id);
    if (!b) return;
    if (!b.phone) { UI.toast('Adicione o WhatsApp do cliente para cobrar', 'info'); C.Forms.openBillForm({ bill: b }); return; }
    const phone = U.normalizePhoneBR(b.phone);
    if (!phone) { UI.toast('Esse número de WhatsApp parece errado. Confira com o DDD.', 'error'); C.Forms.openBillForm({ bill: b }); return; }
    if (!openWhatsApp(phone, chargeText(b))) return;
    Game.lastGain = 0;
    Store.markChargeSent(b.id);
    UI.toast(Game.lastGain ? `Cobrança pronta! +${Game.lastGain} XP` : 'Cobrança pronta!', 'success');
  };

  C.Views.contas = { chargeMessage, chargeText, receiptMessage, sendReceipt };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 11-views-b.js ===== */
/* ==========================================================================
   Telas: Resumo (#/resumo), Metas (#/metas), Perfil (#/perfil)
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});
  const U = C.Utils;
  const Store = C.Store;
  const Game = C.Game;
  const UI = C.UI;
  const esc = U.escapeHTML;
  const I = C.Icons.svg;
  /* 6.5.0: a versão mora só no index.html (meta cad-version); o app lê de lá. */
  const VERSION = ((document.querySelector('meta[name="cad-version"]') || {}).content || '0').trim(); window.__CAD_VERSION = VERSION;

  /* ======================================================================
     RESUMO
     ====================================================================== */
  const sm = { month: null };

  C.Actions['sum:month'] = (el) => {
    const now = U.monthKey(U.today());
    const next = U.shiftMonth(sm.month || now, Number(el.dataset.n));
    if (next > now) return;
    sm.month = next; C.App.render();
  };

  /* ======================================================================
     METAS
     ====================================================================== */
  C.Actions['goal:delete'] = async (el) => {
    const g = Store.getGoal(el.dataset.id);
    if (!g) return;
    const has = g.saved > 0;
    const yes = await UI.confirmDialog({
      title: 'Excluir meta?',
      message: has ? `A meta "${g.title}" tem ${U.formatMoney(g.saved)} guardados. Eles voltam para o seu saldo livre.` : `A meta "${g.title}" será apagada.`,
      okLabel: has ? 'Devolver e excluir' : 'Excluir', cancelLabel: 'Cancelar', danger: true,
    });
    if (!yes) return;
    const old = Store.deleteGoal(g.id, { refund: true });
    if (old) UI.toast('Meta excluída', 'info', { action: { label: 'Desfazer', run: () => { Store.restore('goal', old); UI.toast('Meta de volta', 'success'); } } });
  };

  /* ======================================================================
     PERFIL
     ====================================================================== */
  const row = (icon, title, sub, right, attrs) => `
    <div class="settings-row">${I(icon)}<div class="grow"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>${right || ''}</div>`;
  const sw = (id, on) => `<input type="checkbox" class="switch" role="switch" data-change="pref:${id}" ${on ? 'checked' : ''} aria-label="${id}">`;
  const act = (a, label, cls, extra) => `<button type="button" class="btn small ${cls || 'ghost'}" data-action="${a}" ${extra || ''}>${label}</button>`;

  /* 6.5.12: "hoje, 14h" / "ontem, 9h30" / "03/12/2026, 18h" */
  function when(ms) {
    const d = new Date(ms), iso = U.toISO(d), diff = U.diffDays(iso, U.today());
    const h = d.getMinutes() ? `${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}` : `${d.getHours()}h`;
    return `${diff <= 0 ? 'hoje' : diff === 1 ? 'ontem' : U.formatDate(iso)}, ${h}`;
  }
  function cloudLine(sync) {
    const last = C.Sync.lastKnown();
    const lastTxt = last ? `Última cópia na nuvem: ${when(last)}` : '';
    const old = last ? U.diffDays(U.toISO(new Date(last)), U.today()) : 0;
    if (sync.busy) return 'Sincronizando…';
    if (sync.error) return esc(sync.error) + (lastTxt ? ` · ${lastTxt}` : '');
    if (!last) return 'Conectado · ainda sem cópia neste aparelho. Toque em Sincronizar.';
    return lastTxt + (old >= 3 ? ` · faz ${old} dias, toque em Sincronizar` : '');
  }
  function ago(ms) {
    if (!ms) return 'nunca';
    const d = U.diffDays(U.toISO(new Date(ms)), U.today());
    return d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`;
  }

  const TIER = { first_tx: 'gold', tx_10: 'blue', tx_50: 'violet', streak_3: 'coral', streak_7: 'coral', streak_30: 'violet', first_paid: 'green', first_received: 'green', first_charge: 'green', first_pix: 'blue', first_goal: 'gold', goal_done: 'gold', blue_month: 'coral' };

  /* 6.5.0: Perfil em seções que abrem e fecham. Marcas no HTML: <!--S id|ícone|título|frase|open--> ... <!--/S-->. A seção aberta fica lembrada enquanto o app está aberto. */
  const psecOpen = new Set(['conta']);
  function wrapSections(html) {
    return html.replace(/<!--S ([^|]+)\|([^|]+)\|([^|]+)\|([^|>]*?)(\|open)?-->([\s\S]*?)<!--\/S-->/g, (m, id, icon, title, sub, op, inner) =>
      `<details class="psec" data-psec="${id}" ${psecOpen.has(id) ? 'open' : ''}><summary><span class="psec-ic">${I(icon)}</span><span class="psec-t"><b>${title}</b><small>${sub}</small></span>${I('chevron-right', 'chev')}</summary><div class="psec-b">${inner}</div></details>`);
  }
  C.Fold = wrapSections; /* 6.5.2: seções que abrem e fecham também nas outras telas */
  document.addEventListener('toggle', (e) => { const d = e.target; if (d && d.dataset && d.dataset.psec) { if (d.open) psecOpen.add(d.dataset.psec); else psecOpen.delete(d.dataset.psec); } }, true);

  function profileRender() {
    const s = Store.get();
    const p = s.profile;
    const lvl = Game.levelFor(s.game.xp);
    const got = Game.ACHIEVEMENTS.filter((a) => s.game.achievements[a.id]).length;
    const pix = C.Pix.getConfig();
    const cfgOk = C.Sync && C.Sync.isConfigured();
    const sync = cfgOk ? C.Sync.status() : null;
    const counts = `${s.transactions.length} ${U.plural(s.transactions.length, 'anotação', 'anotações')} · ${s.bills.length} ${U.plural(s.bills.length, 'conta', 'contas')} · ${s.goals.length} ${U.plural(s.goals.length, 'meta', 'metas')}`;
    const canInstall = !!global.__cadInstall;

    return wrapSections(`
      <div class="ph">
        <div>
          <h1 class="page-title">Seu perfil</h1>
          <p class="page-sub">Ajustes, Pix e privacidade.</p>
        </div>
      </div>

      <!--S conta|user|Sua conta|Seu nome e a nuvem|open-->
      <section class="card profile-hero">
        <div class="ph-tim">${C.Art.tim({ mood: lvl.level >= 5 ? 'cool' : 'happy', pose: 'wave', cls: 't-float', track: true })}</div>
        <div class="ph-info">
          <b class="ph-name">${p.name ? esc(p.name) : 'Como posso te chamar?'}</b>
          <div class="ph-lvl">${C.Art.levelBadge(lvl.level, { cls: 'sm' })}<span>${esc(lvl.title)} · ${s.game.xp} XP</span></div>
          ${UI.progressBar(lvl.progress)}
          <small class="muted">${counts}</small>
        </div>
        ${act('name:edit', I('pencil') + (p.name ? ' Mudar meu nome' : ' Colocar meu nome'))}
      </section>

      <section class="card" aria-label="Conta e nuvem">
        ${!cfgOk ? `${UI.emptyState('cloud', 'Conta e nuvem: em breve', 'Por enquanto, seus dados ficam só neste aparelho.')}`
          : sync.loggedIn ? `
            ${row('mail', esc(sync.email), sync.busy ? 'Sincronizando…' : cloudLine(sync))}
            <div class="two-up">${act('account:sync', I('refresh') + ' Sincronizar', 'primary')}${act('account:signout', I('logout') + ' Sair')}</div>
            ${row('phone', 'Trocar de aparelho', 'Passo a passo para levar tudo para outro celular', act('device:switch', 'Ver'))}`
          : `<div class="settings-row">${I('cloud')}<div class="grow"><b>Guardar na nuvem</b><small>Use em outros aparelhos</small></div><button type="button" class="btn primary small" data-action="account:open">Criar conta</button></div>
            ${row('phone', 'Trocar de aparelho', 'Passo a passo para levar tudo para outro celular', act('device:switch', 'Ver'))}`}
      </section>

      <!--/S-->
      <!--S progresso|trophy|Seu progresso|Nível, sequência e conquistas-->
      ${C.Views.home && C.Views.home.journeyCard ? C.Views.home.journeyCard(s) : ''}
      <details class="card more-d medals-box" aria-label="Conquistas"><summary><span>${I('trophy')} Conquistas · ${got} de ${Game.ACHIEVEMENTS.length}</span><small>Toque para ver todas</small></summary>
        <p class="hint">XP são pontos que você ganha usando o app. XP não vale dinheiro, é só um incentivo.</p>
        <div class="medals">${Game.ACHIEVEMENTS.map((a) => { const on = !!s.game.achievements[a.id]; return `<div class="mdl ${on ? '' : 'locked'}">${C.Art.medal(a.icon, { on, tier: TIER[a.id] || 'gold' })}<b>${esc(a.title)}</b><small>${esc(a.desc)}</small></div>`; }).join('')}</div>
      </details>

      <!--/S-->
      <!--S negocio|qr|Meu negócio e Pix|Como você usa o app, chave Pix e logo-->
      <section class="card">
        <div class="settings-row">${I('briefcase')}<div class="grow"><b>Como você usa o Caderninho</b><small>Seus dados não mudam. Só muda o que aparece.</small></div></div>
        <div class="seg" role="group" aria-label="Como você usa o Caderninho">
          <button type="button" class="seg-btn ${p.sells === false ? 'active' : ''}" data-action="mode:set" data-v="pessoal" aria-pressed="${p.sells === false}">Uso pessoal</button>
          <button type="button" class="seg-btn ${p.sells === true ? 'active' : ''}" data-action="mode:set" data-v="negocio" aria-pressed="${p.sells === true}">Tenho um pequeno negócio</button>
        </div>
      </section>

      ${Store.sellsOn() ? `<button type="button" class="btn ghost" data-action="ideas:logo">Logo do meu negócio</button>` : ''}
      <section class="card">
        <div class="card-title"><h2>${I('qr')} Receber por Pix</h2></div>
        ${pix ? `
          ${row('key', 'Chave cadastrada', `${esc(C.Pix.KEY_TYPES.find((k) => k.id === pix.type).label)}: ${esc(C.Pix.maskKey(pix.type, pix.key))}<br>${esc(C.Pix.clean(pix.name, 25))} · ${esc(C.Pix.clean(pix.city, 15))}`)}
          <div class="card-actions two" style="display:grid;grid-template-columns:1fr 1fr;gap:.5rem">${act('pix:test', I('qr') + ' Testar meu Pix', 'primary')}${act('pix:settings', 'Editar')}</div>`
          : `${UI.emptyState('qr', 'Pix não configurado', 'Cadastre sua chave para cobrar com QR Code e copia e cola.', `<button type="button" class="btn primary" data-action="pix:settings">${I('plus')} Cadastrar minha chave</button>`)}`}
        ${UI.help('Sua chave fica <b>só no seu aparelho</b> (e na sua conta na nuvem, se você ligar uma). Use <b>Testar meu Pix</b> para ver um QR de R$ 1,00 e conferir se aparece o seu nome.', { tone: 'tip' })}
      </section>

      <!--/S-->
      <!--S prefs|settings|Preferências|Aparência, valores escondidos, lembretes-->
      <section class="card">
        <div class="settings-row">${I('moon')}<div class="grow"><b>Aparência</b><small>Claro, escuro ou igual ao celular</small></div></div>
        <div class="seg" role="group" aria-label="Aparência">
          ${[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']].map(([v, l]) => `<button type="button" class="seg-btn ${p.theme === v ? 'active' : ''}" data-action="pref:theme" data-v="${v}" aria-pressed="${p.theme === v}">${l}</button>`).join('')}
        </div>
        ${row('eye-off', 'Esconder valores', 'Borra os valores na tela (privacidade)', sw('hideValues', p.hideValues))}
        ${row('info', 'Mostrar explicações', 'As dicas e os cartõezinhos de ajuda em cada tela', sw('showHelp', !p.hideHelp))}
        ${row('home', 'Escolher o que aparece na Início', 'Liga e desliga os cartões da tela inicial', act('home:custom', 'Escolher'))}
        ${row('tag', 'Minhas categorias', 'Crie as suas, além das mais de 400 prontas', act('cats:mine', 'Abrir'))}
        ${row('bulb', 'Rever as dicas das telas', 'Mostra de novo a dica de primeira visita de cada tela', act('tip:reset', 'Rever', 'ghost'))}
        ${global.CaderninhoNative && global.CaderninhoNative.setNotifications ? row('bell', 'Lembretes de contas', 'Aviso às 9h das contas que vencem hoje, amanhã ou já venceram', sw('notif', !!global.CaderninhoNative.notificationsEnabled())) : ''}
        ${global.CaderninhoNative && global.CaderninhoNative.widgetSupported && global.CaderninhoNative.widgetSupported() ? row('phone', 'Widget na tela inicial', 'Saldo do mês e próxima conta sem abrir o app', act('widget:add', 'Adicionar', 'primary')) : ''}
        ${canInstall ? row('phone', 'Instalar o app', 'Atalho na tela inicial, abre sem barra do navegador', act('app:install', 'Instalar', 'primary')) : ''}
      </section>

      <!--/S-->
      <!--S seguranca|shield|Segurança e dados|Cópia de segurança, senha do app e privacidade-->
      <section class="card">
        ${row('shield', 'Você manda nos seus dados', 'Sem conta, tudo fica só neste aparelho. Com conta, uma cópia fica também na nuvem, só sua. Não vendemos dados nem mostramos anúncios.')}
        ${row('download', 'Cópia de segurança', p.lastBackupAt ? `Última cópia: ${U.formatDate(U.toISO(new Date(p.lastBackupAt)))} · avisa a cada 30 dias` : 'Você ainda não salvou nenhuma cópia', sw('backupRemind', p.backupRemind !== false))}
        <div class="card-actions" style="display:grid;gap:.5rem">
          ${act('legal:open', I('file') + ' Ler a Política de Privacidade e os Termos', 'primary')}
          ${act('export:open', I('download') + ' Baixar planilha (Excel)')}
          ${act('data:export', I('download') + ' Baixar meus dados (arquivo de cópia)')}
          ${act('data:import', I('upload') + ' Restaurar cópia')}
          ${act('privacy:erase', I('trash') + ' Excluir minha conta e meus dados', 'danger')}
        </div>
      </section>

      ${C.Lock.card()}

      <!--/S-->
      <!--S ajuda|bulb|Ajuda e sobre o app|O Tim explica as telas e a versão do app-->
      <section class="card">
        ${row('gift', 'Novidades', 'O que chegou de novo no app', act('novidades:open', 'Ver'))}
        ${row('bulb', 'O que cada tela faz', 'O Tim explica cada tela em 1 minuto', act('v2:help', 'Ver'))}
        ${row('notebook', 'Dicionário do app', 'O que quer dizer MEI, DAS, boleto, XP…', act('gl:all', 'Abrir'))}
        ${row('refresh', 'Rever a apresentação', 'O passeio com o Tim e as perguntas iniciais', act('onb:replay', 'Abrir'))}
      </section>

      <section class="card">
        <div class="ver-row"><span>Caderninho <b>v${VERSION}</b> · Feito pela NEKTRY</span><button type="button" class="btn small" data-action="app:checkupdate">Verificar atualização</button></div>
      </section>
      <!--/S-->`);
  }

  /* ---------- Ações do perfil ---------- */
  C.Actions['pref:theme'] = (el) => Store.setProfile({ theme: el.dataset.v });
  C.Actions['pref:hideValues'] = (el) => Store.setProfile({ hideValues: el.checked });
  C.Actions['pref:showHelp'] = (el) => Store.setProfile({ hideHelp: !el.checked });
  C.Actions['pref:sells'] = (el) => { Store.setProfile({ sells: !!el.checked }); C.App.render(); };

  C.Actions['app:install'] = async () => {
    const ev = global.__cadInstall;
    if (!ev) { UI.toast('Use o menu do navegador > "Adicionar à tela inicial".', 'info'); return; }
    try { ev.prompt(); await ev.userChoice; } catch (e) { /* ignore */ }
    global.__cadInstall = null; C.App.render();
  };

  C.Actions['pix:test'] = () => {
    const cfg = C.Pix.getConfig();
    if (!cfg) { UI.toast('Cadastre sua chave primeiro', 'info'); return; }
    let pix;
    try { pix = C.Pix.quick({ amountCents: 100, txid: 'TESTE' + U.randomAlnum(6) }); } catch (e) { UI.toast(e.message, 'error'); return; }
    const d = pix.data;
    const checks = [
      ['Código do Pix conferido', true], ['Chave igual à cadastrada', d.key === cfg.key], ['Valor R$ 1,00', d.amountCents === 100],
      ['País BR e moeda real', true], ['QR Code gerado', pix.svg.length > 200],
    ];
    UI.openSheet({
      title: 'Testar meu Pix',
      html: `
        <div class="pix-box"><div class="qr-wrap">${pix.svg}</div><p class="pix-amount">R$ 1,00</p><p class="hint">Teste · ${esc(d.name)} · ${esc(d.city)}</p></div>
        <div class="pix-steps">${checks.map(([t, ok]) => `<div><b class="n" style="background:${ok ? 'var(--green)' : 'var(--red)'}">${ok ? '✓' : '!'}</b><span>${t}</span></div>`).join('')}</div>
        ${UI.help('Abra o app de <b>outro</b> banco, leia o QR e veja se aparece o <b>seu nome</b> certinho. Se aparecer, está tudo certo: pode pagar R$ 1,00 para você mesmo se quiser testar de verdade.', { tone: 'tip', title: 'Como conferir de verdade' })}
        <label class="field"><span>Pix copia e cola</span><textarea class="pix-code" readonly rows="4">${esc(pix.code)}</textarea></label>
        <div class="actions"><button type="button" class="btn primary grow" data-copy>${I('copy')} Copiar código</button></div>`,
      onMount(body) {
        body.querySelector('[data-copy]').addEventListener('click', async () => { const ok = await C.Pix.copyText(pix.code); UI.toast(ok ? 'Código copiado' : 'Não consegui copiar', ok ? 'success' : 'error'); });
      },
    });
  };

  const stamp = () => U.today();
  C.Actions['data:export'] = () => {
    try {
      UI.download(`caderninho-copia-${stamp()}.json`, Store.exportJSON(), 'application/json;charset=utf-8');
      Store.setProfile({ lastBackupAt: Date.now(), backupSnooze: '' });
      UI.toast('Cópia salva' + (global.CaderninhoNative ? ' na pasta Downloads' : '') + '. Guarde o arquivo em um lugar seguro.', 'success');
    } catch (e) { UI.toast('Não consegui criar a cópia: ' + e.message, 'error'); }
  };
  C.Actions['data:csv'] = () => {
    const list = Store.get().transactions;
    if (!list.length) { UI.toast('Ainda não há anotações para baixar', 'info'); return; }
    UI.download(`caderninho-anotacoes-${stamp()}.csv`, Store.exportCSV(list), 'text/csv;charset=utf-8');
    UI.toast('Planilha salva' + (global.CaderninhoNative ? ' na pasta Downloads' : '') + '. Abre no Excel e no Google Planilhas.', 'success');
  };
  /* 6.5.13: Exportar para planilha, escolhendo o período e o lado (pessoal / negócio) */
  C.Actions['export:open'] = () => {
    const today = U.today(), mk = U.monthKey(today), y = today.slice(0, 4);
    const prev = U.monthKey(U.addDays(U.monthRange(mk).from, -1));
    const PER = { mes: { label: 'Este mês', r: U.monthRange(mk), file: mk }, passado: { label: 'Mês passado', r: U.monthRange(prev), file: prev }, ano: { label: 'Este ano', r: { from: y + '-01-01', to: y + '-12-31' }, file: y }, tudo: { label: 'Tudo', r: { from: '0000-01-01', to: '9999-12-31' }, file: 'tudo' } };
    const vis = C.Ideas.scopeVisible();
    UI.openSheet({ title: 'Baixar planilha', html: `<div class="why-sheet" data-nogl>
      <p class="hint">Um arquivo que abre no Excel e no Google Planilhas, com data, tipo, categoria, valor, nome e lado (pessoal ou negócio).</p>
      <label class="field"><span>Período</span><select id="exPer">${Object.keys(PER).map((k) => `<option value="${k}">${PER[k].label}</option>`).join('')}</select></label>
      ${vis ? `<label class="field"><span>Quais anotações</span><select id="exSide"><option value="all">Pessoal e negócio</option><option value="pessoal">Só pessoal</option><option value="negocio">Só negócio</option></select></label>` : ''}
      <p class="hint" id="exCount" role="status"></p>
      <button type="button" class="btn primary" id="exGo">${C.Icons.svg('download')} Baixar planilha</button></div>`,
    onMount(body) {
      const per = body.querySelector('#exPer'), side = body.querySelector('#exSide'), cnt = body.querySelector('#exCount'), go = body.querySelector('#exGo');
      const pick = () => {
        const r = PER[per.value].r, sd = side ? side.value : 'all';
        return Store.txInRange(r.from, r.to).filter((t) => sd === 'all' || (sd === 'negocio') === !!t.biz);
      };
      const upd = () => { const n = pick().length; cnt.textContent = n ? `${n} ${U.plural(n, 'anotação', 'anotações')} no arquivo.` : 'Não há anotações nesse período.'; go.disabled = !n; };
      per.addEventListener('change', upd); if (side) side.addEventListener('change', upd); upd();
      go.addEventListener('click', () => {
        const list = pick(); if (!list.length) return;
        const sd = side ? side.value : 'all';
        try { UI.download(`caderninho-${PER[per.value].file}${sd === 'all' ? '' : '-' + sd}.csv`, Store.exportCSV(list), 'text/csv;charset=utf-8'); } catch (e) { UI.toast('Não consegui salvar a planilha: ' + e.message, 'error'); return; }
        UI.toast('Planilha salva' + (global.CaderninhoNative ? ' na pasta Downloads' : '') + '. Abre no Excel e no Google Planilhas.', 'success');
      });
    } });
  };
  C.Actions['data:csv-month'] = (el) => {
    const mk = el.dataset.month || U.monthKey(U.today());
    const r = U.monthRange(mk);
    const list = Store.txInRange(r.from, r.to);
    if (!list.length) { UI.toast('Esse mês não tem anotações', 'info'); return; }
    UI.download(`caderninho-${mk}.csv`, Store.exportCSV(list), 'text/csv;charset=utf-8');
    UI.toast('Planilha do mês salva' + (global.CaderninhoNative ? ' em Downloads' : ''), 'success');
  };
  C.Actions['data:import'] = () => { const f = document.getElementById('importFile'); if (f) { f.value = ''; f.click(); } };
  C.Actions['data:importfile'] = async (el) => {
    const file = el.files && el.files[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { UI.toast('Esse arquivo é grande demais para ser uma cópia do Caderninho', 'error'); return; }
    let res;
    try { res = Store.importJSON(await file.text()); } catch (e) { UI.toast(e.message || 'Não consegui ler esse arquivo', 'error'); return; }
    const n = res.state;
    const msg = `A cópia tem ${n.transactions.length} ${U.plural(n.transactions.length, 'anotação', 'anotações')}, ${n.bills.length} ${U.plural(n.bills.length, 'conta', 'contas')} e ${n.goals.length} ${U.plural(n.goals.length, 'meta', 'metas')}.${res.dropped ? ` (${res.dropped} ${U.plural(res.dropped, 'item', 'itens')} com defeito ${res.dropped === 1 ? 'foi ignorado' : 'foram ignorados'}.)` : ''} Isso substitui o que está no app agora. Dá para desfazer logo depois.`;
    const yes = await UI.confirmDialog({ title: 'Restaurar cópia?', message: msg, okLabel: 'Restaurar', danger: true });
    if (!yes) return;
    if (C.prepareReplace) await C.prepareReplace();
    Store.replaceAll(n);
    Game.evaluate({ silent: true });
    UI.toast('Cópia restaurada', 'success', { action: { label: 'Desfazer', run: () => { Store.restoreSafety(); UI.toast('Voltou como estava', 'info'); } } });
  };
  C.Actions['data:undo'] = async () => {
    const yes = await UI.confirmDialog({ title: 'Voltar ao que estava antes?', message: 'Os dados atuais serão trocados pela cópia guardada automaticamente antes da última troca.', okLabel: 'Voltar', danger: true });
    if (!yes) return;
    try { Store.restoreSafety(); UI.toast('Dados restaurados', 'success'); } catch (e) { UI.toast(e.message, 'error'); }
  };
  C.Actions['data:clear'] = async () => {
    const s = Store.get();
    const cloud = C.Sync && C.Sync.isLoggedIn();
    const yes = await UI.confirmDialog({
      title: 'Apagar tudo?',
      message: `Vão embora ${s.transactions.length} ${U.plural(s.transactions.length, 'anotação', 'anotações')}, ${s.bills.length} ${U.plural(s.bills.length, 'conta', 'contas')} e ${s.goals.length} ${U.plural(s.goals.length, 'meta', 'metas')}.${cloud ? ' Como você está conectado, os dados da nuvem também serão apagados.' : ''} Salve uma cópia de segurança antes, se quiser. Dá para desfazer logo depois.`,
      okLabel: 'Apagar tudo', danger: true,
    });
    if (!yes) return;
    if (C.prepareReplace) await C.prepareReplace();
    Store.clearData();
    UI.toast('Tudo apagado', 'info', { action: { label: 'Desfazer', run: () => { Store.restoreSafety(); UI.toast('Dados de volta', 'success'); } } });
  };

  /* 6.5.12: Trocar de aparelho, em passos */
  C.Actions['device:switch'] = () => {
    const sync = C.Sync && C.Sync.status ? C.Sync.status() : {};
    const where = (global.location.origin + global.location.pathname).replace(/index\.html$/, '');
    const step = (n, title, body) => `<li><b>${title}</b>${body ? `<div class="sw-b">${body}</div>` : ''}</li>`;
    const btnx = (a, label, cls) => `<button type="button" class="btn small ${cls || 'ghost'}" data-action="${a}">${label}</button>`;
    let html;
    if (sync.loggedIn) {
      const last = C.Sync.lastKnown();
      html = `<p class="hint">Com a sua conta, tudo vai junto: anotações, contas, metas e ajustes.</p>
        <h3 class="why-h">No aparelho de agora</h3>
        <ol class="sw-steps">${step(1, 'Salve tudo na nuvem', `${last ? 'Última cópia: ' + when(last) + '. ' : ''}${btnx('account:sync', 'Sincronizar agora', 'primary')}`)}</ol>
        <h3 class="why-h">No aparelho novo</h3>
        <ol class="sw-steps" start="2">
          ${step(2, 'Abra o Caderninho', `Pelo navegador, neste endereço: <b class="sw-url">${esc(where)}</b>`)}
          ${step(3, 'Toque em “Entrar”', `Use o e-mail <b>${esc(sync.email || '')}</b> e a mesma senha.`)}
          ${step(4, 'Espere um instante', 'Seus dados aparecem sozinhos. Confira a Início e as Contas.')}
        </ol>
        <p class="hint">Dica: só depois de conferir, você pode apagar os dados do aparelho antigo.</p>`;
    } else {
      html = `<p class="hint">Você ainda não tem conta. Escolha um jeito:</p>
        <h3 class="why-h">Jeito 1 · Criar conta (mais fácil)</h3>
        <ol class="sw-steps">
          ${step(1, 'Crie sua conta aqui', btnx('account:open', 'Criar conta', 'primary'))}
          ${step(2, 'No aparelho novo, abra o Caderninho e entre com o mesmo e-mail', `Endereço: <b class="sw-url">${esc(where)}</b>`)}
        </ol>
        <h3 class="why-h">Jeito 2 · Levar um arquivo (sem conta)</h3>
        <ol class="sw-steps">
          ${step(1, 'Baixe a cópia', btnx('data:export', 'Baixar minha cópia', ''))}
          ${step(2, 'Mande o arquivo para você', 'Por WhatsApp, e-mail ou Google Drive.')}
          ${step(3, 'No aparelho novo, abra o Caderninho', 'Vá em Perfil › Segurança e dados › “Restaurar cópia” e escolha o arquivo.')}
        </ol>`;
    }
    UI.openSheet({ title: 'Trocar de aparelho', html: `<div class="why-sheet" data-nogl>${html}</div>` });
  };

  /* 6.5.12: Excluir minha conta e meus dados (tudo no mesmo lugar, com confirmação digitada) */
  C.Actions['privacy:erase'] = () => {
    const s = Store.get(), cloud = !!(C.Sync && C.Sync.isLoggedIn && C.Sync.isLoggedIn());
    const cnt = (n, a, b) => `${n} ${U.plural(n, a, b)}`;
    UI.openSheet({
      title: 'Excluir minha conta e meus dados',
      html: `<div class="why-sheet erase-sheet" data-nogl>
        <p><b>O que vai embora, para sempre:</b></p>
        <ul class="erase-list">
          ${cloud ? '<li>Seu login e a cópia que está na nuvem</li>' : ''}
          <li>Neste aparelho: ${cnt(s.transactions.length, 'anotação', 'anotações')}, ${cnt(s.bills.length, 'conta', 'contas')}, ${cnt(s.goals.length, 'meta', 'metas')}, seu nome, Pix, senha do app e ajustes</li>
        </ul>
        <p class="hint">Não dá para desfazer. Antes, se quiser, baixe uma cópia para guardar.</p>
        <button type="button" class="btn ghost small" data-action="data:export">${I('download')} Baixar uma cópia antes</button>
        ${cloud ? `<label class="erase-opt"><input type="checkbox" id="erDev" checked> Apagar também os dados deste aparelho</label>` : ''}
        <label class="field"><span>Para confirmar, escreva <b>EXCLUIR</b></span><input id="erWord" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Escreva EXCLUIR para confirmar"></label>
        <button type="button" class="btn danger" id="erGo" disabled>Excluir para sempre</button>
        <p class="hint" id="erMsg" role="status" hidden></p>
      </div>`,
      onMount(body, sheet) {
        const word = body.querySelector('#erWord'), go = body.querySelector('#erGo'), msg = body.querySelector('#erMsg');
        word.addEventListener('input', () => { go.disabled = U.stripAccents(word.value).trim().toUpperCase() !== 'EXCLUIR'; });
        go.addEventListener('click', async () => {
          go.disabled = true; msg.hidden = true;
          const dev = !cloud || body.querySelector('#erDev').checked;
          if (cloud) {
            try { await C.Sync.deleteAccount(); }
            catch (e) { msg.hidden = false; msg.textContent = ((e && e.message) || 'Não consegui excluir agora.') + ' Nada foi apagado. Tente de novo mais tarde.'; go.disabled = false; return; }
          }
          if (dev) {
            Store.eraseAll(); sheet.close();
            UI.toast('Tudo apagado. Até logo!', 'info');
            setTimeout(() => { global.location.hash = ''; global.location.reload(); }, 900);
          } else { sheet.close(); UI.toast('Conta excluída. Seus dados continuam neste aparelho.', 'success'); }
        });
      },
    });
  };

  C.Views.perfil = { render: profileRender, VERSION };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 12-app.js ===== */
/* ==========================================================================
   App — roteador (hash), renderização, banners, tema, abertura e inicialização
   Nova tela: Caderninho.Views.minha = { render() { return '<html>'; } } e <a href="#/minha">.
   Nova ação: Caderninho.Actions['grupo:acao'] = (el, ev) => {...}  +  <button data-action="grupo:acao">
   ========================================================================== */
(function (global) {
  'use strict';

  const C = global.Caderninho;
  const U = C.Utils;
  const Store = C.Store;
  const Game = C.Game;
  const I = C.Icons.svg;
  const esc = U.escapeHTML;

  const TITLES = { home: 'Início', lancamentos: 'Ganhos e gastos', contas: 'Contas', resumo: 'Resumo', metas: 'Metas', perfil: 'Perfil', lista: 'Lista de compras' };
  let lastRoute = null;
  let queued = false;
  let lastDay = U.today();
  const dismissed = new Set();

  function currentRoute() {
    const name = (global.location.hash || '').replace(/^#\/?/, '').split('?')[0];
    return Object.prototype.hasOwnProperty.call(C.Views, name) ? name : 'home';
  }

  /* ---------- Tema e preferências visuais ---------- */
  function applyPrefs() {
    const p = Store.get().profile;
    const root = document.documentElement;
    if (p.theme === 'light' || p.theme === 'dark') root.setAttribute('data-theme', p.theme); else root.removeAttribute('data-theme');
    document.body.classList.toggle('hide-values', !!p.hideValues);
    document.body.classList.toggle('no-help', !!p.hideHelp);
    const dark = p.theme === 'dark' || (p.theme !== 'light' && global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches);
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', dark ? '#121a16' : '#1f7a4d');
  }

  /* ---------- 6.5.0: dica de primeira visita — uma frase por tela, com "Entendi" (some para sempre depois). Respeita "Mostrar explicações" no Perfil. ---------- */
  const SCREEN_TIPS = {
    home: 'Aqui você vê quanto sobrou no mês e o que fazer agora. Para anotar, toque em <b>Saiu dinheiro</b> ou <b>Entrou dinheiro</b>.',
    lancamentos: 'Aqui ficam todos os seus ganhos e gastos, dia a dia. Toque numa anotação para mudar ou apagar.',
    contas: 'Aqui ficam as contas que você vai <b>pagar</b> e as que vão te <b>pagar</b>. Quando acontecer, toque no botão verde da conta.',
    resumo: 'Aqui você vê para onde foi o seu dinheiro no mês. Use as setinhas para ver outros meses.',
    metas: 'Meta é um cofrinho com nome e valor. Crie uma e vá guardando um pouco de cada vez.',
    perfil: 'Aqui você muda seu nome, o visual do app e salva uma cópia dos dados. Toque numa seção para abrir.',
  };
  /* 6.5.2: barra fixa Pessoal | Negócio | Os dois (só nas telas de dinheiro e só para quem usa negócio) */
  const CTX_ROUTES = ['home', 'lancamentos', 'contas', 'resumo', 'metas'];
  function paintCtxBar(route) {
    const bar = document.getElementById('ctxbar');
    const on = CTX_ROUTES.includes(route) && C.Ideas && C.Ideas.scopeVisible();
    if (bar) { bar.hidden = !on; bar.innerHTML = on ? C.Ideas.scopeChips() : ''; }
    document.body.dataset.ctx = on ? C.Ideas.scopeNow() : '';
  }
  function screenTip(route) {
    const p = Store.get().profile;
    if (!p.welcomed || p.hideHelp || !SCREEN_TIPS[route] || Store.kvGet('cad:seen:' + route, '') === '1') return '';
    return `<aside class="screen-tip" role="note" aria-label="Dica desta tela"><span class="st-ic">${I('bulb')}</span><p>${SCREEN_TIPS[route]}</p><button type="button" class="btn small ghost" data-action="tip:seen" data-route="${route}">Entendi</button></aside>`;
  }
  C.Actions['tip:reset'] = () => { Object.keys(Store.get().kv || {}).filter((k) => k.startsWith('cad:seen:')).forEach((k) => Store.kvDel(k)); C.UI.toast('Pronto! As dicas vão aparecer de novo em cada tela.'); };
  C.Actions['tip:seen'] = (el) => { Store.kvSet('cad:seen:' + (el.dataset.route || ''), '1'); };

  /* ---------- Faixas de aviso (ficam no topo de todas as telas) ---------- */
  function banners() {
    const s = Store.get();
    const st = Store.status;
    const out = [];
    if (!st.ok && !dismissed.has('storage')) {
      out.push(`<div class="banner bad" role="alert">${I('alert')}<span><b>Seus dados não estão sendo guardados.</b> ${esc(st.error || '')} Salve uma cópia de segurança agora.</span><button type="button" class="btn small" data-action="data:export">Salvar</button></div>`);
    }
    if (st.recovered && !dismissed.has('recovered')) {
      const msg = st.recovered === 'none' ? 'Os dados salvos estavam danificados e não foi possível recuperar. Se você tem uma conta, entre nela para recuperar seus dados.' : `Os dados estavam danificados e foram recuperados de ${esc(st.recovered)}.`;
      out.push(`<div class="banner warn" role="status">${I('shield')}<span>${msg}</span><button type="button" class="btn small" data-action="banner:dismiss" data-b="recovered">Ok</button></div>`);
    }
    if (st.dropped > 0 && !dismissed.has('dropped')) {
      out.push(`<div class="banner warn" role="status">${I('alert')}<span>${st.dropped} ${U.plural(st.dropped, 'item', 'itens')} com defeito ${st.dropped === 1 ? 'foi ignorado' : 'foram ignorados'} ao abrir. O arquivo original foi guardado por segurança.</span><button type="button" class="btn small" data-action="banner:dismiss" data-b="dropped">Ok</button></div>`);
    }
    const n = s.transactions.length;
    const cloud = C.Sync && C.Sync.isConfigured() ? C.Sync.status() : null;
    /* Lembrete de cópia de segurança: só para quem já tem dados e não tem conta na nuvem, a cada 30 dias;
       "Depois" adia por 7 dias (fica guardado). Quando está na hora, ele aparece no lugar do convite para criar conta. */
    const bk = s.profile;
    const bAge = bk.lastBackupAt ? Math.floor((Date.now() - bk.lastBackupAt) / 86400000) : null;
    const bHas = n >= 1; // só depois da primeira anotação
    const backupDue = st.ok && bk.backupRemind !== false && bHas && !(cloud && cloud.loggedIn) && (bAge === null || bAge >= 30) && !(bk.backupSnooze && bk.backupSnooze >= U.today()) && currentRoute() === 'home';
    const accOff = Store.kvGet('cad:acc-off', '') >= U.today(); /* 6.5.7: fechou o convite? Só volta daqui a 7 dias */
    if (cloud && !cloud.loggedIn && st.ok && n >= 5 && !dismissed.has('account') && !accOff && !backupDue && currentRoute() === 'home') {
      out.push(`<div class="banner ok" role="status">${I('cloud')}<span><b>Crie sua conta</b> e seus dados ficam guardados na nuvem, mesmo se você trocar de celular.</span><button type="button" class="btn small primary" data-action="account:open">Criar</button><button type="button" class="icon-btn" data-action="banner:dismiss" data-b="account" aria-label="Fechar">${I('x')}</button></div>`);
    }
    if (backupDue) {
      out.push(`<div class="banner ok" role="status">${I('download')}<span><b>${bAge === null ? 'Seus dados ficam só neste celular.' : `Faz ${bAge} dias sem cópia de segurança.`}</b> ${bAge === null ? 'Faça uma cópia para não perder nada.' : 'Faça uma nova para não perder o que anotou depois. Seus dados ficam só neste celular.'}</span><button type="button" class="btn small primary" data-action="data:export">Fazer cópia</button><button type="button" class="icon-btn" style="width:2.2rem;height:2.2rem" data-action="backup:later" aria-label="Lembrar daqui a 7 dias">${I('x')}</button></div>`);
    }
    return out.slice(0, 1).join(''); /* 6.5.2: um aviso por vez, o mais importante primeiro */
  }
  C.Actions['banner:dismiss'] = (el) => { dismissed.add(el.dataset.b); if (el.dataset.b === 'account') { try { Store.kvSet('cad:acc-off', U.addDays(U.today(), 7)); } catch (e) { /* ignore */ } } C.App.render(); };
  C.Actions['backup:later'] = () => { Store.setProfile({ backupSnooze: U.addDays(U.today(), 7) }); UI.toast('Eu lembro de novo daqui a 7 dias', 'info'); };
  C.Actions['pref:backupRemind'] = (el) => Store.setProfile({ backupRemind: !!el.checked });

  /* ---------- Cabeçalho ---------- */
  function paintChrome(route) {
    const s = Store.get();
    document.querySelectorAll('.tabbar a[data-route]').forEach((a) => {
      const on = a.dataset.route === (route === 'lista' ? 'contas' : route);
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const st = Game.streak(s);
    const chip = document.getElementById('streakChip');
    if (chip) { chip.innerHTML = `${I(st.count > 0 ? 'flame' : 'sprout')} <b>${st.count}</b><small class="chip-lbl">${st.count === 1 ? 'dia' : 'dias'}</small>`; chip.classList.toggle('off', st.count === 0); chip.setAttribute('aria-label', (st.count === 1 ? '1 dia seguido' : `${st.count} dias seguidos`) + '. Toque para entender'); chip.title = st.count === 1 ? '1 dia seguido' : `${st.count} dias seguidos`; }
    const av = document.getElementById('avatar');
    if (av) { if (s.profile.name && s.profile.name.trim()) av.textContent = s.profile.name.trim().charAt(0).toUpperCase(); else av.innerHTML = I('user'); }
    paintNet();
    document.title = `${TITLES[route] || 'Caderninho'} · Caderninho`;
  }
  /** Toque na sequência do topo: explica em palavras simples o que é e o que acontece se quebrar. */
  C.Actions['streak:info'] = () => {
    const st = Game.streak(Store.get());
    const n = st.count;
    const status = st.loggedToday ? 'Hoje já está garantido. Volte amanhã e anote de novo.' : st.atRisk ? 'Anote algo hoje para não perder a sua sequência.' : 'Anote algo hoje para começar a sua sequência.';
    C.UI.openSheet({
      title: 'Dias seguidos',
      html: `<div style="display:grid;gap:.8rem">
        <p style="display:flex;align-items:center;gap:.55rem;font-size:1.25rem;font-weight:800">${I(n > 0 ? 'flame' : 'sprout')} ${n} ${n === 1 ? 'dia seguido' : 'dias seguidos'}</p>
        <p style="font-weight:700">${status}</p>
        ${C.UI.help('É quantos dias seguidos você anotou alguma coisa: um ganho, um gasto, uma conta paga ou dinheiro guardado numa meta. <b>Anote 1 vez por dia</b> para manter.', { force: true, keep: true, title: 'O que é isso?' })}
        ${C.UI.help('Se ficar um dia inteiro sem anotar, a contagem volta a zero e você começa de novo. <b>Você não perde dinheiro nem anotações.</b> É só um incentivo para criar o hábito.', { force: true, keep: true, tone: 'tip', title: 'E se eu esquecer um dia?' })}
        <button type="button" class="btn primary block" data-ok>Entendi</button>
      </div>`,
      onMount(body, sheet) { const b = body.querySelector('[data-ok]'); if (b) b.addEventListener('click', () => sheet.close()); },
    });
  };
  function paintNet() {
    const el = document.getElementById('netChip');
    if (!el) return;
    const online = global.navigator.onLine !== false;
    const sync = C.Sync && C.Sync.isConfigured() ? C.Sync.status() : null;
    let html = '', cls = '';
    if (!online) { html = I('wifi-off') + '<span>Sem internet</span>'; cls = 'off'; }
    else if (sync && sync.loggedIn && sync.busy) { html = I('refresh') + '<span>Sincronizando</span>'; cls = 'busy'; }
    else if (sync && sync.loggedIn && sync.error) { html = I('alert') + '<span>Erro ao sincronizar</span>'; cls = 'err'; }
    el.hidden = !html;
    el.className = 'chip-net ' + cls;
    el.innerHTML = html;
  }

  /** Redesenha a tela atual. Várias chamadas seguidas viram um único redesenho (microtask, não rAF: o rAF congela em segundo plano). */
  /* v5.7: só troca na tela o que mudou. Cada bloco guarda o HTML de origem (__src);
     blocos iguais ficam como estão (sem piscar, sem reiniciar animação). Qualquer dúvida = desenho completo. */
  function setMain(main, full, samePage) {
    let kids = null, srcs = null;
    try {
      const tpl = document.createElement('template');
      tpl.innerHTML = full;
      const ok = Array.from(tpl.content.childNodes).every((n) => n.nodeType === 1 || n.nodeType === 8 || (n.nodeType === 3 && !n.nodeValue.trim()));
      if (ok) { kids = Array.from(tpl.content.children); srcs = kids.map((n) => n.outerHTML); }
    } catch (e) { kids = null; }
    const old = Array.from(main.children);
    if (!kids || !samePage || !old.length || old.some((o) => typeof o.__src !== 'string')) {
      main.innerHTML = full;
      if (kids && main.children.length === srcs.length) Array.from(main.children).forEach((c, i) => { c.__src = srcs[i]; });
      return;
    }
    let a = 0;
    while (a < old.length && a < kids.length && old[a].__src === srcs[a]) a++;
    let b = 0;
    while (b < old.length - a && b < kids.length - a && old[old.length - 1 - b].__src === srcs[kids.length - 1 - b]) b++;
    const ref = b ? old[old.length - b] : null;
    old.slice(a, old.length - b).forEach((o) => o.remove());
    kids.slice(a, kids.length - b).forEach((n, i) => { n.__src = srcs[a + i]; main.insertBefore(n, ref); });
  }

  function render() {
    if (queued) return;
    queued = true;
    Promise.resolve().then(() => {
      queued = false;
      const route = currentRoute();
      const main = document.getElementById('view');
      const active = document.activeElement;
      const keepScroll = route === lastRoute ? global.scrollY : 0;
      let html;
      try { html = C.Views[route].render(); } catch (e) {
        console.error(e);
        html = `<section class="card">${C.UI.emptyState('alert', 'Não consegui abrir esta tela', 'Seus dados estão seguros. Toque para tentar de novo.', '<button type="button" class="btn primary" onclick="location.reload()">Recarregar</button>')}</section>`;
      }
      applyPrefs();
      const prevRoute = lastRoute;
      if (C.Shell) { try { C.Shell.before(main, route, prevRoute); } catch (e) { console.error(e); } }
      const bn = banners(); /* aviso de erro/recuperação aparece sozinho; convites (conta, cópia) convivem com a dica */
      setMain(main, bn + (bn ? '' : screenTip(route)) + html, route === lastRoute && main.dataset.route === route);
      paintCtxBar(route);
      main.dataset.route = route;
      paintChrome(route);
      C.Icons.hydrate(main);
      if (route !== lastRoute) { global.scrollTo(0, 0); lastRoute = route; } else if (keepScroll) global.scrollTo(0, keepScroll);
      if (C.Shell) { try { C.Shell.after(main, route, !!prevRoute && route !== prevRoute, !prevRoute); } catch (e) { console.error(e); } }
      if (active && active.id === 'txSearch') { const n = document.getElementById('txSearch'); if (n) { n.focus(); try { n.setSelectionRange(n.value.length, n.value.length); } catch (e) { /* ignore */ } } }
      const fab = document.getElementById('fab');
      if (fab) { fab.hidden = route === 'perfil' || route === 'lista'; fab.classList.toggle('fab-sm', route === 'home'); } /* 6.5.8: na Início o + volta, só que pequenininho */
    });
  }

  function bindEvents() {
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el || el.disabled) return;
      const fn = C.Actions[el.dataset.action];
      if (fn) {
        e.preventDefault();
        try { const r = fn(el, e); if (r && r.catch) r.catch(onError); } catch (err) { onError(err); }
      }
    });
    document.addEventListener('change', (e) => {
      const el = e.target.closest('[data-change]');
      if (!el) return;
      const fn = C.Actions[el.dataset.change];
      if (fn) { try { const r = fn(el, e); if (r && r.catch) r.catch(onError); } catch (err) { onError(err); } }
    });
    global.addEventListener('hashchange', () => { C.UI.closeAll(); render(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkDay(); render(); } });
    global.addEventListener('online', () => { paintNet(); });
    global.addEventListener('offline', () => { paintNet(); });
    global.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); global.__cadInstall = e; render(); });
    global.addEventListener('appinstalled', () => { global.__cadInstall = null; render(); });
    Store.subscribe(render);
    Store.on('storage:error', () => { C.UI.toast('Não consegui guardar os dados neste aparelho!', 'error'); render(); });
    if (C.Sync) { let wasIn = C.Sync.isLoggedIn(); C.Sync.onChange(() => { paintNet(); const now = C.Sync.isLoggedIn(), chg = now !== wasIn; wasIn = now; if (document.querySelector('.ob-panel')) return; /* não mexe na tela durante a apresentação */ if (currentRoute() === 'perfil' || chg) render(); }); }
    setInterval(checkDay, 60000);
    global.addEventListener('error', (e) => { console.error(e.error || e.message); });
    global.addEventListener('unhandledrejection', (e) => { console.error(e.reason); });
  }
  let lastErr = 0;
  function onError(err) {
    console.error(err);
    if (Date.now() - lastErr < 1500) return;
    lastErr = Date.now();
    C.UI.toast((err && err.message) || 'Algo deu errado. Tente de novo.', 'error');
  }
  /** Se o app ficou aberto de um dia para o outro, atualiza (sequência, "hoje", vencimentos). */
  function checkDay() { const d = U.today(); if (d !== lastDay) { lastDay = d; render(); } }

  /** Abertura nova (6.4.35): C branco sobre degradê verde, revelação diagonal, brilho, some em ~1,65s. Toque para pular. Resolve quando termina. */
  function runSplash() {
    const el = document.getElementById('splash');
    if (!el) return Promise.resolve();
    return new Promise((resolve) => {
      let over = false;
      function finish() {
        if (over) return;
        over = true;
        el.remove();
        resolve();
      }
      el.addEventListener('pointerdown', finish);
      el.addEventListener('animationend', (e) => { if (e.target === el && e.animationName === 'spFade') finish(); });
      setTimeout(finish, 2600); /* segurança: se a animação não disparar, o app não trava */
      el.classList.remove('play'); void el.offsetWidth; el.classList.add('play');
    });
  }

  /* ---------- Manifesto (instalar na tela inicial) sem arquivo separado ---------- */
  function installManifest() {
    try {
      const icon = (document.querySelector('link[rel="icon"]') || {}).href;
      if (!icon || !global.Blob || !global.URL) return;
      const m = {
        name: 'Caderninho', short_name: 'Caderninho', description: 'Organização financeira simples',
        start_url: global.location.href.split('#')[0], display: 'standalone', background_color: '#1f7a4d', theme_color: '#1f7a4d', lang: 'pt-BR',
        icons: [{ src: icon, sizes: '192x192', type: 'image/jpeg', purpose: 'any' }],
      };
      const link = document.createElement('link');
      link.rel = 'manifest';
      link.href = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/manifest+json' }));
      document.head.appendChild(link);
    } catch (e) { /* opcional */ }
  }

  function init() {
    const splash = runSplash();
    Store.load();
    Game.init();
    Game.evaluate({ silent: true });
    applyPrefs();
    bindEvents();
    installManifest();
    render();
    if (C.Sync) C.Sync.init();
    // a boas-vindas só abre depois da animação (senão o teclado aparece por baixo dela)
    if (!Store.get().profile.welcomed) splash.then(() => { if (!Store.get().profile.welcomed) { if (C.Onboarding) C.Onboarding.start(); else C.Forms.openNameForm({ welcome: true }); } });
  }

  C.App = { init, render, currentRoute };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 13-art.js ===== */
/* ==========================================================================
   Arte do Caderninho — mascote Tim (v2), ilustrações, medalhas e gráficos em SVG.
   Tudo desenhado em código: sem imagens, funciona offline e muda com o tema.
   API:  Caderninho.Art.tim({mood,pose,hat,cls,track})   → <svg> do mascote
         Caderninho.Art.scene('notebook'|'bills'|'piggy'|'chart'|'pix'|'trophy'|'shield'|'cloud'|'search')
         Caderninho.Art.medal(icone, {on, tier})   · Caderninho.Art.levelBadge(nivel)
         Caderninho.Art.ring(pct, {...})  · spark(valores)  · donut(fatias)
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});
  const doc = global.document;
  const reduced = () => !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const I = (n, c) => (C.Icons ? C.Icons.svg(n, c) : '');

  /* ---------- Definições compartilhadas (gradientes) ---------- */
  const DEFS = `<svg class="art-defs" width="0" height="0" aria-hidden="true" focusable="false" style="position:absolute;width:0;height:0;overflow:hidden"><defs>
    <radialGradient id="tmBody" cx=".3" cy=".22" r="1"><stop offset="0" stop-color="#fff6b8"/><stop offset=".28" stop-color="#ffd84f"/><stop offset=".68" stop-color="#f6ac16"/><stop offset="1" stop-color="#d98a07"/></radialGradient>
    <linearGradient id="tmEdge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d8920a"/><stop offset="1" stop-color="#8a5300"/></linearGradient>
    <linearGradient id="tmLeaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6fe0a3"/><stop offset="1" stop-color="#1f9a5f"/></linearGradient>
    <linearGradient id="tmLeaf2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3fc486"/><stop offset="1" stop-color="#17744a"/></linearGradient>
    <linearGradient id="tmShoe" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3fb27a"/><stop offset="1" stop-color="#145233"/></linearGradient>
    <radialGradient id="aCoin" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#fff2a8"/><stop offset=".5" stop-color="#f7bd2b"/><stop offset="1" stop-color="#d28a05"/></radialGradient>
    <linearGradient id="aGreen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3fc486"/><stop offset="1" stop-color="#145233"/></linearGradient>
    <linearGradient id="aGold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe58a"/><stop offset="1" stop-color="#e2980a"/></linearGradient>
    <linearGradient id="aPaper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#efe9d6"/></linearGradient>
    <linearGradient id="aPink" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb3c8"/><stop offset="1" stop-color="#ff7aa0"/></linearGradient>
    <linearGradient id="aSky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8cc8ff"/><stop offset="1" stop-color="#3f86e0"/></linearGradient>
    <linearGradient id="aViolet" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b4a1ff"/><stop offset="1" stop-color="#6f52e8"/></linearGradient>
    <linearGradient id="aCoral" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffa58a"/><stop offset="1" stop-color="#ef5a3a"/></linearGradient>
    <linearGradient id="aMint" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d6f5e4"/><stop offset="1" stop-color="#a6e6c4"/></linearGradient>
  </defs></svg>`;
  function ensureDefs() {
    if (!doc || !doc.body || doc.querySelector('.art-defs')) return;
    doc.body.insertAdjacentHTML('afterbegin', DEFS);
  }
  if (doc) { if (doc.body) ensureDefs(); else doc.addEventListener('DOMContentLoaded', ensureDefs); }


  /* ==========================================================================
     TIM v7 — mascote do Caderninho: uma moeda dourada fofa, animada por molas (física),
     com olhos que seguem o dedo. Só se mexe quando está visível na tela e respeita
     "reduzir movimento". O código abaixo é o motor dele; Art.tim() é só a porta de entrada.
     ========================================================================== */
const Tim = (() => {
  const BODY = "#FEC100", LIMB = "#F2B600", LIMBF = "#E1A300", D = "#E4A200", K = "#1A1E24", PINK = "#FF6F7D", BROW = "#9C6500", GREEN = "#1FA463", K4 = .5523;
  const HEART = "M0 40C-62-4-50-54 0-27C50-54 62-4 0 40Z", STAR = "M0-56L16-19L56-17L25 8L35 49L0 27L-35 49L-25 8L-56-17L-16-19Z", SPARK = "M0-38L8-8L38 0L8 8L0 38L-8 8L-38 0L-8-8Z";
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), now = () => performance.now() / 1000, f1 = n => n.toFixed(1);
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const setA = (el, a, v) => { const c = el.__c || (el.__c = {}); if (c[a] !== v) { c[a] = v; el.setAttribute(a, v); } };   /* só mexe no DOM quando o valor muda */
  const GROUND = 916, COIN = "translate(0 -111) translate(511.5 511.5) scale(.82) translate(-511.5 -511.5)";   /* a moeda (corpo + rosto) vive num grupo reduzido para abrir espaço às pernas */
  const SA = [722, 420], HIPR = [572, 600], BC = [511.5, 400.5];                                                /* ombro, quadril e centro do corpo (espaço do lado direito) */

  /* ---------- O que o Tim "sente": cada item é um número com mola ---------- */
  const NEUTRAL = {
    lsx: 1, lsy: 1, llt: 0, llta: 0, llb: 0, rsx: 1, rsy: 1, rlt: 0, rlta: 0, rlb: 0, ey: 0, heart: 0, star: 0, dollar: 0, pup: 1,   /* olhos */
    bo: 0, bly: 0, bry: 0, blt: 0, brt: 0, bla: 0, bra: 0,                                                                       /* sobrancelhas */
    mw: 62, mr: 7, mtc: 40, mdp: 36, myt: 566, mdl: 0, mdr: 0, mcx: 0, mtg: 0,                                                    /* boca (padrão: sorriso pequeno) */
    blush: .4, shades: 0, lean: 0, sq: 0,
    lax: 830, lay: 590, lab: 24, rax: 830, ray: 590, rab: 24,                                                                    /* braços: mão e curva do cotovelo */
    lkx: 620, lky: 880, lkb: 34, lkr: 0, rkx: 620, rky: 880, rkb: 34, rkr: 0,                                                    /* pernas: tornozelo, curva do joelho, giro do pé */
    bob: 3, bobf: .8, bounce: 0, brz: .01, sway: .5, swing: 3, step: 1, trem: 0, breathe: .009,
    gx: 0, gy: 0
  };
  const OPEN = { mw: 127.5, mr: 16, mtc: 0, mdp: 115, myt: 551 }, M = (o, base) => Object.assign({}, base, o);
  const MOODS = {
    happy: {},
    laugh: M({ llb: .54, llt: .04, rlb: .54, rlt: .04, bo: .8, bly: -20, bry: -20, mw: 136, mdp: 122, myt: 538, mtg: 1, blush: .55, bob: 14, bobf: 4.2, bounce: .7, brz: .05, sway: 2, swing: 9 }, OPEN),
    excited: M({ star: 1, bo: .9, bly: -26, bry: -26, mw: 133, mdp: 124, myt: 540, mtg: 1, blush: .6, bob: 16, bobf: 3.2, bounce: .8, brz: .045, sway: 1.5, swing: 8 }, OPEN),
    money: M({ dollar: 1, bo: .8, bly: -22, bry: -22, mw: 133, mdp: 112, myt: 544, blush: .4, bob: 8, bobf: 1.4, brz: .03 }, OPEN),
    wow: { lsx: 1.18, lsy: 1.18, rsx: 1.18, rsy: 1.18, pup: .7, ey: -6, bo: 1, bly: -42, bry: -42, bla: -16, bra: -16, mw: 44, mr: 44, mtc: 0, mdp: 52, myt: 572, blush: .2, bob: 2, bobf: 1.5, sway: .3 },
    love: M({ heart: 1, bo: .5, bly: -12, bry: -12, bla: -6, bra: -6, mdp: 118, myt: 546, mtg: 1, blush: .75, bob: 7, bobf: 1.2, sway: 1, brz: .025 }, OPEN),
    proud: { llb: .52, llt: .02, rlb: .52, rlt: .02, bo: .8, bly: -16, bry: -16, bla: -8, bra: -8, mw: 100, mr: 13, mtc: 80, mdp: 73, myt: 566, blush: .5, sq: -.04, bob: 3, bobf: .7 },
    wink: M({ llb: .1, rlt: .1, rlb: .68, bo: .7, bly: -8, bry: 6, mdr: -12, mw: 130, blush: .5 }, OPEN),
    party: M({ llb: .52, llt: .02, rlb: .52, rlt: .02, bo: .8, bly: -22, bry: -22, mw: 133, mdp: 126, myt: 540, mtg: 1, blush: .5, bob: 20, bobf: 2.6, bounce: .9, brz: .05, sway: 2.5, swing: 9, step: 6 }, OPEN),
    cool: { shades: 1, mw: 88, mr: 13, mtc: 60, mdp: 58, myt: 590, mdl: 20, mdr: -36, blush: 0, bob: 3, bobf: .7, sway: .4 },
    think: { llt: .22, rlt: .04, rsy: 1.08, bo: 1, bly: 2, blt: 9, bry: -32, brt: -12, mw: 62, mr: 13, mtc: 26, mdp: 34, myt: 606, mdl: 8, mdr: -18, mcx: 14, blush: .15, lean: -3, bob: 3, bobf: .6, gy: -3 },
    shy: { llt: .14, rlt: .14, bo: 1, bly: -4, bry: -4, blt: -14, brt: -14, mw: 64, mr: 13, mtc: 34, mdp: 36, myt: 612, blush: .9, lean: 3, sq: .02, ey: 6, gx: 3, gy: 2 },
    sad: { llt: .26, llta: -17, rlt: .26, rlta: -17, lsy: .94, rsy: .94, ey: 12, bo: 1, bly: 8, bry: 8, blt: -32, brt: -32, mw: 84, mr: 13, mtc: -100, mdp: -62, myt: 642, blush: 0, bob: 1.5, bobf: .45, sway: .6, sq: .05, lean: -2, swing: 1.5, breathe: .02 },
    cry: { llt: .22, llta: -18, rlt: .22, rlta: -18, pup: 1.2, ey: 10, bo: 1, bly: 6, bry: 6, blt: -34, brt: -34, mw: 96, mr: 16, mtc: -64, mdp: 66, myt: 628, mtg: .4, blush: .3, trem: 1.1, bob: 1.5, bobf: 2.2, sq: .06, swing: 1.5 },
    worried: { lsx: 1.06, lsy: 1.1, rsx: 1.06, rsy: 1.1, pup: .85, llta: -10, rlta: -10, llt: .06, rlt: .06, bo: 1, bly: -20, bry: -20, blt: -36, brt: -36, mw: 66, mr: 13, mtc: -34, mdp: -15, myt: 632, blush: 0, trem: 1.6, bob: 1.5, bobf: .6 },
    angry: { llt: .3, llta: 18, rlt: .3, rlta: 18, lsy: .96, rsy: .96, pup: .9, bo: 1, bly: 8, bry: 8, blt: 32, brt: 32, mw: 78, mr: 13, mtc: -46, mdp: -26, myt: 622, blush: 0, trem: 1.5, bob: 1.5, bobf: .6 },
    sleep: { llt: .72, rlt: .72, bo: .5, bly: 12, bry: 12, mw: 22, mr: 22, mtc: 0, mdp: 34, myt: 600, blush: .3, bob: 0, bobf: .35, sway: .4, lean: 3, sq: .03, ey: 8, swing: 1, step: 0, breathe: .04 }
  };
  /* braços: [x da mão, y da mão, curva do cotovelo] no espaço do braço direito; o esquerdo é o espelho */
  const both = a => ({ L: a, R: a }), RELAX = [830, 590, 24];
  const POSES = {
    relax: both(RELAX), open: both([904, 470, 0]), wave: { L: RELAX, R: [850, 238, -40], wave: "R" }, cheer: both([842, 232, -34]),
    think: { L: RELAX, R: [612, 536, 74] }, point: { L: RELAX, R: [906, 362, -10] }, shrug: both([868, 520, -46]),
    down: both([796, 660, 14]), hips: both([772, 566, 66]), face: both([684, 478, 58]), clap: { L: [590, 512, 44], R: [590, 512, 44], clap: true }
  };
  const POSE_OF = { party: "cheer", excited: "cheer", money: "cheer", laugh: "hips", think: "think", sad: "down", cry: "face", sleep: "down", angry: "hips", proud: "hips", cool: "hips", wink: "point", worried: "face", shy: "face", love: "face", wow: "face" };
  const WALK = { bob: 12, bobf: 2, bounce: .85, brz: .04, sway: 2, swing: 9, step: 20 };
  const SCENES = {
    boasvindas: { mood: "happy", pose: "wave", hat: "none", fx: "hop", texto: "Oi! Eu sou o Tim." },
    sucesso: { mood: "party", pose: "cheer", hat: "party", fx: "hop", texto: "Meta batida! Mandou bem!" },
    economizou: { mood: "money", pose: "cheer", hat: "none", fx: "hop", texto: "Olha quanto você economizou!" },
    dica: { mood: "wink", pose: "point", hat: "none", texto: "Dica: anote tudo no mesmo dia." },
    carregando: { mood: "think", pose: "think", hat: "none", texto: "Só um instante…" },
    erro: { mood: "worried", pose: "shrug", hat: "none", texto: "Ops! Tente de novo." },
    vazio: { mood: "sad", pose: "shrug", hat: "none", texto: "Nada por aqui ainda." },
    parabens: { mood: "proud", pose: "hips", hat: "crown", fx: "giggle", texto: "Você é um craque!" },
    dormir: { mood: "sleep", pose: "down", hat: "none", texto: "Zzz… volto amanhã." }
  };
  const PROC = new Set(["bob", "bobf", "bounce", "brz", "sway", "swing", "step", "trem", "breathe"]);
  /* molas quase criticamente amortecidas: respondem rápido e param limpo */
  const spring = k => /^(l|r)a(x|y)$/.test(k) ? { k: 230, c: 24 } : /^(l|r)ab$/.test(k) ? { k: 180, c: 22 } : /^(l|r)k(x|y)$/.test(k) ? { k: 320, c: 32 } : /^(l|r)k(b|r)$/.test(k) ? { k: 260, c: 28 }
    : /^(l|r)(sx|sy|lt|lta|lb)$/.test(k) || k === "ey" ? { k: 620, c: 50 } : k === "pup" ? { k: 400, c: 36 } : PROC.has(k) ? { k: 40, c: 12 } : /^b/.test(k) ? { k: 360, c: 38 } : /^m/.test(k) ? { k: 420, c: 38 }
    : k === "shades" ? { k: 120, c: 20 } : /^(heart|star|dollar)$/.test(k) ? { k: 260, c: 30 } : k === "gx" || k === "gy" ? { k: 380, c: 38 } : { k: 220, c: 20 };
  const SPR = {}; for (const k in NEUTRAL) SPR[k] = spring(k);
  let uid = 0;

  /* ---------- Geometria ---------- */
  function mouthD(w, r, tc, dp, yt, dl, dr, cx) {
    r = Math.min(r, w); const xl = cx - w, xr = cx + w, yl = yt + dl, yr = yt + dr, yb = (yl + yr) / 2 + r + dp, span = (xr - r) - (xl + r), k = K4;
    return `M${f1(xl)} ${f1(yl + r)}C${f1(xl)} ${f1(yl + r - k * r)} ${f1(xl + r - k * r)} ${f1(yl)} ${f1(xl + r)} ${f1(yl)}` +
      `C${f1(xl + r + span / 3)} ${f1(yl + tc)} ${f1(xr - r - span / 3)} ${f1(yr + tc)} ${f1(xr - r)} ${f1(yr)}` +
      `C${f1(xr - r + k * r)} ${f1(yr)} ${f1(xr)} ${f1(yr + r - k * r)} ${f1(xr)} ${f1(yr + r)}` +
      `C${f1(xr)} ${f1(yr + r + k * (yb - yr - r))} ${f1(cx + k * w)} ${f1(yb)} ${f1(cx)} ${f1(yb)}` +
      `C${f1(cx - k * w)} ${f1(yb)} ${f1(xl)} ${f1(yl + r + k * (yb - yl - r))} ${f1(xl)} ${f1(yl + r)}Z`;
  }
  function browD(side, y, inner, arch) {
    const xo = side === "l" ? 366 : 658, xi = side === "l" ? 490 : 534, y0 = 326 + y, yo = y0 - inner * .35, yi = y0 + inner, ym = (yo + yi) / 2 + 2 * (arch - 4);
    return `M${xo} ${f1(yo)}Q${f1((xo + xi) / 2)} ${f1(ym)} ${xi} ${f1(yi)}`;
  }
  function limbD(sx, sy, tx, ty, bd) {
    const dx = tx - sx, dy = ty - sy, len = Math.hypot(dx, dy) || 1, cx = sx + dx / 2 + dy / len * bd, cy = sy + dy / 2 - dx / len * bd;
    return `M${sx} ${sy}Q${f1(cx)} ${f1(cy)} ${f1(tx)} ${f1(ty)}`;
  }
  function hatSvg(h) {
    if (h === "sprout") return `<g class="t-hatg" data-o="511 208"><path d="M511.5 212Q510 172 520 142" stroke="#2E9B55" stroke-width="15" stroke-linecap="round" fill="none"/><path d="M522 144C560 96 626 100 652 130C626 172 562 186 522 144Z" fill="#3FBF6D"/><path d="M516 166C482 124 426 122 400 146C420 184 480 194 516 166Z" fill="#35A85F"/></g>`;
    if (h === "party") return `<g class="t-hatg" data-o="520 212"><path d="M436 216L528 52L604 204Z" fill="#FF6B5A"/><path d="M482 134l78 12M462 172l112 14" stroke="#FFD1C9" stroke-width="14" stroke-linecap="round"/><circle cx="528" cy="50" r="22" fill="#FFD24D"/></g>`;
    if (h === "crown") return `<g class="t-hatg" data-o="512 218"><path d="M410 218L420 130L470 170L512 106L554 170L604 130L614 218Z" fill="#FFD35A" stroke="${D}" stroke-width="12" stroke-linejoin="round"/><circle cx="420" cy="130" r="13" fill="#FF5B86"/><circle cx="512" cy="106" r="14" fill="#5AA9FF"/><circle cx="604" cy="130" r="13" fill="#3FC486"/></g>`;
    return "";
  }
  const sym = (t, x, y, s) => `<text class="t-pop" x="${x}" y="${y}" font-size="${s}" font-family="system-ui,Arial,sans-serif" font-weight="900" fill="#FFD24D" stroke="${D}" stroke-width="6" paint-order="stroke">${t}</text>`;
  const sparkles = () => `<g class="t-spk">${[[190, 300, .9], [838, 250, 1.1], [140, 560, .7], [884, 520, .8], [300, 150, .6]].map(([x, y, s]) => `<path transform="translate(${x} ${y}) scale(${s})" d="${SPARK}" fill="#FFE27A"/>`).join("")}</g>`;
  function extras(m) {
    switch (m) {
      case "sleep": return `<g class="t-z" font-family="system-ui,Arial,sans-serif" font-weight="900" fill="#FFD24D" stroke="${D}" stroke-width="5" paint-order="stroke"><text x="712" y="262" font-size="96">Z</text><text x="790" y="176" font-size="64">z</text></g>`;
      case "party": return `<g class="t-conf"><rect x="150" y="300" width="26" height="14" rx="3" fill="#FF6B5A"/><circle cx="236" cy="190" r="12" fill="#5AA9FF"/><rect x="316" y="104" width="24" height="12" rx="3" fill="#3FC486"/><circle cx="716" cy="112" r="12" fill="#FF5B86"/><rect x="812" y="196" width="26" height="14" rx="3" fill="#5AA9FF"/><circle cx="888" cy="320" r="12" fill="#FFD24D"/><rect x="106" y="520" width="24" height="12" rx="3" fill="#FF5B86"/><rect x="900" y="540" width="26" height="14" rx="3" fill="#3FC486"/></g>`;
      case "money": case "excited": return sparkles();
      case "sad": return `<path class="t-tear" transform="translate(650 566)" d="M0-24C16 0 22 14 22 24A22 22 0 0 1-22 24C-22 14-16 0 0-24Z" fill="#7CC4FF"/>`;
      case "cry": return `<g><path class="t-stream" transform="translate(380 520)" d="M0 0C12 26 16 40 16 52A16 16 0 0 1-16 52C-16 40-12 26 0 0Z" fill="#7CC4FF"/><path class="t-stream" transform="translate(644 520)" d="M0 0C12 26 16 40 16 52A16 16 0 0 1-16 52C-16 40-12 26 0 0Z" fill="#7CC4FF"/></g>`;
      case "worried": return `<path class="t-sweat" transform="translate(716 300)" d="M0-26C18 0 24 14 24 26A24 24 0 0 1-24 26C-24 14-18 0 0-26Z" fill="#7CC4FF"/>`;
      case "love": return `<g><path class="t-fh" transform="translate(690 230) scale(.7)" d="${HEART}" fill="#FF4F7B"/><path class="t-fh" transform="translate(790 170) scale(.55)" d="${HEART}" fill="#FF7FA0"/><path class="t-fh" transform="translate(630 160) scale(.45)" d="${HEART}" fill="#FF4F7B"/></g>`;
      case "think": return sym("?", 736, 232, 150);
      case "wow": return sym("!", 760, 236, 160);
      case "angry": return `<g class="t-vein" stroke="#FF4D4D" stroke-width="13" stroke-linecap="round" fill="none"><path d="M686 176Q712 182 716 154M716 154Q722 182 750 188M686 222Q712 216 716 244M716 244Q722 216 750 210"/></g>`;
      default: return "";
    }
  }
  function markup(id, o) {
    const eye = s => `<g class="t-eye${s}"><g class="t-white${s}"><circle r="62" fill="#fff"/><g class="t-pup${s}"><circle r="34" fill="${K}"/><circle cx="12" cy="-14" r="9" fill="#fff"/></g></g><g clip-path="url(#ce${id})"><rect class="t-lidT${s}" x="-95" y="-300" width="190" height="300" fill="${BODY}"/><ellipse class="t-lidB${s}" rx="100" ry="100" fill="${BODY}"/></g></g>`;
    const ico = s => `<path class="t-heart${s}" d="${HEART}" fill="#FF4F7B" opacity="0"/><path class="t-star${s}" d="${STAR}" fill="#fff" stroke="${D}" stroke-width="7" stroke-linejoin="round" opacity="0"/><text class="t-dollar${s}" text-anchor="middle" font-family="Arial Black,Arial,system-ui,sans-serif" font-weight="900" font-size="124" fill="${GREEN}" opacity="0">$</text>`;
    const limbs = s => `<g class="t-limbs${s}" style="color:${LIMB}"><path class="t-leg${s}" fill="none" stroke="currentColor" stroke-width="66" stroke-linecap="round"/><g class="t-foot${s}"><ellipse cx="26" cy="0" rx="62" ry="35" fill="currentColor"/></g><use href="#a${s}${id}"/></g>`;
    const mir = 'transform="translate(1023 0) scale(-1 1)"';
    return `<svg class="tim ${o.cls}" viewBox="0 30 1024 940" data-tid="${id}" data-mood="${o.mood}" data-pose="${o.pose}" data-hat="${o.hat}"${o.track ? ' data-track="1"' : ""} aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
<defs><path id="aL${id}" class="t-armL" fill="none" stroke="currentColor" stroke-width="58" stroke-linecap="round"/><path id="aR${id}" class="t-armR" fill="none" stroke="currentColor" stroke-width="58" stroke-linecap="round"/>
<clipPath id="ce${id}"><circle r="64"/></clipPath><clipPath id="cm${id}"><path class="t-mclip" d=""/></clipPath>
<radialGradient id="bg${id}" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#FFD43D"/><stop offset=".55" stop-color="${BODY}"/><stop offset="1" stop-color="#F3B400"/></radialGradient></defs>
<ellipse class="t-shadow" cx="511.5" cy="928" rx="262" ry="22" fill="#000" opacity=".2"/>
<g class="t-all">
${o.feet ? `<g ${mir}>${limbs("L")}</g>${limbs("R")}` : `<g ${mir}><use href="#aL${id}" style="color:${LIMB}"/></g><use href="#aR${id}" style="color:${LIMB}"/>`}
<g class="t-coin" transform="${COIN}">
<circle cx="511.5" cy="511.5" r="306.5" fill="url(#bg${id})"/>
<circle cx="511.5" cy="511.5" r="253.5" fill="none" stroke="${D}" stroke-width="14"/>
<g class="t-rim" fill="none" stroke-linecap="round" stroke-width="13"><path d="M255 392A283 283 0 0 1 414.7 245.6" stroke="#fff" opacity=".34"/><path d="M784.8 584.8A283 283 0 0 1 653 756.6" stroke="${D}" opacity=".3"/></g>
<path class="t-spark" d="${SPARK}" fill="#fff" opacity="0"/>
<g class="t-face">
<g class="t-blush" fill="${PINK}" opacity="0"><ellipse cx="342" cy="548" rx="46" ry="27"/><ellipse cx="681" cy="548" rx="46" ry="27"/></g>
<g class="t-brows" fill="none" stroke="${BROW}" stroke-width="21" stroke-linecap="round" opacity="0"><path class="t-browL"/><path class="t-browR"/></g>
<g class="t-eyes">${eye("L")}${eye("R")}${ico("L")}${ico("R")}</g>
<g class="t-shades" opacity="0"><rect x="350" y="378" width="150" height="108" rx="42" fill="#0E1217"/><rect x="524" y="378" width="150" height="108" rx="42" fill="#0E1217"/><rect x="496" y="402" width="32" height="16" fill="#0E1217"/><path d="M350 408L318 396M674 408l32-12" stroke="#0E1217" stroke-width="14" stroke-linecap="round"/><path d="M376 410l30-14M550 410l30-14" stroke="#fff" stroke-width="9" stroke-linecap="round" opacity=".5"/><path class="t-glint" d="M392 470L430 390" stroke="#fff" stroke-width="16" stroke-linecap="round" opacity="0"/></g>
<g class="t-mouth"><path class="t-m" fill="${K}"/><ellipse class="t-tongue" fill="${PINK}" clip-path="url(#cm${id})" opacity="0"/></g>
</g>
<g class="t-slot-hat">${hatSvg(o.hat)}</g>
<g class="t-slot-ex">${extras(o.mood)}</g>
</g>
<g class="t-frontL" ${mir} opacity="0" style="color:${LIMBF}"><path class="t-armOL" fill="none" stroke="#B87A00" stroke-width="70" stroke-linecap="round"/><use href="#aL${id}"/></g><g class="t-frontR" opacity="0" style="color:${LIMBF}"><path class="t-armOR" fill="none" stroke="#B87A00" stroke-width="70" stroke-linecap="round"/><use href="#aR${id}"/></g>
</g></svg>`;
  }
  const norm = o => {
    o = o || {}; if (typeof o === "string") o = { mood: o };
    const mood = MOODS[o.mood] ? o.mood : "happy";
    return { mood, pose: POSES[o.pose] ? o.pose : (POSE_OF[mood] || "relax"), hat: o.hat || (mood === "party" ? "party" : "none"), feet: o.feet !== false, cls: o.cls || "", track: o.track !== false };
  };

  /* ---------- Estado de cada Tim ---------- */
  const reg = new WeakMap(), active = new Set();
  function targets(rt) {
    const T = Object.assign({}, NEUTRAL, MOODS[rt.mood]), p = POSES[rt.pose];
    T.lax = p.L[0]; T.lay = p.L[1]; T.lab = p.L[2]; T.rax = p.R[0]; T.ray = p.R[1]; T.rab = p.R[2];
    if (rt.walk) Object.assign(T, WALK);
    if (rt.ov) Object.assign(T, rt.ov.p);
    T.gx = rt.gaze.x; T.gy = rt.gaze.y; return T;
  }
  const retarget = rt => { rt.T = targets(rt); };
  function grab(el) {
    const q = s => el.querySelector(s), E = { all: q(".t-all"), shadow: q(".t-shadow"), face: q(".t-face"), spark: q(".t-spark"), brows: q(".t-brows"), browL: q(".t-browL"), browR: q(".t-browR"),
      blush: q(".t-blush"), shades: q(".t-shades"), m: q(".t-m"), mclip: q(".t-mclip"), tongue: q(".t-tongue"), eyes: q(".t-eyes") };
    for (const s of ["L", "R"]) for (const n of ["eye", "white", "pup", "lidT", "lidB", "heart", "star", "dollar", "arm", "armO", "leg", "foot", "front"]) E[n + s] = q(".t-" + n + s);
    E.hat = q(".t-slot-hat > g"); return E;
  }
  function make(el, still) {
    const t0 = now(), rt = { el, mood: el.dataset.mood || "happy", pose: el.dataset.pose || "relax", hat: el.dataset.hat || "none", gaze: { x: 0, y: 0 }, X: {}, V: {}, ov: null, walk: false, still: !!still, static: false, t: t0,
      phase: Math.random() * 6, y: 0, vy: 0, vyb: 0, prevY: 0, hop: null, sqMod: 0, blink: null, glint: 0, nextBlink: t0 + 1.5, nextMicro: t0 + 4 + Math.random() * 3, nextGaze: t0 + 1, nextGlint: t0 + 3 + Math.random() * 3, talkUntil: 0, nextSyl: 0, waveUntil: 0, clapUntil: 0, ptr: false, visible: true };
    rt.els = grab(el); retarget(rt); for (const k in NEUTRAL) { rt.X[k] = rt.T[k]; rt.V[k] = 0; } return rt;
  }

  /* ---------- Desenho de um quadro ---------- */
  function render(rt, t) {
    const X = rt.X, E = rt.els, st = rt.static || rt.still, P = k => (st ? 0 : X[k]);
    const ph = rt.phase, s = (1 - Math.cos(ph)) / 2, ab = Math.abs(Math.sin(ph / 2)), hg = lerp(s, ab, P("bounce"));
    let y = -P("bob") * hg + rt.y, x = 0;
    const sqv = X.sq + rt.sqMod, brz = P("brz");
    let sy = (1 - sqv) * (1 - brz * (1 - 2 * hg)); const br = P("breathe") * Math.sin(t * 2.6); sy *= 1 + br;
    let sx = (2 - sy) * (1 - br * .5); if (sx < .5) sx = .5;
    if (P("trem")) { const env = .3 + .7 * Math.pow(Math.max(0, Math.sin(t * 1.3)), 2), a = P("trem") * .4 * env; x += a * Math.sin(t * 36); y += a * .5 * Math.sin(t * 29 + 1); }
    const rot = X.lean + P("sway") * Math.sin(ph * .5 + .8), vyb = rt.vyb, gx = X.gx, gy = X.gy;
    setA(E.all, "transform", `translate(${f1(x)} ${f1(y)}) translate(511.5 ${GROUND}) rotate(${f1(rot)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)}) translate(-511.5 -${GROUND})`);
    setA(E.shadow, "transform", `translate(511.5 928) scale(${clamp(1 + y / 520, .45, 1.1).toFixed(3)} 1) translate(-511.5 -928)`);
    setA(E.face, "transform", `translate(${f1(st ? 0 : -rot * 1.5 + gx * 1.6)} ${f1(st ? 0 : clamp(-vyb * .01, -10, 10) + gy * 1.2)})`);
    /* braços grossos e macios: o ombro fica escondido atrás do corpo; a mão e o cotovelo seguem as molas */
    const wavingR = (POSES[rt.pose].wave === "R" || rt.waveUntil > t) && !st, clapping = (POSES[rt.pose].clap || rt.clapUntil > t) && !st, talking = rt.talkUntil > t && !st;
    for (const sd of ["L", "R"]) {
      const p = sd === "L" ? "l" : "r", off = sd === "L" ? 0 : 2.2;
      let wx = X[p + "ax"], wy = X[p + "ay"], bd = X[p + "ab"];
      if (!st) { const a = P("swing") * 1.3; wy += a * Math.sin(ph + .3 + off) + 2.5 * Math.sin(t * .9 + off * 2) - clamp(vyb * .015, -20, 20); wx += a * .3 * Math.cos(ph + off); bd += a * .4 * Math.sin(ph + 1 + off); }
      if (talking) { wx += 6 * Math.sin(t * 3.2 + off * 3); wy += 5 * Math.sin(t * 2.6 + off); }
      if (wavingR && sd === "R") { wx += 14 * Math.sin(t * 12); wy += 8 * Math.sin(t * 12 + 1); }
      if (clapping) wx -= 26 * Math.max(0, Math.sin(t * 11));
      let dx = wx - SA[0], dy = wy - SA[1], len = Math.hypot(dx, dy) || 1; if (len > 275) { wx = SA[0] + dx * 275 / len; wy = SA[1] + dy * 275 / len; }
      const ad = limbD(SA[0], SA[1], wx, wy, bd); setA(E["arm" + sd], "d", ad); setA(E["armO" + sd], "d", ad);
      setA(E["front" + sd], "opacity", clamp((305 - Math.hypot(wx - BC[0], wy - BC[1])) / 30, 0, 1).toFixed(2));   /* mão sobre o rosto: o braço passa à frente do corpo */
    }
    /* pernas grossas: joelhos para fora, pés no chão; ao andar ou pular, levantam e dobram */
    if (E.legL) {
      const stp = P("step") * Math.sin(ph) * 1.1, bend = (X.sq + rt.sqMod) * 160;
      for (const sd of ["L", "R"]) {
        const p = sd === "L" ? "l" : "r", lift = Math.max(0, sd === "L" ? stp : -stp);
        const kx = X[p + "kx"] - lift * .25, ky = X[p + "ky"] - lift, kb = X[p + "kb"] + bend + lift * 1.4;
        setA(E["leg" + sd], "d", limbD(HIPR[0], HIPR[1], kx, ky, kb));
        setA(E["foot" + sd], "transform", `translate(${f1(kx)} ${f1(ky)}) rotate(${f1(X[p + "kr"] - lift * .5)})`);
      }
    }
    /* olhos: a pupila olha para onde o olhar aponta */
    let bk = 0; if (rt.blink && !st) { const u = (t - rt.blink) / .14; if (u >= 1) rt.blink = null; else bk = Math.sin(Math.PI * clamp(u, 0, 1)); }
    const hv = X.heart, sv = X.star, dv = X.dollar, hide = Math.max(hv, sv), ex = gx * 1.4, ey = gy * 1.1, pr = X.pup, pmax = Math.max(0, 62 - 34 * pr - 7);
    for (const sd of ["L", "R"]) {
      const p = sd === "L" ? "l" : "r", cx = sd === "L" ? 428 : 596;
      let lt = X[p + "lt"], lb = X[p + "lb"]; lt += (Math.max(lt, .66) - lt) * bk; lb += (Math.max(lb, .34) - lb) * bk;
      setA(E["eye" + sd], "transform", `translate(${f1(cx + ex)} ${f1(437 + X.ey + ey)}) scale(${X[p + "sx"].toFixed(3)} ${X[p + "sy"].toFixed(3)})`);
      setA(E["lidT" + sd], "transform", `translate(0 ${f1(-62 + lt * 124)}) rotate(${f1(sd === "L" ? X[p + "lta"] : -X[p + "lta"])})`);
      setA(E["lidB" + sd], "transform", `translate(0 ${f1(62 - lb * 124 + 100)})`);
      setA(E["white" + sd], "opacity", (1 - hide).toFixed(2));
      setA(E["pup" + sd], "transform", `translate(${f1(clamp(gx * 3.4, -pmax, pmax))} ${f1(clamp(gy * 3, -pmax, pmax))}) scale(${pr.toFixed(3)})`);
      setA(E["pup" + sd], "opacity", (1 - clamp(dv, 0, 1)).toFixed(2));
      const h = E["heart" + sd], hs = 1.3 * (.4 + .6 * hv) * (1 + (st ? 0 : .08 * hv * Math.sin(t * 9)));
      setA(h, "opacity", clamp(hv, 0, 1).toFixed(2)); setA(h, "transform", `translate(${f1(cx + ex * .5)} ${f1(442 + ey * .5)}) scale(${hs.toFixed(3)})`);
      const sr = E["star" + sd], ss = (.4 + .6 * sv) * (1 + (st ? 0 : .06 * sv * Math.sin(t * 7)));
      setA(sr, "opacity", clamp(sv, 0, 1).toFixed(2)); setA(sr, "transform", `translate(${f1(cx + ex * .5)} ${f1(437 + ey * .5)}) scale(${ss.toFixed(3)}) rotate(${st ? 0 : f1(7 * sv * Math.sin(t * 3))})`);
      const dl = E["dollar" + sd]; setA(dl, "opacity", clamp(dv, 0, 1).toFixed(2)); setA(dl, "transform", `translate(${f1(cx + ex * .6)} ${f1(482 + X.ey + ey * .6)}) scale(${(.5 + .5 * dv).toFixed(3)})`);
    }
    setA(E.brows, "opacity", clamp(X.bo, 0, 1).toFixed(2)); setA(E.brows, "transform", `translate(${f1(ex * .6)} ${f1(ey * .6)})`);
    setA(E.browL, "d", browD("l", X.bly, X.blt, X.bla)); setA(E.browR, "d", browD("r", X.bry, X.brt, X.bra));
    setA(E.blush, "opacity", clamp(X.blush * .5, 0, .6).toFixed(2));
    const sh = X.shades; setA(E.shades, "opacity", clamp(sh * 1.6, 0, 1).toFixed(2)); setA(E.shades, "transform", `translate(${f1(ex * .8)} ${f1(-(1 - sh) * 150 + ey * .8)})`);
    const cxm = 511.5 + X.mcx + gx * 2.2, d = mouthD(X.mw, X.mr, X.mtc, X.mdp, X.myt + gy * 1.6, X.mdl, X.mdr, cxm);
    setA(E.m, "d", d); setA(E.mclip, "d", d);
    const yb = X.myt + (X.mdl + X.mdr) / 2 + Math.min(X.mr, X.mw) + X.mdp;
    setA(E.tongue, "opacity", clamp(X.mtg, 0, 1).toFixed(2)); setA(E.tongue, "cx", f1(cxm)); setA(E.tongue, "cy", f1(yb)); setA(E.tongue, "rx", f1(Math.max(8, X.mw * .46))); setA(E.tongue, "ry", f1(clamp(X.mdp * .34, 6, 42)));
    let sp = 0; if (rt.glint && !st) { const u = (t - rt.glint) / .7; if (u >= 1) rt.glint = 0; else sp = Math.sin(Math.PI * clamp(u, 0, 1)); }
    setA(E.spark, "opacity", sp > .02 ? "1" : "0"); setA(E.spark, "transform", `translate(352 336) scale(${(sp * .95).toFixed(3)}) rotate(${f1(sp * 20)})`);
    if (E.hat) { const o = E.hat.dataset.o || "511 208", hr2 = st ? 0 : 3 * Math.sin(t * 1.9) + clamp(-vyb * .012, -9, 9); setA(E.hat, "transform", `rotate(${f1(hr2)} ${o})`); }
  }

  /* ---------- Quadro a quadro ---------- */
  function tick(rt, dt, t) {
    rt.t = t;
    if (rt.ov && t > rt.ov.until) { rt.ov = null; retarget(rt); }
    scheduler(rt, t);
    if (rt.ptr && rt.gazeTarget) { rt.gaze.x = rt.gazeTarget.x; rt.gaze.y = rt.gazeTarget.y; }
    rt.T.gx = rt.gaze.x; rt.T.gy = rt.gaze.y;
    rt.phase += dt * Math.PI * 2 * rt.X.bobf;
    const X = rt.X, V = rt.V, T = rt.T;
    const H = 1 / 120; rt.acc = (rt.acc || 0) + dt; let n = 0;
    while (rt.acc >= H && n < 6) { for (const k in NEUTRAL) { const sp = SPR[k], a = sp.k * (T[k] - X[k]) - sp.c * V[k]; V[k] += a * H; X[k] += V[k] * H; } rt.acc -= H; n++; }
    if (n === 6) rt.acc = 0;
    /* pulo: preparar (amassa), subir (estica), cair e amassar ao pousar */
    if (rt.hop) {
      const h = rt.hop;
      if (h.s === "prep") { rt.sqMod = lerp(rt.sqMod, .26, .45); if (t >= h.t) { h.s = "air"; rt.vy = -h.v; rt.sqMod = -.13; V.lay += 700; V.ray += 700; V.lky -= 600; V.rky -= 600; } }
      else {
        rt.vy += 6800 * dt; rt.y += rt.vy * dt; rt.sqMod = lerp(rt.sqMod, rt.vy < 0 ? -.1 : -.03, .25);
        if (rt.y >= 0) { rt.y = 0; rt.vy = 0; rt.sqMod = 0; X.sq = .2; V.sq = 0; V.lay -= 800; V.ray -= 800; V.lky += 400; V.rky += 400; rt.glint = t; rt.hop = null; }
      }
    } else rt.sqMod = lerp(rt.sqMod, 0, .3);
    rt.vyb = lerp(rt.vyb, (rt.y - rt.prevY) / dt, .5); rt.prevY = rt.y;
    render(rt, t);
  }
  function scheduler(rt, t) {
    if (t >= rt.nextBlink) { if (rt.mood !== "sleep") rt.blink = t; rt.nextBlink = t + (Math.random() < .22 ? .24 : 2.4 + Math.random() * 3.4); }
    if (t >= rt.nextGlint) { if (!rt.still) rt.glint = t; rt.nextGlint = t + 5 + Math.random() * 5; }
    if (rt.talkUntil > t) { if (t >= rt.nextSyl) { rt.nextSyl = t + .2 + Math.random() * .12; setOv(rt, { mdp: 22 + Math.random() * 54, mw: 58 + Math.random() * 24, myt: 558 + Math.random() * 6, mr: 12, mtc: 0 }, 260, t); } }
    else if (rt.talkUntil && t > rt.talkUntil) { rt.talkUntil = 0; if (rt.ov) { rt.ov = null; retarget(rt); } }
    if (t >= rt.nextGaze) { rt.nextGaze = t + 1.4 + Math.random() * 2.6; if (!rt.ptr && !rt.still) { const a = Math.random() * 6.28, k = 1 + Math.random() * 3; rt.gaze.x = Math.cos(a) * k; rt.gaze.y = Math.sin(a) * k * .7; } }
    if (t >= rt.nextMicro && !rt.ov && !rt.hop && !rt.talkUntil && !rt.walk) { micro(rt, t); rt.nextMicro = t + 4.5 + Math.random() * 5; }
  }
  const armsOv = g => { const q = POSES[g]; return { lax: q.L[0], lay: q.L[1], lab: q.L[2], rax: q.R[0], ray: q.R[1], rab: q.R[2] }; };
  function setOv(rt, p, ms, t) { rt.ov = { p, until: (t || now()) + ms / 1000 }; retarget(rt); }
  function micro(rt, t) {
    const L = { sad: ["sigh", "look"], cry: [], sleep: [], angry: ["look", "gesture"], worried: ["look", "brow", "gesture"], think: ["look", "brow", "gesture"], wow: ["look", "brow"], cool: ["look", "gesture"], shy: ["look", "smile"] }[rt.mood] || ["brow", "smile", "look", "hop", "wave", "gesture", "gesture"];
    const e = L[Math.floor(Math.random() * L.length)]; if (!e) return;
    if (e === "gesture") { const g = ["wave", "shrug", "hips", "face", "cheer", "point", "clap"][Math.floor(Math.random() * 7)]; if (g === "wave") rt.waveUntil = t + 1.8; if (g === "clap") rt.clapUntil = t + 1.6; setOv(rt, armsOv(g), 1600 + Math.random() * 800, t); }
    else if (e === "brow") setOv(rt, { bo: 1, bly: -30, bry: -30, bla: -10, bra: -10 }, 700, t);
    else if (e === "smile") setOv(rt, { llb: .26, rlb: .26, mw: 120, mr: 16, mtc: 0, mdp: 100, myt: 556, mdl: -6, mdr: -6, blush: .6 }, 900, t);
    else if (e === "sigh") setOv(rt, { sq: .1, ey: 18, llt: .34, rlt: .34 }, 1500, t);
    else if (e === "hop") hop(rt, .55);
    else if (e === "wave") { if (rt.pose === "relax" || rt.pose === "open") { rt.waveUntil = t + 1.8; setOv(rt, armsOv("wave"), 1800, t); } }
    else if (e === "look") { rt.gaze.x = (Math.random() < .5 ? -1 : 1) * (3 + Math.random()); rt.gaze.y = -1 + Math.random() * 2; rt.nextGaze = t + 1.4; }
  }
  /* ---------- Ações ---------- */
  function hop(rt, k) { if (rt.hop || rt.still) return; rt.hop = { s: "prep", t: now() + .1, v: 1650 * (k || 1) }; }
  function giggle(rt) { if (rt.still) return; setOv(rt, { llb: .54, rlb: .54, llt: .04, rlt: .04, mw: 135, mr: 16, mtc: 0, mdp: 112, myt: 546, mtg: 1, bob: 14, bobf: 5, bounce: .6, brz: .05, sway: 2, swing: 9, blush: .7, bo: .8, bly: -18, bry: -18 }, 1200); }
  function surprise(rt) { if (rt.still) return; setOv(rt, Object.assign({}, MOODS.wow, armsOv("face")), 950); rt.X.sq = -.1; hop(rt, .45); }
  function react(rt) { if (rt.still) return; if (rt.mood === "sleep") return surprise(rt); const r = Math.random(); r < .4 ? hop(rt, 1) : r < .75 ? giggle(rt) : surprise(rt); }

  /* ---------- Montagem ---------- */
  const io = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(es => es.forEach(e => { const rt = reg.get(e.target); if (!rt) return; rt.visible = e.isIntersecting; if (rt.visible && !rt.still) { active.add(rt); ensure(); } else active.delete(rt); })) : null;
  let running = false, last = 0;
  function loop(ts) {
    const dt = Math.min(.033, (ts - last) / 1000 || .016); last = ts; let any = false;
    for (const rt of active) { if (!rt.el.isConnected) { active.delete(rt); continue; } tick(rt, dt, ts / 1000); any = true; }
    if (any && !document.hidden) requestAnimationFrame(loop); else running = false;
  }
  function ensure() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); } }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) ensure(); });
  function snap(rt) { for (const k in NEUTRAL) { rt.X[k] = rt.T[k]; rt.V[k] = 0; } render(rt, now()); }
  function mount(el) {
    if (reg.has(el)) return reg.get(el);
    const rt = make(el, reduce()); reg.set(el, rt);
    if (rt.still) snap(rt); else { render(rt, now()); if (io) io.observe(el); else { active.add(rt); ensure(); } }
    return rt;
  }
  function svg(o) {
    o = norm(o); const host = document.createElement("div"); host.innerHTML = markup(++uid, o);
    const el = host.firstElementChild, rt = make(el, false); rt.static = true; snap(rt); return el.outerHTML;
  }
  function update(el, o) {
    const rt = mount(el); const n = Object.assign({ mood: rt.mood, pose: rt.pose, hat: rt.hat }, o || {});
    if (!MOODS[n.mood]) n.mood = "happy"; if (!POSES[n.pose]) n.pose = "relax";
    const moodChanged = n.mood !== rt.mood;
    if (o && o.mood && !o.pose && moodChanged) n.pose = POSE_OF[n.mood] || "relax";
    if (moodChanged) {
      el.querySelector(".t-slot-ex").innerHTML = extras(n.mood); rt.ov = null;
      if (n.mood === "wow") rt.X.sq = -.1; else if (n.mood === "sad" || n.mood === "cry") rt.X.sq = .08; else if (n.mood === "cool") rt.X.shades = 0; else if (n.mood === "love") rt.X.heart = 0; else if (n.mood === "excited") rt.X.star = 0;
      if (!rt.still && (n.mood === "party" || n.mood === "laugh" || n.mood === "excited" || n.mood === "money")) hop(rt, .5);
    }
    if (n.hat !== rt.hat) { el.querySelector(".t-slot-hat").innerHTML = hatSvg(n.hat); rt.els.hat = el.querySelector(".t-slot-hat > g"); }
    rt.mood = n.mood; rt.pose = n.pose; rt.hat = n.hat; el.dataset.mood = n.mood; el.dataset.pose = n.pose; el.dataset.hat = n.hat;
    retarget(rt); if (rt.still) snap(rt);
  }
  function scene(el, name) {
    const S = SCENES[name]; if (!S) return null; update(el, { mood: S.mood, pose: S.pose, hat: S.hat });
    const rt = reg.get(el); if (rt && !rt.still) { if (S.fx === "hop") hop(rt, .8); else if (S.fx === "giggle") giggle(rt); else if (S.fx === "surprise") surprise(rt); rt.glint = now(); }
    return S;
  }
  const withRt = fn => (el, a) => { const rt = reg.get(el) || mount(el); if (rt) fn(rt, a); };
  function exportar(o) {
    const el = new DOMParser().parseFromString(svg(Object.assign({}, o, { track: false })), "image/svg+xml").documentElement;
    ["class", "data-tid", "data-mood", "data-pose", "data-hat"].forEach(a => el.removeAttribute(a)); el.setAttribute("width", "1024"); el.setAttribute("height", "940");
    el.querySelectorAll("[class]").forEach(n => { const c = n.getAttribute("class").split(" ")[0]; n.removeAttribute("class"); if (/^t-/.test(c)) n.setAttribute("id", c.replace(/^t-/, "tim-")); });
    return new XMLSerializer().serializeToString(el);
  }
  /* ---------- Olhar: segue o dedo/mouse ---------- */
  let lastPtr = 0;
  let lastAim = 0;
  function aim(x, y) { const tn = now(); if (tn - lastAim < .045) return; lastAim = tn; lastPtr = tn; active.forEach(rt => {   /* no máx. ~22 leituras por segundo */
    if (rt.el.getAttribute("data-track") == null) return;
    const r = rt.el.getBoundingClientRect(); if (!r.width) return;
    const dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height * .36), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 160) * 4.2, nx = dx / d * k, ny = dy / d * k * .8, g = rt.gazeTarget;
    rt.ptr = true; if (!g || Math.hypot(nx - g.x, ny - g.y) > .2) rt.gazeTarget = g ? { x: lerp(g.x, nx, .5), y: lerp(g.y, ny, .5) } : { x: nx, y: ny }; }); }   /* ignora tremidinhas do dedo e suaviza */
  addEventListener("pointermove", e => aim(e.clientX, e.clientY), { passive: true });
  addEventListener("pointerdown", e => aim(e.clientX, e.clientY), { passive: true });
  setInterval(() => { if (now() - lastPtr > 2.5) active.forEach(rt => { rt.ptr = false; }); }, 600);
  function auto() {
    const go = n => { if (n.nodeType !== 1) return; if (n.matches && n.matches("svg.tim")) mount(n); n.querySelectorAll && n.querySelectorAll("svg.tim").forEach(mount); };
    go(document.body); new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(go))).observe(document.body, { childList: true, subtree: true });
  }
  return { svg, update, auto, exportar, mount, scene, SCENES, poseOf: m => POSE_OF[m] || "relax", MOODS: Object.keys(MOODS),
    hop: withRt((rt, k) => hop(rt, k)), giggle: withRt(giggle), surprise: withRt(surprise), react: withRt(react),
    say: withRt((rt, ms) => { rt.talkUntil = now() + (ms || 2600) / 1000; rt.nextSyl = 0; }),
    walk: withRt((rt, on) => { rt.walk = !!on; retarget(rt); }) };
})();

  /** Porta de entrada: aceita as opções antigas (pose 'rest'/'hug') e devolve o <svg> do Tim. */
  function tim(o) {
    o = o || {};
    if (typeof o === 'string') o = { mood: o };
    const p = { mood: o.mood || 'happy', feet: o.feet, track: o.track };
    if (o.pose && o.pose !== 'rest') p.pose = o.pose === 'hug' ? 'open' : o.pose;
    if (o.hat) p.hat = o.hat;
    // classes de movimento antigas (t-bounce, t-float...) não existem mais: o Tim novo se mexe sozinho
    const cls = String(o.cls || '').split(/\s+/).filter((c) => c && !/^t-(bounce|float|wiggle|sway|spin|pop|jump)$/.test(c)).join(' ');
    if (cls) p.cls = cls;
    return Tim.svg(p);
  }
  /** Imagem parada do Tim (para o cartão de compartilhar). */
  function timFlat(o) {
    const p = { mood: (o && o.mood) || 'happy', feet: !!(o && o.feet) };
    if (o && o.pose && o.pose !== 'rest') p.pose = o.pose;
    return Tim.exportar(p);
  }
  function startTim() {
    if (!doc || !doc.body) return;
    Tim.auto();
    // um toque no Tim faz ele reagir
    doc.addEventListener('click', (e) => {
      const s = e.target && e.target.closest && e.target.closest('svg.tim');
      if (s) Tim.react(s);
    });
  }
  if (doc) { if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', startTim); else startTim(); }



  /* ==========================================================================
     ILUSTRAÇÕES (cenas 240×180) — usam as cores da marca e animam sozinhas
     ========================================================================== */
  const BLOB = 'M38 98C28 52 76 20 126 26C178 32 216 56 210 104C204 152 158 172 110 166C68 160 48 140 38 98Z';
  const sp = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><path class="a-twinkle ${c || ''}" d="M0-9Q1.2-1.2 9 0Q1.2 1.2 0 9Q-1.2 1.2-9 0Q-1.2-1.2 0-9Z" fill="#fff6c9" stroke="#f2b632" stroke-width="1.2"/></g>`;
  const cn = (x, y, r, c) => `<g transform="translate(${x} ${y})"><g class="${c || 'a-float'}"><circle r="${r}" fill="url(#aCoin)" stroke="#b97800" stroke-width="2"/><circle r="${(r * 0.68).toFixed(1)}" fill="none" stroke="#fff3b0" stroke-width="1.6" opacity=".85"/><text y="${(r * 0.38).toFixed(1)}" text-anchor="middle" font-family="system-ui,Arial,sans-serif" font-weight="900" font-size="${(r * 1.1).toFixed(1)}" fill="#a96d00">$</text></g></g>`;
  const ground = (x, w) => `<ellipse cx="${x}" cy="166" rx="${w}" ry="7" fill="#000" opacity=".12"/>`;
  const wrap = (inner, o) => `<svg class="scene ${(o && o.cls) || ''}" viewBox="0 0 240 180" aria-hidden="true" focusable="false">${inner}</svg>`;

  const SCENES = {
    notebook: () => `
      <path class="blob" d="${BLOB}"/>${ground(120, 78)}
      <path d="M36 56L122 66L208 56L208 150L122 160L36 150Z" fill="url(#aGreen)"/>
      <path d="M44 60L120 68V152L44 144Z" fill="url(#aPaper)" stroke="#d9d2bd" stroke-width="1.5"/>
      <path d="M124 68L200 60V144L124 152Z" fill="url(#aPaper)" stroke="#d9d2bd" stroke-width="1.5"/>
      <path d="M120 68L124 68V152L120 152Z" fill="#cfc7ae"/>
      <path d="M54 82l54 5M54 96l54 5M54 110l54 5M54 124l40 4" stroke="#d9d2bd" stroke-width="3" stroke-linecap="round"/>
      <path d="M134 86l52-5M134 100l52-5M134 114l52-5" stroke="#e4dec9" stroke-width="3" stroke-linecap="round"/>
      <path class="a-write" d="M134 128l46-5" stroke="#1f7a4d" stroke-width="4.4" stroke-linecap="round" fill="none"/>
      <path d="M176 58v36l7-6 7 6V57z" fill="url(#aCoral)"/>
      <g transform="translate(186 112)"><g class="a-pencil"><path d="M0 0l8-24 9 3-6 24z" fill="#ffd24d" stroke="#b97800" stroke-width="1.5" stroke-linejoin="round"/><path d="M8-24l9 3 3-9-9-3z" fill="#ff8fb3" stroke="#c9254f" stroke-width="1.2" stroke-linejoin="round"/><path d="M0 0l5-1.5-3 8z" fill="#f3d9a8"/><path d="M0 0l1.6 2.4-4 .8z" fill="#3a1d00"/></g></g>
      ${cn(50, 40, 12, 'a-float')}${cn(214, 92, 9, 'a-float d1')}
      <g class="a-float d2"><rect x="150" y="26" width="42" height="22" rx="11" fill="url(#aGreen)"/><text x="171" y="41.5" text-anchor="middle" font-family="system-ui,Arial,sans-serif" font-weight="800" font-size="12" fill="#fff">+ R$</text></g>
      ${sp(30, 96, .9)}${sp(214, 100, 1.1, 'd1')}${sp(112, 30, .7, 'd2')}`,

    bills: () => `
      <path class="blob blob2" d="${BLOB}"/>${ground(120, 76)}
      <g transform="translate(124 34)"><rect width="78" height="96" rx="10" fill="#fff" stroke="#d9d2bd" stroke-width="1.5"/><path d="M0 18V10a10 10 0 0 1 10-10h58a10 10 0 0 1 10 10v8z" fill="url(#aCoral)"/><path d="M20 -4v14M58 -4v14" stroke="#7a2a16" stroke-width="5" stroke-linecap="round"/><g fill="#d9d2bd"><circle cx="18" cy="38" r="4"/><circle cx="36" cy="38" r="4"/><circle cx="54" cy="38" r="4"/><circle cx="18" cy="56" r="4"/><circle cx="36" cy="56" r="4"/><circle cx="18" cy="74" r="4"/><circle cx="36" cy="74" r="4"/><circle cx="54" cy="74" r="4"/></g><circle cx="54" cy="56" r="8" fill="#ff7a59"/><circle cx="54" cy="56" r="13" fill="none" stroke="#ff7a59" stroke-width="2" opacity=".5" class="a-pulse"/></g>
      <g transform="translate(40 50) rotate(-6)"><path d="M0 0h70v100l-9-7-9 7-9-7-9 7-9-7-9 7-7-6z" fill="url(#aPaper)" stroke="#d9d2bd" stroke-width="1.5"/><path d="M12 18h46M12 32h46M12 46h30" stroke="#d9d2bd" stroke-width="4" stroke-linecap="round"/><text x="12" y="72" font-family="system-ui,Arial,sans-serif" font-weight="900" font-size="15" fill="#1f7a4d">R$ 89</text></g>
      <g transform="translate(86 118)"><g class="a-stamp"><circle r="24" fill="url(#aGreen)" stroke="#0f3d28" stroke-width="3"/><circle r="18" fill="none" stroke="#9af0c3" stroke-width="2" stroke-dasharray="3 4"/><path d="M-10 0l7 8 14-16" stroke="#fff" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g></g>
      ${cn(212, 62, 10, 'a-float d1')}${sp(34, 40, 1)}${sp(206, 128, .9, 'd2')}${sp(120, 22, .7, 'd1')}`,

    piggy: () => `
      <path class="blob blob2" d="${BLOB}"/>${ground(118, 70)}
      <g transform="translate(122 24)"><g class="a-drop">${cn(0, 0, 11, '')}</g></g>
      <g class="a-pulse" style="transform-origin:120px 140px">
        <path d="M148 104c14-2 26 3 28 12" stroke="#ff7aa0" stroke-width="0" fill="none"/>
        <path d="M70 100c-14-4-20 4-14 12c4 5 12 4 12-2" stroke="#ff7aa0" stroke-width="5" stroke-linecap="round" fill="none"/>
        <rect x="84" y="132" width="20" height="26" rx="9" fill="#ff7aa0"/><rect x="138" y="132" width="20" height="26" rx="9" fill="#ff7aa0"/>
        <ellipse cx="118" cy="106" rx="62" ry="46" fill="url(#aPink)" stroke="#e0507d" stroke-width="2.4"/>
        <path d="M92 66l6-18 16 12z" fill="#ff8fb3" stroke="#e0507d" stroke-width="2.4" stroke-linejoin="round"/>
        <rect x="104" y="62" width="34" height="7" rx="3.5" fill="#8a2a4a"/>
        <ellipse cx="176" cy="108" rx="16" ry="13" fill="#ff8fb3" stroke="#e0507d" stroke-width="2.4"/>
        <circle cx="171" cy="108" r="2.6" fill="#8a2a4a"/><circle cx="181" cy="108" r="2.6" fill="#8a2a4a"/>
        <circle cx="152" cy="92" r="5" fill="#3a1d00"/><circle cx="153.6" cy="90.4" r="1.7" fill="#fff"/>
        <ellipse cx="140" cy="106" rx="8" ry="5" fill="#ff5b86" opacity=".4"/>
        <path d="M70 92q-8 22 4 38" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".35"/>
      </g>
      ${sp(42, 52, 1)}${sp(204, 50, .8, 'd1')}${cn(206, 138, 9, 'a-float d2')}${cn(36, 132, 8, 'a-float d1')}`,

    chart: () => `
      <path class="blob" d="${BLOB}"/>${ground(116, 80)}
      <rect x="40" y="30" width="136" height="112" rx="14" fill="#fff" stroke="#d9d2bd" stroke-width="1.5"/>
      <path d="M54 126h108" stroke="#e4dec9" stroke-width="3" stroke-linecap="round"/>
      <rect class="a-bar" x="62" y="86" width="24" height="40" rx="6" fill="url(#aGreen)"/>
      <rect class="a-bar d1" x="96" y="62" width="24" height="64" rx="6" fill="url(#aGold)"/>
      <rect class="a-bar d2" x="130" y="76" width="24" height="50" rx="6" fill="url(#aCoral)"/>
      <path d="M58 70l36-18 34 12 30-26" stroke="#3f86e0" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <circle cx="94" cy="52" r="4.5" fill="#fff" stroke="#3f86e0" stroke-width="3"/><circle cx="128" cy="64" r="4.5" fill="#fff" stroke="#3f86e0" stroke-width="3"/><circle cx="158" cy="38" r="4.5" fill="#fff" stroke="#3f86e0" stroke-width="3"/>
      <g class="a-float"><circle cx="176" cy="118" r="22" fill="#fff" fill-opacity=".55" stroke="url(#aSky)" stroke-width="8"/><path d="M192 134l22 24" stroke="url(#aSky)" stroke-width="11" stroke-linecap="round"/></g>
      ${cn(34, 40, 10, 'a-float d1')}${sp(210, 56, 1)}${sp(30, 120, .8, 'd2')}`,

    pix: () => `
      <path class="blob" d="${BLOB}"/>${ground(112, 52)}
      <g transform="translate(78 14)"><rect width="84" height="146" rx="16" fill="#1d2a24" stroke="#0f1814" stroke-width="2"/><rect x="6" y="10" width="72" height="126" rx="11" fill="#fff"/><rect x="30" y="4" width="24" height="4" rx="2" fill="#3b4a42"/>
        <g transform="translate(18 24)"><rect width="48" height="48" rx="6" fill="#fff"/><g fill="#1d2a24"><path d="M0 0h18v18H0zM30 0h18v18H30zM0 30h18v18H0z"/></g><g fill="#fff"><path d="M4 4h10v10H4zM34 4h10v10H34zM4 34h10v10H4z"/></g><g fill="#1d2a24"><path d="M7 7h4v4H7zM37 7h4v4h-4zM7 37h4v4H7z"/><path d="M22 4h4v8h-4zM22 20h8v4h-8zM34 22h4v8h-4zM22 30h4v10h-4zM30 36h8v4h-8zM42 34h4v12h-4zM22 44h6v4h-6z"/></g><rect class="a-scan" x="-4" y="4" width="56" height="4" rx="2" fill="#3fc486" opacity=".9"/></g>
        <rect x="18" y="82" width="48" height="8" rx="4" fill="#e4dec9"/><text x="42" y="112" text-anchor="middle" font-family="system-ui,Arial,sans-serif" font-weight="900" font-size="15" fill="#1f7a4d">R$ 50,00</text><rect x="20" y="118" width="44" height="12" rx="6" fill="url(#aGreen)"/></g>
      <g transform="translate(176 40)"><g class="a-float"><path d="M0 0h42a10 10 0 0 1 10 10v16a10 10 0 0 1-10 10H16l-10 8v-8H0A0 0 0 0 1 0 36z" fill="#d9fdd3" stroke="#7fd08a" stroke-width="2"/><path d="M12 14h28M12 24h18" stroke="#3b8a4a" stroke-width="3.4" stroke-linecap="round"/></g></g>
      <g transform="translate(46 112)"><g class="a-pulse"><circle r="20" fill="url(#aGreen)" stroke="#0f3d28" stroke-width="2.6"/><path d="M-8 0l6 7 12-14" stroke="#fff" stroke-width="5.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g></g>
      ${cn(200, 124, 10, 'a-float d1')}${sp(40, 40, 1)}${sp(214, 100, .8, 'd2')}`,

    trophy: () => `
      <path class="blob blob2" d="${BLOB}"/>${ground(120, 58)}
      <g class="a-pulse" style="transform-origin:120px 150px">
        <path d="M84 52C62 52 58 84 86 92" stroke="#c98400" stroke-width="9" stroke-linecap="round" fill="none"/><path d="M156 52c22 0 26 32-2 40" stroke="#c98400" stroke-width="9" stroke-linecap="round" fill="none"/>
        <path d="M80 34h80v30c0 28-18 44-40 44s-40-16-40-44z" fill="url(#aGold)" stroke="#a96d00" stroke-width="3" stroke-linejoin="round"/>
        <path d="M92 40v26c0 18 8 30 18 36" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none" opacity=".5"/>
        <path d="M112 108h16v22h-16z" fill="#e2980a" stroke="#a96d00" stroke-width="2.4"/>
        <path d="M92 130h56l6 22H86z" fill="url(#aGreen)" stroke="#0f3d28" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M120 50l5.2 10.8 11.8 1.7-8.5 8.3 2 11.8-10.5-5.6-10.5 5.6 2-11.8-8.5-8.3 11.8-1.7z" fill="#fff6c9" stroke="#c98400" stroke-width="2" stroke-linejoin="round"/>
      </g>
      <g class="a-float"><rect x="40" y="40" width="9" height="5" rx="1" fill="#ff5b86" transform="rotate(30 44 42)"/></g><g class="a-float d1"><rect x="196" y="52" width="9" height="5" rx="1" fill="#5aa9ff" transform="rotate(-30 200 54)"/></g><g class="a-float d2"><circle cx="50" cy="100" r="4" fill="#3fc486"/></g><g class="a-float"><circle cx="196" cy="108" r="4" fill="#ff7a59"/></g>
      ${sp(52, 64, 1.1)}${sp(190, 78, 1, 'd1')}${sp(120, 20, .8, 'd2')}${cn(36, 130, 9, 'a-float d1')}${cn(206, 138, 10, 'a-float d2')}`,

    shield: () => `
      <path class="blob" d="${BLOB}"/>${ground(120, 56)}
      <g class="a-pulse" style="transform-origin:120px 100px">
        <path d="M120 22l54 18v42c0 36-22 58-54 70c-32-12-54-34-54-70V40z" fill="url(#aGreen)" stroke="#0f3d28" stroke-width="3.4" stroke-linejoin="round"/>
        <path d="M120 34l42 14v34c0 28-16 46-42 56" fill="none" stroke="#9af0c3" stroke-width="3" opacity=".5"/>
        <rect x="100" y="86" width="40" height="32" rx="8" fill="#fff6c9" stroke="#c98400" stroke-width="3"/>
        <path d="M108 86v-8a12 12 0 0 1 24 0v8" stroke="#fff6c9" stroke-width="6" fill="none"/><path d="M108 86v-8a12 12 0 0 1 24 0v8" stroke="#c98400" stroke-width="2.4" fill="none"/>
        <circle cx="120" cy="101" r="4.6" fill="#c98400"/><path d="M120 103v8" stroke="#c98400" stroke-width="3.4" stroke-linecap="round"/>
      </g>
      ${cn(46, 62, 11, 'a-float')}${cn(198, 126, 9, 'a-float d1')}${sp(200, 54, 1)}${sp(38, 124, .9, 'd2')}`,

    cloud: () => `
      <path class="blob" d="${BLOB}"/>${ground(120, 60)}
      <g class="a-float"><path d="M66 112a26 26 0 0 1 4-51a36 36 0 0 1 68-8a30 30 0 0 1 36 30a22 22 0 0 1-4 44H72a20 20 0 0 1-6-15z" fill="url(#aPaper)" stroke="#bcd3ea" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M86 78a16 16 0 0 1 20-12" stroke="#fff" stroke-width="6" stroke-linecap="round" fill="none" opacity=".8"/></g>
      <g transform="translate(120 100)">${cn(0, 0, 16, 'a-pulse')}</g>
      <g transform="translate(78 140)"><path class="a-up" d="M0 12V0M-8 7l8-8 8 8" stroke="#3f86e0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></g>
      <g transform="translate(162 130)"><path class="a-up" d="M0 0v12M-8 5l8 8 8-8" stroke="#3fc486" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none" style="animation-delay:-1.2s"/></g>
      ${sp(44, 60, 1)}${sp(206, 52, .9, 'd1')}${sp(190, 140, .7, 'd2')}`,

    search: () => `
      <path class="blob blob2" d="${BLOB}"/>${ground(120, 66)}
      <g transform="translate(54 34) rotate(-4)"><rect width="104" height="118" rx="12" fill="url(#aPaper)" stroke="#d9d2bd" stroke-width="1.5"/><path d="M18 26h68M18 44h68M18 62h44" stroke="#e4dec9" stroke-width="5" stroke-linecap="round"/></g>
      <g class="a-float"><circle cx="150" cy="98" r="30" fill="#fff" fill-opacity=".6" stroke="url(#aSky)" stroke-width="9"/><path d="M172 120l26 28" stroke="url(#aSky)" stroke-width="12" stroke-linecap="round"/><path d="M136 90a16 16 0 0 1 14-9" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".9"/></g>
      ${cn(44, 40, 10, 'a-float d1')}${sp(200, 44, 1)}${sp(36, 130, .8, 'd2')}`,
  };
  function scene(name, o) { const f = SCENES[name] || SCENES.notebook; return wrap(f(), o); }

  /* ---------- Medalhas e emblema de nível ---------- */
  function medal(icon, o) {
    o = o || {};
    const on = o.on !== false, t = o.tier || 'gold';
    const pal = on ? ({ gold: ['#ffe58a', '#e2980a', '#a96d00'], green: ['#7fe0aa', '#1f9a5f', '#0f5a36'], blue: ['#9fd0ff', '#3f86e0', '#1d4f9a'], coral: ['#ffb199', '#ef5a3a', '#a02a12'], violet: ['#c4b5ff', '#6f52e8', '#3f2aa5'] }[t] || ['#ffe58a', '#e2980a', '#a96d00']) : ['#e7e3d6', '#c9c4b3', '#a8a28f'];
    const id = 'md' + Math.random().toString(36).slice(2, 7);
    return `<span class="medal ${on ? 'on' : 'off'}"><svg viewBox="0 0 64 76" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${pal[0]}"/><stop offset="1" stop-color="${pal[1]}"/></linearGradient></defs>
      <path d="M18 46L10 72l14-6 8 8 6-28z" fill="${pal[2]}" opacity=".9"/><path d="M46 46l8 26-14-6-8 8-6-28z" fill="${pal[1]}"/>
      <path d="M32 4l24 12v22c0 14-10 24-24 30C18 62 8 52 8 38V16z" fill="url(#${id})" stroke="${pal[2]}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M32 11l17 8.5V38c0 10-7 17-17 22" fill="none" stroke="#fff" stroke-width="2.4" opacity=".35"/></svg><span class="medal-ic">${I(on ? icon : 'lock')}</span></span>`;
  }
  function levelBadge(n, o) {
    o = o || {};
    return `<svg class="lvl-badge ${o.cls || ''}" viewBox="0 0 52 60" aria-hidden="true"><path d="M26 3l21 8v18c0 15-9 25-21 30C14 54 5 44 5 29V11z" fill="url(#aGreen)" stroke="#f2b632" stroke-width="3.4" stroke-linejoin="round"/><path d="M26 9l15 6v14c0 10-6 17-15 21" fill="none" stroke="#fff" stroke-width="2" opacity=".3"/><text x="26" y="37" text-anchor="middle" font-family="system-ui,Arial,sans-serif" font-weight="900" font-size="${String(n).length > 1 ? 19 : 24}" fill="#fff">${n}</text></svg>`;
  }

  /* ---------- Gráficos ---------- */
  function ring(p, o) {
    o = o || {};
    const size = o.size || 92, sw = o.stroke || 10, r = (size - sw) / 2, c = 2 * Math.PI * r;
    const v = Math.max(0, Math.min(1, Number.isFinite(p) ? p : 0));
    const col = o.color || 'var(--green)';
    return `<div class="ring ${o.cls || ''}" style="width:${(size / 16).toFixed(2)}rem;height:${(size / 16).toFixed(2)}rem" role="img" aria-label="${o.label || Math.round(v * 100) + '%'}"><svg viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle class="trk" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${sw}"/><circle class="val" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${c.toFixed(2)}" data-off="${(c * (1 - v)).toFixed(2)}" style="stroke:${col}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg><div class="ring-c">${o.center || ''}</div></div>`;
  }
  function spark(vals, o) {
    o = o || {};
    const W = 120, H = o.h || 36, n = vals.length;
    if (n < 2) return '';
    const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
    const pts = vals.map((v, i) => [(i / (n - 1)) * W, H - 4 - ((v - min) / span) * (H - 10)]);
    const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
    const id = 'sp' + Math.random().toString(36).slice(2, 7);
    const last = pts[n - 1];
    return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${o.color || '#fff'}" stop-opacity=".35"/><stop offset="1" stop-color="${o.color || '#fff'}" stop-opacity="0"/></linearGradient></defs><path d="${d}L${W} ${H}L0 ${H}Z" fill="url(#${id})"/><path class="sl" d="${d}" fill="none" stroke="${o.color || '#fff'}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" pathLength="100"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3" fill="${o.color || '#fff'}" vector-effect="non-scaling-stroke"/></svg>`;
  }
  function donut(slices, o) {
    o = o || {};
    const size = o.size || 150, sw = o.stroke || 22, r = (size - sw) / 2, c = 2 * Math.PI * r;
    const total = slices.reduce((a, s) => a + s.v, 0) || 1;
    let acc = 0;
    const gap = slices.length > 1 ? 2.2 : 0;
    const arcs = slices.map((s, i) => {
      const len = Math.max(0, (s.v / total) * c - gap);
      const off = -acc * c / total;
      acc += s.v;
      return `<circle class="dn" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${s.color}" stroke-width="${sw}" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}" stroke-linecap="butt" style="animation-delay:${(i * 0.08).toFixed(2)}s" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
    }).join('');
    return `<div class="donut ${o.cls || ''}" style="width:${(size / 16).toFixed(2)}rem;height:${(size / 16).toFixed(2)}rem"><svg viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--paper-2)" stroke-width="${sw}"/>${arcs}</svg><div class="ring-c">${o.center || ''}</div></div>`;
  }

  /* Anima anéis e linhas que acabaram de entrar na tela (chamado depois de cada desenho de tela). */
  function animateIn(root, animate) {
    if (!root) return;
    root.querySelectorAll('.ring .val[data-off]').forEach((c) => {
      const off = c.getAttribute('data-off');
      if (!animate || reduced()) { c.style.transition = 'none'; c.style.strokeDashoffset = off; return; }
      c.style.transition = 'none'; c.getBoundingClientRect();
      global.requestAnimationFrame(() => { c.style.transition = 'stroke-dashoffset 1.1s cubic-bezier(.3,1,.4,1) .15s'; c.style.strokeDashoffset = off; });
    });
  }

  /* Cores por categoria (ícones coloridos em toda parte) */
  const CAT_COLORS = {
    mercado: '#2fa56b', comida: '#f59e0b', transporte: '#3b82f6', moradia: '#8b5cf6', contas: '#ef4444', saude: '#ec4899', educacao: '#14b8a6', lazer: '#f97316', compras: '#d946ef', outros: '#8a98a8',
    salario: '#16a34a', vendas: '#0ea5e9', extra: '#f59e0b', presente: '#ec4899', meta: '#3b82f6',
  };
  const catColor = (id, type) => {
    if (id === 'outros' && type === 'in') return '#8a98a8';
    if (CAT_COLORS[id]) return CAT_COLORS[id];
    try { const i = C.Store.categoryInfo(type === 'in' ? 'in' : 'out', id); return i.color || '#8a98a8'; } catch (e) { return '#8a98a8'; }
  };

  C.Art = { tim, timFlat, Tim, scene, medal, levelBadge, ring, spark, donut, animateIn, catColor, CAT_COLORS, ensureDefs, I, reduced };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 14-views2.js ===== */
/* ==========================================================================
   Telas novas (v5): Início com "o que fazer agora", Anotações, Contas, Resumo, Metas.
   Reaproveitam todas as ações que já existiam (tx:new, bill:settle, goal:deposit…).
   ========================================================================== */
(function (global) {
  'use strict';

  const C = global.Caderninho;
  const U = C.Utils, Store = C.Store, Game = C.Game, UI = C.UI, Art = C.Art;
  const esc = U.escapeHTML, I = C.Icons.svg;
  const $m = (c, cls) => `<span class="money${cls ? ' ' + cls : ''}" data-c="${Math.round(Number(c) || 0)}">${U.formatMoney(c)}</span>`;
  const plural = (n, a, b) => (n === 1 ? a : b);
  const act = (a, attrs) => `data-action="${a}" ${attrs || ''}`;

  const head = (title, sub, right) => `<header class="ph"><div class="ph-t"><h1 class="page-title">${title}</h1><p class="page-sub">${sub}</p></div>${right ? `<div class="ph-r">${right}</div>` : ''}</header>`;
  const empty = (scene, title, text, extra) => `<div class="empty2">${Art.scene(scene)}<b>${esc(title)}</b><p>${esc(text)}</p>${extra ? `<div class="empty2-act">${extra}</div>` : ''}</div>`;
  const helpbox = (title, html) => `<details class="helpbox"><summary>${I('bulb')}<span>${esc(title)}</span>${I('chevron-right', 'chev')}</summary><div class="hb-body">${html}</div></details>`;
  const sectionHead = (icon, title, right) => `<div class="sh"><h2>${icon ? `<span class="sh-ic">${I(icon)}</span>` : ''}${title}</h2>${right || ''}</div>`;
  const flow = (a, b, ca, cb) => {
    const t = a + b;
    if (t <= 0) return '';
    const pa = Math.round((a / t) * 100);
    return `<div class="flowbar" aria-hidden="true"><i style="width:${pa}%;background:${ca}"></i><i style="width:${100 - pa}%;background:${cb}"></i></div>`;
  };

  /* ---------- Linha de anotação com ícone colorido ---------- */
  function txRow(t, o) {
    o = o || {};
    const info = Store.categoryInfo(t.type, t.category);
    const isMeta = t.category === 'meta';
    const cls = t.type === 'in' ? 'in' : isMeta ? 'meta' : 'out';
    return `<button type="button" class="row tx" data-action="tx:edit" data-id="${esc(t.id)}" aria-label="${esc(t.note || info.label)}, ${U.formatMoney(t.amount)}">
      <span class="row-ico cat" style="--cat:${Art.catColor(isMeta ? 'meta' : t.category, t.type)}" aria-hidden="true">${I(info.icon)}</span>
      <span class="row-main"><b>${esc(t.note || info.label)}</b><small>${isMeta ? (t.type === 'out' ? 'Guardado na meta' : 'Retirado da meta') : esc(info.label)}${t.biz ? ' · negócio' : ''}${o.date === false ? '' : ' · ' + U.dayHeading(t.date)}</small></span>
      <span class="amount ${cls}">${isMeta && t.type === 'out' ? '' : (t.type === 'in' ? '+' : '−')}${UI.money(t.amount)}</span>
    </button>`;
  }

  /** Anotações: parcelas da mesma compra, no mesmo dia, viram uma linha só. */
  function groupTx(items) {
    const out = [], seen = new Map();
    items.forEach((t) => {
      if (!t.inst) { out.push(t); return; }
      const g = seen.get(t.inst.g);
      if (g) { g._grp.push(t); g.amount += t.amount; return; }
      const n = Object.assign({}, t, { _grp: [t], _g: t.inst.g });
      seen.set(t.inst.g, n); out.push(n);
    });
    return out;
  }
  function grpTxRow(t) {
    if (t._grp.length === 1) return txRow(t._grp[0], { date: false });
    const ns = t._grp.map((x) => x.inst.n).sort((a, c) => a - c);
    const title = String(t.note || '').split(' · parcela')[0] || 'Parcelas';
    return `<button type="button" class="row tx" data-action="inst:open" data-id="${esc(t._g)}" aria-label="${esc(title)}, ${ns.length} parcelas, ${U.formatMoney(t.amount)}"><span class="row-ico cat" style="--cat:${Art.catColor('contas', 'out')}" aria-hidden="true">${I('receipt')}</span><span class="row-main"><b>${esc(title)}</b><small>${ns.length} parcelas (${ns[0]} a ${ns[ns.length - 1]} de ${t.inst.of}) · Contas</small></span><span class="amount out">−${UI.money(t.amount)}</span></button>`;
  }

  /* ======================================================================
     INÍCIO
     ====================================================================== */
  function setup(s) {
    return [
      { id: 'tx', done: s.transactions.length > 0, icon: 'pencil', title: 'Anotar um ganho ou gasto', sub: 'Leva 5 segundos', a: act('tx:new', 'data-type="out"') },
      { id: 'bill', done: s.bills.length > 0, icon: 'receipt', title: 'Cadastrar uma conta', sub: 'Eu aviso quando for vencer', a: act('bill:new', 'data-kind="pay"') },
      { id: 'goal', done: s.goals.length > 0, icon: 'target', title: 'Criar uma meta', sub: 'Um valor para um sonho', a: act('goal:new') },
      { id: 'pix', done: !!s.profile.pix, icon: 'qr', title: 'Cadastrar sua chave Pix', sub: 'Opcional: só para quem vende ou cobra', a: act('pix:settings'), sell: true },
    ].filter((x) => !x.sell || x.done || Store.sellsOn());
  }

  /** Decide a UMA coisa mais importante para a pessoa fazer agora. */
  function nextAction(s, ctx) {
    const { today, open, name } = ctx;
    const overduePay = open.filter((b) => b.kind === 'pay' && U.diffDays(today, b.dueDate) < 0);
    const overdueRecv = open.filter((b) => b.kind === 'receive' && U.diffDays(today, b.dueDate) < 0);
    const soonPay = open.filter((b) => b.kind === 'pay' && U.diffDays(today, b.dueDate) >= 0 && U.diffDays(today, b.dueDate) <= 3);
    const soonRecv = open.filter((b) => b.kind === 'receive' && U.diffDays(today, b.dueDate) >= 0 && U.diffDays(today, b.dueDate) <= 2);
    const st = Game.streak(s);
    const personalOn = !ctx.bizOnly; /* 6.5.0: limite do mês e metas são pessoais; no contexto Negócio não aparecem aqui */
    const budget = personalOn ? (s.profile.budget || 0) : 0;
    const spentP = ctx.spentP != null ? ctx.spentP : ctx.t.out;
    const ratio = budget ? spentP / budget : 0;
    const emptyAll = s.transactions.length === 0 && s.bills.length === 0;
    const when = (b) => { const n = U.diffDays(today, b.dueDate); return n < -1 ? `venceu há ${-n} dias` : n === -1 ? 'venceu ontem' : n === 0 ? 'vence hoje' : n === 1 ? 'vence amanhã' : `vence em ${n} dias`; };

    if (emptyAll) return { key: 'first', tone: 'go', scene: 'notebook', mood: 'wave', tag: 'Passo 1', title: 'Vamos começar? Anote o primeiro ganho ou gasto', text: 'Toque no botão e digite o valor. É rapidinho, e já ganha seus primeiros pontos.', cta: { label: 'Saiu dinheiro', a: act('tx:new', 'data-type="out"') }, alt: { label: 'Entrou dinheiro', a: act('tx:new', 'data-type="in"') } };
    if (overduePay.length) {
      const b = overduePay[0];
      return overduePay.length === 1
        ? { key: 'overdue', tone: 'bad', scene: 'bills', mood: 'sad', tag: 'Atenção', title: `${esc(b.title)} ${when(b)}`, text: `São ${U.formatMoney(b.amount)}. Pagando hoje, você evita juros e sustos.`, cta: { label: 'Já paguei', a: act('bill:settle', `data-id="${esc(b.id)}"`) }, alt: { label: 'Abrir a conta', a: act('bill:open', `data-id="${esc(b.id)}"`) } }
        : { key: 'overdue', tone: 'bad', scene: 'bills', mood: 'sad', tag: 'Atenção', title: `${overduePay.length} contas a pagar atrasadas`, text: `Somam ${U.formatMoney(U.sum(overduePay, (x) => x.amount))}.${overdueRecv.length ? ` Mais ${overdueRecv.length} ${overdueRecv.length === 1 ? 'cobrança atrasada' : 'cobranças atrasadas'} para você receber (${U.formatMoney(U.sum(overdueRecv, (x) => x.amount))}).` : ''} Vamos resolver uma por uma?`, cta: { label: 'Ver contas atrasadas', href: '#/contas' } };
    }
    if (soonPay.length) {
      const b = soonPay[0];
      return { key: 'soon', tone: 'warn', scene: 'bills', mood: 'think', tag: 'Vem aí', title: `${esc(b.title)} ${when(b)}`, text: soonPay.length > 1 ? `Mais ${soonPay.length - 1} ${plural(soonPay.length - 1, 'conta vence', 'contas vencem')} nos próximos dias.` : `Valor: ${U.formatMoney(b.amount)}. Já pagou? Toque em "Já paguei" e ganhe XP.`, cta: { label: 'Já paguei', a: act('bill:settle', `data-id="${esc(b.id)}"`) }, alt: { label: 'Ver todas as contas', href: '#/contas' } };
    }
    if (overdueRecv.length || soonRecv.length) {
      const b = (overdueRecv.length ? overdueRecv : soonRecv)[0];
      return { key: 'charge', tone: 'warn', scene: 'pix', mood: 'wink', tag: 'Dinheiro a receber', title: `${esc(b.person || b.title)} ${overdueRecv.length ? 'ainda não pagou' : 'deve pagar logo'}`, text: `${esc(b.title)}: ${U.formatMoney(b.amount)} (${when(b)}). Mande a cobrança com Pix pelo WhatsApp.`, cta: { label: 'Cobrar no WhatsApp', a: act('bill:charge', `data-id="${esc(b.id)}"`) }, alt: { label: 'Mostrar o Pix', a: act('pix:show', `data-id="${esc(b.id)}"`) } };
    }
    if (budget && ratio >= 0.8) {
      const left = budget - spentP;
      return { key: 'budget', tone: ratio >= 1 ? 'bad' : 'warn', scene: 'chart', mood: ratio >= 1 ? 'sad' : 'think', tag: 'Limite do mês', title: ratio >= 1 ? 'Você passou do limite do mês' : `Você já usou ${Math.round(ratio * 100)}% do limite`, text: ratio >= 1 ? `Passou ${U.formatMoney(-left)}. Veja onde dá para cortar.` : `Restam só ${U.formatMoney(left)} até o fim do mês.`, cta: { label: 'Ver onde gastei', href: '#/resumo' } };
    }
    if (!st.loggedToday) {
      return { key: 'log', tone: 'go', scene: 'notebook', mood: 'wave', tag: st.atRisk ? `Sequência de ${st.count} ${plural(st.count, 'dia', 'dias')} em risco` : 'Hoje', title: st.atRisk ? 'Anote algo hoje para não perder a sequência' : `Já anotou o que rolou hoje${name ? ', ' + name : ''}?`, text: 'Registrar na hora é o segredo para o dinheiro não sumir. Dois toques e pronto.', cta: { label: 'Saiu dinheiro', a: act('tx:new', 'data-type="out"') }, alt: { label: 'Entrou dinheiro', a: act('tx:new', 'data-type="in"') } };
    }
    if (personalOn && !s.goals.some((x) => !x.biz)) return { key: 'goal', tone: 'go', scene: 'piggy', mood: 'wink', tag: 'Sonhe alto', title: 'Crie sua primeira meta', text: 'Guardar um pouquinho todo mês muda a vida. Escolha um sonho e dê um valor para ele.', cta: { label: 'Criar uma meta', a: act('goal:new') } };
    if (personalOn && !budget) return { key: 'budget0', tone: 'go', scene: 'chart', mood: 'think', tag: 'Controle', title: 'Defina quanto pode gastar por mês', text: 'Com um limite, eu aviso quando você estiver chegando perto.', cta: { label: 'Definir limite', a: act('budget:edit') } };
    if (!s.profile.pix && Store.sellsOn()) return { key: 'pix', tone: 'go', scene: 'pix', mood: 'wink', tag: 'Receba mais fácil', title: 'Cadastre sua chave Pix', text: 'Assim você cobra clientes com QR Code e “copia e cola” em segundos.', cta: { label: 'Cadastrar Pix', a: act('pix:settings') } };
    const g = personalOn ? s.goals.find((x) => !x.biz && !x.doneAt) : null;
    if (g) return { key: 'save', tone: 'go', scene: 'piggy', mood: 'happy', tag: 'Meta em andamento', title: `Guarde um pouquinho em “${esc(g.title)}”`, text: `Você já juntou ${U.formatMoney(g.saved)} de ${U.formatMoney(g.target)}. Cada real conta!`, cta: { label: 'Guardar dinheiro', a: act('goal:deposit', `data-id="${esc(g.id)}"`) }, alt: { label: 'Ver minhas metas', href: '#/metas' } };
    return { key: 'ok', tone: 'go', scene: 'trophy', mood: 'party', tag: 'Tudo certo', title: 'Tudo em dia por aqui!', text: 'Contas ok, anotações em dia e metas batidas. Que tal ver o resumo do mês?', cta: { label: 'Ver meu resumo', href: '#/resumo' } };
  }


  /* 6.5.5: o aviso da Início pode ser fechado no "x"; ele some só por hoje e volta amanhã se continuar valendo. */
  const NBA_OFF = 'cad:nbaoff';
  const nbaSig = (nba) => nba.key + '|' + String(nba.title).replace(/<[^>]+>/g, '');
  function nbaHidden(nba) {
    if (nba.key === 'first') return false;
    try { const o = JSON.parse(Store.kvGet(NBA_OFF, 'null')); return !!(o && o.d === U.today() && Array.isArray(o.k) && o.k.includes(nbaSig(nba))); } catch (e) { return false; }
  }
  C.Actions['nba:hide'] = (el) => {
    let o = null; try { o = JSON.parse(Store.kvGet(NBA_OFF, 'null')); } catch (e) { /* ignore */ }
    if (!o || o.d !== U.today() || !Array.isArray(o.k)) o = { d: U.today(), k: [] };
    if (el.dataset.sig && !o.k.includes(el.dataset.sig)) o.k.push(el.dataset.sig);
    Store.kvSet(NBA_OFF, JSON.stringify(o));
    UI.toast('Fechado por hoje. Se ainda for preciso, volto a avisar amanhã.');
    C.App.render();
  };
  function nbaCard(nba) {
    const cta = nba.cta.href ? `<a class="nba-cta" href="${nba.cta.href}">${nba.cta.label}${I('chevron-right')}</a>` : `<button type="button" class="nba-cta" ${nba.cta.a}>${nba.cta.label}${I('chevron-right')}</button>`;
    const alt = nba.alt ? (nba.alt.href ? `<a class="nba-alt" href="${nba.alt.href}">${nba.alt.label}</a>` : `<button type="button" class="nba-alt" ${nba.alt.a}>${nba.alt.label}</button>`) : '';
    const x = nba.key === 'first' ? '' : `<button type="button" class="nba-x" data-action="nba:hide" data-sig="${esc(nbaSig(nba))}" aria-label="Fechar este aviso por hoje">${I('x')}</button>`;
    return `<section class="nba ${nba.tone}" aria-label="O que fazer agora" data-nba="${nba.key}">
      ${x}<div class="nba-art" aria-hidden="true">${Art.scene(nba.scene)}</div>
      <div class="nba-body">
        <span class="nba-tag">${I('zap')}${esc(nba.tag)}</span>
        <h2>${nba.title}</h2>
        <p>${nba.text}</p>
        <div class="nba-act">${cta}${alt}</div>
      </div>
    </section>`;
  }

  function balanceCard(s, t, mk, today, opts) {
    opts = opts || {};
    // evolução do saldo dia a dia (mini gráfico)
    let spark = '';
    if (opts.spark !== false) {
      const day = Number(today.slice(8));
      const byDay = new Array(day + 1).fill(0);
      Store.txInRange(`${mk}-01`, today).forEach((x) => { const d = Number(x.date.slice(8)); if (d <= day) byDay[d] += x.type === 'in' ? x.amount : -x.amount; });
      let acc = 0; const vals = [0];
      for (let d = 1; d <= day; d++) { acc += byDay[d]; vals.push(acc); }
      if (vals.some((v) => v !== 0) && day >= 2) spark = `<div class="hero-spark">${Art.spark(vals, { h: 40 })}</div>`;
    }
    // 6.4.25: só o Resumo filtrado em "Pessoal" fica sem a caixinha
    const personal = C.Ideas.scopeNow() === 'pessoal', noJar = personal, noCard = !!opts.noEye, jar = noJar ? 0 : C.Day.tax(mk);
    return `<section class="card balance hero" aria-label="Saldo do mês">
      <svg class="hero-deco" viewBox="0 0 200 120" aria-hidden="true"><circle cx="170" cy="20" r="56" fill="#fff" opacity=".07"/><circle cx="196" cy="86" r="30" fill="#fff" opacity=".06"/><g opacity=".22" transform="translate(132 14) rotate(14)"><circle r="14" fill="none" stroke="#fff" stroke-width="3"/><text y="6" text-anchor="middle" font-family="system-ui,Arial" font-weight="900" font-size="17" fill="#fff">$</text></g><g opacity=".14" transform="translate(176 96) rotate(-10)"><circle r="10" fill="none" stroke="#fff" stroke-width="3"/></g></svg>
      <p class="eyebrow"><span>${opts.label || 'Sobrou em ' + U.monthName(mk) + ' (1º a ' + Number(U.monthRange(mk).to.slice(8)) + ')'}</span>
        ${opts.noEye ? '' : `<button type="button" class="eye-btn" data-action="pref:hide" aria-label="${s.profile.hideValues ? 'Mostrar valores' : 'Esconder valores'}" aria-pressed="${!!s.profile.hideValues}">${I(s.profile.hideValues ? 'eye-off' : 'eye')}</button>`}
      </p>
      <p class="big cu ${t.net - jar < 0 ? 'neg' : ''}">${$m(t.net - jar)}</p>
      <button type="button" class="why-link" data-action="why:open" data-k="sobrou" data-mk="${mk}">De onde vem esse número?</button>
      ${noCard ? '' : C.Day.card(mk, t, { personal })}
      ${opts.spark === false ? '' : spark}
      <div class="split">
        <div class="in"><span class="dot">${I('trending-up')}</span><span class="sp-t"><small>Entrou</small><b>${$m(t.in)}</b></span></div>
        <div class="out"><span class="dot">${I('trending-down')}</span><span class="sp-t"><small>Saiu</small><b>${$m(t.out)}</b></span></div>
      </div>
      ${t.saved !== 0 ? `<p class="saved-note">${I('target')} ${t.saved < 0 ? `Tirado das metas: ${$m(-t.saved)} <small class="saved-hint">· voltou para o seu dinheiro do mês</small>` : `Guardado nas metas: ${$m(t.saved)} <small class="saved-hint">· dinheiro seu, não é gasto</small>`}</p>` : ''}
      ${opts.forecast === false ? '' : C.Ideas.forecastLine(mk, today, t.net - (noJar ? 0 : C.Day.extra(mk)))}
      ${opts.note === false ? '' : `<p class="calc-note"><b>Entrou − Saiu − Guardado${jar ? ' − Caixinha do imposto' : ''} = Sobrou</b><small>Só conta este mês.</small></p>`}
      ${opts.extra || ''}
    </section>`;
  }


  /* 6.5.5: "Primeiros passos" é uma caixa que abre e fecha. Começa aberta só para quem ainda não fez nenhum passo; depois lembra a escolha. */
  const STEPS_KEY = 'cad:steps-open';
  function stepsCard(s, steps) {
    const done = steps.filter((x) => x.done).length;
    const saved = Store.kvGet(STEPS_KEY, null);
    const open = saved === '1' || (saved === null && done === 0);
    return `<details class="card steps" data-steps ${open ? 'open' : ''}>
      <summary class="steps-head">${Art.ring(done / steps.length, { size: 56, stroke: 7, color: 'var(--gold)', cls: 'sm', center: `<b>${done}/${steps.length}</b>` })}
        <span class="steps-t"><b>Primeiros passos</b><small>${done} de ${steps.length} feitos · toque para ${open ? 'fechar' : 'abrir'}</small></span><span class="steps-chev" aria-hidden="true"></span></summary>
      <div class="list">${steps.map((x) => `<button type="button" class="step ${x.done ? 'done' : ''}" ${x.done ? 'disabled' : x.a}>
        <span class="st-ck">${x.done ? I('check') : I(x.icon)}</span>
        <span class="row-main"><b>${x.title}</b><small>${x.done ? 'Feito!' : x.sub}</small></span>
        ${x.done ? '' : I('chevron-right', 'go')}
      </button>`).join('')}</div>
    </details>`;
  }
  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (d && d.matches && d.matches('details[data-steps]')) { try { Store.kvSet(STEPS_KEY, d.open ? '1' : '0', true); } catch (err) { /* ignore */ } const sm = d.querySelector('.steps-t small'); if (sm) sm.textContent = sm.textContent.replace(/toque para (abrir|fechar)/, 'toque para ' + (d.open ? 'fechar' : 'abrir')); }
  }, true);

  function journeyCard(s) {
    const st = Game.streak(s);
    const lvl = Game.levelFor(s.game.xp);
    const days = new Set(s.game.days || []);
    const today = U.today();
    const wk = [];
    for (let i = 6; i >= 0; i--) { const iso = U.addDays(today, -i); const d = U.parseISO(iso); wk.push({ iso, on: days.has(iso), now: i === 0, l: 'DSTQQSS'[d.getDay()] }); }
    const nextAch = Game.ACHIEVEMENTS.find((a) => !s.game.achievements[a.id]);
    /* 6.4.30: app único — o texto do progresso é sempre curto (2 linhas). */
    const xpNotes = `<p class="hint xp-note"><b>Nível</b> mostra o quanto você já usou o app.</p>
      <p class="hint xp-note"><b>Sequência</b> é quantos dias seguidos você anotou alguma coisa.</p>`;
    return `<section class="card journey" aria-label="Seu progresso">
      <div class="j-top">
        ${Art.levelBadge(lvl.level, { cls: 'j-badge' })}
        <div class="j-info"><b>Nível ${lvl.level} · ${esc(lvl.title)}</b><small>${lvl.into} de ${lvl.span} XP para o nível ${lvl.level + 1}</small>${UI.progressBar(lvl.progress)}</div>
      </div>
      ${xpNotes}
      <div class="week" role="img" aria-label="Dias em que você anotou na última semana">
        ${wk.map((d) => `<span class="wd ${d.on ? 'on' : ''} ${d.now ? 'now' : ''}"><i>${d.on ? I('flame') : ''}</i><small>${d.l}</small></span>`).join('')}
      </div>
      <p class="j-msg">${st.loggedToday ? `${I('check-circle')} Sequência garantida hoje: <b>${st.count} ${plural(st.count, 'dia', 'dias')}</b>` : st.atRisk ? `${I('alert')} Anote algo hoje para manter seus <b>${st.count} ${plural(st.count, 'dia', 'dias')}</b>.` : `${I('sprout')} Anote hoje para começar uma sequência.`}</p>
      ${nextAch ? `<p class="j-next">${I('trophy')}<span>Próxima conquista: <b>${esc(nextAch.title)}</b> · ${esc(nextAch.desc)}</span></p>` : ''}
    </section>`;
  }

  function billsStrip(open, today) {
    const list = open.slice(0, 8);
    if (!list.length) return '';
    return `<section aria-label="Próximas contas">
      ${sectionHead('calendar', 'Próximas contas', '<a class="link" href="#/contas">Ver todas</a>')}
      <div class="strip">${list.map((b) => {
        const n = U.diffDays(today, b.dueDate), recv = b.kind === 'receive';
        const tone = n < 0 ? 'bad' : n <= 3 ? 'warn' : 'ok';
        const lbl = n < -1 ? `${-n} dias de atraso` : n === -1 ? 'Venceu ontem' : n === 0 ? 'Vence hoje' : n === 1 ? 'Amanhã' : `Em ${n} dias`;
        return `<article class="bcard ${tone}">
          <button type="button" class="bc-top" data-action="bill:open" data-id="${esc(b.id)}" aria-label="Abrir ${esc(b.title)}">
            <span class="row-ico cat" style="--cat:${recv ? '#16a34a' : n < 0 ? '#ef4444' : '#3b82f6'}">${I(recv ? 'banknote' : 'receipt')}</span>
            <span class="badge ${tone}">${lbl}</span>
          </button>
          <b class="bc-t">${esc(b.title)}</b>
          <span class="bc-a ${recv ? 'pos' : ''}">${recv ? '+' : ''}${UI.money(b.amount)}</span>
          <button type="button" class="btn primary small block" data-action="bill:settle" data-id="${esc(b.id)}">${I('check')} ${recv ? 'Recebi' : 'Paguei'}</button>
        </article>`;
      }).join('')}</div>
    </section>`;
  }

  function budgetGoal(s, spent) {
    const b = s.profile.budget || 0;
    let c1;
    if (!b) {
      c1 = `<article class="card mini"><div class="mini-top"><span class="mini-ic">${I('wallet')}</span><b>Limite do mês</b></div><p class="hint exp-t">Quanto você quer gastar no mês? Eu aviso quando chegar perto.</p><button type="button" class="btn ghost small block" ${act('budget:edit')}>Definir limite</button></article>`;
    } else {
      const r = spent / b, left = b - spent;
      const col = r >= 1 ? 'var(--red)' : r >= 0.8 ? 'var(--gold)' : 'var(--green)';
      c1 = `<article class="card mini"><div class="mini-top"><span class="mini-ic">${I('wallet')}</span><b>Limite do mês</b></div>
        <div class="mini-ring">${Art.ring(r, { size: 84, stroke: 10, color: col, center: `<b>${Math.round(r * 100)}%</b>` })}</div>
        <p class="hint ${r >= 1 ? 'neg' : ''}"><b>${left >= 0 ? 'Pode gastar ' + U.formatMoney(left) : 'Passou ' + U.formatMoney(-left)}</b></p>
        <button type="button" class="link" ${act('budget:edit')}>Mudar limite</button></article>`;
    }
    const g = s.goals.find((x) => !x.biz && !x.doneAt);
    let c2;
    if (!g) {
      c2 = `<article class="card mini"><div class="mini-top"><span class="mini-ic gold">${I('target')}</span><b>Metas</b></div><p class="hint exp-t">Meta é um cofrinho com nome e valor. Crie a sua primeira!</p><button type="button" class="btn ghost small block" ${act('goal:new')}>Criar meta</button></article>`;
    } else {
      const r = g.saved / g.target;
      c2 = `<article class="card mini"><div class="mini-top"><span class="mini-ic gold">${I('target')}</span><b>${esc(g.title)}</b></div>
        <div class="mini-ring">${Art.ring(r, { size: 84, stroke: 10, color: 'var(--gold)', center: `<b>${Math.floor(r * 100)}%</b>` })}</div>
        <p class="hint"><b>Faltam ${U.formatMoney(Math.max(0, g.target - g.saved))}</b></p>
        <button type="button" class="btn primary small block" ${act('goal:deposit', `data-id="${esc(g.id)}"`)}>${I('plus')} Guardar</button></article>`;
    }
    return `<div class="two-cards">${c1}${c2}</div>`;
  }

  /** 6.4.29: quem já usava o app e não dá para deduzir o modo vê este cartão uma vez só. */
  function modeAskCard() {
    const p = Store.get().profile;
    if (p.sells !== null || p.modeAsked || Store.sellsOn()) return '';
    return `<section class="card mode-ask" aria-label="Como você usa o Caderninho?">
      <p><b>Como você usa o Caderninho?</b></p>
      <div class="actions">
        <button type="button" class="btn primary small grow" data-action="mode:set" data-v="pessoal">${I('user')} Uso pessoal</button>
        <button type="button" class="btn primary small grow" data-action="mode:set" data-v="negocio">${I('briefcase')} Tenho um pequeno negócio</button>
      </div>
      <button type="button" class="link" data-action="mode:later">Depois</button>
    </section>`;
  }

  /** Início: um começo só (anotar o que saiu / entrou) e o resto mais abaixo, sem repetir. */
  /* 6.5.13: "Meu Início" — a pessoa escolhe quais cartões aparecem. O resto (saldo, Saiu/Entrou, avisos de conta) fica sempre. */
  const HOME_BLOCKS = [
    { id: 'repeat', label: 'Anotar de novo hoje', sub: 'Os botões do que você repete (café, ônibus…).' },
    { id: 'guide', label: 'Dicas e próximos passos', sub: 'Avisos de conta atrasada ou vencendo continuam aparecendo.' },
    { id: 'bills', label: 'Contas que vencem', sub: 'A tirinha com as próximas contas.' },
    { id: 'goal', label: 'Limite e metas do mês', sub: 'O cartão com o limite de gastos e o cofrinho.' },
    { id: 'recent', label: 'Últimas anotações', sub: 'As 3 anotações mais recentes.' },
  ];
  function homeHidden() {
    let v = null; try { v = JSON.parse(Store.kvGet('cad:home-hide', 'null')); } catch (e) { v = null; }
    return new Set(Array.isArray(v) ? v.filter((x) => HOME_BLOCKS.some((b) => b.id === x)) : []);
  }
  C.Actions['home:custom'] = () => {
    const draw = () => {
      const hid = homeHidden();
      return `<div class="why-sheet" data-nogl><p class="hint">Desligue o que você não usa. Nada é apagado: é só esconder, e dá para ligar de novo quando quiser.</p>
        <div class="hc-list">${HOME_BLOCKS.map((b) => `<label class="check hc-row"><input type="checkbox" data-hc="${b.id}" ${hid.has(b.id) ? '' : 'checked'}><span><b>${b.label}</b><small>${b.sub}</small></span></label>`).join('')}</div>
        <p class="hint">Sempre aparecem: o saldo do mês e os botões Saiu / Entrou.</p>
        <button type="button" class="btn ghost small" data-hc-all ${hid.size ? '' : 'disabled'}>Mostrar tudo de novo</button></div>`;
    };
    UI.openSheet({ title: 'Escolher o que aparece na Início', html: draw(), onMount(body) {
      const bind = () => {
        body.querySelectorAll('[data-hc]').forEach((i) => i.addEventListener('change', () => {
          const hid = homeHidden(); if (i.checked) hid.delete(i.dataset.hc); else hid.add(i.dataset.hc);
          Store.kvSet('cad:home-hide', JSON.stringify([...hid])); C.App.render();
          const id = i.dataset.hc; body.firstElementChild.outerHTML = draw(); bind();
          const again = body.querySelector(`[data-hc="${id}"]`); if (again) again.focus();
        }));
        const all = body.querySelector('[data-hc-all]');
        if (all) all.addEventListener('click', () => { Store.kvSet('cad:home-hide', '[]'); C.App.render(); body.firstElementChild.outerHTML = draw(); bind(); });
      };
      bind();
    } });
  };
  function homeRender() {
    const s = Store.get();
    const hide = homeHidden();
    const today = U.today();
    const mk = U.monthKey(today);
    const range = U.monthRange(mk);
    const monthTx = Store.txInRange(range.from, range.to);
    const sc = C.Ideas.scopeNow(); /* 6.5.0: Pessoal | Negócio | Consolidado vale para tudo da Início */
    const t = Store.totals(C.Ideas.scope(monthTx));
    const spentP = sc === 'all' || sc === 'pessoal' ? Store.totals(monthTx.filter((x) => !x.biz)).out : 0;
    const name = s.profile.name ? esc(U.firstName(s.profile.name)) : '';
    const inScope = (b) => sc === 'all' || (sc === 'negocio') === !!b.biz;
    const open = Store.openBills().filter(inScope);
    const steps = setup(s);
    const stepsDone = steps.every((x) => x.done);
    const recent = Store.recentTx(60).filter((x) => sc === 'all' || (sc === 'negocio') === !!x.biz).slice(0, 3);
    const balLabel = !C.Ideas.scopeVisible() ? null : sc === 'negocio' ? 'Sobrou no negócio em ' + U.monthName(mk) : sc === 'pessoal' ? 'Sobrou do seu dinheiro pessoal em ' + U.monthName(mk) : 'Sobrou (pessoal + negócio) em ' + U.monthName(mk);
    const hr = new Date().getHours();
    const hi = hr < 12 ? 'Bom dia' : hr < 18 ? 'Boa tarde' : 'Boa noite';
    /* 6.5.0: UM cartão de orientação por vez, nesta ordem: 1) pergunta única do modo, 2) urgente (conta atrasada, vencendo, cobrança, limite),
       3) primeiros passos, 4) dica da semana, 5) próximo passo sugerido. Nunca vários ao mesmo tempo. */
    const nba = nextAction(s, { today, open, name, t, spentP, bizOnly: sc === 'negocio' });
    const urgent = ['overdue', 'soon', 'charge', 'budget'].includes(nba.key);
    const ask = modeAskCard();
    const tip = C.Learn ? C.Learn.card() : '';
    const nbaOff = nbaHidden(nba);
    const guide0 = ask || ((urgent || nba.key === 'first') && !nbaOff ? nbaCard(nba) : !stepsDone ? stepsCard(s, steps) : tip || (nbaOff ? '' : nbaCard(nba)));
    const guide = hide.has('guide') && !ask && !(urgent && !nbaOff) ? '' : guide0; /* avisos urgentes nunca somem */
    const repeatRow = () => {
      const list = hide.has('repeat') ? [] : C.Ideas.usualRepeats(2); if (!list.length) return '';
      return `<div class="rep-row" role="group" aria-label="Anotar de novo hoje"><span class="rep-l">Anotar de novo hoje</span><div class="rep-chips">${list.map((t) => { const ci = Store.categoryInfo(t.type, t.category); return `<button type="button" class="rep-chip ${t.type}" ${act('tx:repeat', 'data-id="' + esc(t.id) + '"')} aria-label="Anotar de novo hoje: ${esc(t.note || ci.label)}, ${U.formatMoney(t.amount)}">${I('repeat')}<span class="rep-t">${esc(t.note || ci.label)}</span><b>${t.type === 'in' ? '+' : '−'}${U.formatMoney(t.amount)}</b></button>`; }).join('')}</div></div>`;
    };
    const T = (cls, icon, label, a) => `<button type="button" class="qt ${cls}" ${a}><span class="qt-ic">${I(icon)}</span><span class="qt-l">${label}</span></button>`;
    const start = `<section class="start" aria-label="Por onde começar">
      <div class="quick-tiles start-tiles" role="group" aria-label="Anotar" style="grid-template-columns:repeat(2,1fr)">
        ${T('out', 'minus', 'Saiu dinheiro', act('tx:new', 'data-type="out"'))}
        ${T('in', 'plus', 'Entrou dinheiro', act('tx:new', 'data-type="in"'))}
      </div>
      ${repeatRow()}
      ${recent.length ? '' : `<p class="hint exp-t start-hint">Toque num botão, digite o valor e salve. É rapidinho.</p><p class="demo-link"><button type="button" class="link" ${act('demo:load')}>Ou veja o app com dados de exemplo</button></p>`}
    </section>`;
    return `<div class="home-top"><h1 class="home-hi">${hi}${name ? ', ' + name : ''}</h1>
      <button type="button" class="icon-btn help-btn" data-action="v2:help" aria-label="O que cada tela faz">${I('info')}</button></div>
      ${balanceCard(s, t, mk, today, Object.assign({ spark: false, forecast: false, note: false }, balLabel ? { label: balLabel } : {}))}
      ${start}
      ${guide}
      ${hide.has('bills') || (['overdue', 'soon', 'charge', 'bill'].includes(nba.key) && guide.includes('nba')) ? '' : billsStrip(open, today)}
      ${hide.has('goal') || sc === 'negocio' || (!s.profile.budget && !s.goals.some((g) => !g.biz && !g.doneAt)) ? '' : budgetGoal(s, spentP)}
      ${recent.length && !hide.has('recent') ? `<section class="card" aria-label="Últimas anotações">${sectionHead('book', 'Últimas anotações', '<a class="link" href="#/lancamentos">Ver tudo</a>')}<div class="list">${recent.map((x) => txRow(x)).join('')}</div></section>` : ''}
      <p class="home-custom"><button type="button" class="link" data-action="home:custom">Escolher o que aparece aqui</button></p>`;
  }
  C.Views.home = { render: homeRender, journeyCard };

  /* ---------- Ajuda: "O que cada tela faz" ---------- */
  C.Actions['v2:help'] = () => {
    const R = (href, icon, color, t, d) => `<a class="help-row" href="${href}"><span class="row-ico cat" style="--cat:${color}">${I(icon)}</span><span class="row-main"><b>${t}</b><small class="wrap">${d}</small></span>${I('chevron-right', 'go')}</a>`;
    UI.openSheet({
      title: 'O que cada tela faz',
      html: `<div class="help-tim">${Art.tim({ mood: 'happy', pose: 'wave', cls: 't-float', feet: false })}<p>Eu sou o <b>Tim</b>. Toque numa tela para ir até ela:</p></div>
        <div class="help-list">
          ${R('#/home', 'home', '#1f7a4d', 'Início', 'O que fazer agora, saldo do mês e atalhos.')}
          ${R('#/lancamentos', 'notebook', '#3b82f6', 'Ganhos e gastos', 'Tudo que entrou e saiu, dia a dia.')}
          ${R('#/contas', 'receipt', '#ef4444', 'Contas', 'O que você vai pagar e o que vão te pagar.')}
          ${R('#/resumo', 'chart', '#8b5cf6', 'Resumo', 'Gráficos: para onde foi o seu dinheiro.')}
          ${R('#/metas', 'target', '#f59e0b', 'Metas', 'Cofrinhos para os seus sonhos.')}
        </div>
        ${UI.help('O botão <b>+</b> dourado, no canto, abre o menu para anotar uma entrada, uma saída ou uma conta de qualquer tela.', { tone: 'tip', force: true })}`,
    });
  };

  /* 6.4.29: escolha do modo (pessoal ou negócio) — no cartão da Início e no Perfil. Nada se perde na troca. */
  C.Actions['mode:set'] = (el) => {
    const biz = el.dataset.v === 'negocio';
    Store.setProfile({ sells: biz, modeAsked: true });
    UI.toast(biz ? 'Modo negócio ligado. As funções de venda apareceram.' : 'Modo pessoal ligado.', 'success');
    C.App.render();
  };
  C.Actions['mode:later'] = () => { Store.setProfile({ modeAsked: true }); C.App.render(); };

  /* ======================================================================
     ANOTAÇÕES
     ====================================================================== */
  const tl = { month: null, filter: 'all', q: '' };
  /* 6.5.12: Meus filtros — atalhos que ligam de uma vez o lado (pessoal/negócio), o tipo e a busca. Ficam guardados e vão para outros aparelhos. */
  const SF = {
    defaults: {
      tx: [{ id: 'd1', name: 'Só negócio neste mês', ctx: 'negocio', f: 'all' }, { id: 'd2', name: 'Só o que saiu neste mês', f: 'out' }],
      bill: [{ id: 'd1', name: 'Só o que falta pagar', f: 'pay' }, { id: 'd2', name: 'Só o que vão me pagar', f: 'receive' }],
    },
    list(k) {
      let v = null; try { v = JSON.parse(Store.kvGet('cad:flt:' + k, 'null')); } catch (e) { v = null; }
      return Array.isArray(v) ? v.filter((x) => x && typeof x.name === 'string') : SF.defaults[k].map((x) => Object.assign({}, x));
    },
    save(k, arr) { Store.kvSet('cad:flt:' + k, JSON.stringify(arr)); },
    cur(k) { return k === 'tx' ? { f: tl.filter, q: (tl.q || '').trim() } : { f: bl.filter, q: '' }; },
    name(k, cur) {
      const sc = C.Ideas.scopeNow(), vis = C.Ideas.scopeVisible(), parts = [];
      if (vis && sc !== 'all') parts.push(sc === 'negocio' ? 'Só negócio' : 'Só pessoal');
      const m = k === 'tx' ? { in: 'Só o que entrou', out: 'Só o que saiu', meta: 'Só o guardado' } : { pay: 'Só o que falta pagar', receive: 'Só o que vão me pagar' };
      if (m[cur.f]) parts.push(m[cur.f]);
      if (cur.q) parts.push('“' + cur.q + '”');
      return (parts.join(' · ') || 'Meu filtro') + (k === 'tx' && !cur.q ? ' neste mês' : '');
    },
    inner(k) {
      const sc = C.Ideas.scopeNow(), vis = C.Ideas.scopeVisible(), cur = SF.cur(k), list = SF.list(k);
      const same = (f) => (f.f || 'all') === cur.f && (f.q || '') === cur.q && (!f.ctx || !vis || f.ctx === sc);
      const chips = list.map((f, i) => ({ f, i })).filter((x) => !x.f.ctx || vis).map(({ f, i }) => {
        const on = same(f);
        return `<span class="flt-chip ${on ? 'active' : ''}"><button type="button" class="flt-go" data-action="flt:apply" data-s="${k}" data-i="${i}" aria-pressed="${on}">${esc(f.name)}</button><button type="button" class="flt-x" data-action="flt:del" data-s="${k}" data-i="${i}" aria-label="Tirar o filtro ${esc(f.name)}">×</button></span>`;
      });
      const plain = cur.f === 'all' && !cur.q && (!vis || sc === 'all');
      const dup = list.some(same);
      const save = !plain && !dup && list.length < 6 ? `<button type="button" class="flt-save" data-action="flt:save" data-s="${k}">＋ Salvar este filtro</button>` : '';
      return chips.length || save ? `<span class="rep-l">Meus filtros</span><div class="rep-chips">${chips.join('')}${save}</div>` : '';
    },
    row(k) { return `<div class="flt-row" id="flt-${k}" role="group" aria-label="Meus filtros">${SF.inner(k)}</div>`; },
    refresh(k) { const e = document.getElementById('flt-' + k); if (e) e.innerHTML = SF.inner(k); },
  };
  C.Actions['flt:apply'] = (el) => {
    const k = el.dataset.s, f = SF.list(k)[Number(el.dataset.i)]; if (!f) return;
    if (f.ctx && C.Ideas.scopeVisible() && f.ctx !== C.Ideas.scopeNow()) Store.setProfile({ ctx: f.ctx });
    if (k === 'tx') { tl.filter = f.f || 'all'; tl.q = f.q || ''; tl.month = null; } else { bl.filter = f.f || 'all'; }
    C.App.render();
  };
  C.Actions['flt:save'] = (el) => {
    const k = el.dataset.s, cur = SF.cur(k), sc = C.Ideas.scopeNow(), vis = C.Ideas.scopeVisible();
    const list = SF.list(k).slice(); if (list.length >= 6) { UI.toast('Já são 6 filtros. Tire um para salvar outro.', 'info'); return; }
    const f = { id: U.uid(), name: SF.name(k, cur), f: cur.f }; if (cur.q) f.q = cur.q; if (vis && sc !== 'all') f.ctx = sc;
    list.push(f); SF.save(k, list); UI.toast('Filtro salvo: ' + f.name, 'success'); SF.refresh(k);
  };
  C.Actions['flt:del'] = (el) => {
    const k = el.dataset.s, list = SF.list(k).slice(), i = Number(el.dataset.i), gone = list.splice(i, 1)[0]; if (!gone) return;
    const before = SF.list(k); SF.save(k, list); SF.refresh(k);
    UI.toast('Filtro tirado', 'info', { action: { label: 'Desfazer', run: () => { SF.save(k, before); SF.refresh(k); } } });
  };
  const TFILTERS = [{ id: 'all', label: 'Tudo' }, { id: 'in', label: 'Entrou' }, { id: 'out', label: 'Saiu' }, { id: 'meta', label: 'Guardado' }];
  const matchF = (t, f) => (f === 'all') || (f === 'in' && t.type === 'in' && t.category !== 'meta') || (f === 'out' && t.type === 'out' && t.category !== 'meta') || (f === 'meta' && t.category === 'meta');
  /* 6.5.9: a busca olha o nome, a categoria e o valor (ex.: 80, 80,50 ou R$ 1.200), em todos os meses */
  const qNorm = () => U.stripAccents(tl.q || '').toLowerCase().trim();
  function qAmount(q) {
    let n = q.replace(/r\$|\s/g, '');
    if (/^\d+\.\d{1,2}$/.test(n)) n = n.replace('.', ',');          // 80.50 = 80,50
    n = n.replace(/\./g, '');                                          // 1.200 = 1200
    return /^\d+(,\d{0,2})?$/.test(n) ? n : null;
  }
  function txMatchQ(t, q) {
    const label = Store.categoryInfo(t.type, t.category).label;
    if (U.stripAccents((t.note || '') + ' ' + label + (t.biz ? ' negocio' : '')).toLowerCase().includes(q)) return true;
    const n = qAmount(q); if (n == null) return false;
    const v = (t.amount / 100).toFixed(2).replace('.', ',');
    return n.includes(',') ? v.startsWith(n) : v.split(',')[0] === n;
  }
  function txFiltered(list) {
    const q = qNorm();
    return list.filter((t) => matchF(t, tl.filter) && (!q || txMatchQ(t, q)));
  }
  /** Com algo digitado na busca, procura em todos os meses; sem busca, só no mês aberto. */
  function txSource() {
    if (qNorm()) return C.Ideas.scope(Store.txInRange('0000-01-01', '9999-12-31'));
    const r = U.monthRange(tl.month || U.monthKey(U.today()));
    return C.Ideas.scope(Store.txInRange(r.from, r.to));
  }
  function txHeading(iso) {
    const y = Number(String(iso).slice(0, 4)), cur = new Date().getFullYear();
    return U.dayHeading(iso) + (y !== cur ? ' de ' + y : '');
  }
  function txListHTML(all) {
    const list = txFiltered(all), searching = !!qNorm();
    if (!list.length) {
      const filt = tl.q || tl.filter !== 'all';
      return `<section class="card">${filt ? empty('search', 'Nada encontrado', searching ? 'Não achei em nenhum mês. Tente outra palavra, a categoria ou um valor, como 80 ou 80,50.' : 'Nada encontrado com o filtro ligado. Toque em “Tudo” para limpar o filtro ou tente outra palavra.') : empty('notebook', 'Nenhuma anotação neste mês', 'Anote o que entrou e o que saiu. Leva 5 segundos e já rende pontos.', `<button type="button" class="btn primary" ${act('tx:new', 'data-type="out"')}>${I('minus')} Saiu</button><button type="button" class="btn ghost" ${act('tx:new', 'data-type="in"')}>${I('plus')} Entrou</button>`)}</section>`;
    }
    const groups = [];
    list.forEach((t) => { const g = groups[groups.length - 1]; if (g && g.date === t.date) g.items.push(t); else groups.push({ date: t.date, items: [t] }); });
    let head0 = '';
    if (searching) {
      const tt0 = Store.totals(list), n0 = list.length;
      head0 = `<p class="sr-info" role="status"><b>${n0} ${n0 === 1 ? 'resultado' : 'resultados'}</b> em todos os meses${tt0.in ? ` · entrou <span class="pos">${UI.money(tt0.in)}</span>` : ''}${tt0.out ? ` · saiu <span class="neg">${UI.money(tt0.out)}</span>` : ''}</p>`;
    }
    return head0 + groups.map((g) => {
      const tt = Store.totals(g.items), net = tt.in - tt.out;
      return `<section class="card daycard"><div class="day-head"><span>${txHeading(g.date)}</span><span class="num ${net < 0 ? 'neg' : net > 0 ? 'pos' : ''}">${g.items.length < 2 ? '' : net !== 0 || tt.saved === 0 ? (net > 0 ? '+' : '') + UI.money(net) : ''}${tt.saved !== 0 ? `<span class="saved-tag">${tt.saved > 0 ? 'guardou ' : 'retirou '}${UI.money(Math.abs(tt.saved))}</span>` : ''}</span></div><div class="list">${groupTx(g.items).map((x) => (x._grp ? grpTxRow(x) : txRow(x, { date: false }))).join('')}</div></section>`;
    }).join('');
  }
  function txRender() {
    const nowKey = U.monthKey(U.today());
    const mk = tl.month || (tl.month = nowKey);
    const r = U.monthRange(mk);
    const all = C.Ideas.scope(Store.txInRange(r.from, r.to));
    const t = Store.totals(all);
    const counts = {}; TFILTERS.forEach((f) => { counts[f.id] = all.filter((x) => matchF(x, f.id)).length; });
    /* 6.5.4: igual à Início: no contexto Pessoal não se tira a caixinha do imposto (ela é do negócio) */
    const net = t.net - (C.Ideas.scopeNow() === 'pessoal' ? 0 : C.Day.tax(mk));
    return `${head('Ganhos e gastos', 'Tudo o que entrou e saiu, dia a dia.')}
      <div class="month-nav">
        <button type="button" class="icon-btn" ${act('v2:tx-month', 'data-n="-1"')} aria-label="Mês anterior">${I('chevron-left')}</button>
        <b>${U.monthLabelFull(mk)}</b>
        <button type="button" class="icon-btn" ${act('v2:tx-month', 'data-n="1"')} aria-label="Próximo mês" ${mk >= nowKey ? 'disabled' : ''}>${I('chevron-right')}</button>
      </div>
      <section class="card sumcard">
        <div class="sum-grid">
          <div class="sg in"><span class="sg-ic">${I('trending-up')}</span><small>Entrou</small><b class="cu">${$m(t.in)}</b></div>
          <div class="sg out"><span class="sg-ic">${I('trending-down')}</span><small>Saiu</small><b class="cu">${$m(t.out)}</b></div>
          <div class="sg net"><span class="sg-ic">${I('wallet')}</span><small>Sobrou</small><b class="cu ${net < 0 ? 'neg' : ''}">${$m(net)}</b></div>
        </div>
        ${flow(t.in, t.out + t.saved, 'var(--green)', 'var(--coral)')}
      </section>
      <label class="search">${I('search')}<input type="search" id="txSearch2" placeholder="Procurar por nome, valor ou categoria" aria-label="Procurar anotação por nome, valor ou categoria" enterkeyhint="search" value="${esc(tl.q)}" autocomplete="off"></label>
      <div class="filters" role="group" aria-label="Filtrar anotações">
        ${TFILTERS.filter((f) => f.id !== 'meta' || counts.meta > 0 || tl.filter === 'meta').map((f) => `<button type="button" class="pill ${tl.filter === f.id ? 'active' : ''}" ${act('v2:tx-filter', `data-filter="${f.id}"`)} aria-pressed="${tl.filter === f.id}">${f.label}<i class="n">${counts[f.id]}</i></button>`).join('')}
      </div>
      ${SF.row('tx')}
      <div id="txList2" class="stack">${txListHTML(txSource())}</div>`;
  }
  C.Actions['v2:tx-month'] = (el) => {
    const now = U.monthKey(U.today());
    const next = U.shiftMonth(tl.month || now, Number(el.dataset.n));
    if (next > now) return;
    tl.month = next; C.App.render();
  };
  C.Actions['v2:tx-filter'] = (el) => { tl.filter = el.dataset.filter; C.App.render(); };
  document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'txSearch2') {
      tl.q = e.target.value;
      clearTimeout(tl._t);
      tl._t = setTimeout(() => {      // espera o dedo parar de digitar
        const box = document.getElementById('txList2');
        if (box) { box.innerHTML = txListHTML(txSource()); C.Icons.hydrate(box); SF.refresh('tx'); }
      }, 120);
    }
  });
  C.Views.lancamentos = { render: txRender, resetFilters() { tl.q = ''; tl.filter = 'all'; tl.month = null; } };

  /* ======================================================================
     CONTAS
     ====================================================================== */
  const bl = { filter: 'all', tab: 'contas' };
  const BFILTERS = [{ id: 'all', label: 'Todas' }, { id: 'pay', label: 'A pagar' }, { id: 'receive', label: 'A receber' }];
  /** Compras parceladas: mostra as parcelas dos próximos 30 dias e a próxima de cada compra; as outras ficam escondidas (+N). */
  const instMore = new Map();
  function visInst(list, today) {
    instMore.clear();
    const all = Store.openBills().filter((b) => b.inst);
    const first = new Map();
    all.forEach((b) => { if (!first.has(b.inst.g)) first.set(b.inst.g, b.id); });
    const seen = (b) => U.diffDays(today, b.dueDate) <= 30 || first.get(b.inst.g) === b.id;
    const vis = list.filter((b) => !b.inst || seen(b));
    const hidden = new Map();
    all.forEach((b) => { if (!seen(b)) hidden.set(b.inst.g, (hidden.get(b.inst.g) || 0) + 1); });
    const last = new Map();
    vis.forEach((b) => { if (b.inst) last.set(b.inst.g, b.id); });
    hidden.forEach((n, g) => { if (last.get(g)) instMore.set(last.get(g), n); });
    return vis;
  }
  /* ---- Parcelamentos: visão por compra (v6.4) ---- */
  function instGroups() {
    const m = new Map();
    Store.get().bills.filter((b) => b.inst).forEach((b) => { if (!m.has(b.inst.g)) m.set(b.inst.g, []); m.get(b.inst.g).push(b); });
    return Array.from(m.entries()).map(([g, list]) => {
      list.sort((a, c) => a.inst.n - c.inst.n);
      const open = list.filter((b) => b.status === 'open');
      return { g, list, open, paid: list.length - open.length, title: list[0].title, of: list[0].inst.of, next: open[0] || null, left: U.sum(open, (b) => b.amount), total: U.sum(list, (b) => b.amount) };
    });
  }
  function instSection(today) {
    const gs = instGroups().filter((x) => x.open.length).sort((a, c) => a.next.dueDate.localeCompare(c.next.dueDate));
    if (!gs.length) return '';
    return `${sectionHead('repeat', 'Parcelamentos')}<section class="card list inst-list">${gs.map((x) => {
      const pct = Math.round((x.paid / x.of) * 100);
      return `<button type="button" class="row inst-card" data-action="inst:open" data-id="${esc(x.g)}"><span class="bill-img" aria-hidden="true">${C.Things.forTitle(x.title, { fallback: true })}</span><span class="row-main"><b>${esc(x.title)}</b><small>${x.paid} de ${x.of} pagas · próxima ${U.formatDate(x.next.dueDate)}</small><span class="ibar" aria-hidden="true"><i style="width:${pct}%"></i></span></span><span class="amount out">${UI.money(x.left)}<small>faltam</small></span></button>`;
    }).join('')}</section>`;
  }
  /** Agrupa, na lista de resolvidas, as parcelas da mesma compra pagas no mesmo dia. */
  function groupDone(list) {
    const out = [], seen = new Map();
    list.forEach((b) => {
      if (!b.inst) { out.push(b); return; }
      const k = b.inst.g + '|' + b.paidAt;
      if (seen.has(k)) { const p = seen.get(k); p._grp.push(b); p.amount += b.amount; return; }
      const p = Object.assign({}, b, { _grp: [b], _g: b.inst.g });
      seen.set(k, p); out.push(p);
    });
    return out;
  }
  function doneRow(b) {
    const recv = b.kind === 'receive';
    const ico = `<span class="row-ico cat" style="--cat:#16a34a" aria-hidden="true">${I('check')}</span>`;
    if (b._grp && b._grp.length > 1) {
      const ns = b._grp.map((x) => x.inst.n).sort((a, c) => a - c);
      return `<button type="button" class="row" data-action="inst:open" data-id="${esc(b._g)}">${ico}<span class="row-main"><b>${esc(b.title)}</b><small>${ns.length} parcelas pagas (${ns[0]} a ${ns[ns.length - 1]} de ${b.inst.of}) · ${U.formatDate(b.paidAt)}</small></span><span class="amount out">${UI.money(b.amount)}</span></button>`;
    }
    const x = b._grp ? b._grp[0] : b;
    return `<button type="button" class="row" data-action="bill:open" data-id="${esc(x.id)}">${ico}<span class="row-main"><b>${esc(b.title)}</b><small>${recv ? 'Recebida' : 'Paga'} em ${U.formatDate(b.paidAt)}${b.inst ? ` · parcela ${b.inst.n}/${b.inst.of}` : ''}</small></span><span class="amount ${recv ? 'in' : 'out'}">${UI.money(b.amount)}</span></button>`;
  }
  function openInstSheet(gid) {
    const x = instGroups().find((y) => y.g === gid);
    if (!x) return;
    const today = U.today();
    const pct = Math.round((x.paid / x.of) * 100);
    const rows = x.list.map((b) => {
      const done = b.status === 'done', late = !done && U.diffDays(today, b.dueDate) < 0;
      const chip = done ? '<span class="tag ok">paga</span>' : late ? '<span class="tag bad">atrasada</span>' : '';
      return `<${done ? 'div' : 'button type="button" data-action="bill:open" data-id="' + esc(b.id) + '"'} class="row inst-row ${done ? 'done' : ''}"><span class="inst-n">${b.inst.n}/${b.inst.of}</span><span class="row-main"><b>${U.formatDate(b.dueDate)}</b><small>${done ? 'Paga em ' + U.formatDate(b.paidAt) : 'Vence em ' + U.formatDate(b.dueDate)}</small></span>${chip}<span class="amount out">${UI.money(b.amount)}</span></${done ? 'div' : 'button'}>`;
    }).join('');
    UI.openSheet({
      title: 'Parcelas',
      html: `<div class="inst-head"><span class="bill-img">${C.Things.forTitle(x.title, { fallback: true })}</span><div><b>${esc(x.title)}</b><small>${x.paid} de ${x.of} pagas · faltam ${U.formatMoney(x.left)} de ${U.formatMoney(x.total)}</small></div></div><div class="ibar big" aria-hidden="true"><i style="width:${pct}%"></i></div><div class="list inst-all">${rows}</div>`,
    });
  }
  C.Actions['inst:open'] = (el) => openInstSheet(el.dataset.id);


  function billCard(b, today) {
    const n = U.diffDays(today, b.dueDate), recv = b.kind === 'receive';
    const tone = n < 0 ? 'bad' : n <= 3 ? 'warn' : 'ok';
    const lbl = n < -1 ? `${-n} dias de atraso` : n === -1 ? 'Venceu ontem' : n === 0 ? 'Vence hoje' : n === 1 ? 'Vence amanhã' : n <= 7 ? `Em ${n} dias` : U.formatDate(b.dueDate).slice(0, 5);
    const who = recv && b.person ? ` · ${esc(b.person)}` : '';
    const img = recv ? '' : (b.inst ? C.Things.forTitle(b.title, { fallback: true }) : C.Things.forTitle(b.title));
    const itag = b.inst ? ` · parcela ${b.inst.n}/${b.inst.of}` : '';
    const more = instMore.get(b.id) ? ` · +${instMore.get(b.id)} depois` : '';
    return `<article class="card bill2 ${tone}">
      <button type="button" class="bill-top" data-action="bill:open" data-id="${esc(b.id)}" aria-label="Abrir ${esc(b.title)}">
        ${img ? `<span class="bill-img" aria-hidden="true">${img}</span>` : `<span class="row-ico cat" style="--cat:${recv ? '#16a34a' : n < 0 ? '#ef4444' : '#3b82f6'}" aria-hidden="true">${I(recv ? 'banknote' : 'receipt')}</span>`}
        <span class="row-main"><b>${esc(b.title)}${b.recurring ? ' <span class="tag">todo mês</span>' : ''}</b><small>${recv ? 'A receber' : 'A pagar'}${who}${b.biz ? ' · negócio' : ''} · ${U.formatDate(b.dueDate)}${itag}${more}</small></span>
        <span class="amount ${recv ? 'in' : 'out'}">${UI.money(b.amount)}</span>
      </button>
      <div class="b2-meta"><span class="badge ${tone}">${lbl}</span>${recv && b.lastChargeAt ? `<small class="hint">Cobrança enviada em ${U.formatDate(b.lastChargeAt)}</small>` : ''}</div>
      <div class="bill-actions">
        <button type="button" class="btn primary small grow" data-action="bill:settle" data-id="${esc(b.id)}">${I('check')} ${recv ? 'Recebi' : 'Paguei'}</button>
        ${recv ? `<button type="button" class="btn wa small grow" data-action="bill:charge" data-id="${esc(b.id)}">${I('message')} ${(() => { const st = C.Ideas.stage(b, today); return st && st.key === 'before' ? 'Avisar' : 'Cobrar'; })()}</button><button type="button" class="btn ghost small" data-action="pix:show" data-id="${esc(b.id)}" aria-label="Mostrar Pix">${I('qr')} Mostrar Pix</button>` : ''}
      </div>
    </article>`;
  }
  const bsection = (icon, title, items, today, cls, sum) => (items.length ? `${sectionHead(icon, `${title} <i class="n ${cls || ''}">${items.length}</i>`, sum ? `<b class="sh-sum">${sum}</b>` : '')}${items.map((b) => billCard(b, today)).join('')}` : '');

  function billsRender() {
    const today = U.today();
    /* 6.5.0: Contas segue o contexto global (Pessoal | Negócio | Consolidado). Só lista e cobranças aqui; ferramentas em seções separadas. */
    const sc = C.Ideas.scopeNow();
    const mine = (list) => C.Ideas.scope(list);
    const openAll = mine(Store.openBills());
    const open = visInst(openAll.filter((b) => bl.filter === 'all' || b.kind === bl.filter), today);
    const overdue = open.filter((b) => U.diffDays(today, b.dueDate) < 0);
    const overduePayL = overdue.filter((b) => b.kind === 'pay'), overdueRecvL = overdue.filter((b) => b.kind === 'receive');
    const soon = open.filter((b) => { const n = U.diffDays(today, b.dueDate); return n >= 0 && n <= 7; });
    const later = open.filter((b) => U.diffDays(today, b.dueDate) > 7);
    const done = groupDone(mine(Store.doneBills(60)).filter((b) => bl.filter === 'all' || b.kind === bl.filter)).slice(0, 5);
    const all30 = openAll.filter((b) => U.diffDays(today, b.dueDate) <= 30);
    const toPay = U.sum(all30.filter((b) => b.kind === 'pay'), (b) => b.amount);
    const toReceive = U.sum(all30.filter((b) => b.kind === 'receive'), (b) => b.amount);
    const none = openAll.length === 0;
    const instBlock = bl.filter === 'receive' ? '' : instSection(today);
    const sellsNow = Store.sellsOn();
    const pixAsk = sellsNow && sc !== 'pessoal' && !C.Pix.getConfig()
      ? `<section class="pixpromo"><div class="pp-art">${Art.scene('pix')}</div><div class="pp-b"><b>Cobre por Pix em segundos</b><p>Cadastre sua chave Pix uma vez e gere QR Code e “copia e cola” para seus clientes.</p><button type="button" class="btn primary small" ${act('pix:settings')}>${I('qr')} Cadastrar minha chave</button></div></section>` : '';
    return `${head('Contas', 'Não deixe nada vencer. Eu lembro você.')}
      <section class="card billhero">
        <div class="bh-row">
          <div><small>${I('trending-down')} A pagar · 30 dias</small><b class="neg cu">${$m(toPay)}</b></div>
          <div><small>${I('trending-up')} A receber · 30 dias</small><b class="pos cu">${$m(toReceive)}</b></div>
        </div>
        <button type="button" class="why-link" data-action="why:open" data-k="contas">De onde vem esse número?</button>
        ${flow(toPay, toReceive, 'var(--coral)', 'var(--green)')}
        <div class="bh-act">
          <button type="button" class="btn primary grow" ${act('bill:new', 'data-kind="pay"')}>${I('plus')} Conta a pagar</button>
          <button type="button" class="btn ghost grow" ${act('bill:new', 'data-kind="receive"')}>${I('plus')} Conta a receber</button>
        </div>
      </section>
      ${C.Ideas.contasExtras(today, pixAsk)}
      <div class="filters" role="group" aria-label="Filtrar contas">
        ${BFILTERS.map((f) => `<button type="button" class="pill ${bl.filter === f.id ? 'active' : ''}" ${act('v2:bill-filter', `data-filter="${f.id}"`)} aria-pressed="${bl.filter === f.id}">${f.label}</button>`).join('')}
      </div>
      ${SF.row('bill')}
      ${instBlock}
      ${open.length === 0 ? `<section class="card">${none ? empty('bills', 'Nenhuma conta cadastrada', 'Cadastre o aluguel, a luz, a internet… e eu te aviso antes de vencer. Se alguém te deve, cadastre como “a receber”.', `<button type="button" class="btn primary" ${act('bill:new', 'data-kind="pay"')}>${I('plus')} Cadastrar conta</button>`) : empty('bills', 'Tudo em dia!', 'Nenhuma conta pendente neste filtro.')}</section>` : ''}
      ${overduePayL.length ? bsection('alert', 'Atrasadas para pagar', overduePayL, today, 'bad', $m(U.sum(overduePayL, (b) => b.amount))) : ''}
      ${overdueRecvL.length ? bsection('alert', 'Atrasadas para receber', overdueRecvL, today, 'bad', $m(U.sum(overdueRecvL, (b) => b.amount))) : ''}
      ${bsection('calendar', 'Próximos 7 dias', soon, today, 'warn')}
      ${bsection('calendar-days', 'Mais para frente', later, today)}
      ${done.length ? `${sectionHead('check-circle', 'Resolvidas recentemente')}<section class="card list done-list">${done.map(doneRow).join('')}</section>` : ''}
      ${C.Ideas.contasTools()}`;
  }
  C.Actions['v2:bill-filter'] = (el) => { bl.filter = el.dataset.filter; C.App.render(); };
  // mantém as mensagens de cobrança do módulo antigo (usadas por outras telas)
  C.Views.contas = Object.assign({}, C.Views.contas, { render: billsRender });

  /* ======================================================================
     RESUMO
     ====================================================================== */
  const sm = { month: null };
  /* 6.4.29: linha de atalho do Resumo. */
  const sumLink = (a, icon, label, extra, sub) => `<button type="button" class="row" ${act(a, extra || '')}><span class="row-ico">${I(icon)}</span><span class="row-main"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span>${I('chevron-right', 'go')}</button>`;

  function summaryRender() {
    const s = Store.get();
    const nowKey = U.monthKey(U.today());
    const mk = sm.month || (sm.month = nowKey);
    const r = U.monthRange(mk);
    const list = C.Ideas.scope(Store.txInRange(r.from, r.to));
    const t = Store.totals(list);
    const prevKey = U.shiftMonth(mk, -1);
    const pr = U.monthRange(prevKey);
    const upTo = mk === nowKey ? Math.min(Number(U.today().slice(8)), Number(pr.to.slice(8))) : Number(pr.to.slice(8));
    const pt = Store.totals(C.Ideas.scope(Store.txInRange(pr.from, `${prevKey}-${U.pad(upTo)}`)));
    const months = [];
    for (let i = -5; i <= 0; i++) { const k = U.shiftMonth(mk, i); const rr = U.monthRange(k); months.push({ k, t: Store.totals(C.Ideas.scope(Store.txInRange(rr.from, rr.to))) }); }
    const maxV = Math.max(1, ...months.map((m) => Math.max(m.t.in, m.t.out)));
    const cats = new Map();
    list.filter((x) => x.type === 'out' && x.category !== 'meta').forEach((x) => { const g = Store.rootCat('out', x.category); cats.set(g, (cats.get(g) || 0) + x.amount); });
    const catList = Array.from(cats.entries()).map(([id, v]) => ({ id, v, info: Store.categoryInfo('out', id), color: Art.catColor(id, 'out') })).sort((a, b) => b.v - a.v);
    let insight = '', insightMood = 'happy';
    if (pt.out > 0 && t.out > 0) {
      const diff = Math.round(((t.out - pt.out) / pt.out) * 100);
      if (diff === 0) insight = `Seus gastos estão iguais aos de ${U.monthName(prevKey)}.`;
      else if (diff < 0) { insight = `Você gastou <b>${-diff}% a menos</b> do que em ${U.monthName(prevKey)}. Muito bem!`; insightMood = 'proud'; }
      else { insight = `Você gastou <b>${diff}% a mais</b> do que em ${U.monthName(prevKey)}. Vale dar uma olhada nas categorias.`; insightMood = 'think'; }
    } else if (catList.length > 1) { /* 6.5.4: com uma categoria só, o gráfico logo abaixo já diz isso */ insight = `Seu maior gasto foi <b>${esc(catList[0].info.label)}</b>. Cortar o que é grande e pouco importante ajuda mais.`; insightMood = 'think'; }
    const rate = t.in > 0 ? Math.max(0, Math.round((t.net / t.in) * 100)) : null;
    const top = catList.slice(0, 5), rest = catList.slice(5);
    const slices = top.map((c) => ({ v: c.v, color: c.color })).concat(rest.length ? [{ v: U.sum(rest, (x) => x.v), color: '#8a98a8' }] : []);
    const extra = rate !== null ? `<p class="saved-note">${I('trending-up')} Você ficou com ${rate}% do que ganhou</p>` : '';
    return `${head('Resumo', 'Para onde foi o seu dinheiro.')}
      <div class="month-nav">
        <button type="button" class="icon-btn" ${act('v2:sum-month', 'data-n="-1"')} aria-label="Mês anterior">${I('chevron-left')}</button>
        <b>${U.monthLabelFull(mk)}</b>
        <button type="button" class="icon-btn" ${act('v2:sum-month', 'data-n="1"')} aria-label="Próximo mês" ${mk >= nowKey ? 'disabled' : ''}>${I('chevron-right')}</button>
      </div>
      ${balanceCard(s, t, mk, U.today(), { label: C.Ideas.scopeNow() === 'negocio' ? 'Sobrou no negócio' : C.Ideas.scopeNow() === 'pessoal' && C.Ideas.scopeVisible() ? 'Sobrou do dinheiro pessoal' : C.Ideas.scopeVisible() ? 'Sobrou (pessoal + negócio)' : 'Sobrou', spark: false, noEye: true, extra })}
      ${insight ? '' : C.Ideas.compareLine(mk)}
      ${insight ? `<section class="insight"><div class="in-tim">${Art.tim({ mood: insightMood, pose: insightMood === 'think' ? 'think' : 'rest', feet: false })}</div><div class="in-b"><small>${I('bulb')} Dica do Tim</small><p>${insight}</p></div></section>` : ''}
      <section class="card">
        ${sectionHead('pie', 'Em que você gastou')}
        ${catList.length ? `<div class="catwrap">
          ${Art.donut(slices, { size: 156, stroke: 24, center: `<small>Saiu</small><b>${$m(t.out)}</b>` })}
          <ul class="catlegend">${top.map((c) => `<li><i style="background:${c.color}"></i><span>${esc(c.info.label)}</span><b>${Math.round((c.v / t.out) * 100)}%</b></li>`).join('')}${rest.length ? `<li><i style="background:#8a98a8"></i><span>Outros</span><b>${Math.round((U.sum(rest, (x) => x.v) / t.out) * 100)}%</b></li>` : ''}</ul>
        </div>
        <div class="list cats">${catList.map((c) => `<div class="cat-row2"><span class="row-ico cat" style="--cat:${c.color}">${I(c.info.icon)}</span><div class="cr-main"><div class="top"><b>${esc(c.info.label)}</b><span class="num">${$m(c.v)}</span></div><div class="bar" style="--c:${c.color}"><i style="width:${Math.max(3, (c.v / t.out) * 100).toFixed(1)}%"></i></div></div></div>`).join('')}</div>`
          : empty('chart', 'Sem gastos neste mês', 'Quando você anotar saídas, elas aparecem aqui, separadas por categoria.', `<button type="button" class="btn primary" ${act('tx:new', 'data-type="out"')}>${I('minus')} Anotar um gasto</button>`)}
      </section>
      <section class="card">
        ${sectionHead('chart', 'Últimos 6 meses')}
        <div class="bars" role="img" aria-label="Gráfico de entradas e saídas dos últimos 6 meses">
          ${months.map((m) => `<div class="col ${m.k === mk ? 'now' : ''}" role="group" aria-label="${U.monthLabelFull(m.k)}: entrou ${U.formatMoney(m.t.in)}, saiu ${U.formatMoney(m.t.out)}"><div class="pair" aria-hidden="true"><i class="i" style="height:${Math.max(3, (m.t.in / maxV) * 100)}%" title="Entrou ${U.formatMoney(m.t.in)}"></i><i class="o" style="height:${Math.max(3, (m.t.out / maxV) * 100)}%" title="Saiu ${U.formatMoney(m.t.out)}"></i></div><small aria-hidden="true">${U.monthShort(m.k)}</small></div>`).join('')}
        </div>
        <div class="legend"><span><i style="background:var(--green)"></i>Entrou</span><span><i style="background:var(--gold)"></i>Saiu</span></div>
      </section>
      ${C.Fold(`<!--S res-mais|search|Mais análises|Pergunte ao app, limites por categoria${C.Ideas.scopeNow() === 'pessoal' ? '' : ', lucro e mais vendidos'}-->
      <div class="card list">
        ${sumLink('g:ask', 'search', 'Perguntar ao app', '', 'Pergunte quanto gastou, entrou ou sobrou')}
        ${sumLink('e:cats', 'pie', 'Limite por categoria', '', 'Quanto gastar em cada coisa')}
        ${Store.sellsOn() && C.Ideas.scopeNow() !== 'pessoal' ? sumLink('g:profit', 'chart', 'O mês deu lucro?', '', 'O que entrou menos os custos do negócio') + sumLink('e:top', 'trophy', 'O que mais vendeu', '', 'O que mais trouxe dinheiro no mês') : ''}
      </div><!--/S-->
      <!--S res-enviar|share|Compartilhar e baixar|Imagem, WhatsApp e planilha do mês-->
      <div class="card list">
        ${sumLink('share:open', 'share', 'Compartilhar meu mês', `data-month="${mk}"`, 'Imagem do mês para mandar')}
        ${sumLink('ideas:wa-month', 'message', 'Resumo por WhatsApp', `data-month="${mk}"`, 'Manda o resumo no WhatsApp')}
        ${Store.sellsOn() && C.Ideas.scopeNow() !== 'pessoal' ? sumLink('ideas:close-month', 'download', 'Enviar o mês ao contador', `data-month="${mk}"`, 'Baixa a planilha do mês e abre o WhatsApp do contador') : ''}
        ${sumLink('data:csv-month', 'download', 'Baixar o mês', `data-month="${mk}"`, 'Baixa só a planilha do mês')}
      </div><!--/S-->`)}`;
  }
  C.Actions['v2:sum-month'] = (el) => {
    const now = U.monthKey(U.today());
    const next = U.shiftMonth(sm.month || now, Number(el.dataset.n));
    if (next > now) return;
    sm.month = next; C.App.render();
  };
  C.Views.resumo = { render: summaryRender };

  /* ======================================================================
     METAS
     ====================================================================== */
  function goalCard(g, st, today, pl) {
    const done = !!g.doneAt;
    const missing = Math.max(0, g.target - g.saved);
    const r = g.saved / g.target;
    return `<article class="card goal2 ${done ? 'done' : ''}">${g.biz && C.Ideas.scopeNow() === 'all' ? '<span class="badge">Negócio</span>' : ''}
      <div class="g2-top">
        ${Art.ring(r, { size: 88, stroke: 11, color: done ? 'var(--green)' : 'var(--gold)', center: done ? `<span class="g2-trophy">${I('trophy')}</span>` : `<b>${Math.floor(r * 100)}%</b>` })}
        <div class="g2-main"><b class="g2-t">${esc(g.title)}</b><span class="g2-v">${$m(g.saved)} <small>de ${$m(g.target)}</small></span>
        <span class="badge ${done ? 'ok' : 'warn'}">${done ? 'Meta batida!' : `Faltam ${U.formatMoney(missing)}`}</span></div>
      </div>
      ${done || g.biz ? '' : C.Planner.goalTim(pl.items[g.id])}
      ${done || g.biz ? '' : C.Day.week(g)}
      ${done ? '' : `<div class="actions">
        <button type="button" class="btn primary small grow" data-action="goal:deposit" data-id="${esc(g.id)}">${I('plus')} Guardar dinheiro</button>
        ${g.saved > 0 ? `<button type="button" class="btn ghost small" data-action="goal:withdraw" data-id="${esc(g.id)}">${I('wallet')} Retirar</button>` : ''}
      </div>`}
      <div class="g2-links">
        ${done || (!g.biz && !g.due && pl.items[g.id] && pl.items[g.id].kind === 'nodue') ? '<span></span>' : `<button type="button" class="link" data-action="goal:due" data-id="${esc(g.id)}">${I('calendar')} ${g.due ? 'Mudar prazo' : 'Definir prazo'}</button>`}
        <button type="button" class="link danger" data-action="goal:delete" data-id="${esc(g.id)}" aria-label="Excluir meta ${esc(g.title)}">Excluir</button>
      </div>
    </article>`;
  }
  /* 6.4.29: "Planejar o mês" — Limite e quanto dá para guardar, vindos do Perfil. */
  function planCard() {
    const p = Store.get().profile;
    return `<section class="card" aria-label="Planejar o mês">
      ${sectionHead('wallet', 'Planejar o mês')}
      <div class="list">
        <button type="button" class="row" ${act('budget:edit')}><span class="row-ico">${I('wallet')}</span><span class="row-main"><b>Limite de gastos do mês</b><small>${p.budget ? $m(p.budget) : 'Não definido — toque para definir'}</small></span>${I('chevron-right', 'go')}</button>
        <button type="button" class="row" ${act('cap:edit')}><span class="row-ico">${I('target')}</span><span class="row-main"><b>Quanto dá para guardar por mês</b><small>${p.saveCap ? $m(p.saveCap) : 'Não informado — toque para definir'}</small></span>${I('chevron-right', 'go')}</button>
      </div>
    </section>`;
  }
  function goalsRender() {
    const sc = C.Ideas.scopeNow();
    const goals = C.Ideas.scope(Store.get().goals).slice().sort((a, b) => (a.doneAt ? 1 : 0) - (b.doneAt ? 1 : 0) || b.createdAt - a.createdAt);
    const totalSaved = U.sum(goals, (g) => g.saved), totalTarget = U.sum(goals, (g) => g.target);
    const ratio = totalTarget > 0 ? Math.max(0, Math.min(1, totalSaved / totalTarget)) : 0;
    const allDone = totalTarget > 0 && ratio >= 1;
    const pct = allDone ? 100 : (ratio > 0 ? Math.min(99, Math.max(1, Math.round(ratio * 100))) : 0);
    const nDone = goals.filter((g) => g.doneAt).length;
    const sl = U.formatMoney(totalSaved).length;
    const sz = sl <= 8 ? 1 : sl <= 11 ? 2 : sl <= 14 ? 3 : 4;
    const ARC = 'M20.1 89A150 150 0 0 1 279.9 89';
    const hero = goals.length ? `<section class="card gbar"><div class="gb-head"><span class="gb-label">Você já guardou</span><span class="gb-chip">${I('target')}<span>Alvo ${U.formatMoney(totalTarget)}</span></span></div><div class="gb-arc" style="--p:${ratio.toFixed(4)}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Progresso total das metas"><svg viewBox="0 0 300 108" aria-hidden="true" focusable="false"><defs><linearGradient id="gbg" gradientUnits="userSpaceOnUse" x1="20" y1="0" x2="280" y2="0"><stop offset="0" class="gb-s0"/><stop offset=".55" class="gb-s1"/><stop offset="1" class="gb-s2"/></linearGradient></defs><path class="gb-out" d="${ARC}"/><path class="gb-rail" d="${ARC}"/><path class="gb-fill${ratio > 0 ? '' : ' z'}" pathLength="100" d="${ARC}"/><g class="gb-knob"><circle cx="20.1" cy="89" r="13"/><circle cx="20.1" cy="89" r="4.6"/></g></svg></div><p class="gb-big gb-z${sz} cu">${$m(totalSaved)}</p><p class="gb-pill${allDone ? ' done' : ''}">${allDone ? 'Meta batida!' : pct + '% do total'}</p><p class="gb-note">Faltam ${U.formatMoney(Math.max(0, totalTarget - totalSaved))} · ${nDone} de ${goals.length} ${plural(goals.length, 'meta batida', 'metas batidas')}</p></section>` : '';
    const stNow = Store.get(), todayNow = U.today();
    const planNow = C.Planner.plan(stNow, todayNow);
    const advHTML = C.Planner.topCard(planNow, stNow, todayNow);
    const planOn = sc !== 'negocio'; /* limite, "quanto dá para guardar" e o plano do Tim são do dinheiro pessoal */
    return `${head('Metas', sc === 'negocio' ? 'Guarde aos poucos para o que o negócio precisa.' : 'Guardar aos poucos também é vencer.')}
      ${hero}
    ${planOn ? C.Ideas.saveLeft() : ''}
    ${planOn ? advHTML : ''}
    ${planOn ? planCard() : ''}
      ${goals.length ? `<button type="button" class="btn primary block" ${act('goal:new')}>${I('plus')} Nova meta</button>` : ''}
      ${goals.length ? goals.map((g) => goalCard(g, stNow, todayNow, planNow)).join('') : `<section class="card">${empty('piggy', 'Nenhuma meta ainda', 'Crie um cofrinho para a reserva de emergência, uma viagem ou o celular novo. Eu mostro quanto falta.', `<button type="button" class="btn primary" ${act('goal:new')}>${I('plus')} Criar minha primeira meta</button>`)}</section>`}`;
  }
  C.Views.metas = { render: goalsRender };

  C.V2 = { txRow, $m, head, empty, helpbox, sectionHead, nextAction };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 14b-planner.js ===== */
/* ==========================================================================
Planejador do Tim (v6.2): lê o que a pessoa anotou e monta UM plano para todas as metas.
É uma ESTIMATIVA: usa só entradas, gastos, contas, parcelas e metas do app.
- Gastos não incluem o dinheiro guardado em metas (e retiradas voltam para o saldo).
- O Tim só sugere até 70% da folga mensal e divide esse limite entre as metas
  (a que vence primeiro tem prioridade), então a soma nunca passa do que dá.
- A meta do mês é calculada pelo que faltava NO COMEÇO do mês, para não mudar enquanto se guarda.
========================================================================== */
(function (global) {
  'use strict';
  const C = global.Caderninho;
  const U = C.Utils;
  const SAFE = 0.7;
  const START_SMALL = 2000; // R$ 20,00 para criar o hábito
  const MAX_MONTHS = 240;

  const money = (c) => U.formatMoney(c);
  const up100 = (c) => Math.ceil(c / 100) * 100;
  const down100 = (c) => Math.floor(c / 100) * 100;
  const label = (iso) => { const k = U.monthKey(iso); return `${U.monthShort(k)}/${k.slice(2, 4)}`; };
  const monthsBetween = (a, b) => { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); };
  const esc = (s) => U.escapeHTML(String(s));

  /** Retrato financeiro: média dos últimos 3 meses fechados (mín. 3 anotações cada) + compromissos já cadastrados. */
  function profile(st, today) {
    const nowKey = U.monthKey(today);
    const full = [];
    for (let n = 1; n <= 3; n++) {
      const r = U.monthRange(U.shiftMonth(nowKey, -n));
      const list = st.transactions.filter((t) => t.date >= r.from && t.date <= r.to);
      if (list.length >= 3) full.push(C.Store.totals(list));
    }
    const avg = (k) => (full.length ? Math.round(full.reduce((s, t) => s + t[k], 0) / full.length) : 0);
    const open = C.Store.openBills().filter((b) => b.kind !== 'receive');
    const recPay = open.filter((b) => b.recurring).reduce((s, b) => s + b.amount, 0);
    const inst = open.filter((b) => !b.recurring && b.dueDate >= today && U.diffDays(today, b.dueDate) <= 30).reduce((s, b) => s + b.amount, 0);
    const overdue = open.filter((b) => b.dueDate < today).reduce((s, b) => s + b.amount, 0);
    const declared = st.profile && st.profile.saveCap > 0 ? st.profile.saveCap : 0;
    const inc = avg('in');
    const exp = Math.max(avg('out'), recPay + inst);
    const confidence = full.length >= 2 ? 'high' : full.length === 1 ? 'medium' : 'low';
    const cr = U.monthRange(nowKey);
    const cur = C.Store.totals(st.transactions.filter((t) => t.date >= cr.from && t.date <= cr.to));
    return { confidence, months: full.length, inc, exp, declared, free: inc - exp, usable: inc > 0 && confidence !== 'low', overdue, freeMonth: cur.net, monthIncome: cur.in > 0 };
  }

  /** Guardado líquido do mês nesta meta (depósitos − retiradas). */
  function netMonth(st, g, today) {
    const r = U.monthRange(U.monthKey(today));
    return st.transactions.filter((t) => t.goalId === g.id && t.category === 'meta' && t.date >= r.from && t.date <= r.to).reduce((s, t) => s + (t.type === 'in' ? -t.amount : t.amount), 0);
  }

  function suggest(remaining, cap, nowKey) {
    if (!(cap >= 100)) return null;
    const n = Math.ceil(remaining / cap);
    if (n > MAX_MONTHS) return null;
    const due = U.monthRange(U.shiftMonth(nowKey, n - 1)).to;
    return { due, label: label(due), months: n };
  }

  const MOOD = { ok: 'happy', snug: 'think', stretch: 'think', tight: 'sad', late: 'think', low: 'think', nodue: 'wink', month_done: 'cool', behind: 'think' };

  function say(a) {
    switch (a.kind) {
      case 'month_done': return 'Mês cumprido! Pode respirar até o dia 1º.';
      case 'behind': return `Faltam ${money(a.missing)} até o fim do mês.`;
      case 'late': return a.suggest ? `O prazo passou. Com ${money(a.alloc)} por mês, chega em ${a.suggest.label}.` : 'O prazo passou. Vamos escolher uma data nova?';
      case 'low': return 'Ainda estou conhecendo seus números. Quanto dá para guardar por mês?';
      case 'tight': return `Hoje não sobra com segurança. Comece com ${money(Math.min(a.remaining, START_SMALL))} por mês, só para criar o hábito.`;
      case 'stretch': return a.suggest ? `Pesa no seu bolso. Com ${money(a.alloc)} por mês você chega em ${a.suggest.label}.` : 'Pesa no seu bolso. Que tal uma meta menor?';
      case 'snug': return 'Cabe, mas aperta. Uma data mais longa dá folga.';
      case 'nodue': return 'Dê um prazo e eu calculo quanto guardar por mês.';
      default: return 'Dá! Cabe no que sobra no mês.';
    }
  }

  /** Plano único: divide o que sobra no mês entre as metas com prazo (a que vence primeiro tem prioridade). */
  function plan(st, today) {
    /* 6.5.1: o plano do Tim usa só o dinheiro pessoal (metas, gastos e contas pessoais) */
    st = Object.assign({}, st, { goals: st.goals.filter((g) => !g.biz), transactions: st.transactions.filter((x) => !x.biz), bills: st.bills.filter((b) => !b.biz) });
    const P = profile(st, today);
    const nowKey = U.monthKey(today);
    const day = Number(today.slice(8));
    const act = st.goals.filter((g) => !g.doneAt);
    const dated = act.filter((g) => g.due).sort((a, b) => a.due.localeCompare(b.due) || (a.createdAt || 0) - (b.createdAt || 0));
    const capTotal = P.usable ? Math.max(0, down100(Math.floor(P.free * SAFE))) : (P.declared > 0 ? down100(P.declared) : null);
    let capLeft = capTotal;
    let sumNeed = 0, count = 0;
    const items = {};
    act.filter((g) => !g.due).forEach((g) => { items[g.id] = { id: g.id, kind: 'nodue', mood: MOOD.nodue, text: say({ kind: 'nodue' }) }; });
    dated.forEach((g) => {
      const diff = monthsBetween(nowKey, U.monthKey(g.due));
      const remNow = Math.max(0, g.target - g.saved);
      const net = netMonth(st, g, today);
      const a = { id: g.id, dueLabel: label(g.due), remaining: remNow, net, cap: capTotal };
      if (diff < 0) {
        a.kind = 'late'; a.needMonth = remNow; a.alloc = capLeft || 0;
        a.suggest = suggest(remNow, capLeft, nowKey);
      } else {
        const m = diff + 1;
        const base = net < 0 ? remNow : Math.max(0, g.target - Math.max(0, g.saved - net));
        a.months = m;
        a.needMonth = up100(Math.ceil(base / m));
        const got = Math.max(0, net);
        a.missing = Math.max(0, a.needMonth - got);
        a.progress = a.needMonth ? Math.max(0, Math.min(1, got / a.needMonth)) : 1;
        a.withdrew = net < 0 ? -net : 0;
        count++; sumNeed += a.needMonth;
        if (capLeft === null) a.kind = 'low';
        else {
          a.alloc = Math.min(a.needMonth, capLeft);
          capLeft -= a.alloc;
          if (!capTotal || a.alloc === 0) a.kind = 'tight';
          else if (a.alloc < a.needMonth) { a.kind = 'stretch'; a.suggest = suggest(remNow, a.alloc, nowKey); }
          else if (sumNeed > capTotal * 0.85) a.kind = 'snug';
          else a.kind = 'ok';
        }
        if ((a.kind === 'ok' || a.kind === 'snug') && a.missing === 0) a.kind = 'month_done';
        else if ((a.kind === 'ok' || a.kind === 'snug') && day >= 22) a.kind = 'behind';
        a.alert = a.missing > 0 && P.monthIncome && P.freeMonth < a.missing ? `Seu saldo livre do mês é ${money(Math.max(0, P.freeMonth))}: guarde o que der.` : '';
        a.barText = a.withdrew ? `Você retirou ${money(a.withdrew)} este mês. Refiz a conta.` : `Guardado este mês: ${money(got)}. Para chegar no prazo, o ideal é ${money(a.needMonth)} por mês${a.missing > 0 ? ` (faltam ${money(a.missing)})` : ' ✓'}`;
      }
      a.suggestDue = a.suggest ? a.suggest.due : null;
      a.suggestLabel = a.suggest ? a.suggest.label : null;
      a.mood = MOOD[a.kind];
      a.text = say(a);
      items[g.id] = a;
    });
    return { P, items, count, sumNeed, capTotal, usable: P.usable || P.declared > 0 };
  }

  /** Ideia de retirar dinheiro de uma meta para cobrir uma conta que está para vencer (ou atrasada). */
  function coverIdea(st, today) {
    const net = C.Store.totals(st.transactions).net; /* pode ser negativo: o que falta é a conta menos o saldo real */
    const bill = C.Store.openBills().filter((b) => !b.biz && b.kind !== 'receive' && U.diffDays(today, b.dueDate) <= 5)[0];
    if (!bill) return null;
    const short = bill.amount - net;
    if (short <= 0) return null;
    const cands = st.goals.filter((g) => !g.biz && !g.doneAt && g.saved >= short);
    if (!cands.length) return null;
    cands.sort((x, y) => (x.due ? 1 : 0) - (y.due ? 1 : 0) || (y.due || '').localeCompare(x.due || '') || (x.saved / x.target) - (y.saved / y.target));
    const g = cands[0];
    const n = U.diffDays(today, bill.dueDate);
    const when = n < 0 ? `venceu há ${-n} ${-n === 1 ? 'dia' : 'dias'}` : n === 0 ? 'vence hoje' : n === 1 ? 'vence amanhã' : `vence em ${n} dias`;
    const amount = Math.min(g.saved, up100(short));
    return { goal: g, bill, amount, text: `Faltam ${money(short)} para ${esc(bill.title)} (${when}). Que tal retirar da meta ${esc(g.title)}?`, note: bill.title };
  }

  /** Campo "quanto dá para guardar por mês?" (usado quando ainda não há histórico). */
  function capAsk(inForm) {
    return `<div class="cap-ask"><div class="money-input"><b>R$</b><input data-cap inputmode="decimal" placeholder="0,00" aria-label="Quanto dá para guardar por mês"></div><small>por mês</small>${inForm ? '' : '<button type="button" class="btn primary small" data-cap-save>Salvar</button>'}</div>`;
  }
  function bubble(mood, text, btn, note, title) {
    return `<section class="insight tim-tip"><div class="in-tim">${C.Art.tim({ mood, pose: mood === 'think' ? 'think' : 'rest', feet: false })}</div><div class="in-b"><small>${C.Icons.svg('bulb')} ${title || 'Dica do Tim'}</small><p>${text}</p>${btn || ''}${note ? '<span class="tim-note">Estimativa com base no que você anotou.</span>' : ''}</div></section>`;
  }

  /** Cartão do topo da tela Metas: ideia de retirada (se houver) ou o resumo do plano do mês. */
  function topCard(pl, st, today) {
    const idea = coverIdea(st, today);
    if (idea) {
      const btn = `<button type="button" class="btn primary small" data-action="goal:withdraw" data-id="${esc(idea.goal.id)}" data-amount="${idea.amount}" data-note="${esc(idea.note)}">${C.Icons.svg('wallet')} Retirar ${money(idea.amount)}</button>`;
      return bubble('think', idea.text, btn, false, 'Ideia do Tim');
    }
    if (pl.count >= 2 && pl.usable) return bubble('happy', `Para manter as ${pl.count} metas no prazo, guarde ${money(pl.sumNeed)} neste mês. Dá para guardar até ${money(pl.capTotal)} por mês sem apertar.`, '', true, 'Plano do mês');
    return '';
  }

  /** Bloco do Tim dentro do card de uma meta. */
  function goalTim(a) {
    if (!a) return '';
    const tim = `<div class="in-tim">${C.Art.tim({ mood: a.mood, pose: a.mood === 'think' ? 'think' : 'rest', feet: false })}</div>`;
    if (a.kind === 'nodue') {
      return `<div class="g2-tim">${tim}<div class="g2-tim-b"><p>${a.text}</p><button type="button" class="btn ghost small" data-action="goal:due" data-id="${esc(a.id)}">${C.Icons.svg('calendar')} Definir prazo</button></div></div>`;
    }
    const pct = Math.round((a.progress || 0) * 100);
    const bar = a.kind === 'late' ? '' : `<div class="g2-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div><small class="g2-bar-l">${a.barText}</small>`;
    const head = a.kind === 'late' ? `<span class="g2-due late">${C.Icons.svg('calendar')} Prazo de ${a.dueLabel} já passou</span>` : `<span class="g2-due">${C.Icons.svg('calendar')} <b>${money(a.needMonth)} por mês</b> até ${a.dueLabel}</span>`;
    const btn = a.suggestDue ? `<button type="button" class="btn ghost small" data-action="goal:due-apply" data-id="${esc(a.id)}" data-due="${a.suggestDue}">Usar ${a.suggestLabel}</button>` : (a.kind === 'late' ? `<button type="button" class="btn ghost small" data-action="goal:due" data-id="${esc(a.id)}">${C.Icons.svg('calendar')} Mudar prazo</button>` : '');
    return `<div class="g2-tim">${tim}<div class="g2-tim-b">${head}<p>${a.text}</p>${a.kind === 'low' ? capAsk() : ''}${bar}${a.alert ? `<small class="g2-alert">${a.alert}</small>` : ''}${btn}</div></div>`;
  }

  /** Dica ao vivo dentro dos formulários de meta (rascunho: {id,target,saved,due}). */
  function tip(draft, capDraft) {
    const st0 = C.Store.get();
    const st = capDraft == null ? st0 : Object.assign({}, st0, { profile: Object.assign({}, st0.profile, { saveCap: capDraft }) });
    const goals = st.goals.filter((x) => x.id !== draft.id).concat([Object.assign({ createdAt: Date.now(), saved: 0 }, draft)]);
    const pl = plan(Object.assign({}, st, { goals }), U.today());
    const a = pl.items[draft.id];
    if (!a || a.kind === 'nodue') return '';
    const btn = a.suggestDue ? `<button type="button" class="btn ghost small" data-use-due="${a.suggestDue}">Usar ${a.suggestLabel}</button>` : '';
    return bubble(a.mood, `${a.kind === 'late' ? '' : `<b>${money(a.needMonth)} por mês.</b> `}${a.text}`, (a.kind === 'low' ? capAsk(true) : '') + btn, true);
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('focusin', (e) => { const i = e.target; if (i && i.matches && i.matches('[data-cap]') && !i.dataset.bound) { i.dataset.bound = '1'; C.UI.bindMoney(i); } });
    document.addEventListener('click', (e) => {
      const b = e.target && e.target.closest ? e.target.closest('[data-cap-save]') : null;
      if (!b) return;
      const box = b.closest('.cap-ask'), i = box && box.querySelector('[data-cap]');
      if (!i) return;
      C.Store.setProfile({ saveCap: U.parseMoney(i.value) }); C.App.render();
    });
  }
  C.Planner = { plan, topCard, goalTim, tip, bubble, label, profile, coverIdea };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 14c-things.js ===== */
/* Ilustrações de produtos (SVG embutido, funciona offline). Escolhe pela palavra no nome da conta:
   "Geladeira nova" → geladeira, "iPhone 15" → celular. Sem palavra conhecida → caixa de presente. */
(function (global) {
  'use strict';
  const C = global.Caderninho;
  const W = '#ffffff', L1 = '#eef3f7', L2 = '#dfe7ee', L3 = '#c5d0da', G1 = '#8fa0b0', D1 = '#2b3440', D2 = '#3a4655';
  const BL = '#4a8fe7', BL2 = '#7db3f2', GR = '#3fb27a', GR2 = '#6fd3a2', GO = '#f2b632', RE = '#ef5b4a', RE2 = '#ff8a7a', PU = '#8b6fe0', PU2 = '#b39dfb';
  const r = (x, y, w, h, rx, f, extra) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}"${extra || ''}/>`;
  const c = (x, y, rad, f, extra) => `<circle cx="${x}" cy="${y}" r="${rad}" fill="${f}"${extra || ''}/>`;
  const p = (d, f, extra) => `<path d="${d}" fill="${f}"${extra || ''}/>`;
  const ln = (d, s, w) => `<path d="${d}" fill="none" stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const floor = '<ellipse cx="32" cy="58" rx="20" ry="2.6" fill="#000" opacity=".12"/>';

  const ART = {
    fridge: r(18, 5, 28, 52, 5, L2) + r(18, 5, 6, 52, 5, L1) + ln('M18 23h28', G1, 2) + r(40, 11, 3, 8, 1.5, G1) + r(40, 29, 3, 14, 1.5, G1) + r(21, 57, 5, 2, 1, D1) + r(38, 57, 5, 2, 1, D1),
    tv: r(7, 11, 50, 33, 4, D1) + r(10, 14, 44, 27, 2, BL) + p('M10 34 L26 20 L54 20 L54 24 L36 41 L10 41 Z', BL2, ' opacity=".55"') + r(27, 44, 10, 6, 1, G1) + r(19, 50, 26, 3.5, 1.7, L3),
    phone: r(19, 5, 26, 54, 6, D1) + r(22, 10, 20, 44, 3, BL) + p('M22 40 L42 22 L42 54 L22 54 Z', BL2, ' opacity=".5"') + r(28, 7, 8, 2, 1, G1) + c(32, 48, 2.4, W),
    laptop: r(12, 13, 40, 27, 3, D1) + r(15, 16, 34, 21, 1.5, BL) + p('M15 32 L28 18 L49 18 L49 22 L36 37 L15 37 Z', BL2, ' opacity=".5"') + p('M5 41 H59 L55 48 Q54 50 52 50 H12 Q10 50 9 48 Z', L3) + r(26, 41, 12, 2.4, 1.2, G1),
    pc: r(36, 10, 20, 42, 4, D1) + r(40, 15, 12, 2.5, 1.2, G1) + c(46, 44, 2.2, GR) + r(5, 15, 28, 20, 3, D1) + r(8, 18, 22, 14, 1.5, BL) + r(16, 35, 6, 6, 1, G1) + r(10, 41, 18, 3.5, 1.7, L3),
    moto: c(15, 43, 9, 'none', ` stroke="${D1}" stroke-width="4"`) + c(49, 43, 9, 'none', ` stroke="${D1}" stroke-width="4"`) + ln('M15 43 L26 31 L40 31 L49 43', RE, 4) + ln('M40 31 L44 21 L50 21', D1, 3.5) + r(24, 26, 14, 6, 3, D1) + p('M28 31 L40 31 L36 38 L26 38 Z', RE2) + c(15, 43, 2.5, L3) + c(49, 43, 2.5, L3),
    car: p('M6 41 L10 31 Q12 26 17 26 L43 26 Q47 26 50 30 L57 37 L59 41 L59 46 L6 46 Z', RE) + p('M15 31 L19 28 L31 28 L31 36 L13 36 Z', '#cfe6ff') + p('M34 28 L43 28 L49 36 L34 36 Z', '#cfe6ff') + c(20, 47, 7.5, D1) + c(46, 47, 7.5, D1) + c(20, 47, 3, L3) + c(46, 47, 3, L3) + r(55, 38, 4, 3, 1, GO),
    bike: c(14, 43, 10, 'none', ` stroke="${D1}" stroke-width="3"`) + c(50, 43, 10, 'none', ` stroke="${D1}" stroke-width="3"`) + ln('M14 43 L27 26 L39 43 Z', GR, 3.2) + ln('M27 26 L44 26 L50 43', GR, 3.2) + ln('M44 26 L42 20 L48 20', D1, 3) + ln('M24 22 H31', D1, 3.5) + ln('M27 26 L24 22', D1, 3) + c(39, 43, 2.5, GO),
    sofa: r(10, 20, 44, 18, 7, GR) + r(4, 30, 14, 18, 6, GR2) + r(46, 30, 14, 18, 6, GR2) + r(14, 33, 36, 14, 4, GR2) + r(10, 48, 5, 5, 1.5, D1) + r(49, 48, 5, 5, 1.5, D1),
    bed: r(5, 14, 5, 38, 2, '#5a4aa8') + r(5, 34, 54, 12, 3, PU) + r(9, 28, 48, 10, 4, L1) + r(11, 23, 16, 9, 4.5, W) + r(5, 46, 4, 7, 1.5, D1) + r(55, 46, 4, 7, 1.5, D1) + p('M30 28 H57 V32 H30 Z', PU2),
    stove: r(12, 7, 40, 50, 5, L2) + r(12, 7, 40, 9, 5, L3) + c(23, 23, 5, D1) + c(41, 23, 5, D1) + c(23, 23, 2, G1) + c(41, 23, 2, G1) + r(16, 33, 32, 20, 3, D1) + r(19, 36, 26, 14, 2, D2) + r(20, 29.5, 24, 2.4, 1.2, G1) + c(18, 12, 1.6, GO) + c(32, 12, 1.6, GO) + c(46, 12, 1.6, GO),
    washer: r(12, 6, 40, 52, 5, L1) + r(12, 6, 40, 11, 5, L2) + c(20, 11.5, 2, BL) + r(30, 9.5, 16, 4, 2, L3) + c(32, 38, 15, L3) + c(32, 38, 11.5, BL) + p('M23 38 Q26 29 36 28 Q30 31 28 40 Z', BL2, ' opacity=".7"') + c(32, 38, 11.5, 'none', ` stroke="${G1}" stroke-width="1.5"`),
    kitchen: r(5, 17, 54, 33, 5, L3) + r(9, 21, 34, 25, 3, D1) + r(12, 24, 28, 19, 2, '#ffd978', ' opacity=".9"') + p('M12 36 L24 24 L40 24 L40 28 L26 43 L12 43 Z', W, ' opacity=".25"') + c(51, 26, 2.8, G1) + c(51, 34, 2.8, G1) + r(47, 40, 8, 4, 2, GR) + r(9, 50, 4, 3, 1, D1) + r(51, 50, 4, 3, 1, D1),
    ac: r(5, 14, 54, 22, 6, L1) + r(5, 14, 54, 6, 6, L2) + r(9, 31, 46, 3.5, 1.7, L3) + c(12, 24, 1.8, GR) + ln('M14 44 Q18 41 22 44 T30 44 T38 44 T46 44', BL, 2.6) + ln('M14 51 Q18 48 22 51 T30 51 T38 51 T46 51', BL2, 2.6),
    shoe: p('M5 36 Q5 28 13 28 L22 28 Q24 34 33 36 Q46 36 56 42 L58 47 L5 47 Z', BL) + p('M5 42 L58 42 L58 49 Q58 51 56 51 L7 51 Q5 51 5 49 Z', W) + ln('M23 29 L27 24 M28 31 L32 26', W, 2.4) + p('M5 36 Q5 28 13 28 L16 28 L16 36 Z', BL2),
    shirt: p('M21 9 L28 7 Q32 14 36 7 L43 9 L57 19 L49 29 L44 25 L44 55 L20 55 L20 25 L15 29 L7 19 Z', BL) + p('M28 7 Q32 14 36 7 L36 9 Q32 17 28 9 Z', BL2) + ln('M25 36 H39', BL2, 2.4),
    headphones: ln('M13 38 Q13 11 32 11 Q51 11 51 38', D1, 4.5) + r(8, 34, 12, 19, 5, RE) + r(44, 34, 12, 19, 5, RE) + r(8, 34, 5, 19, 3, RE2) + r(51, 34, 5, 19, 3, RE2),
    gamepad: r(5, 20, 54, 28, 14, D1) + r(10, 24, 44, 11, 5, D2) + p('M17 29 h4 v-4 h4 v4 h4 v4 h-4 v4 h-4 v-4 h-4 Z', L3, ' transform="translate(-1 3)"') + c(44, 29, 2.7, GR) + c(50, 34, 2.7, RE) + c(38, 34, 2.7, BL) + c(44, 39, 2.7, GO) + c(25, 41, 3.6, G1) + c(39, 44, 0.01, D1),
    camera: r(6, 17, 52, 34, 6, D1) + r(21, 11, 16, 8, 3, D2) + c(32, 35, 13, L3) + c(32, 35, 9.5, BL) + c(29, 32, 3, BL2, ' opacity=".8"') + r(46, 21, 8, 4, 2, GO) + r(10, 21, 6, 3, 1.5, G1),
    plane: p('M6 30 L58 8 L42 56 L31 39 Z', BL) + p('M31 39 L58 8 L23 33 Z', BL2) + p('M31 39 L35 52 L40 45 Z', '#2f6fbf'),
    book: r(6, 42, 52, 6, 3, GR) + p('M32 16 Q19 9 6 13 L6 44 Q19 40 32 46 Z', W) + p('M32 16 Q45 9 58 13 L58 44 Q45 40 32 46 Z', L1) + ln('M32 16 L32 46', L3, 1.6) + ln('M11 21 Q19 19 27 22 M11 28 Q19 26 27 29 M11 35 Q19 33 27 36', L3, 1.8) + ln('M37 22 Q45 19 53 21 M37 29 Q45 26 53 28', L3, 1.8),
    watch: r(24, 3, 16, 58, 5, D1) + c(32, 32, 15, L1) + c(32, 32, 15, 'none', ` stroke="${D2}" stroke-width="3.5"`) + ln('M32 32 V23 M32 32 L38 36', D1, 2.6) + c(32, 32, 1.8, RE) + r(46, 30, 3, 5, 1.5, G1),
    bag: ln('M22 24 Q22 8 32 8 Q42 8 42 24', D1, 4) + p('M13 24 H51 L55 55 Q55 57 53 57 H11 Q9 57 9 55 Z', GO) + p('M13 24 H51 L52 30 H12 Z', '#ffd978') + r(28, 32, 8, 6, 2, D1),
    gift: r(9, 28, 46, 29, 3, PU) + r(7, 20, 50, 11, 3, PU2) + r(28.5, 20, 7, 37, 0, GO) + ln('M32 20 Q22 6 17 12 Q14 17 32 20 Q50 17 47 12 Q42 6 32 20', GO, 3.4)
  };

  // palavras (sem acento, minúsculas) → ilustração; a primeira que casar vence
  const WORDS = [
    ['fridge', /geladeir|refrigerad|freezer|frigobar|\bfrost\b/], ['tv', /\btv\b|televis|monitor|smart ?tv/], ['phone', /celular|iphone|smartphone|galaxy|xiaomi|motorola|redmi|\bmoto g|poco/],
    ['laptop', /notebook|laptop|macbook|\bnote\b/], ['pc', /\bpc\b|computador|desktop|\bcpu\b/], ['moto', /\bmoto\b|motocicleta|scooter|\bcg ?\d|\bbiz\b|\bpcx\b|\bbros\b/],
    ['car', /\bcarro|automovel|veiculo|\bcar\b|onix|hb20|corolla|civic|palio|\bargo\b|financiamento do carro|seguro auto/], ['bike', /bicicleta|\bbike\b|\bbici/], ['sofa', /sofa|poltrona|estofado|chaise/],
    ['bed', /\bcama|colchao|beliche|guarda.?roupa|cabeceira/], ['stove', /fogao|cooktop|\bforno\b/], ['washer', /maquina de lavar|lavadora|lava e seca|tanquinho|lava.?roupa/],
    ['kitchen', /micro.?ondas|airfryer|air fryer|fritadeira|liquidificador|batedeira|cafeteira|panela|eletrodomestic|processador/], ['ac', /ar.?condicionado|\bsplit\b|ventilador|climatizador|aquecedor/],
    ['shoe', /tenis|sapato|bota\b|sandalia|chinelo|chuteira|havaianas|nike|adidas/], ['shirt', /roupa|camisa|camiseta|calca\b|vestido|jaqueta|casaco|blusa|bermuda|moletom/],
    ['headphones', /\bfones?\b|headphone|airpods|headset|caixa de som|\bjbl\b|soundbar/], ['gamepad', /videogame|playstation|\bps[345]\b|xbox|nintendo|\bswitch\b|\bconsole\b/],
    ['camera', /camera|gopro|fotografic|\blente\b|drone/], ['plane', /viagem|passagem|aviao|\bvoo\b|hotel|pacote de viagem|cruzeiro|hospedagem|ferias/], ['book', /\bcurso|faculdade|escola|livro|estudo|universidade|ingles|pos.?graduacao/],
    ['watch', /relogio|smartwatch|apple watch|pulseira/], ['bag', /bolsa|mochila|\bmala\b|carteira/]
  ];
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  /** Chave da ilustração para um nome de conta (ou null). */
  function match(title) { const t = norm(title); for (const [k, re] of WORDS) if (re.test(t)) return k; return null; }
  function svg(key, cls) { return `<svg class="thing ${cls || ''}" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${ART[key] ? floor + ART[key] : floor + ART.gift}</svg>`; }
  /** SVG pronto: com palavra conhecida usa a ilustração; senão, caixa de presente (se fallback) ou vazio. */
  function forTitle(title, o) { const k = match(title); return k ? svg(k, o && o.cls) : (o && o.fallback ? svg('gift', o && o.cls) : ''); }

  C.Things = { match, svg, forTitle, keys: Object.keys(ART) };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 14d-lock.js ===== */
/* ==========================================================================
Trava com PIN (v6.4). É uma trava de USO: impede que outra pessoa abra o app no seu celular.
Ela NÃO criptografa os dados guardados no aparelho. O PIN fica só neste aparelho (nunca vai
para o backup nem para a nuvem), guardado com sal + hash. Sem recuperação: quem esquece o PIN
só entra apagando os dados do app (e restaurando um backup, se tiver).
========================================================================== */
(function (global) {
  'use strict';
  const C = global.Caderninho;
  const doc = global.document;
  const KEY = 'cadLock';
  const AUTO = [{ v: 0, l: 'Sempre que voltar ao app' }, { v: 60, l: 'Depois de 1 minuto' }, { v: 300, l: 'Depois de 5 minutos' }, { v: -1, l: 'Só ao abrir o app' }];
  const MAX_TRIES = 5;
  let cfg = null, overlay = null, hiddenAt = 0;

  /* ---- SHA-256 em JS puro (funciona com ou sem https) ---- */
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  function sha256(msg) {
    const l = msg.length, bits = l * 8, n = ((l + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(n); buf.set(msg); buf[l] = 0x80;
    const dv = new DataView(buf.buffer); dv.setUint32(n - 4, bits >>> 0); dv.setUint32(n - 8, Math.floor(bits / 4294967296));
    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a, h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const a = w[i - 15], b = w[i - 2];
        w[i] = (w[i - 16] + (((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)) + w[i - 7] + (((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10))) | 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
        const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer);
    [h0, h1, h2, h3, h4, h5, h6, h7].forEach((v, i) => ov.setUint32(i * 4, v));
    return out;
  }
  const enc = (s) => new TextEncoder().encode(s);
  const hex = (u) => Array.from(u).map((x) => x.toString(16).padStart(2, '0')).join('');
  function hashPin(pin, salt) {
    let h = enc(salt + ':' + pin);
    const s = enc(salt);
    for (let i = 0; i < 3000; i++) { const m = new Uint8Array(h.length + s.length); m.set(h); m.set(s, h.length); h = sha256(m); }
    return hex(h);
  }
  function randSalt() {
    const u = new Uint8Array(16);
    if (global.crypto && global.crypto.getRandomValues) global.crypto.getRandomValues(u); else for (let i = 0; i < 16; i++) u[i] = Math.floor(Math.random() * 256);
    return hex(u);
  }

  /* ---- guardar / ler (separado dos dados do app: não entra em backup nem na nuvem) ---- */
  function load() {
    try { const r = global.localStorage.getItem(KEY); cfg = r ? JSON.parse(r) : null; } catch (e) { cfg = null; }
    if (cfg && !(cfg.hash && cfg.salt && (cfg.len === 4 || cfg.len === 6))) cfg = null;
  }
  function save() { try { if (cfg) global.localStorage.setItem(KEY, JSON.stringify(cfg)); else global.localStorage.removeItem(KEY); } catch (e) { /* ok */ } }
  const has = () => !!cfg;

  /** Confere um PIN respeitando o limite de tentativas. Retorna { ok } ou { msg }. */
  function check(pin) {
    const now = Date.now();
    if (cfg.until && now < cfg.until) return { msg: `Muitas tentativas. Tente de novo em ${Math.ceil((cfg.until - now) / 1000)}s.` };
    if (hashPin(pin, cfg.salt) === cfg.hash) { cfg.tries = 0; cfg.until = 0; save(); return { ok: true }; }
    cfg.tries = (cfg.tries || 0) + 1;
    if (cfg.tries >= MAX_TRIES) cfg.until = now + Math.min(900, 30 * Math.pow(2, cfg.tries - MAX_TRIES)) * 1000;
    save();
    if (cfg.until && now < cfg.until) return { msg: `Muitas tentativas. Tente de novo em ${Math.ceil((cfg.until - now) / 1000)}s.` };
    return { msg: `PIN incorreto (${cfg.tries} de ${MAX_TRIES}).` };
  }
  function setPin(pin, len) {
    const salt = randSalt();
    cfg = { v: 1, salt, hash: hashPin(pin, salt), len: len === 6 ? 6 : 4, auto: cfg ? cfg.auto : 60, tries: 0, until: 0 };
    save();
  }
  function clear() { cfg = null; save(); }
  function setAuto(v) { if (!cfg) return; cfg.auto = AUTO.some((o) => o.v === v) ? v : 60; save(); }

  /* ---- teclado numérico ---- */
  function padHTML(len) {
    const key = (n) => `<button type="button" data-k="${n}" aria-label="${n}">${n}</button>`;
    return `<div class="pad"><div class="pad-dots" aria-hidden="true">${'<i></i>'.repeat(len)}</div><p class="pad-msg" role="status" aria-live="polite"></p><div class="pad-keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(key).join('')}<span></span>${key(0)}<button type="button" data-k="del" aria-label="Apagar">${C.Icons.svg('x')}</button></div></div>`;
  }
  /** Liga o teclado. onDone(pin) devolve { ok } ou { msg } (a tela balança e mostra a mensagem). */
  function bindPad(root, len, onDone) {
    let v = '', busy = false;
    const dots = root.querySelectorAll('.pad-dots i'), msg = root.querySelector('.pad-msg'), box = root.querySelector('.pad');
    const paint = () => dots.forEach((d, i) => d.classList.toggle('on', i < v.length));
    const feed = (k) => {
      if (busy) return;
      msg.textContent = '';
      if (k === 'del') v = v.slice(0, -1); else if (/^\d$/.test(k) && v.length < len) v += k; else return;
      paint();
      if (v.length < len) return;
      busy = true;
      const pin = v;
      setTimeout(() => {
        const res = onDone(pin) || {};
        if (res.ok) return;
        if (global.navigator && global.navigator.vibrate) global.navigator.vibrate(40);
        box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
        msg.textContent = res.msg || '';
        v = ''; paint(); busy = false;
      }, 120);
    };
    root.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) feed(b.dataset.k); });
    const onKey = (e) => { if (!root.isConnected) { doc.removeEventListener('keydown', onKey); return; } if (e.key === 'Backspace') feed('del'); else if (/^\d$/.test(e.key)) feed(e.key); };
    doc.addEventListener('keydown', onKey);
  }

  /* ---- tela de bloqueio ---- */
  function showLock() {
    if (!cfg || overlay) return;
    doc.documentElement.classList.add('locked');
    overlay = doc.createElement('div');
    overlay.className = 'lock';
    overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.setAttribute('aria-label', 'Caderninho trancado');
    overlay.innerHTML = `<div class="lock-in"><div class="lock-tim">${C.Art.tim({ mood: 'think', pose: 'rest', feet: false })}</div><h1>Caderninho trancado</h1><p class="lock-sub">Digite o seu PIN</p>${padHTML(cfg.len)}<button type="button" class="lock-forgot">Esqueci o PIN</button></div>`;
    doc.body.appendChild(overlay);
    bindPad(overlay, cfg.len, (pin) => { const r = check(pin); if (r.ok) unlock(); return r; });
    overlay.querySelector('.lock-forgot').addEventListener('click', forgot);
  }
  function unlock() {
    if (overlay) overlay.remove();
    overlay = null; hiddenAt = 0;
    doc.documentElement.classList.remove('locked');
  }
  function forgot() {
    const inn = overlay.querySelector('.lock-in');
    inn.innerHTML = `<h1>Esqueceu o PIN?</h1><p class="lock-sub">Os dados do Caderninho ficam só neste aparelho e o PIN não tem recuperação. Para entrar de novo, é preciso <b>apagar os dados do app</b>. Se você tem um backup, depois é só restaurar.</p><button type="button" class="lock-danger">Apagar tudo e recomeçar</button><button type="button" class="lock-forgot">Voltar</button>`;
    const [del, back] = inn.querySelectorAll('button');
    let armed = false;
    del.addEventListener('click', () => {
      if (!armed) { armed = true; del.textContent = 'Toque de novo para confirmar'; setTimeout(() => { armed = false; del.textContent = 'Apagar tudo e recomeçar'; }, 4000); return; }
      C.Store.clearData(); clear(); global.location.reload();
    });
    back.addEventListener('click', () => { overlay.remove(); overlay = null; showLock(); });
  }

  /* ---- fluxos nas configurações ---- */
  function flow(title, steps) { /* steps: função (root, sheet) que monta o fluxo */
    C.UI.openSheet({ title, html: '<div class="lockform"></div>', onMount(body, sheet) { steps(body.querySelector('.lockform'), sheet); } });
  }
  function askCurrent(root, then) {
    root.innerHTML = `<p class="lf-title">Digite o PIN atual</p>${padHTML(cfg.len)}`;
    bindPad(root, cfg.len, (pin) => { const r = check(pin); if (r.ok) then(); return r; });
  }
  function createFlow(root, sheet, done) {
    let len = cfg ? cfg.len : 4;
    const warn = () => {
      root.innerHTML = `<p class="lf-title">Antes de criar o PIN</p>
        ${C.UI.help('<b>Se você esquecer o PIN, não dá para recuperar.</b> Para entrar de novo, você terá de apagar os dados do app e, se tiver uma cópia de segurança, restaurar depois.', { tone: 'warn', force: true })}
        ${C.UI.help('<b>Anote o PIN num lugar seguro</b>, fora do celular. E faça uma cópia de segurança antes, para não perder nada.', { tone: 'tip', force: true })}
        <div class="actions" style="display:grid;gap:.6rem;margin-top:.8rem">
          <button type="button" class="btn ghost block" data-action="data:export">Fazer cópia de segurança agora</button>
          <button type="button" class="btn primary block" data-go>Entendi, criar o PIN</button>
          <button type="button" class="btn ghost block" data-no>Agora não</button>
        </div>`;
      root.querySelector('[data-go]').addEventListener('click', draw);
      root.querySelector('[data-no]').addEventListener('click', () => sheet.close());
    };
    const draw = () => {
      root.innerHTML = `<div class="filters" role="group" aria-label="Tamanho do PIN"><button type="button" class="pill ${len === 4 ? 'active' : ''}" data-len="4">4 números</button><button type="button" class="pill ${len === 6 ? 'active' : ''}" data-len="6">6 números</button></div><p class="lf-title">Escolha o seu PIN</p>${padHTML(len)}`;
      root.querySelectorAll('[data-len]').forEach((b) => b.addEventListener('click', () => { len = Number(b.dataset.len); draw(); }));
      bindPad(root, len, (pin) => { first(pin); return { ok: true }; });
    };
    const first = (pin) => {
      root.innerHTML = `<p class="lf-title">Digite de novo para confirmar</p>${padHTML(len)}<p class="hint small" style="text-align:center">Anote este PIN num lugar seguro. Não dá para recuperar.</p><button type="button" class="link lf-back">Voltar</button>`;
      root.querySelector('.lf-back').addEventListener('click', draw);
      bindPad(root, len, (again) => {
        if (again !== pin) return { msg: 'Os PINs não são iguais. Tente de novo.' };
        setPin(pin, len); sheet.close(); done(); return { ok: true };
      });
    };
    if (cfg) draw(); else warn();
  }
  C.Actions['lock:create'] = () => flow('Criar PIN', (root, sheet) => createFlow(root, sheet, () => { C.UI.toast('PIN criado. O app vai pedir o PIN quando você voltar.', 'success'); C.App.render(); }));
  C.Actions['lock:change'] = () => { if (!cfg) return; flow('Trocar PIN', (root, sheet) => askCurrent(root, () => createFlow(root, sheet, () => { C.UI.toast('PIN trocado', 'success'); C.App.render(); }))); };
  C.Actions['lock:remove'] = () => { if (!cfg) return; flow('Remover PIN', (root, sheet) => askCurrent(root, () => { clear(); sheet.close(); C.UI.toast('PIN removido', 'info'); C.App.render(); })); };

  /** Cartão para a tela Perfil. */
  function card() {
    const I = C.Icons.svg;
    const body = cfg
      ? `<div class="row"><span class="row-ico cat" style="--cat:#16a34a" aria-hidden="true">${I('lock')}</span><span class="row-main"><b>PIN ativo</b><small>${cfg.len} números</small></span></div>
         <label class="field lock-auto"><span>Pedir o PIN</span><select data-lock-auto aria-label="Quando pedir o PIN">${AUTO.map((o) => `<option value="${o.v}" ${cfg.auto === o.v ? 'selected' : ''}>${o.l}</option>`).join('')}</select></label>
         <div class="actions"><button type="button" class="btn ghost grow" data-action="lock:change">Trocar PIN</button><button type="button" class="btn danger-ghost" data-action="lock:remove">Remover</button></div>`
      : `<div class="row"><span class="row-ico cat" style="--cat:#64748b" aria-hidden="true">${I('lock')}</span><span class="row-main"><b>Proteja o app com um PIN</b><small>Quem pegar o seu celular não abre o Caderninho.</small></span></div>
         <div class="actions"><button type="button" class="btn primary grow" data-action="lock:create">${I('key')} Criar PIN</button></div>`;
    return `<section class="card"><div class="card-title"><h2>${I('lock')} Trava do app</h2></div>${body}<p class="hint small">É uma trava para outras pessoas não abrirem o app. <b>Se você esquecer o PIN, não dá para recuperar:</b> só entra apagando os dados do app e restaurando a cópia de segurança. Anote o PIN num lugar seguro. Ela não esconde os dados guardados no aparelho, só trava o app.</p></section>`;
  }
  doc.addEventListener('change', (e) => { const s = e.target; if (s && s.matches && s.matches('[data-lock-auto]')) setAuto(Number(s.value)); });

  /* ---- travar de novo ao voltar para o app ---- */
  doc.addEventListener('visibilitychange', () => {
    if (!cfg) return;
    if (doc.hidden) { hiddenAt = Date.now(); return; }
    if (overlay || !hiddenAt) return;
    const away = (Date.now() - hiddenAt) / 1000;
    hiddenAt = 0;
    if (cfg.auto >= 0 && away >= cfg.auto) showLock();
  });

  load();
  C.Lock = { has, card, check, setPin, clear, setAuto, lockNow: showLock, _sha256: (s) => hex(sha256(enc(s))), _hash: hashPin, _cfg: () => cfg, _hide: (ms) => { hiddenAt = Date.now() - ms; } };
  if (cfg) showLock();
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 14e-share.js ===== */
/* ==========================================================================
Resumo do mês compartilhável (v6.4): gera uma imagem 1080×1350 (4:5) desenhada no próprio aparelho.
Por padrão NÃO mostra valores em reais (só porcentagens); a pessoa liga se quiser.
========================================================================== */
(function (global) {
  'use strict';
  const C = global.Caderninho;
  const U = C.Utils;
  const doc = global.document;
  const W = 1080, H = 1350;

  /** 6.5.13: 'semana' = últimos 7 dias (hoje e os 6 dias antes). */
  const isWeek = (mk) => mk === 'semana';
  function rangeOf(mk) { const td = U.today(); return isWeek(mk) ? { from: U.addDays(td, -6), to: td } : U.monthRange(mk); }
  function collect(mk) {
    const S = C.Store, st = S.get(), r = rangeOf(mk);
    const list = S.txInRange(r.from, r.to);
    const t = S.totals(list);
    const spend = {};
    list.filter((x) => x.type === 'out' && x.category !== 'meta').forEach((x) => { const g = S.rootCat('out', x.category); spend[g] = (spend[g] || 0) + x.amount; });
    const cats = Object.keys(spend).map((id) => ({ id, label: S.categoryInfo('out', id).label, sum: spend[id], pct: t.out > 0 ? Math.round((spend[id] / t.out) * 100) : 0 })).sort((a, b) => b.sum - a.sum).slice(0, 3);
    const gl = C.Ideas.scope(st.goals);
    const active = gl.filter((g) => !g.doneAt);
    const doneM = gl.filter((g) => g.doneAt && g.doneAt >= r.from && g.doneAt <= r.to).length;
    const tt = U.sum(active, (g) => g.target), ts = U.sum(active, (g) => g.saved);
    return { mk, t, count: list.length, cats, active: active.length, doneM, goalPct: tt > 0 ? Math.round((ts / tt) * 100) : null, streak: C.Game.streak(st).count, level: C.Game.levelFor(st.game.xp).level, label: isWeek(mk) ? 'Últimos 7 dias' : U.monthLabelFull(mk), week: isWeek(mk) };
  }

  function rr(x, c, X, Y, w, h, r) {
    x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath();
  }
  function wrap(x, text, maxW) {
    const out = []; let line = '';
    String(text).split(' ').forEach((w) => { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; });
    if (line) out.push(line);
    return out;
  }
  function loadTim(mood) {
    return new Promise((ok) => {
      let svg = '';
      try { svg = C.Art.timFlat({ mood, pose: 'wave', feet: false }); } catch (e) { return ok(null); }
      const img = new global.Image();
      img.onload = () => ok(img); img.onerror = () => ok(null);
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
  }

  /** Desenha o cartão e devolve o canvas. */
  async function draw(mk, showVals) {
    const d = collect(mk), t = d.t;
    const cv = doc.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    const FF = global.getComputedStyle(doc.body).fontFamily || 'sans-serif';
    const f = (w, s) => `${w} ${s}px ${FF}`;
    const net = t.in - t.out - t.saved;
    const rate = t.in > 0 ? Math.max(0, Math.round((t.net / t.in) * 100)) : null;
    const m = (v) => U.formatMoney(v).replace(/\u00a0/g, ' ');

    // fundo
    const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0f4a2e'); bg.addColorStop(1, '#0a3622');
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    x.fillStyle = 'rgba(255,255,255,.05)'; x.beginPath(); x.arc(960, 150, 340, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.arc(80, 1180, 260, 0, Math.PI * 2); x.fill();

    // topo
    x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    x.fillStyle = '#ffffff'; x.font = f(800, 54); x.fillText('Caderninho', 72, 118);
    x.font = f(700, 30); const lab = d.label; const lw = x.measureText(lab).width + 56;
    x.fillStyle = 'rgba(255,255,255,.16)'; rr(x, 0, W - 72 - lw, 76, lw, 56, 28); x.fill();
    x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.fillText(lab, W - 72 - lw / 2, 114); x.textAlign = 'left';

    // Tim
    const tim = await loadTim(net >= 0 ? 'happy' : 'think');
    if (tim) x.drawImage(tim, 740, 160, 310, 285);

    // manchete
    let head;
    if (showVals) head = net >= 0 ? `Sobrou ${m(net)}${d.week ? ' nesta semana' : ''}` : `Faltou ${m(-net)} ${d.week ? 'nesta semana' : 'neste mês'}`;
    else if (rate === null) head = d.week ? 'Mais uma semana anotando tudo!' : 'Mais um mês anotando tudo!';
    else if (rate >= 0) head = `Fiquei com ${rate}% do que ganhei`;
    else head = d.week ? 'Semana de ajustes: anotei tudo' : 'Mês de ajustes: anotei tudo';
    x.fillStyle = '#ffffff';
    head = head.replace(/R\$ /g, 'R$\u00a0');
    let hs = 78, lines;
    do { x.font = f(800, hs); lines = wrap(x, head, 640); hs -= 4; } while (lines.length > 2 && hs > 48);
    hs += 4;
    lines.slice(0, 2).forEach((ln, i) => x.fillText(ln, 72, 250 + i * (hs + 14)));
    x.fillStyle = 'rgba(255,255,255,.78)'; x.font = f(600, 34); x.fillText(d.week ? 'O meu resumo da semana' : 'O meu resumo do mês', 72, 250 + Math.min(2, lines.length) * (hs + 14) + 8);

    // painel
    x.fillStyle = '#f6faf7'; rr(x, 0, 48, 520, W - 96, 700, 56); x.fill();
    const PX = 96, PW = W - 192;
    const stats = showVals
      ? [['Entrou', m(t.in)], ['Saiu', m(t.out)], ['Guardei em metas', m(t.saved)]]
      : [['Saiu', t.in > 0 ? `${Math.round((t.out / t.in) * 100)}% da renda` : `${d.count} ${U.plural(d.count, 'anotação', 'anotações')}`], ['Guardei em metas', t.in > 0 ? `${Math.round((t.saved / t.in) * 100)}%` : '—'], ['Anotações', String(d.count)]];
    const cw = (PW - 40) / 3;
    stats.forEach((s, i) => {
      const cx = PX + i * (cw + 20);
      x.fillStyle = '#e4efe8'; rr(x, 0, cx, 566, cw, 150, 28); x.fill();
      x.fillStyle = '#5b6b63'; x.font = f(600, 26); x.fillText(s[0], cx + 24, 614);
      x.fillStyle = '#10372a'; let fs = 44; x.font = f(800, fs); while (x.measureText(s[1]).width > cw - 40 && fs > 26) { fs -= 2; x.font = f(800, fs); } x.fillText(s[1], cx + 24, 678);
    });
    // onde mais gastei
    x.fillStyle = '#10372a'; x.font = f(800, 38); x.fillText('Onde mais gastei', PX, 800);
    if (!d.cats.length) { x.fillStyle = '#5b6b63'; x.font = f(600, 30); x.fillText(d.week ? 'Sem gastos anotados nesta semana' : 'Sem gastos anotados neste mês', PX, 856); }
    d.cats.forEach((c, i) => {
      const y = 836 + i * 66;
      x.fillStyle = '#10372a'; x.font = f(700, 30); x.fillText(c.label, PX, y + 34);
      const bx = PX + 330, bw = PW - 330 - 110;
      x.fillStyle = '#dbe7df'; rr(x, 0, bx, y + 10, bw, 26, 13); x.fill();
      x.fillStyle = C.Art.catColor(c.id, 'out') || '#3fb27a'; rr(x, 0, bx, y + 10, Math.max(26, bw * c.pct / 100), 26, 13); x.fill();
      x.fillStyle = '#10372a'; x.textAlign = 'right'; x.fillText(`${c.pct}%`, PX + PW, y + 34); x.textAlign = 'left';
    });
    // metas
    x.fillStyle = '#10372a'; x.font = f(800, 38); x.fillText('Minhas metas', PX, 1086);
    x.font = f(600, 30); x.fillStyle = '#5b6b63';
    const mt = d.active || d.doneM ? `${d.active} em andamento · ${d.doneM} ${d.doneM === 1 ? 'batida' : 'batidas'} ${d.week ? 'nesta semana' : 'neste mês'}` : 'Ainda sem metas por aqui';
    x.fillText(mt, PX, 1136);
    if (d.goalPct !== null) {
      x.fillStyle = '#dbe7df'; rr(x, 0, PX, 1160, PW - 120, 26, 13); x.fill();
      x.fillStyle = '#3fb27a'; rr(x, 0, PX, 1160, Math.max(26, (PW - 120) * Math.min(100, d.goalPct) / 100), 26, 13); x.fill();
      x.fillStyle = '#10372a'; x.font = f(800, 30); x.textAlign = 'right'; x.fillText(`${d.goalPct}%`, PX + PW, 1186); x.textAlign = 'left';
    }
    // rodapé
    x.fillStyle = 'rgba(255,255,255,.92)'; x.font = f(700, 34);
    x.fillText(d.streak > 0 ? `${d.streak} ${d.streak === 1 ? 'dia' : 'dias'} seguidos · Nível ${d.level}` : `Nível ${d.level}`, 72, 1286);
    x.fillStyle = 'rgba(255,255,255,.62)'; x.font = f(600, 26); x.fillText('Organize o seu dinheiro com o Caderninho', 72, 1326);
    return cv;
  }
  const toBlob = (cv) => new Promise((ok) => cv.toBlob((b) => ok(b), 'image/png'));

  function open(mk) {
    mk = mk || U.monthKey(U.today());
    const monthKey = isWeek(mk) ? U.monthKey(U.today()) : mk;
    C.UI.openSheet({
      title: 'Compartilhar meu resumo',
      html: `<div class="share"><div class="share-tabs" role="group" aria-label="Período do resumo"><button type="button" class="pill${isWeek(mk) ? '' : ' active'}" data-per="${monthKey}" aria-pressed="${isWeek(mk) ? 'false' : 'true'}">Do mês</button><button type="button" class="pill${isWeek(mk) ? ' active' : ''}" data-per="semana" aria-pressed="${isWeek(mk) ? 'true' : 'false'}">Da semana</button></div><img class="share-img" alt="Prévia do cartão do mês" width="540" height="675"><label class="check"><input type="checkbox" name="vals"> Mostrar valores em reais</label><small class="muted">Por padrão a imagem mostra só porcentagens: ninguém vê quanto você ganhou ou gastou.</small><p class="share-msg" role="status" aria-live="polite"></p><div class="actions"><button type="button" class="btn ghost" data-save>${C.Icons.svg('download')} Salvar</button><button type="button" class="btn primary grow" data-share>${C.Icons.svg('share')} Compartilhar</button></div></div>`,
      onMount(body) {
        const img = body.querySelector('.share-img'), vals = body.querySelector('[name=vals]'), msg = body.querySelector('.share-msg');
        let blob = null, url = '';
        const fileKey = () => isWeek(mk) ? 'semana-' + U.today() : mk;
        const render = async () => {
          const cv = await draw(mk, vals.checked); blob = await toBlob(cv);
          img.alt = isWeek(mk) ? 'Prévia do cartão da semana' : 'Prévia do cartão do mês';
          if (url) URL.revokeObjectURL(url);
          url = URL.createObjectURL(blob); img.src = url;
        };
        vals.addEventListener('change', render);
        body.querySelectorAll('[data-per]').forEach((b) => b.addEventListener('click', () => {
          mk = b.dataset.per;
          body.querySelectorAll('[data-per]').forEach((o) => { const on = o === b; o.classList.toggle('active', on); o.setAttribute('aria-pressed', on ? 'true' : 'false'); });
          msg.textContent = '';
          render();
        }));
        render();
        body.querySelector('[data-share]').addEventListener('click', async () => {
          if (!blob) return;
          const file = new global.File([blob], `caderninho-${fileKey()}.png`, { type: 'image/png' });
          try {
            if (global.navigator.canShare && global.navigator.canShare({ files: [file] })) { await global.navigator.share({ files: [file], title: isWeek(mk) ? 'Minha semana no Caderninho' : 'Meu mês no Caderninho' }); return; }
          } catch (e) { if (e && e.name === 'AbortError') return; }
          msg.textContent = 'Não consegui abrir o compartilhamento aqui. Toque em Salvar, ou segure o dedo na imagem para guardá-la.';
        });
        body.querySelector('[data-save]').addEventListener('click', () => {
          if (!blob) return;
          const a = doc.createElement('a'); a.href = url; a.download = `caderninho-${fileKey()}.png`; doc.body.appendChild(a); a.click(); a.remove();
          msg.textContent = 'Imagem salva. Se não apareceu nos seus downloads, segure o dedo na imagem para guardá-la.';
        });
      },
    });
  }
  C.Actions['share:open'] = (el) => open(el.dataset.month);
  C.Share = { open, draw, collect };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 14f-ideias.js ===== */
/* ==========================================================================
   Ideias do relatório (v6.4.16). Cada função nova mora dentro de uma tela que já existe:
   - Contas: lembretes de cobrança (3 dias antes, no dia, depois de atrasar), Meus clientes,
     Contas fixas, DAS do MEI.
   - Pessoal x Negócio: chavinha no lançamento e na conta + filtro em Resumo e Ganhos e gastos.
   - Lançamento rápido: repetir, texto livre, categoria sugerida, conta fixa que volta sozinha.
   - Resumo: resumo por WhatsApp e calendário. Metas: "sobrou, guarde". Início: previsão em 1 linha.
   O app NÃO manda mensagens sozinho: ele mostra quem lembrar e abre o WhatsApp com o texto pronto.
   ========================================================================== */
(function (global) {
  'use strict';

  const C = global.Caderninho;
  const U = C.Utils, Store = C.Store, UI = C.UI;
  const esc = U.escapeHTML, I = C.Icons.svg;
  const $m = (c) => `<span class="money" data-c="${Math.round(Number(c) || 0)}">${U.formatMoney(c)}</span>`;
  const act = (a, attrs) => `data-action="${a}" ${attrs || ''}`;
  const sellsOn = () => !!Store.sellsOn();

  function wa(phone, text) {
    const url = `https://wa.me/${phone || ''}?text=${encodeURIComponent(text)}`;
    let w = null;
    try { w = global.open(url, '_blank'); } catch (e) { w = null; }
    if (w) { try { w.opener = null; } catch (e) { /* ignore */ } return true; }
    UI.toast('O navegador bloqueou a nova janela.', 'error', { action: { label: 'Abrir WhatsApp', run: () => { global.location.href = url; } } });
    return false;
  }

  /* ---------------- Pessoal x Negócio ---------------- */
  /* 6.5.0: o contexto (Pessoal | Negócio | Consolidado) fica guardado no perfil e vale para o app inteiro.
     "Consolidado" (pessoal + negócio somados) só aparece quando a pessoa escolhe. Sem escolha: abre no lado do último lançamento. */
  function hasBiz() { const s = Store.get(); return s.transactions.some((t) => t.biz) || s.bills.some((b) => b.biz); }
  function scopeVisible() { return sellsOn() || hasBiz(); }
  function scopeNow() {
    if (!scopeVisible()) return 'all';
    const p = Store.get().profile;
    return p.ctx || (p.lastBiz ? 'negocio' : 'pessoal');
  }
  /* 'all' aqui significa "sem filtro" (usado quando o negócio nem existe). Consolidado explícito também não filtra. */
  function scope(list) {
    const v = scopeNow();
    if (v === 'all') return list;
    return list.filter((t) => (v === 'negocio') === !!t.biz);
  }
  /* 6.5.2: o seletor fica FIXO no topo (junto do cabeçalho), grande e com cor de cada lado. A mesma função serve para o app todo. */
  function scopeChips() {
    if (!scopeVisible()) return '';
    const cur = scopeNow();
    const P = [['pessoal', 'Pessoal', 'user'], ['negocio', 'Negócio', 'briefcase'], ['all', 'Os dois', 'chart']];
    const hint = cur === 'all' ? '<small class="ctx-note">Somando pessoal + negócio. Escolha um lado para não misturar.</small>' : '';
    return `<div class="filters scope-chips ctx-seg" role="group" aria-label="Ver o dinheiro pessoal ou do negócio">${P.map((p) => `<button type="button" class="pill ctx-${p[0]} ${cur === p[0] ? 'active' : ''}" ${act('ideas:scope', `data-v="${p[0]}"`)} aria-pressed="${cur === p[0]}">${I(p[2])}<span>${p[1]}</span></button>`).join('')}</div>${hint}`;
  }
  /* Ao anotar algo novo, a pessoa já cai do lado que está olhando (Pessoal ou Negócio). No Consolidado, vale o último lado usado. */
  function defaultBiz() { const v = scopeNow(); return v === 'negocio' ? true : v === 'pessoal' && scopeVisible() ? false : !!Store.get().profile.lastBiz; }
  C.Actions['ideas:scope'] = (el) => { const v = el.dataset.v; Store.setProfile({ ctx: ['pessoal', 'negocio', 'all'].includes(v) ? v : 'pessoal' }); C.App.render(); };

  /* ---------------- Categoria sugerida ---------------- */
  const WORDS = {
    out: [
      ['transporte', /\b(gasolina|combustivel|etanol|diesel|uber|99|taxi|onibus|passagem|metro|estacionamento|pedagio|moto|bilhete)\b/],
      ['mercado', /\b(mercado|supermercado|feira|hortifruti|atacado|atacadao|sacolao|acougue)\b/],
      ['comida', /\b(lanche|almoco|jantar|pizza|restaurante|ifood|cafe|padaria|marmita|sorvete|hamburguer|pastel)\b/],
      ['moradia', /\b(aluguel|condominio|iptu|reforma|moveis)\b/],
      ['contas', /\b(luz|energia|agua|internet|telefone|celular|gas|boleto|mei)\b/],
      ['saude', /\b(farmacia|remedio|medico|dentista|consulta|exame|hospital)\b/],
      ['educacao', /\b(escola|curso|livro|faculdade|aula|material escolar)\b/],
      ['lazer', /\b(cinema|show|bar|viagem|netflix|spotify|jogo|passeio|festa)\b/],
      ['compras', /\b(roupa|sapato|tenis|loja|shopping|eletronico)\b/],
    ],
    in: [
      ['salario', /\b(salario|pagamento do mes)\b/],
      ['vendas', /\b(vendi|venda|vendas|servico|cliente|faxina|freela|diaria)\b/],
      ['presente', /\b(presente|ganhei)\b/],
      ['extra', /\b(extra|bico|gorjeta)\b/],
    ],
  };
  /** Primeiro olha o seu histórico (mesmo nome → mesma categoria); sem histórico, usa palavras comuns. */
  function guessCategory(type, note) {
    const k = Store.normKey(note);
    if (k.length < 3) return null;
    const h = Store.suggestCategory(type, note);
    if (h) return h;
    const list = WORDS[type === 'in' ? 'in' : 'out'];
    for (let i = 0; i < list.length; i++) if (list[i][1].test(k)) return list[i][0];
    return Store.catalogGuess(type, note);
  }

  /* 6.5.10: o que você repete todo dia (café, ônibus...) e a categoria que você mais usa */
  function usualRepeats(n) {
    const today = U.today(), from = U.addDays(today, -60);
    const map = new Map();
    scope(Store.get().transactions).forEach((t) => {
      if (t.date < from || t.category === 'meta' || t.billId || t.goalId || !(t.amount > 0)) return;
      const k = [t.type, Store.normKey(t.note), t.category, t.amount, t.biz ? 1 : 0].join('|');
      const g = map.get(k) || { n: 0, last: '', t };
      g.n++; if (t.date >= g.last) { g.last = t.date; g.t = t; }
      map.set(k, g);
    });
    return [...map.values()].filter((g) => g.n >= 2).sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : -1)).slice(0, n || 2).map((g) => g.t);
  }
  /** 6.5.13: acha uma anotação igual (mesmo dia, tipo, valor, lado e nome ou categoria). */
  function findDuplicate(d) {
    const key = (t) => Store.normKey(t.note || '');
    return Store.get().transactions.find((t) => t.date === d.date && t.type === d.type && t.amount === d.amount && !t.goalId && !t.billId && t.category !== 'meta'
      && !!t.biz === !!d.biz && (d.note && d.note.trim() ? key(t) === Store.normKey(d.note) : (!(t.note || '').trim() && t.category === d.category)));
  }
  function usualCategory(type, amount) {
    const from = U.addDays(U.today(), -120);
    const list = Store.get().transactions.filter((t) => t.type === type && t.category !== 'meta' && !t.goalId && t.date >= from);
    const top = (arr, min) => {
      const c = new Map(); arr.forEach((t) => c.set(t.category, (c.get(t.category) || 0) + 1));
      let best = null, bn = 0; c.forEach((v, k) => { if (v > bn) { best = k; bn = v; } });
      return bn >= min ? best : null;
    };
    if (amount > 0) { const byAmt = top(list.filter((t) => t.amount === amount), 2); if (byAmt) return byAmt; }
    const c = top(list, 3);
    return c === 'outros' ? null : c;
  }

  /* ---------------- Escrever do seu jeito: "gastei 80 de gasolina" ---------------- */
  function parseQuick(text) {
    const raw = String(text || '').trim();
    const m = /\d[\d.,]*/.exec(raw);
    if (!m) return null;
    let n = m[0].replace(/[.,]+$/, '');
    if (n.indexOf(',') >= 0) n = n.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(n)) n = n.replace(/\./g, '');
    const cents = Math.round(parseFloat(n) * 100);
    if (!(cents > 0) || cents > U.MAX_CENTS) return null;
    const k = Store.normKey(raw.slice(0, m.index) + ' ' + raw.slice(m.index + m[0].length));
    const isIn = /\b(recebi|ganhei|vendi|entrou|recebimento|me pagou|me pagaram|pagaram|salario|deposito)\b/.test(k);
    const stop = ['gastei', 'paguei', 'comprei', 'recebi', 'ganhei', 'vendi', 'entrou', 'reais', 'real', 'rs', 'r', 'de', 'do', 'da', 'com', 'no', 'na', 'em', 'um', 'uma', 'para', 'pra', 'por', 'me', 'pagou', 'pagaram', 'foi', 'hoje', 'ontem'];
    let note = k.split(' ').filter((w) => w && stop.indexOf(w) < 0).join(' ');
    note = note ? note.charAt(0).toUpperCase() + note.slice(1) : '';
    return { type: isIn ? 'in' : 'out', amount: cents, note: note.slice(0, 80), date: /\bontem\b/.test(k) ? U.addDays(U.today(), -1) : U.today() };
  }

  /* ---------------- Código do boleto (colar) ---------------- */
  function parseBoleto(raw) {
    const d = String(raw || '').replace(/\D/g, '');
    const today = U.today();
    const factorToDate = (f) => {
      if (!f) return '';
      const c = [U.addDays('1997-10-07', f)];
      if (f >= 1000) c.push(U.addDays('2025-02-22', f - 1000));
      c.sort((a, b) => Math.abs(U.diffDays(today, a)) - Math.abs(U.diffDays(today, b)));
      return Math.abs(U.diffDays(today, c[0])) > 800 ? '' : c[0];
    };
    let cents = 0, due = '';
    if (d.length === 47) { cents = Number(d.slice(37)); due = factorToDate(Number(d.slice(33, 37))); }
    else if (d.length === 44 && d[0] !== '8') { cents = Number(d.slice(9, 19)); due = factorToDate(Number(d.slice(5, 9))); }
    else if ((d.length === 48 || d.length === 44) && d[0] === '8' && '67'.indexOf(d[2]) >= 0) {
      const bc = d.length === 48 ? [0, 12, 24, 36].map((i) => d.slice(i, i + 11)).join('') : d;
      cents = Number(bc.slice(4, 15));
    } else return null;
    if (!(cents > 0) || cents > U.MAX_CENTS) return null;
    return { amount: cents, due };
  }

  /* ---------------- Régua de cobrança ---------------- */
  function stage(b, today) {
    if (!b || b.kind !== 'receive' || b.status !== 'open') return null;
    const n = U.diffDays(today || U.today(), b.dueDate);
    if (n >= 1 && n <= 3) return { key: 'before', n, txt: `vence ${n === 1 ? 'amanhã' : 'em ' + n + ' dias'}` };
    if (n === 0) return { key: 'today', n, txt: 'vence hoje' };
    if (n <= -2) return { key: 'late', n, txt: `atrasada há ${-n} dias` };
    return null;
  }
  const normName = (b) => Store.normKey(b.person || b.title);

  function contasExtras(today, pixAsk) {
    const sc = scopeNow();
    const open = scope(Store.openBills());
    const todo = open.filter((b) => stage(b, today) && b.lastChargeAt !== today).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
    let html = '';
    if (todo.length) {
      html += `<details class="card remind" aria-label="Lembretes de hoje"><summary class="remind-sum">
        <span class="sh-ic">${I('bell')}</span><b>Lembrar hoje</b><i class="n warn">${todo.length}</i><span class="steps-chev" aria-hidden="true"></span></summary>
        <div class="list">${todo.map((b) => { const st = stage(b, today); return `<div class="row remind-row"><span class="row-main"><b>${esc(b.person || b.title)}</b><small>${esc(b.title)} · ${U.formatMoney(b.amount)} · ${st.txt}</small></span><button type="button" class="btn wa small" ${act('bill:charge', `data-id="${esc(b.id)}"`)}>${I('message')} ${b.phone ? 'Lembrar' : 'Cadastrar WhatsApp'}</button></div>`; }).join('')}</div>
      </details>`;
    }
    const all = Store.get().bills;
    /* 6.5.2: só UMA sugestão por vez (Preparar janeiro, guia do MEI na semana do vencimento ou Pix); as outras continuam nas ferramentas */
    const prompts = [];
    const nyHtml = C.Year ? C.Year.card() : '';
    const dayN = Number(today.slice(8));
    /* 6.5.4: o convite do DAS só sobe para a tela na semana do vencimento (dia 13 a 20); no resto do mês ele fica em Ferramentas do negócio > MEI e impostos */
    if (sellsOn() && sc !== 'pessoal' && dayN >= 13 && dayN <= 20 && !all.some((b) => /^das\b/i.test(b.title) && b.recurring) && !dasHidden()) {
      prompts.push(`<section class="card das-card"><div class="sh"><h2><span class="sh-ic">${I('briefcase')}</span>Guia mensal do MEI (DAS)</h2></div>
        <p class="hint exp-t">É a guia que o MEI paga todo mês, sempre no dia 20. Cadastre uma vez e eu lembro você todo mês.</p>
        <div class="actions"><button type="button" class="btn ghost small" ${act('ideas:das-hide')}>Agora não</button><button type="button" class="btn primary small grow" ${act('ideas:das')}>${I('plus')} Cadastrar a guia</button></div></section>`);
    }
    prompts.push(nyHtml); /* o DAS na semana do vencimento passa na frente de Preparar janeiro */
    if (pixAsk) prompts.push(pixAsk);
    html += (prompts.find(Boolean) || '') + (C.Year && sc !== 'pessoal' ? C.Year.dasnWarn() : '');
    return html;
  }

  /* 6.5.0: ferramentas da tela Contas, por contexto e sem repetir o que já está em outras telas.
     Pessoal = dia a dia da casa. Negócio = vender, cobrar, entregar, impostos. Consolidado mostra as duas listas. */
  function contasTools() {
    const sc = scopeNow(), biz = sellsOn() || hasBiz();
    const dia = bizGroup('repeat', 'Cadastrar',
      lnk('bill:new', 'file', 'Ler boleto', 'Foto, PDF ou números do boleto', 'data-kind="pay" data-boleto="1"')
      + lnk('ideas:fixed', 'repeat', 'Contas fixas', 'Aluguel, internet e outras todo mês')
      + lnk('ideas:subs', 'refresh', 'Assinaturas', 'Netflix, Spotify e outras')
      + lnk('ideas:card', 'wallet', 'Cartão de crédito', 'Fatura e compras no cartão'))
      + bizGroup('calendar', 'Ver e planejar',
      lnk('e:list', 'bag', 'Lista de compras <span style="background:#f2b632;color:#123528;font-size:10px;font-weight:800;padding:2px 7px;border-radius:99px;vertical-align:2px;margin-left:4px">NOVO</span>', 'Anote em casa e marque no mercado')
      + lnk('ideas:calendar', 'calendar', 'Calendário do mês', 'Contas dia a dia')
      + lnk('f:day', 'chart', 'Resumo do dia', 'Hoje e os próximos 7 dias')
      + lnk('e:ny', 'calendar', 'Preparar janeiro', 'IPVA, IPTU, material escolar e contas fixas'));
    const hasBdays = (Store.get().bdays || []).some((x) => !x.del);
    const neg = bizGroup('briefcase', 'MEI e impostos',
      lnk('ideas:das', 'briefcase', 'Guia mensal do MEI (DAS)', 'Eu lembro você todo mês')
      + lnk('e:dasn', 'file', C.Year ? C.Year.dasnLabel() : 'Declaração anual do MEI (DASN)', 'Passo a passo, uma vez por ano')
      + lnk('d:tax', 'shield', 'Caixinha do imposto', 'Separe um pouco de cada venda'))
      + bizGroup('zap', 'Vender e caixa',
      lnk('e:quick', 'zap', 'Venda rápida', 'Anote na hora, sem cadastro')
      + lnk('f:price', 'tag', 'Quanto cobrar?', 'Calcule o preço do seu serviço')
      + lnk('f:list', 'notebook', 'Fiado', 'Venda para pagar depois')
      + lnk('d:close', 'clock', 'Fechar o dia', 'Quanto entrou hoje e como recebeu'))
      + bizGroup('wallet', 'Clientes e cobranças',
      lnk('ideas:clients', 'wallet', 'Meus clientes', 'Quem deve e quem está em dia')
      + lnk('bill:new', 'message', 'Cobrança fixa por WhatsApp', 'Cliente fixo, cobrado todo mês', 'data-kind="receive" data-recur="1"')
      + lnk('e:note', 'file', 'Registrar nota emitida', 'Vira uma conta a receber')
      + lnk('bill:new', 'pencil', 'Orçamento para cliente', 'Envie o valor pelo WhatsApp', 'data-kind="receive"')
      + (hasBdays ? lnk('e:bday', 'gift', 'Aniversários de clientes', 'Os que você já salvou') : ''))
      + bizGroup('calendar', 'Atender e entregar',
      lnk('g:agenda', 'calendar', 'Agenda', 'Compromissos com sinal por Pix')
      + lnk('e:orders', 'bag', 'Encomendas', 'Pedidos com sinal e prazo')
      + lnk('g:stock', 'library', 'Estoque', 'O que você tem para vender'));
    /* 6.5.2: ferramentas ficam recolhidas (abrem com um toque) para a tela não ficar cheia */
    const foldDia = C.Fold('<!--S ct-dia|bolt|Ferramentas do dia a dia|Boleto, contas fixas, cartão, assinaturas e calendário-->' + dia + '<!--/S-->');
    const foldNeg = C.Fold('<!--S ct-neg|briefcase|Ferramentas do negócio|MEI e impostos, vender, cobrar, agenda e estoque-->' + neg + '<!--/S-->');
    if (sc === 'pessoal' || !biz) return foldDia;
    if (sc === 'negocio') return foldNeg;
    return foldDia + foldNeg;
  }

  const DAS_KEY = 'cad:das-hide';
  function dasHidden() { return Store.kvGet(DAS_KEY, '') === '1'; }
  C.Actions['e:list'] = () => { global.location.hash = '#/lista'; }; /* 6.5.19: tela interna, sem sair do app */

  C.Actions['ideas:das-hide'] = () => { try { Store.kvSet(DAS_KEY, '1'); } catch (e) { /* ignore */ } C.App.render(); };

  C.Actions['ideas:das'] = () => {
    UI.openSheet({
      title: 'DAS do MEI',
      html: `<form class="form" novalidate>
        ${UI.help('O <b>DAS</b> é o imposto mensal do MEI. O valor está na sua guia e muda quando o salário mínimo muda. Eu só <b>lembro</b>: não pago nada por você.', { tone: 'tip', force: true })}
        <label class="field"><span>Valor da guia</span><div class="money-input"><b>R$</b><input name="amount" inputmode="decimal" placeholder="0,00" aria-label="Valor do DAS em reais"></div></label>
        <label class="field"><span>Vence todo dia</span><input type="number" name="day" min="1" max="28" inputmode="numeric" value="20"></label>
        <div class="actions"><button type="button" class="btn primary grow" data-save>Salvar e lembrar todo mês</button></div>
      </form>`,
      onMount(body, sheet) {
        const el = body.querySelector('form').elements;
        UI.bindMoney(el.amount);
        body.querySelector('[data-save]').addEventListener('click', () => {
          const amount = U.parseMoney(el.amount.value);
          if (amount <= 0) { UI.toast('Digite o valor da guia do DAS.', 'error'); return; }
          const day = U.clamp(Math.round(Number(el.day.value)) || 20, 1, 28);
          const today = U.today();
          let due = `${U.monthKey(today)}-${U.pad(day)}`;
          if (due < today) due = U.addMonths(due, 1, day);
          try { Store.addBill({ kind: 'pay', title: 'DAS do MEI', amount, dueDate: due, recurring: true, biz: true }); } catch (e) { UI.toast(e.message || 'Não deu para salvar.', 'error'); return; }
          UI.toast('Pronto! Eu lembro do DAS todo mês.', 'success');
          sheet.close();
        });
      },
    });
  };

  /* ---------------- Meus clientes ---------------- */
  C.Actions['ideas:clients'] = () => {
    const today = U.today(), mk = U.monthKey(today), r = U.monthRange(mk);
    const map = new Map();
    Store.get().bills.filter((b) => b.kind === 'receive').forEach((b) => {
      const k = normName(b); if (!k) return;
      const g = map.get(k) || { name: b.person || b.title, open: [], paid: 0, fixed: false };
      if (b.person && !g.hasPerson) { g.name = b.person; g.hasPerson = true; }
      if (b.recurring) g.fixed = true;
      if (b.status === 'open') g.open.push(b); else if (b.paidAt && b.paidAt >= r.from && b.paidAt <= r.to && !(b.credit < 0)) g.paid += b.amount;
      map.set(k, g);
    });
    const rows = Array.from(map.values()).map((g) => {
      g.open.sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
      const late = g.open.filter((b) => U.diffDays(today, b.dueDate) < 0);
      const owed = g.open.filter((b) => b.dueDate <= r.to); /* só o que já está valendo: a conta do mês que vem não conta como dívida */
      return Object.assign(g, { late, owed, lateSum: U.sum(late, (b) => b.amount), openSum: U.sum(owed, (b) => b.amount) });
    }).sort((a, b) => (b.lateSum - a.lateSum) || (b.openSum - a.openSum));
    const toReceive = U.sum(Store.openBills().filter((b) => b.kind === 'receive' && b.dueDate <= r.to), (b) => b.amount);
    const lateAll = U.sum(rows, (g) => g.lateSum);
    const paidAll = U.sum(rows, (g) => g.paid);
    UI.openSheet({
      title: 'Meus clientes',
      html: `<div class="cl-sum"><div><small>A receber até o fim do mês</small><b class="pos">${$m(toReceive)}</b></div><div><small>Atrasado</small><b class="${lateAll ? 'neg' : ''}">${$m(lateAll)}</b></div><div><small>Já recebido no mês</small><b>${$m(paidAll)}</b></div></div>
        <div class="list">${rows.length ? rows.map((g) => {
    const st = g.late.length ? `<span class="tag bad">deve ${U.formatMoney(g.lateSum)} atrasado</span>` : g.owed.length ? `<span class="tag">tem ${U.formatMoney(g.openSum)} a receber</span>` : '<span class="tag ok">em dia</span>';
    const first = g.owed[0];
    return `<div class="row"><span class="row-main"><b>${esc(g.name)}${g.fixed ? ' <span class="tag">todo mês</span>' : ''}</b><small>${st}</small></span>${first ? `<button type="button" class="btn wa small" ${act('bill:charge', `data-id="${esc(first.id)}"`)}>${I('message')} Cobrar</button>` : ''}</div>`;
  }).join('') : '<p class="hint">Quando você cadastrar uma conta “a receber”, o cliente aparece aqui.</p>'}</div>
        ${UI.help('Aqui você vê <b>quem deve</b>, quem está em dia e quanto vai entrar. O app não sabe sozinho se o cliente pagou: quando o dinheiro cair, toque em <b>Recebi</b> na conta.', { tone: 'tip' })}`,
    });
  };

  /* ---------------- Contas fixas ---------------- */
  C.Actions['ideas:fixed'] = () => {
    const seen = new Map();
    Store.openBills().filter((b) => b.recurring).forEach((b) => { const k = b.kind + '|' + Store.normKey(b.title); if (!seen.has(k)) seen.set(k, b); });
    const list = Array.from(seen.values()).sort((a, b) => b.amount - a.amount);
    const pay = U.sum(list.filter((b) => b.kind === 'pay'), (b) => b.amount);
    const recv = U.sum(list.filter((b) => b.kind === 'receive'), (b) => b.amount);
    UI.openSheet({
      title: 'Contas fixas',
      html: `<div class="cl-sum"><div><small>Você paga por mês</small><b class="neg">${$m(pay)}</b></div><div><small>Entra por mês</small><b class="pos">${$m(recv)}</b></div></div>
        <div class="list">${list.map((b) => `<button type="button" class="row" ${act('bill:open', `data-id="${esc(b.id)}"`)}><span class="row-main"><b>${esc(b.title)}</b><small>${b.kind === 'receive' ? 'Entra' : 'Sai'} todo dia ${Number(b.dueDate.slice(8))}${b.biz ? ' · negócio' : ''}</small></span><span class="amount ${b.kind === 'receive' ? 'in' : 'out'}">${$m(b.amount)}</span></button>`).join('') || '<p class="hint">Nenhuma conta fixa ainda.</p>'}</div>
        ${UI.help('Conta fixa é a que se repete <b>todo mês</b> (aluguel, internet, assinatura). Ela <b>volta sozinha</b> no mês seguinte, mesmo se você esquecer de marcar como pago. Para parar, toque nela e tire a marca “Repete todo mês”.', { tone: 'tip' })}`,
    });
  };

  /* ---------------- Orçamento por WhatsApp (texto) ---------------- */
  function quoteText(d) {
    const me = Store.get().profile.name ? U.firstName(Store.get().profile.name) : '';
    const hi = d.person ? `Olá, ${U.firstName(d.person)}! Tudo bem?` : 'Olá! Tudo bem?';
    let t = `${hi} Segue o orçamento:\n\nServiço: ${d.title}\nValor: ${U.formatMoney(d.amount)}\nValidade: até ${U.formatDate(U.addDays(U.today(), 7))}\n\nSe estiver tudo certo, é só me responder aqui que eu confirmo. Obrigado!`;
    if (me) t += `\n\n— ${me}`;
    return t.replace(/\u00a0/g, ' ');
  }
  function sendQuote(d) {
    if (read('cad:logo')) { quoteImage(d, read('cad:logo')); return true; }
    const phone = d.phone ? U.normalizePhoneBR(d.phone) : '';
    return wa(phone || '', quoteText(d));
  }

  /* ---------------- Resumo por WhatsApp ---------------- */
  C.Actions['ideas:wa-month'] = (el) => {
    const mk = el.dataset.month || U.monthKey(U.today());
    const r = U.monthRange(mk);
    const all = Store.txInRange(r.from, r.to);
    const t = Store.totals(all), F = U.formatMoney;
    const lines = [`Resumo de ${U.monthLabelFull(mk)}`, '', `Entrou: ${F(t.in)}`, `Saiu: ${F(t.out)}`, `Guardado em metas: ${F(t.saved)}`, `Sobrou: ${F(t.net)}`];
    const b = Store.totals(all.filter((x) => x.biz));
    if (b.in || b.out) lines.push('', 'Só do negócio:', `Entrou: ${F(b.in)}`, `Saiu: ${F(b.out)}`, `Lucro: ${F(b.in - b.out)}`);
    const das = Store.get().bills.filter((x) => /^das\b/i.test(x.title) && x.status === 'done' && x.paidAt && x.paidAt >= r.from && x.paidAt <= r.to);
    if (das.length) lines.push('', `DAS pago no mês: ${F(U.sum(das, (x) => x.amount))}`);
    const cats = new Map();
    all.filter((x) => x.type === 'out' && x.category !== 'meta').forEach((x) => { const g = Store.rootCat('out', x.category); cats.set(g, (cats.get(g) || 0) + x.amount); });
    const top = Array.from(cats.entries()).sort((p, q) => q[1] - p[1]).slice(0, 3);
    if (top.length) lines.push('', 'Onde mais gastou:', ...top.map((c) => `- ${Store.categoryInfo('out', c[0]).label}: ${F(c[1])}`));
    lines.push('', '— enviado pelo Caderninho');
    wa('', lines.join('\n').replace(/\u00a0/g, ' '));
  };

  /* ---------------- Calendário do mês ---------------- */
  C.Actions['ideas:calendar'] = (el) => {
    const mk = el.dataset.month || U.monthKey(U.today());
    const r = U.monthRange(mk);
    const txs = scope(Store.txInRange(r.from, r.to)).filter((t) => t.category !== 'meta');
    const bills = Store.openBills().filter((b) => b.dueDate >= r.from && b.dueDate <= r.to);
    const byDay = new Map();
    txs.forEach((t) => { const g = byDay.get(t.date) || { net: 0 }; g.net += t.type === 'in' ? t.amount : -t.amount; byDay.set(t.date, g); });
    const dueDays = new Set(bills.map((b) => b.dueDate));
    const last = Number(r.to.slice(8));
    const first = new Date(Number(mk.slice(0, 4)), Number(mk.slice(5, 7)) - 1, 1).getDay();
    let cells = '';
    for (let i = 0; i < first; i++) cells += '<span class="cal-blank"></span>';
    for (let d = 1; d <= last; d++) {
      const iso = `${mk}-${U.pad(d)}`, g = byDay.get(iso);
      const dot = g ? (g.net >= 0 ? 'pos' : 'neg') : '';
      cells += `<button type="button" class="cal-day ${dueDays.has(iso) ? 'due' : ''} ${iso === U.today() ? 'today' : ''}" data-day="${iso}" aria-label="Dia ${d}"><b>${d}</b><i class="cal-dot ${dot}"></i></button>`;
    }
    UI.openSheet({
      title: U.monthLabelFull(mk),
      html: `<div class="cal-week" aria-hidden="true">${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((x) => `<span>${x}</span>`).join('')}</div>
        <div class="cal-grid">${cells}</div>
        <div class="cal-legend"><span><i class="cal-dot pos"></i> entrou mais</span><span><i class="cal-dot neg"></i> saiu mais</span><span><i class="cal-ring"></i> conta vence</span></div>
        <div data-day-list class="list"><p class="hint">Toque num dia para ver o que aconteceu.</p></div>`,
      onMount(body) {
        const box = body.querySelector('[data-day-list]');
        body.querySelector('.cal-grid').addEventListener('click', (e) => {
          const b = e.target.closest('[data-day]'); if (!b) return;
          const iso = b.dataset.day;
          body.querySelectorAll('.cal-day.sel').forEach((x) => x.classList.remove('sel')); b.classList.add('sel');
          const rows = txs.filter((t) => t.date === iso).map((t) => { const info = Store.categoryInfo(t.type, t.category); return `<div class="row"><span class="row-main"><b>${esc(t.note || info.label)}</b><small>${esc(info.label)}${t.biz ? ' · negócio' : ''}</small></span><span class="amount ${t.type === 'in' ? 'in' : 'out'}">${t.type === 'in' ? '+' : '−'}${$m(t.amount)}</span></div>`; })
            .concat(bills.filter((x) => x.dueDate === iso).map((x) => `<div class="row"><span class="row-main"><b>${esc(x.title)}</b><small>${x.kind === 'receive' ? 'A receber' : 'A pagar'} · vence neste dia</small></span><span class="amount ${x.kind === 'receive' ? 'in' : 'out'}">${$m(x.amount)}</span></div>`));
          box.innerHTML = `<p class="hint"><b>${U.formatDate(iso)}</b></p>${rows.join('') || '<p class="hint">Nada anotado neste dia.</p>'}`;
        });
      },
    });
  };

  /* ---------------- Previsão em uma linha (dentro do cartão do Sobrou) ---------------- */
  function forecastCalc(mk, today, net) {
    if (mk !== U.monthKey(today)) return null;
    const end = U.monthRange(mk).to;
    const open = scope(Store.openBills()).filter((b) => b.dueDate <= end);
    const recv = U.sum(open.filter((b) => b.kind === 'receive'), (b) => b.amount);
    const pay = U.sum(open.filter((b) => b.kind === 'pay'), (b) => b.amount);
    // 6.4.25: ritmo = média por dia dos últimos 15 dias. Contas lançadas ficam de fora para não contar duas vezes.
    const last = scope(Store.txInRange(U.addDays(today, -14), today)).filter((x) => !x.billId && x.category !== 'meta' && !/\bDAS\b/.test(x.note || ''));
    if (!recv && !pay && !last.length) return null;
    const p = Store.get().profile, keep = p.taxMode === 'pct' ? 1 - p.taxVal / 100 : 1; // a parte do imposto não fica no bolso
    const pace = U.sum(last, (x) => (x.type === 'in' ? x.amount * keep : -x.amount)) / 15;
    const days = U.diffDays(today, end);
    const total = Math.round(net + recv - pay + pace * days);
    return { net, recv, pay, nRecv: open.filter((b) => b.kind === 'receive').length, nPay: open.filter((b) => b.kind === 'pay').length, pace, days, proj: Math.round(pace * days), total, end, nLast: last.length };
  }
  function forecastLine(mk, today, net) {
    const fc = forecastCalc(mk, today, net); if (!fc) return '';
    const total = fc.total;
    const month = U.monthName(mk).toLowerCase();
    return `<p class="forecast-note"><b>No ritmo dos últimos 15 dias, ${total < 0 ? `você fecha o mês faltando ${$m(-total)}` : `você fecha ${month} com ${$m(total)} no bolso`}.</b><small>É uma estimativa: seu dia a dia e as contas que ainda faltam.</small> ${btn('ideas:daily', 'Ver dia a dia')} <button type="button" class="why-link" data-action="why:open" data-k="prev" data-mk="${mk}">Como calculei?</button></p>`;
  }

  /* ---------------- Sobrou? Guarde agora (tela Metas) ---------------- */
  function saveLeft() {
    const s = Store.get(), today = U.today(), r = U.monthRange(U.monthKey(today));
    const t = Store.totals(Store.txInRange(r.from, r.to).filter((x) => !x.biz)); /* metas são pessoais: só o que sobrou do dinheiro pessoal */
    const goals = s.goals.filter((g) => !g.biz && !g.doneAt && g.saved < g.target).sort((a, b) => ((a.due || '9') < (b.due || '9') ? -1 : 1));
    if (t.net <= 0 || !goals.length) return '';
    const g = goals[0];
    const half = Math.floor(t.net / 2);
    return `<section class="card saveleft"><b>${I('spark')} Sobrou ${$m(t.net)} neste mês</b><p class="hint exp-t">Guardar uma parte agora ajuda a não gastar sem querer. Que tal separar metade, ${$m(half)}?</p><button type="button" class="btn primary small block" ${act('goal:deposit', `data-id="${esc(g.id)}" data-amount="${half}"`)}>${I('target')} Guardar em “${esc(g.title)}”</button></section>`;
  }

  /* ---------------- Contas fixas entram sozinhas ---------------- */
  let timer = null;
  function sched(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => { try { Store.spawnFixedBills(); } catch (e) { console.error(e); } }, ms == null ? 800 : ms);
  }
  Store.subscribe(() => sched());
  global.document.addEventListener('visibilitychange', () => { if (!global.document.hidden) sched(300); });
  sched(2000);

  /* ---- 6.4.16: dia a dia, comparação, assinaturas, mês fechado, voz ---- */
  const btn = (a, label, extra) => `<button type="button" class="btn ghost small" ${act(a, extra)}>${label}</button>`;
  /* 6.4.29: linha de atalho/grupo — ícone, título e uma frase curta. */
  const lnk = (a, icon, label, sub, extra) => `<button type="button" class="row" ${act(a, extra || '')}><span class="row-ico">${I(icon)}</span><span class="row-main"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span>${I('chevron-right', 'go')}</button>`;
  const bizGroup = (icon, title, items) => `<h2 class="section-title">${I(icon)} ${title}</h2><div class="card list">${items}</div>`;
  const row = (a, b, c) => `<div class="row"><span class="row-main"><b>${a}</b><small>${b}</small></span><b>${c}</b></div>`;
  C.Actions['ideas:daily'] = () => {
    const today = U.today(), r = U.monthRange(U.monthKey(today));
    let bal = Store.totals(scope(Store.txInRange(r.from, r.to))).net;
    const rows = Store.openBills().filter((b) => b.dueDate <= r.to).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1)).map((b) => {
      const v = b.kind === 'receive' ? b.amount : -b.amount;
      bal += v;
      return row(`${U.formatDate(b.dueDate < today ? today : b.dueDate)} · ${esc(b.title)}`, `${v > 0 ? 'entra' : 'sai'} ${$m(b.amount)}${b.dueDate < today ? ' (atrasada)' : ''}`, $m(bal));
    });
    UI.openSheet({ title: 'Dia a dia até o fim do mês', html: `<p class="hint">À direita: quanto deve ficar depois de cada conta.</p><div class="list">${rows.join('')}</div>` });
  };
  function compareLine(mk) {
    const today = U.today(), cur = mk === U.monthKey(today);
    const sums = (key, cut) => {
      const r = U.monthRange(key), m = {};
      scope(Store.txInRange(r.from, r.to)).forEach((t) => {
        if (t.type !== 'out' || t.category === 'meta' || (cut && Number(t.date.slice(8)) > Number(today.slice(8)))) return;
        const g = Store.rootCat('out', t.category); m[g] = (m[g] || 0) + t.amount;
      });
      return m;
    };
    const prev = U.monthKey(U.addMonths(`${mk}-01`, -1, 1));
    const a = sums(mk, cur);
    let b = sums(prev, cur), full = false;
    if (!Object.keys(b).some((k) => a[k])) { b = sums(prev); full = cur; }
    const both = Object.keys(b).filter((k) => a[k]);
    const top = (both.length ? both : Object.keys(b)).map((k) => [k, (a[k] || 0) - b[k]]).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))[0];
    if (!top) return '';
    if (!top[1]) return `<p class="hint">Você gastou o mesmo em ${esc(Store.categoryInfo('out', top[0]).label)} que no mês passado.</p>`;
    const pct = Math.round(Math.abs(top[1]) / b[top[0]] * 100);
    return `<p class="hint">Em ${esc(Store.categoryInfo('out', top[0]).label)}, você gastou <b>${pct}% a ${top[1] > 0 ? 'mais' : 'menos'}</b> que ${full ? 'no mês passado inteiro' : cur ? 'nesta mesma altura do mês passado' : 'no mês anterior'}.</p>`;
  }
  C.Actions['ideas:subs'] = () => {
    const re = /netflix|spotify|prime|disney|hbo|\bmax\b|globoplay|youtube|deezer|icloud|google one|apple|paramount|crunchyroll|chatgpt|canva|amazon|assinatura|streaming/i;
    const seen = new Map();
    Store.openBills().filter((b) => b.kind === 'pay' && b.recurring && (b.sub || re.test(b.title))).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1)).forEach((b) => { const k = Store.normKey(b.title); if (!seen.has(k)) seen.set(k, b); });
    const list = Array.from(seen.values()), total = U.sum(list, (b) => b.amount);
    const soon = list.filter((b) => U.diffDays(U.today(), b.dueDate) <= 3);
    UI.openSheet({ title: 'Assinaturas', onMount(body, sheet) { body.querySelector('[data-add]').addEventListener('click', () => { sheet.close(); setTimeout(addSub, 250); }); }, html: '<button type="button" class="btn primary" data-add>Adicionar assinatura</button>' + (list.length
      ? `<p>Você gasta <b>${$m(total)}</b> por mês (${$m(total * 12)} por ano).</p>${soon.length ? `<p class="hint">Atenção, vence em até 3 dias ou já venceu: <b>${soon.map((b) => esc(b.title)).join(', ')}</b>.</p>` : ''}<div class="list">${list.map((b) => row(esc(b.title), `vence ${U.formatDate(b.dueDate)}`, $m(b.amount))).join('')}</div>`
      : '<p class="hint">Nenhuma ainda. Toque em Adicionar assinatura.</p>') });

  };
  C.Actions['ideas:close-month'] = (el) => {
    const mk = el.dataset.month || U.monthKey(U.today()), r = U.monthRange(mk);
    const list = Store.txInRange(r.from, r.to), t = Store.totals(list);
    const tail = [['Entrou', t.in], ['Saiu', t.out], ['Guardado', t.saved], ['Sobrou', t.net]].map((x) => `${x[0]};${U.formatMoney(x[1]).replace(/\u00a0/g, ' ')}`).join('\r\n');
    UI.download(`caderninho-mes-fechado-${mk}.csv`, `${Store.exportCSV(list)}\r\n\r\n${tail}`, 'text/csv;charset=utf-8');
    C.Actions['ideas:wa-month'](el);
    UI.toast('Planilha baixada. Anexe o arquivo na conversa com o contador.', 'success');
  };
  /* ---- 6.4.16: assinatura, cartão, logo, boleto por arquivo ---- */
  const field = (label, name, type, val) => `<label class="field"><span>${label}</span><input name="${name}" type="${type || 'text'}" ${type === 'money' ? 'inputmode="decimal" placeholder="0,00"' : ''} value="${esc(val || '')}" maxlength="40"></label>`;
  function ask(title, fields, done) {
    UI.openSheet({ title, html: `<form class="form" novalidate>${fields}<button type="button" class="btn primary" data-save>Salvar</button></form>`, onMount(body, sheet) {
      const el = body.querySelector('form').elements;
      body.querySelectorAll('[type=money]').forEach((i) => { i.type = 'text'; UI.bindMoney(i); });
      body.querySelector('[data-save]').addEventListener('click', () => {
        if (Array.from(body.querySelectorAll('input')).some((i) => !i.value.trim())) { UI.toast('Preencha todos os campos.', 'error'); return; }
        try { done(el); sheet.close(); } catch (e) { UI.toast(e.message, 'error'); }
      });
    } });
  }
  const day = (v) => U.clamp(Math.round(Number(v)) || 1, 1, 28);
  function addSub() {
    ask('Adicionar assinatura', field('Nome', 'n') + field('Valor por mês (R$)', 'v', 'money') + field('Dia do vencimento (1 a 28)', 'd', 'number'), (el) => {
      const today = U.today(), d = day(el.d.value);
      let due = `${U.monthKey(today)}-${U.pad(d)}`;
      if (due < today) due = U.addMonths(due, 1, d);
      Store.addBill({ kind: 'pay', title: el.n.value.trim(), amount: U.parseMoney(el.v.value), dueDate: due, recurring: true, sub: true });
      UI.toast('Assinatura adicionada.', 'success'); C.App.render();
    });
  }
  const read = (k) => { try { return JSON.parse(Store.kvGet(k, null)); } catch (e) { return null; } };
  const write = (k, v) => { try { Store.kvSet(k, JSON.stringify(v)); } catch (e) { throw new Error('Não deu para salvar neste aparelho.'); } };
  const KC = 'cad:card';
  const openCycle = (c) => { const t = U.today(); return Number(t.slice(0, 4)) * 12 + Number(t.slice(5, 7)) - 1 + (Number(t.slice(8)) > c.close ? 1 : 0); };
  const cycleName = (n) => U.monthLabelFull(`${Math.floor(n / 12)}-${U.pad(n % 12 + 1)}`);
  const invoice = (c, n) => U.sum(c.items.filter((p) => n >= p.first && n < p.first + p.n), (p) => p.v);
  function setupCard(c) {
    ask('Seu cartão', field('Nome do cartão', 'n', '', c && c.name) + field('Limite (R$)', 'l', 'money', c && U.centsToInput(c.limit)) + field('Dia em que a fatura fecha', 'f', 'number', c && c.close) + field('Dia em que a fatura vence', 'd', 'number', c && c.due), (el) => {
      const next = { name: el.n.value.trim(), limit: U.parseMoney(el.l.value), close: day(el.f.value), due: day(el.d.value), items: c ? c.items : [] };
      next.paid = c ? c.paid : openCycle(next) - 1;
      write(KC, next); setTimeout(C.Actions['ideas:card'], 250);
    });
  }
  C.Actions['ideas:card'] = () => {
    const c = read(KC);
    if (!c) { setupCard(); return; }
    const now = openCycle(c);
    const used = U.sum(c.items, (p) => p.v * Math.max(0, p.first + p.n - Math.max(p.first, c.paid + 1)));
    let late = c.paid + 1;
    while (late < now && !invoice(c, late)) late++;
    UI.openSheet({ title: c.name, html: `<p>Fatura aberta (${cycleName(now)}): <b>${$m(c.paid >= now ? 0 : invoice(c, now))}</b>${c.paid >= now ? ' · paga' : ''}<br>Limite livre: <b>${$m(c.limit - used)}</b> de ${$m(c.limit)}</p>
      <p class="hint">Fecha dia ${c.close} e vence dia ${c.due}. Próxima fatura: ${$m(invoice(c, now + 1))}.</p>
      ${late < now ? `<button type="button" class="btn ghost" data-pay>Já paguei a fatura de ${cycleName(late)} (${$m(invoice(c, late))})</button>` : ''}
      ${late >= now && c.paid < now && invoice(c, now) > 0 ? `<button type="button" class="btn ghost" data-pay-now>Já paguei a fatura de ${cycleName(now)} (${$m(invoice(c, now))})</button>` : ''}
      <div class="list">${c.items.map((p, i) => { const left = p.first + p.n - Math.max(p.first, c.paid + 1); return left > 0 ? `<div class="row"><span class="row-main"><b>${esc(p.name)}</b><small>${$m(p.v)} · faltam ${left} ${U.plural(left, 'parcela', 'parcelas')}</small></span><button type="button" class="btn ghost small" data-del="${i}">Apagar</button></div>` : ''; }).join('')}</div>
      <button type="button" class="btn primary" data-new>Adicionar compra</button> <button type="button" class="btn ghost small" data-edit>Editar cartão</button> <button type="button" class="btn danger-ghost small" data-del-card>Excluir cartão</button>`,
    onMount(body, sheet) {
      const again = () => { sheet.close(); setTimeout(C.Actions['ideas:card'], 250); };
      body.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.hasAttribute('data-pay')) { c.paid = late; write(KC, c); again(); }
        if (b.hasAttribute('data-pay-now')) { c.paid = now; write(KC, c); again(); }
        if (b.hasAttribute('data-del-card')) { if (b.textContent !== 'Confirmar exclusão') { b.textContent = 'Confirmar exclusão'; return; } const snap = JSON.parse(JSON.stringify(c)); try { Store.kvDel(KC); } catch (e) { /* ok */ } UI.toast('Cartão excluído.', 'info', { action: { label: 'Desfazer', run: () => { write(KC, snap); UI.toast('Cartão de volta', 'success'); } } }); sheet.close(); }
        if (b.dataset.del) { if (b.textContent !== 'Confirmar') { b.textContent = 'Confirmar'; return; } c.items.splice(Number(b.dataset.del), 1); write(KC, c); again(); }
        if (b.hasAttribute('data-edit')) { sheet.close(); setTimeout(() => setupCard(c), 250); }
        if (b.hasAttribute('data-new')) { sheet.close(); setTimeout(() => ask('Compra no cartão', field('O que comprou', 'n') + field('Valor de cada parcela (R$)', 'v', 'money') + field('Quantas parcelas faltam (1 = à vista)', 'q', 'number', 1), (el) => {
          c.items.push({ name: el.n.value.trim(), v: U.parseMoney(el.v.value), n: U.clamp(Math.round(Number(el.q.value)) || 1, 1, 99), first: openCycle(c) + (c.paid >= openCycle(c) ? 1 : 0) });
          write(KC, c); setTimeout(C.Actions['ideas:card'], 250);
        }), 250); }
      });
    } });
  };
  C.Actions['ideas:logo'] = () => UI.openSheet({ title: 'Logo do negócio', html: `<p class="hint">Sua marca no orçamento que você manda ao cliente.</p>${read('cad:logo') ? `<img src="${esc(read('cad:logo'))}" alt="Sua logo" style="max-width:160px">` : ''}<input type="file" accept="image/*">${read('cad:logo') ? `<button type="button" class="btn danger-ghost small" data-del-logo>Remover logo</button>` : ''}`, onMount(body, sheet) {
    const del = body.querySelector('[data-del-logo]');
    if (del) del.addEventListener('click', () => { if (del.textContent !== 'Confirmar') { del.textContent = 'Confirmar'; return; } try { Store.kvDel('cad:logo'); } catch (e) { /* ok */ } UI.toast('Logo removida.', 'success'); sheet.close(); });
    body.querySelector('input').addEventListener('change', (e) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 400 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
        cv.width = img.width * k; cv.height = img.height * k; cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        try { let d = cv.toDataURL('image/png'); if (d.length > 300000) d = cv.toDataURL('image/jpeg', 0.85); /* 6.5.0: a logo agora vai no backup e na nuvem, então fica leve */ write('cad:logo', d); UI.toast('Logo salva.', 'success'); sheet.close(); } catch (x) { UI.toast(x.message, 'error'); }
      };
      img.onerror = () => UI.toast('Não consegui abrir essa imagem.', 'error');
      img.src = URL.createObjectURL(e.target.files[0]);
    });
  } });
  function quoteImage(d, src) {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas'), x = cv.getContext('2d');
      cv.width = cv.height = 1080; x.fillStyle = '#fff'; x.fillRect(0, 0, 1080, 1080);
      const k = Math.min(360 / img.width, 360 / img.height);
      x.drawImage(img, (1080 - img.width * k) / 2, 60, img.width * k, img.height * k);
      x.fillStyle = '#111'; x.textAlign = 'center';
      [['Orçamento', 520, 64], [d.person ? `Para ${d.person}` : '', 600, 36], [d.title, 700, 44], [U.formatMoney(d.amount), 840, 96], [`Válido até ${U.formatDate(U.addDays(U.today(), 7))}`, 960, 36]].forEach((l) => { x.font = `${l[2]}px sans-serif`; x.fillText(l[0], 540, l[1], 980); });
      cv.toBlob((blob) => {
        const file = new File([blob], 'orcamento.png', { type: 'image/png' });
        const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); UI.toast('Imagem baixada. Anexe no WhatsApp.', 'success'); };
        if (global.navigator.canShare && global.navigator.canShare({ files: [file] })) global.navigator.share({ files: [file], text: quoteText(d) }).catch((e) => { if (e.name !== 'AbortError') save(); });
        else save();
      });
    };
    img.src = src;
  }
  const PDF = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const loadPdf = () => global.pdfjsLib ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.crossOrigin = 'anonymous'; s.referrerPolicy = 'no-referrer'; s.src = PDF + 'pdf.min.js'; s.onload = ok; s.onerror = () => no(new Error('Para ler PDF é preciso estar com internet.')); document.head.appendChild(s); });
  async function boletoFile(file) {
    const fail = new Error('Não achei o código nesse arquivo. Cole os números do boleto.');
    if (/pdf/i.test(file.type)) {
      await loadPdf();
      global.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF + 'pdf.worker.min.js';
      const doc = await global.pdfjsLib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
      for (let n = 1; n <= doc.numPages; n++) {
        const text = (await (await doc.getPage(n)).getTextContent()).items.map((i) => i.str).join(' ');
        const m = /\d{5}\.?\d{5}\s*\d{5}\.?\d{6}\s*\d{5}\.?\d{6}\s*\d\s*\d{14}|8\d{10}[\s-]*\d(?:\s*\d{11}[\s-]*\d){3}/.exec(text);
        if (m) return m[0];
      }
      throw fail;
    }
    if (!global.BarcodeDetector) throw new Error('Este aparelho não lê boleto por foto. Envie o PDF ou cole os números.');
    const found = await new global.BarcodeDetector({ formats: ['itf'] }).detect(await global.createImageBitmap(file));
    const hit = found.find((f) => f.rawValue.length === 44);
    if (!hit) throw fail;
    return hit.rawValue;
  }

  C.Ideas = { findDuplicate, forecastCalc, usualRepeats, usualCategory, boletoFile, compareLine, scope, scopeNow, scopeVisible, defaultBiz, scopeChips, hasBiz, guessCategory, parseQuick, parseBoleto, stage, contasExtras, contasTools, forecastLine, saveLeft, quoteText, sendQuote, wa };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 15-shell.js ===== */
/* ==========================================================================
   Casca do app (v5): transições entre telas, menu flutuante do "+", barra de abas animada,
   números que sobem, anel de XP no avatar e "puxar para fechar" nas folhas.
   O App chama Shell.before / Shell.after a cada desenho de tela.
   ========================================================================== */
(function (global) {
  'use strict';

  const C = global.Caderninho;
  const U = C.Utils, Store = C.Store, Art = C.Art;
  const doc = global.document;
  const I = C.Icons.svg;
  const reduced = () => !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const vib = (n) => { try { if (global.navigator && global.navigator.vibrate) global.navigator.vibrate(n); } catch (e) { /* opcional */ } };
  const SPRING = 'cubic-bezier(.2,1.2,.4,1)';
  let dir = 1;
  const ORDER = ['home', 'lancamentos', 'contas', 'resumo', 'metas', 'perfil'];

  /* ---------- Transição entre telas ---------- */
  function before(main, route, prev) {
    if (!prev || route === prev || reduced() || !main.firstElementChild || doc.documentElement.classList.contains('lite')) return;
    dir = ORDER.indexOf(route) >= ORDER.indexOf(prev) ? 1 : -1;
    /* sem tela fantasma: a antiga não fica mais por cima da nova */
  }

  /* Sem animação de contagem: o dinheiro sempre aparece já com o valor certo. */
  function countUp(root) {
    root.querySelectorAll('.cu .money[data-c]').forEach((el) => {
      const to = Number(el.dataset.c);
      if (Number.isFinite(to)) el.textContent = U.formatMoney(to);
    });
  }

  function enter(main, swapping, first) {
    if (reduced()) return;
    if (swapping) main.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' });
    const lite = doc.documentElement.classList.contains('lite');
    const kids = Array.from(main.children).filter((n) => !n.classList.contains('banner'));
    kids.slice(0, lite || swapping ? 0 : 9).filter((el) => el.getBoundingClientRect().top < (global.innerHeight || 800)).slice(0, 6).forEach((el, i) => {
      el.animate([{ opacity: 0, transform: 'translateY(18px) scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 400, delay: (first ? 100 : 40) + i * 38, easing: SPRING, fill: 'backwards' });
    });
    const strip = main.querySelector('.strip');
    if (strip && !swapping) Array.from(strip.children).forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateX(40px)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 320 + i * 70, easing: SPRING, fill: 'backwards' }));
    if (!swapping) main.querySelectorAll('.nba-art, .hello-tim').forEach((el) => el.animate([{ opacity: 0, transform: 'scale(.6) rotate(-8deg)' }, { opacity: 1, transform: 'none' }], { duration: 620, delay: 260, easing: SPRING, fill: 'backwards' }));
    main.querySelectorAll('.sparkline .sl, .spark .sl').forEach((p) => { p.style.strokeDasharray = '100'; p.animate([{ strokeDashoffset: 100 }, { strokeDashoffset: 0 }], { duration: 1100, delay: 300, easing: 'ease-out', fill: 'backwards' }); });
  }

  let pauseIO = null;
  function pauseOff(main) {
    if (!global.IntersectionObserver) return;
    if (pauseIO) pauseIO.disconnect();
    pauseIO = new global.IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle('paused', !e.isIntersecting)), { rootMargin: '80px' });
    Array.from(main.children).forEach((n) => pauseIO.observe(n));
  }

  function after(main, route, swapping, first) {
    const fresh = swapping || first;
    try { pauseOff(main); } catch (e) { /* opcional */ }
    Art.animateIn(main, fresh);
    if (fresh) { countUp(main); enter(main, swapping, first); }
    paintTabs(route);
    paintAvatar();
    closeDial(true);
  }

  /* ---------- Barra de abas com indicador deslizante ---------- */
  function paintTabs(route) {
    const bar = doc.querySelector('.tabbar');
    if (!bar) return;
    let ind = bar.querySelector('.tab-ind');
    if (!ind) { ind = doc.createElement('i'); ind.className = 'tab-ind'; ind.setAttribute('aria-hidden', 'true'); bar.insertBefore(ind, bar.firstChild); }
    const tabs = Array.from(bar.querySelectorAll('a.tab'));
    const i = tabs.findIndex((t) => t.dataset.route === (route === 'lista' ? 'contas' : route));
    bar.classList.toggle('no-tab', i < 0);
    if (i >= 0) { ind.style.setProperty('--i', String(i)); bar.dataset.i = String(i); }
  }

  /* ---------- Avatar com anel de XP ---------- */
  function paintAvatar() {
    const av = doc.getElementById('avatar');
    if (!av) return;
    try {
      const lvl = C.Game.levelFor(Store.get().game.xp);
      av.style.setProperty('--xp', String(Math.round(lvl.progress * 100)));
      av.dataset.lvl = String(lvl.level);
    } catch (e) { /* ok */ }
  }

  /* ---------- Menu flutuante do + (speed dial) ---------- */
  const ITEMS = [
    { icon: 'trending-down', label: 'Saiu dinheiro', cls: 'out', a: 'tx:new', d: 'data-type="out"' },
    { icon: 'trending-up', label: 'Entrou dinheiro', cls: 'in', a: 'tx:new', d: 'data-type="in"' },
    { icon: 'receipt', label: 'Conta a pagar', cls: 'bill', a: 'bill:new', d: 'data-kind="pay"' },
    { icon: 'message', label: 'Cobrar um cliente', cls: 'wa', sell: true, a: 'bill:new', d: 'data-kind="receive"' },
    { icon: 'qr', label: 'Mostrar Pix', cls: 'pix', sell: true, a: 'pix:quick', d: '' },
    { icon: 'calc', label: 'Calculadora', cls: 'calc', a: 'calc:open', d: '' },
  ];
  let dial = null, open = false;
  function dialItems() { const on = !!(C.Store && C.Store.sellsOn && C.Store.sellsOn()); return ITEMS.filter((it) => !it.sell || on); }
  function dialHTML() { return dialItems().map((it) => `<button type="button" role="menuitem" class="dial-item ${it.cls}" data-action="${it.a}" ${it.d}><span class="di-l">${it.label}</span><span class="di-ic">${I(it.icon)}</span></button>`).join(''); }
  function buildDial() {
    if (dial) {
      const box = dial.querySelector('.dial-items');
      const h = dialHTML();
      if (box && box.dataset.k !== String(dialItems().length)) { box.innerHTML = h; box.dataset.k = String(dialItems().length); C.Icons.hydrate(box); }
      return dial;
    }
    dial = doc.createElement('div');
    dial.className = 'dial'; dial.id = 'dial'; dial.hidden = true;
    dial.innerHTML = `<button type="button" class="dial-scrim" aria-label="Fechar menu" tabindex="-1"></button>
      <div class="dial-items" role="menu" aria-label="O que você quer anotar?" data-k="${dialItems().length}">${dialHTML()}</div>`;
    doc.body.appendChild(dial);
    dial.addEventListener('click', (e) => { if (e.target.closest('.dial-scrim') || e.target.closest('.dial-item')) closeDial(); });
    return dial;
  }
  function openDial() {
    const fab = doc.getElementById('fab');
    if (!fab || open) return;
    buildDial(); open = true;
    dial.hidden = false; fab.classList.add('open'); fab.setAttribute('aria-expanded', 'true'); doc.body.classList.add('dial-open');
    vib(10);
    if (reduced()) return;
    dial.querySelector('.dial-scrim').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, fill: 'both' });
    const items = Array.from(dial.querySelectorAll('.dial-item'));
    items.forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(26px) scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: i * 45, easing: SPRING, fill: 'backwards' }));
  }
  function closeDial(quick) {
    const fab = doc.getElementById('fab');
    if (!open) return;
    open = false;
    if (fab) { fab.classList.remove('open'); fab.setAttribute('aria-expanded', 'false'); }
    doc.body.classList.remove('dial-open');
    const d = dial; if (!d) return;
    if (quick || reduced()) { d.hidden = true; return; }
    const items = Array.from(d.querySelectorAll('.dial-item')).reverse();
    items.forEach((el, i) => el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(18px) scale(.8)' }], { duration: 200, delay: i * 25, easing: 'ease-in', fill: 'forwards' }));
    const sc = d.querySelector('.dial-scrim').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' });
    sc.onfinish = () => { if (!open) d.hidden = true; };
  }

  /* ---------- "Puxar para fechar" nas folhas (sheets) ---------- */
  function sheetDrag() {
    let st = null;
    doc.addEventListener('pointerdown', (e) => {
      const head = e.target.closest && e.target.closest('.sheet-head');
      if (!head || e.target.closest('[data-close]')) return;
      const sheet = head.closest('.sheet'); if (!sheet) return;
      st = { sheet, y0: e.clientY, t0: performance.now(), dy: 0, id: e.pointerId };
      try { head.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
      sheet.style.transition = 'none';
    });
    doc.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.id) return;
      st.dy = Math.max(0, e.clientY - st.y0);
      st.sheet.style.transform = `translateY(${st.dy}px)`;
      const ov = st.sheet.parentElement; if (ov) ov.style.background = `rgba(10,20,15,${Math.max(0.05, 0.55 - st.dy / 700)})`;
    });
    const end = (e) => {
      if (!st || (e && e.pointerId !== st.id)) return;
      const { sheet, dy, t0 } = st; st = null;
      const v = dy / Math.max(1, performance.now() - t0);
      const ov = sheet.parentElement;
      if (dy > 120 || (dy > 40 && v > 0.7)) {
        const btn = sheet.querySelector('[data-close]');
        sheet.style.transition = 'transform .22s ease-in'; sheet.style.transform = 'translateY(110%)';
        setTimeout(() => { if (btn) btn.click(); }, 200);
      } else {
        sheet.style.transition = 'transform .35s cubic-bezier(.2,1.3,.4,1)'; sheet.style.transform = '';
        if (ov) ov.style.background = '';
      }
    };
    doc.addEventListener('pointerup', end); doc.addEventListener('pointercancel', end);
  }

  /* ---------- Cabeçalho que ganha sombra ao rolar ---------- */
  function onScroll() { doc.body.classList.toggle('scrolled', (global.scrollY || 0) > 6); }

  /* ---------- Início ---------- */
  function init() {
    const fab = doc.getElementById('fab');
    if (fab) {
      fab.removeAttribute('data-action'); fab.removeAttribute('data-type');
      fab.setAttribute('aria-haspopup', 'menu'); fab.setAttribute('aria-expanded', 'false'); fab.setAttribute('aria-label', 'Anotar: abrir menu');
      fab.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (open) closeDial(); else openDial(); });
    }
    doc.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) closeDial(); });
    global.addEventListener('hashchange', () => { closeDial(true); doc.documentElement.classList.remove('fab-away'); });
    global.addEventListener('scroll', onScroll, { passive: true });
      /* Botão "+": esconde ao rolar para baixo e volta ao rolar para cima. Usa a rolagem e também o gesto do dedo (celular). */
      const fabState = { y: global.scrollY || 0, ty: 0 };
      const fabAway = (on) => doc.documentElement.classList.toggle('fab-away', !!on);
      global.addEventListener('scroll', () => {
        const y = global.scrollY || 0, h = doc.documentElement;
        const nearEnd = y + global.innerHeight >= h.scrollHeight - 140;
        if (y < 80 || nearEnd || y < fabState.y - 4) fabAway(false); else if (y > fabState.y + 4) fabAway(true);
        fabState.y = y;
      }, { passive: true });
      doc.addEventListener('touchstart', (e) => { if (e.touches && e.touches[0]) fabState.ty = e.touches[0].clientY; }, { passive: true });
      doc.addEventListener('touchmove', (e) => {
        if (!e.touches || !e.touches[0]) return;
        const d = e.touches[0].clientY - fabState.ty;
        if (Math.abs(d) < 12) return;
        fabState.ty = e.touches[0].clientY;
        if ((global.scrollY || 0) < 80) fabAway(false); else fabAway(d < 0);
      }, { passive: true });
      let scrT = 0;
      global.addEventListener('scroll', () => {
        if (!scrT) doc.documentElement.classList.add('is-scrolling');
        clearTimeout(scrT);
        scrT = setTimeout(() => { scrT = 0; doc.documentElement.classList.remove('is-scrolling'); }, 160);
      }, { passive: true });
    doc.addEventListener('click', (e) => {
      const tab = e.target.closest && e.target.closest('.tabbar a.tab');
      if (tab) vib(6);
      const b = e.target.closest && e.target.closest('.btn.primary, .nba-cta, .qt');
      if (b) vib(8);
    }, true);
    sheetDrag(); onScroll();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();

  C.Shell = { before, after, openDial, closeDial, paintTabs, paintAvatar, countUp };
})(typeof window !== 'undefined' ? window : globalThis);


/* ===== 12-onboarding.js ===== */
/* ==========================================================================
   Onboarding — abertura para quem usa o app pela primeira vez.
   • Mascote "Tim" explica cada pergunta em linguagem simples.
   • Cada tela entra com uma transição diferente.
   • As respostas viram configuração de verdade (nome, limite, meta, visual, dicas).
   • Tem uma tela de conta no meio. Se a nuvem não estiver ligada (00-config), ela avisa e deixa seguir sem conta.
   • Nada é gravado até o final (assim, quem entra numa conta que já existe não perde os dados dela).
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});
  const U = C.Utils, UI = C.UI, Store = C.Store;
  const I = C.Icons.svg;
  const esc = U.escapeHTML;
  const doc = global.document;

  const reduced = () => !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const vib = (n) => { try { if (global.navigator && global.navigator.vibrate) global.navigator.vibrate(n); } catch (e) { /* opcional */ } };
  const BACK = '<svg class="ic" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  const sync = () => C.Sync;
  const cloudOn = () => !!(sync() && sync().isConfigured());

  /* ---------- Mascote (Tim v2 vem de C.Art) ---------- */
  const POSE = { happy: 'wave', wow: 'cheer', think: 'think', wink: 'point', party: 'cheer', cool: 'rest' };
  function tim(mood, cls) { return C.Art.tim({ mood, pose: POSE[mood] || 'rest', cls: cls || '' }); }
  const speak = (mood, anim, html) => `<div class="ob-tim" data-st="pop">${tim(mood, anim)}<div class="ob-bubble">${html}</div></div>`;

  /* ---------- Partículas ---------- */
  function fx(n, kind) {
    if (reduced()) return '';
    let s = '<div class="ob-fx" aria-hidden="true">';
    const cols = ['#f2b632', '#ffffff', '#7fdcae', '#ffe08a', '#ff8f6b'];
    for (let i = 0; i < n; i++) {
      const left = Math.round(Math.random() * 100), dur = (kind === 'confetti' ? 3 + Math.random() * 3 : 6 + Math.random() * 7).toFixed(1), del = (-Math.random() * 8).toFixed(1);
      const size = kind === 'confetti' ? '' : `width:${(0.6 + Math.random() * 0.9).toFixed(2)}rem;height:${(0.6 + Math.random() * 0.9).toFixed(2)}rem;`;
      const bg = kind === 'confetti' ? `background:${cols[i % cols.length]};` : '';
      s += `<i class="${kind === 'confetti' ? 'c' : ''}" style="left:${left}%;animation-duration:${dur}s;animation-delay:${del}s;${size}${bg}"></i>`;
    }
    return s + '</div>';
  }
  function burst(el) {
    if (reduced() || !el) return;
    const r = el.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    for (let i = 0; i < 10; i++) {
      const d = doc.createElement('i'); d.className = 'ob-burst';
      d.style.left = cx + 'px'; d.style.top = cy + 'px'; d.style.background = i % 2 ? '#f2b632' : '#3fb27a';
      doc.body.appendChild(d);
      const a = (Math.PI * 2 * i) / 10 + Math.random() * 0.5, dist = 50 + Math.random() * 40;
      const an = d.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * dist}px,${Math.sin(a) * dist}px) scale(.2)`, opacity: 0 }], { duration: 650, easing: 'cubic-bezier(.2,.8,.3,1)' });
      an.onfinish = () => d.remove();
    }
  }

  /* ---------- Estado das respostas ---------- */
  const ORDER = ['intro', 'name', 'mode', 'goal', 'income', 'budget', 'save', 'charges', 'look', 'tour', 'login', 'final'];
  let ANS = null, root = null, stage = null, panel = null, cur = null, trail = [], busy = false, replay = false, started = false, lastTap = null;

  const money0 = (c) => U.formatMoney(c);
  const fName = () => U.firstName(ANS.name);

  /* ---------- Definições das telas ---------- */
  const GOALS = [
    ['organizar', 'notebook', 'Saber para onde vai meu dinheiro', 'Anotar o que entra e o que sai'],
    ['guardar', 'target', 'Juntar dinheiro', 'Guardar para um sonho ou emergência'],
    ['contas', 'receipt', 'Não esquecer de pagar contas', 'Lembrar do que vence'],
    ['cobrar', 'qr', 'Cobrar clientes por Pix', 'QR Code e WhatsApp prontos'],
    ['dividas', 'shield', 'Sair do aperto', 'Controlar gastos e dívidas'],
  ];
  const INCOMES = [
    ['salario', 'briefcase', 'Salário fixo', 'Cai todo mês, mais ou menos o mesmo valor'],
    ['conta', 'tag', 'Vendas e serviços', 'Trabalho por conta própria, cada dia é um valor'],
    ['mix', 'spark', 'Um pouco de cada', 'Salário e uns bicos por fora'],
    ['mesada', 'gift', 'Mesada ou benefício', 'Ajuda de família, bolsa ou benefício'],
    ['nenhuma', 'sprout', 'Ainda não tenho renda', 'Quero me organizar antes de começar'],
  ];
  const SAVE_IDEAS = ['Reserva de emergência', 'Viagem', 'Celular novo', 'Moto ou carro', 'Casa própria', 'Estudos'];

  const opt = (kind, id, icon, title, sub, on, st) => `<button type="button" class="ob-opt${on ? ' on' : ''}" data-st="${st || 'up'}" data-${kind}="${id}" aria-pressed="${on ? 'true' : 'false'}"><span class="oi">${I(icon)}</span><span><b>${esc(title)}</b><small>${esc(sub)}</small></span><span class="ck">${I('check')}</span></button>`;
  const help = (html, o) => UI.help(html, Object.assign({ force: true }, o || {}));

  function pick(p, attr, key, after) {
    p.querySelectorAll(`[data-${attr}]`).forEach((b) => b.addEventListener('click', () => {
      ANS[key] = b.dataset[attr];
      p.querySelectorAll(`[data-${attr}]`).forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
      vib(8); burst(b.querySelector('.ck'));
      if (after) after(b);
    }));
  }

  const DEF = {
    /* 1 — Chegada: moedas caindo, Tim quicando */
    intro: {
      tr: 'zoom', bg: 'green', center: true, chrome: 'skip',
      html: () => fx(14, 'coins') + `
        <div data-st="pop">${tim('happy', 't-bounce')}</div>
        <h1 class="ob-big" data-st="up">Oi! Eu sou o Tim.</h1>
        <p class="ob-sub" data-st="up">Sou o seu <b>caderninho de dinheiro</b>. Vou te perguntar seu nome e te mostrar o app rapidinho, para deixar tudo do seu jeito. Leva 1 minutinho.</p>
        <ol class="ob-route" data-st="up" aria-label="O que vem pela frente">
          <li><b>Seu nome</b> <small>pode ficar em branco</small></li>
          <li><b>Como você usa o Caderninho</b> <small>pessoal ou pequeno negócio</small></li>
          <li><b>Um passeio rápido</b> <small>pelas telas do app</small></li>
        </ol>
        <p class="ob-sub ob-note" data-st="up">Nenhuma resposta é obrigatória: o que ficar em branco você ajusta depois, no Perfil.</p>`,
      foot: () => ({ cta: 'Bora começar', pulse: true, ghost: replay ? '' : 'Pular as perguntas', link: cloudOn() && !replay ? 'Já tenho uma conta' : '' }),
      linkGo: 'login',
      mount(p, x) { const g = p.querySelector('[data-ghost]'); if (g) g.addEventListener('click', () => x.finish({})); },
    },

    /* 2 — Nome: letras que pulam */
    name: {
      tr: 'pageturn',
      html: () => `
        ${speak('happy', 't-float', 'Primeiro, <b>como posso te chamar?</b> É só para eu te cumprimentar nas telas do app.')}
        <label class="ob-field" data-st="up"><span>Seu nome</span><input class="ob-input" name="name" maxlength="30" autocomplete="given-name" placeholder="Ex.: Maria" value="${esc(ANS.name)}"></label>
        <div class="ob-greet" data-greet aria-live="polite"></div>
        <div data-st="up">${help('Seu nome fica guardado <b>só no seu aparelho</b> (e na sua conta, se você criar uma). Aparece nas saudações, como "Boa tarde, Maria".', { icon: 'user' })}</div>`,
      foot: () => ({ cta: ANS.name ? 'Continuar' : 'Continuar sem nome' }),
      mount(p, x) {
        const inp = p.querySelector('input'), g = p.querySelector('[data-greet]');
        const paint = () => {
          const n = U.firstName(inp.value);
          ANS.name = inp.value.trim().slice(0, 30);
          g.innerHTML = n ? Array.from(`Prazer, ${n}!`).map((ch, i) => `<span style="animation-delay:${i * 25}ms">${esc(ch)}</span>`).join('') : '';
          x.cta(ANS.name ? 'Continuar' : 'Continuar sem nome', true);
        };
        inp.addEventListener('input', paint); paint();
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); x.press(); } });
        x.later(() => { try { inp.focus({ preventScroll: true }); } catch (e) { /* ok */ } }, 750);
      },
    },

    /* 2b — Modo: pessoal ou pequeno negócio (6.4.29) */
    mode: {
      tr: 'rise',
      html: () => `
        ${speak('happy', 't-float', `${fName() ? '<b>' + esc(fName()) + '</b>, ' : ''}<b>como você usa o Caderninho?</b>`)}
        <div class="ob-opts">${[['pessoal', 'user', 'Uso pessoal', 'Só as minhas contas do dia a dia'], ['negocio', 'briefcase', 'Tenho um pequeno negócio', 'Vendo ou presto serviços']].map((g) => opt('mode', g[0], g[1], g[2], g[3], ANS.mode === g[0], 'up')).join('')}</div>
        <div data-st="up">${help('Você troca quando quiser, em <b>Perfil</b>. <b>Seus dados não mudam. Só muda o que aparece.</b>', { tone: 'tip', keep: true })}</div>`,
      foot: () => ({ cta: ANS.mode ? 'Continuar' : 'Pular por agora' }),
      mount(p, x) { pick(p, 'mode', 'mode', () => x.cta('Continuar', true)); },
    },

    /* 3 — Objetivo: cartões que giram */
    goal: {
      tr: 'cube',
      html: () => `
        ${speak('wow', 't-wiggle', `Agora me conta${fName() ? ', <b>' + esc(fName()) + '</b>' : ''}: <b>o que você mais quer</b> com o Caderninho?`)}
        <div class="ob-opts">${GOALS.map((g) => opt('goal', g[0], g[1], g[2], g[3], ANS.goal === g[0], 'flip')).join('')}</div>
        <div data-st="up">${help('Não é uma escolha para sempre: o app tem tudo isso. Eu só uso sua resposta para te sugerir <b>por onde começar</b>.')}</div>`,
      foot: () => ({ cta: 'Continuar', off: !ANS.goal }),
      mount(p, x) { pick(p, 'goal', 'goal', () => x.cta('Continuar', true)); },
    },

    /* 4 — Renda: cartões que estouram moedinhas */
    income: {
      tr: 'coin',
      html: () => `
        ${speak('think', 't-sway', '<b>Como o dinheiro entra</b> para você? Quem tem salário olha o mês inteiro. Quem vende olha o dia a dia.')}
        <div class="ob-opts">${INCOMES.map((g) => opt('income', g[0], g[1], g[2], g[3], ANS.income === g[0], 'pop')).join('')}</div>
        <div data-st="up">${help('Com isso eu sei se vale mostrar as <b>cobranças por Pix</b> e como explicar o resumo do mês. Sem pegadinha.', { tone: 'tip' })}</div>`,
      foot: () => ({ cta: 'Continuar', off: !ANS.income }),
      mount(p, x) { pick(p, 'income', 'income', () => x.cta('Continuar', true)); },
    },

    /* 5 — Limite do mês: medidor que enche e a tela abre em círculo */
    budget: {
      tr: 'iris',
      html: () => `
        ${speak('think', 't-float', 'Quanto você quer gastar, <b>no máximo, por mês</b>? É o seu limite. Eu aviso quando você chegar perto.')}
        <div class="ob-gauge" data-st="pop"><svg viewBox="0 0 200 112" aria-hidden="true"><path class="trk" d="M12 100A88 88 0 0 1 188 100" fill="none" stroke-width="16" stroke-linecap="round"/><path class="val" data-arc d="M12 100A88 88 0 0 1 188 100" fill="none" stroke-width="16" stroke-linecap="round" stroke-dasharray="276.5" stroke-dashoffset="276.5"/></svg><div class="num"><span data-num>R$ 0,00</span><small>por mês</small></div></div>
        <label class="ob-field" data-st="up"><span>Meu limite de gastos</span><input class="ob-input big" name="budget" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${ANS.budget ? U.centsToInput(ANS.budget) : ''}"></label>
        <div class="ob-chips" data-st="up">${[100000, 200000, 300000, 500000].map((v) => `<button type="button" class="ob-chip" data-q="${v}">${money0(v).replace(',00', '')}</button>`).join('')}</div>
        <div data-st="up">${help('No <b>Início</b> aparece uma barrinha com quanto você já gastou. Passou de 80%, o app te avisa. <b>Não sabe agora?</b> Deixe em branco e defina depois em <b>Perfil</b>.')}</div>`,
      foot: () => ({ cta: ANS.budget ? 'Definir limite' : 'Definir depois' }),
      mount(p, x) {
        const inp = p.querySelector('input'), arc = p.querySelector('[data-arc]'), num = p.querySelector('[data-num]');
        UI.bindMoney(inp);
        const paint = () => {
          const c = U.parseMoney(inp.value); ANS.budget = c;
          const r = Math.min(1, c / 800000);
          arc.style.strokeDashoffset = String(276.5 * (1 - r)); arc.style.stroke = r > 0.85 ? '#f2b632' : '';
          num.textContent = money0(c);
          p.querySelectorAll('[data-q]').forEach((b) => b.classList.toggle('on', Number(b.dataset.q) === c));
          x.cta(c ? 'Definir limite' : 'Definir depois', true);
        };
        inp.addEventListener('input', paint);
        p.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { inp.value = U.centsToInput(Number(b.dataset.q)); vib(8); paint(); }));
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); x.press(); } });
        paint();
      },
    },

    /* 6 — Conta (depois do passeio): fundo com as fotos que a Maria mandou, botão de e-mail (Google e Apple saíram até funcionarem de verdade) */
    login: {
      tr: 'doors', bg: 'vault', center: true,
      skip: () => !!(sync() && sync().isLoggedIn()),
      html: () => `
        <div class="ob-login-choice" data-login-choice data-st="up">
          <svg class="ob-login-logo" viewBox="0 0 1000 600" xmlns="http://www.w3.org/2000/svg" aria-label="Caderninho"><path d="M 435 45 L 965 45 L 805 162 L 485 162 L 265 322 L 215 442 L 955 442 L 795 558 L 40 558 L 138 262 Z" fill="#F2F4F2"/></svg>
          <button type="button" class="ob-login-btn email" data-login-email>Continuar com email</button>
        </div>
        <div class="ob-login-form" data-login-form hidden>
        <div data-st="pop"><svg class="ob-lock" viewBox="0 0 80 80" aria-hidden="true"><path class="shackle" d="M25 36V26a15 15 0 0 1 30 0v10" fill="none" stroke="#e8e2cf" stroke-width="7" stroke-linecap="round"/><g class="body"><rect x="14" y="34" width="52" height="38" rx="9" fill="#f2b632"/><rect x="14" y="34" width="52" height="12" rx="6" fill="#ffd978" opacity=".7"/><circle cx="40" cy="52" r="5" fill="#8a5d00"/><rect x="38" y="53" width="4" height="10" rx="2" fill="#8a5d00"/></g></svg></div>
        <h1 class="ob-title" data-st="up">Proteja o seu caderninho</h1>
        <p class="ob-sub" data-st="up">Com uma conta, tudo o que você anota fica guardado na nuvem. <b>É opcional</b>: sem conta o app funciona igual.</p>
        <div class="ob-perks" data-st="up">
          <div class="ob-perk">${I('shield')}Não perde nada se trocar ou perder o celular</div>
          <div class="ob-perk">${I('phone')}Usa no celular e em outros aparelhos</div>
          <div class="ob-perk">${I('zap')}Continua funcionando sem internet</div>
        </div>
        ${cloudOn() ? '' : `<div class="ob-msg warn" data-st="up" style="width:100%;text-align:left">${I('info')} A conta na nuvem ainda não está ligada neste app. Por enquanto seus dados ficam <b>só neste aparelho</b>. Faça a cópia de segurança em <b>Perfil</b> de vez em quando.</div>`}
        <form class="ob-form" novalidate autocomplete="on" style="display:grid;gap:.7rem;width:100%;text-align:left" data-st="up" ${cloudOn() ? '' : 'data-off'}>
          <div class="ob-seg" role="group" aria-label="Entrar ou criar conta"><button type="button" data-m="up" class="on" ${cloudOn() ? '' : 'disabled'}>Criar conta</button><button type="button" data-m="in" ${cloudOn() ? '' : 'disabled'}>Já tenho conta</button></div>
          <label class="ob-field"><span>Seu e-mail</span><input class="ob-input" type="email" name="email" inputmode="email" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="120" placeholder="voce@exemplo.com" ${cloudOn() ? '' : 'disabled'}></label>
          <label class="ob-field"><span>Senha <em data-hint style="font-weight:500;opacity:.8">(mínimo 8 caracteres)</em></span><input class="ob-input" type="password" name="password" autocomplete="new-password" maxlength="72" ${cloudOn() ? '' : 'disabled'}></label>
          <label class="ob-check"><input type="checkbox" name="show" ${cloudOn() ? '' : 'disabled'}> Mostrar a senha</label>
          <label class="ob-check ob-consent" data-consent><input type="checkbox" name="consent" ${cloudOn() ? '' : 'disabled'}> <span>Tenho <b>18 anos ou mais</b> e concordo com os <button type="button" class="ob-linkbtn" data-action="legal:open">Termos e a Política de Privacidade</button>.</span></label>
          <p class="ob-msg" data-msg role="alert" hidden></p>
          <button type="button" class="ob-link" data-forgot hidden>Esqueci minha senha</button>
        </form>
        <button type="button" class="ob-link" data-login-back style="width:100%">Voltar</button>
        </div>`,
      foot: () => cloudOn() ? ({ cta: 'Criar minha conta', link: 'Agora não, continuar sem conta', linkGo: ANS.wantLogin ? 'name' : 'next' }) : ({ cta: 'Continuar sem conta' }),
      mount(p, x) {
        /* 6.4.35: fundo com as 4 fotos que a Maria mandou (men/phone/girl1/girl2), girando a cada 5 segundos com fade de 1,5s, como no arquivo dela. */
        const bg = doc.createElement('div');
        bg.className = 'ob-login-bg';
        bg.innerHTML = ['login-1.jpg', 'login-2.jpg', 'login-3.jpg', 'login-4.jpg'].map((src, i) => `<img src="${src}" alt="" aria-hidden="true"${i === 0 ? ' class="ativo"' : ''}>`).join('');
        p.insertBefore(bg, p.firstChild);
        const shots = Array.from(bg.querySelectorAll('img'));
        let cur = 0;
        const rot = setInterval(() => { shots[cur].classList.remove('ativo'); cur = (cur + 1) % shots.length; shots[cur].classList.add('ativo'); }, 5000);
        p._stop = () => clearInterval(rot);
        const ctaBtn = p.querySelector('.ob-cta');
        const choice = p.querySelector('[data-login-choice]');
        const formView = p.querySelector('[data-login-form]');
        const showChoice = () => { choice.hidden = false; formView.hidden = true; p.classList.remove('login-form'); if (ctaBtn) ctaBtn.style.display = 'none'; };
        const showForm = () => { choice.hidden = true; formView.hidden = false; p.classList.add('login-form'); if (ctaBtn) ctaBtn.style.display = ''; };
        const eBtn = p.querySelector('[data-login-email]');
        if (eBtn) eBtn.addEventListener('click', () => { vib(8); showForm(); });
        const backBtn = p.querySelector('[data-login-back]');
        if (backBtn) backBtn.addEventListener('click', () => { vib(8); showChoice(); });
        if (!cloudOn()) { showForm(); return; }
        showChoice();
        const form = p.querySelector('form'), el = form.elements, msg = p.querySelector('[data-msg]'), forgot = p.querySelector('[data-forgot]');
        let mode = 'up', working = false;
        const say = (t, tone) => { msg.hidden = !t; msg.textContent = t || ''; msg.className = 'ob-msg' + (tone ? ' ' + tone : ''); };
        const paint = () => {
          p.querySelectorAll('.ob-seg button').forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
          p.querySelector('[data-hint]').style.display = mode === 'up' ? '' : 'none';
          el.password.autocomplete = mode === 'in' ? 'current-password' : 'new-password';
          forgot.hidden = mode !== 'in'; say('');
          p.querySelector('[data-consent]').style.display = mode === 'up' ? '' : 'none';
          x.cta(mode === 'in' ? 'Entrar' : 'Criar minha conta', !working);
        };
        p.querySelectorAll('.ob-seg button').forEach((b) => b.addEventListener('click', () => { if (!working) { mode = b.dataset.m; paint(); } }));
        el.show.addEventListener('change', () => { el.password.type = el.show.checked ? 'text' : 'password'; });
        if (ANS.wantLogin) { mode = 'in'; }
        paint();
        const done = () => {
          const s = Store.get();
          const has = s.transactions.length || s.bills.length || s.goals.length || s.profile.name;
          if (has) { ANS.returning = true; ANS.name = s.profile.name || ANS.name; x.go('final'); } else if (ANS.wantLogin) { ANS.wantLogin = false; x.go('name'); } else x.next();
        };
        const fail = (e) => { say((e && e.message) || 'Não deu certo. Tente de novo.', 'bad'); p.querySelector('.ob-body').classList.remove('ob-shake'); void p.offsetWidth; p.querySelector('.ob-body').classList.add('ob-shake'); };
        x.onCta(async () => {
          if (working) return false;
          if (mode === 'up' && !el.consent.checked) { fail({ message: 'Para criar a conta, marque a caixinha: 18 anos ou mais e os Termos.' }); return false; }
          working = true; x.cta('Aguarde…', false); say('');
          try {
            if (mode === 'in') await sync().signIn(el.email.value, el.password.value);
            else {
              const r = await sync().signUp(el.email.value, el.password.value);
              if (r.needsConfirm) { mode = 'in'; working = false; paint(); say('Enviamos um e-mail de confirmação. Abra, toque no link e volte aqui para entrar. Se preferir, continue sem conta e entre depois.', 'ok'); return false; }
            }
            working = false; done();
          } catch (e) {
            working = false;
            if (e && e.code === 'other-account') {
              const yes = await UI.confirmDialog({ title: 'Trocar de conta?', message: 'Este aparelho tem dados de outra conta. Para entrar nesta, eles serão removidos daqui (continuam salvos na outra conta). Deseja continuar?', okLabel: 'Trocar de conta', danger: true });
              if (yes) { try { await sync().continueWith(e.pending); done(); } catch (e2) { fail(e2); } }
              paint(); return false;
            }
            paint(); fail(e);
          }
          return false;
        });
        forgot.addEventListener('click', async () => {
          if (working) return; working = true; say('');
          try { await sync().recover(el.email.value); say('Se esse e-mail tiver conta, você vai receber um link para criar uma nova senha.', 'ok'); } catch (e) { fail(e); }
          working = false;
        });
      },
    },

    /* 7 — Primeira meta: cofrinho enchendo, tela sobe de baixo */
    save: {
      tr: 'rise',
      html: () => `
        ${speak('wink', 't-bounce', 'Vamos criar a sua <b>primeira meta</b>? É um cofrinho com nome: você guarda aos poucos e a barrinha enche.')}
        <svg class="ob-jar" viewBox="0 0 100 100" aria-hidden="true" data-st="pop"><defs><clipPath id="jc"><path d="M24 30h52v52a10 10 0 0 1-10 10H34a10 10 0 0 1-10-10z"/></clipPath></defs>
          <g clip-path="url(#jc)"><rect x="20" y="30" width="60" height="64" fill="#e3f2ea" opacity=".6"/><rect class="fill" x="20" y="30" width="60" height="64" fill="#3fb27a"/></g>
          <path d="M24 30h52v52a10 10 0 0 1-10 10H34a10 10 0 0 1-10-10z" fill="none" stroke="#7fa690" stroke-width="4" stroke-linejoin="round"/><rect x="20" y="22" width="60" height="9" rx="4.5" fill="#f2b632"/>
          <g><circle class="cn" cx="50" cy="28" r="8" fill="#f2b632" stroke="#b8780a" stroke-width="2"/><circle class="cn c2" cx="40" cy="28" r="8" fill="#ffd978" stroke="#b8780a" stroke-width="2"/><circle class="cn c3" cx="60" cy="28" r="8" fill="#f2b632" stroke="#b8780a" stroke-width="2"/></g></svg>
        <div class="ob-chips" data-st="up">${SAVE_IDEAS.map((t) => `<button type="button" class="ob-chip${ANS.saveTitle === t ? ' on' : ''}" data-idea="${esc(t)}">${esc(t)}</button>`).join('')}<button type="button" class="ob-chip${ANS.saveTitle && !SAVE_IDEAS.includes(ANS.saveTitle) ? ' on' : ''}" data-idea="__other">Outra</button></div>
        <label class="ob-field" data-other data-st="up" ${ANS.saveTitle && !SAVE_IDEAS.includes(ANS.saveTitle) ? '' : 'hidden'}><span>Nome da meta</span><input class="ob-input" name="title" maxlength="40" placeholder="Ex.: Presente da mãe" value="${ANS.saveTitle && !SAVE_IDEAS.includes(ANS.saveTitle) ? esc(ANS.saveTitle) : ''}"></label>
        <label class="ob-field" data-st="up"><span>Quanto quer juntar?</span><input class="ob-input big" name="target" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${ANS.saveTarget ? U.centsToInput(ANS.saveTarget) : ''}"></label>
        <div data-st="up">${help('Cada vez que você guarda um valor, a barrinha da meta enche e você ganha <b>pontos (XP)</b> por manter o hábito. Pode ter várias metas.', { tone: 'tip' })}</div>`,
      foot: () => ({ cta: 'Agora não' }),
      mount(p, x) {
        const tgt = p.querySelector('[name=target]'), other = p.querySelector('[data-other]'), ti = p.querySelector('[name=title]');
        UI.bindMoney(tgt);
        const ok = () => !!(ANS.saveTitle && ANS.saveTarget > 0);
        const paint = () => { ANS.saveTarget = U.parseMoney(tgt.value); x.cta(ok() ? 'Criar meta' : 'Agora não', true); };
        p.querySelectorAll('[data-idea]').forEach((b) => b.addEventListener('click', () => {
          vib(8);
          p.querySelectorAll('[data-idea]').forEach((y) => y.classList.toggle('on', y === b));
          if (b.dataset.idea === '__other') { other.hidden = false; ANS.saveTitle = ti.value.trim(); setTimeout(() => ti.focus({ preventScroll: true }), 50); }
          else { other.hidden = true; ANS.saveTitle = b.dataset.idea; }
          paint();
        }));
        ti.addEventListener('input', () => { ANS.saveTitle = ti.value.trim().slice(0, 40); paint(); });
        tgt.addEventListener('input', paint);
        paint();
      },
    },

    /* 8 — Cobrança: só aparece para quem cobra. Balão do WhatsApp cai de cima */
    charges: {
      tr: 'blinds',
      skip: () => ANS.mode === 'pessoal' || !(ANS.goal === 'cobrar' || ANS.income === 'conta' || ANS.income === 'mix'),
      html: () => `
        ${speak('wow', 't-wiggle', 'Você <b>cobra clientes</b> ou recebe de outras pessoas? Posso montar a cobrança pronta para você.')}
        <div class="ob-chat" aria-hidden="true"><div class="msg"><span>Oi! Segue o Pix de <b>R$ 50,00</b></span><span class="qrm">${I('qr')}</span></div><span class="paid">${I('check')} Recebi</span></div>
        <div class="ob-opts">${[['sempre', 'check', 'Sim, sempre', 'É parte do meu trabalho'], ['asvezes', 'repeat', 'De vez em quando', 'Uma ou outra pessoa me deve'], ['nao', 'x', 'Não cobro ninguém', 'Só controlo o meu dinheiro']].map((g) => opt('charge', g[0], g[1], g[2], g[3], ANS.charges === g[0], 'left')).join('')}</div>
        <div data-st="up">${help('Você cadastra sua chave Pix <b>uma vez</b>. Depois, cada cobrança sai com <b>QR Code</b> e <b>Pix copia e cola</b> com o valor certo, pronta para mandar no WhatsApp.', { tone: 'tip', icon: 'qr' })}</div>
        <div data-st="up">${help('O app <b>não sabe</b> se o cliente pagou. Quando o dinheiro cair no seu banco, é você quem toca em <b>Recebi</b>.', { tone: 'warn' })}</div>`,
      foot: () => ({ cta: 'Continuar', off: !ANS.charges }),
      mount(p, x) { pick(p, 'charge', 'charges', () => x.cta('Continuar', true)); },
    },

    /* 9 — Visual: o app inteiro muda de cor com um círculo que se abre */
    look: {
      tr: 'mosaic',
      html: () => `
        ${speak('cool', 't-float', 'Hora de deixar <b>com a sua cara</b>! Escolha o visual e como você quer ver o app.')}
        <div class="ob-themes" data-st="up">${[['light', 'l', 'Claro'], ['dark', 'd', 'Escuro'], ['auto', 'a', 'Automático']].map(([v, c, l]) => `<button type="button" class="ob-th${ANS.theme === v ? ' on' : ''}" data-theme="${v}" aria-pressed="${ANS.theme === v}"><span class="thp ${c}"><i></i><i class="g"></i><i></i><i class="y"></i></span>${l}</button>`).join('')}</div>
        <div class="ob-row" data-st="up">${I('eye')}<span class="grow"><b>Esconder valores</b><small>Borra o dinheiro na tela, bom perto de outras pessoas</small></span><input type="checkbox" class="switch" role="switch" name="hide" ${ANS.hideValues ? 'checked' : ''} aria-label="Esconder valores"></div>
        <div class="ob-row" data-st="up">${I('info')}<span class="grow"><b>Mostrar explicações</b><small>Os cartõezinhos de ajuda, como estes que você está vendo</small></span><input type="checkbox" class="switch" role="switch" name="tips" ${ANS.help ? 'checked' : ''} aria-label="Mostrar explicações"></div>
        <div data-st="up">${help('Dá para mudar tudo isso depois em <b>Perfil</b>.', { tone: 'tip' })}</div>`,
      foot: () => ({ cta: 'Continuar' }),
      mount(p) {
        p.querySelectorAll('[data-theme]').forEach((b) => b.addEventListener('click', (ev) => {
          ANS.theme = b.dataset.theme; vib(8);
          p.querySelectorAll('[data-theme]').forEach((y) => { y.classList.toggle('on', y === b); y.setAttribute('aria-pressed', String(y === b)); });
          setThemePreview(ANS.theme, ev);
        }));
        p.querySelector('[name=hide]').addEventListener('change', (e) => { ANS.hideValues = e.target.checked; });
        p.querySelector('[name=tips]').addEventListener('change', (e) => { ANS.help = e.target.checked; });
      },
    },

    /* 10 — Passeio: barra de abas de mentira, o destaque desliza entre elas */
    tour: {
      tr: 'rotate',
      html: () => `
        ${speak('happy', 't-sway', 'Antes de começar, um <b>passeio rápido</b>. Toque nas abas para ver o que cada uma faz.')}
        <div class="ob-tour-card" data-st="up" data-card aria-live="polite"></div>
        <div class="ob-dots" data-dots data-st="up">${tourList().map(() => '<i></i>').join('')}</div>
        <div class="ob-tabs" data-st="up"><span class="hl" data-hl></span>${tourList().map((t, i) => `<button type="button" data-t="${i}">${I(t.icon)}<span>${t.tab}</span></button>`).join('')}</div>`,
      foot: () => ({ cta: 'Entendi tudo!', ghost: 'Pular o passeio' }),
      mount(p, x) {
        const card = p.querySelector('[data-card]'), hl = p.querySelector('[data-hl]'), dots = p.querySelectorAll('[data-dots] i'), btns = p.querySelectorAll('[data-t]');
        let i = -1, timer = null, dir = 1;
        const show = (n, user) => {
          if (n === i) return;
          dir = n > i ? 1 : -1; i = n; const t = tourList()[n];
          btns.forEach((b, k) => b.classList.toggle('on', k === n)); dots.forEach((d, k) => d.classList.toggle('on', k === n));
          hl.style.transform = `translateX(${n * 100}%)`;
          /* durante o cadastro, o passeio usa o modo que a pessoa acabou de escolher (ANS.mode); no replay usa o modo salvo, como antes. Sem escolha, cai na regra antiga (modo salvo ou cobrança). */
          const sell = (!replay && ANS.mode) ? ANS.mode === 'negocio' : (Store.sellsOn() || (ANS.charges && ANS.charges !== 'nao'));
          card.innerHTML = `<div class="tc-top"><span class="tc-ic">${I(t.icon)}</span><span class="tc-art">${C.Art.scene(t.art)}</span></div><h3>${esc(t.title)}</h3><p>${t.textSell && sell ? t.textSell : t.text}</p>${t.tip ? `<span class="tc-tip">${esc(t.tip)}</span>` : ''}`;
          if (!reduced()) card.animate([{ opacity: 0, transform: `translateX(${30 * dir}px) rotate(${2 * dir}deg)` }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,1.2,.4,1)' });
          if (user) { clearInterval(timer); timer = null; }
        };
        btns.forEach((b, k) => b.addEventListener('click', () => { vib(8); show(k, true); }));
        const g = p.querySelector('[data-ghost]'); if (g) g.addEventListener('click', () => { vib(8); x.go('final'); });
        show(0, false);
        timer = setInterval(() => { if (!doc.body.contains(p)) { clearInterval(timer); return; } show((i + 1) % tourList().length, false); }, 3600);
        p._stop = () => clearInterval(timer);
      },
    },

    /* 11 — Final: chuva de confete, resumo do que foi ajustado e primeiros passos */
    final: {
      tr: 'burst', bg: 'green', center: true, chrome: false,
      html: () => {
        const n = fName();
        if (ANS.returning) return fx(30, 'confetti') + `<div data-st="pop">${tim('party', 't-bounce')}</div><h1 class="ob-big" data-st="up">Que bom te ver de novo${n ? ', ' + esc(n) : ''}!</h1><p class="ob-sub" data-st="up">Sua conta está conectada e seus dados já estão aqui.</p>`;
        const chips = [];
        if (ANS.budget) chips.push(['wallet', 'Limite ' + money0(ANS.budget)]);
        if (ANS.saveTitle && ANS.saveTarget) chips.push(['target', 'Meta: ' + ANS.saveTitle]);
        chips.push([ANS.theme === 'dark' ? 'moon' : ANS.theme === 'light' ? 'sun' : 'phone', 'Visual ' + ({ light: 'claro', dark: 'escuro', auto: 'automático' }[ANS.theme])]);
        if (ANS.hideValues) chips.push(['eye', 'Valores escondidos']);
        chips.push([ANS.help ? 'info' : 'bulb', ANS.help ? 'Explicações ligadas' : 'Modo direto']);
        if (ANS.mode) chips.push([ANS.mode === 'negocio' ? 'briefcase' : 'user', ANS.mode === 'negocio' ? 'Pequeno negócio' : 'Uso pessoal']);
        const steps = nextSteps().map((s, i) => `<button type="button" class="ob-step" data-st="up" data-next="${s.id}"><span class="n">${i + 1}</span><span><b>${esc(s.title)}</b><small>${esc(s.sub)}</small></span><span class="arrow">${I('plus')}</span></button>`).join('');
        return fx(34, 'confetti') + `<div data-st="pop">${tim('party', 't-bounce')}</div>
          <h1 class="ob-big" data-st="up">Tudo pronto${n ? ', ' + esc(n) : ''}!</h1>
          <p class="ob-sub" data-st="up">Deixei o app do seu jeito. Olha o que eu ajustei:</p>
          <div class="ob-sum" data-st="up">${chips.map(([ic, t]) => `<span>${I(ic)}${esc(t)}</span>`).join('')}</div>
          <p class="ob-sub" data-st="up" style="margin-top:.4rem"><b>Seus primeiros passos</b> (toque para começar):</p>
          <div class="ob-steps">${steps}</div>`;
      },
      foot: () => ({ cta: replay ? 'Concluir' : 'Entrar no app', pulse: true, ghost: !ANS.returning && !replay ? 'Ver com dados de exemplo' : '' }),
      mount(p, x) {
        x.later(() => { vib([20, 40, 20]); }, 450);
        p.querySelectorAll('[data-next]').forEach((b) => b.addEventListener('click', () => x.finish({ then: b.dataset.next })));
        const g = p.querySelector('[data-ghost]'); if (g) g.addEventListener('click', () => x.finish({ demo: true }));
      },
    },
  };

  /* 6.4.30: passeio único — 6 cartões, 1 linha cada, para todo mundo. */
  const TOUR = [
    { art: 'chart', tab: 'Início', icon: 'home', title: 'Início: o seu dia', text: 'Quanto você tem, o que vence e o limite do mês.', tip: '' },
    { art: 'notebook', tab: 'Ganhos e gastos', icon: 'notebook', title: 'Ganhos e gastos: entrou ou saiu', text: 'Toque no <b>+ dourado</b> quando entrar ou sair dinheiro.', tip: '' },
    { art: 'bills', tab: 'Contas', icon: 'receipt', title: 'Contas: o que vence', text: 'O que pagar e o que receber, com lembrete.', textSell: 'O que pagar e o que receber, com Pix e WhatsApp.', tip: '' },
    { art: 'search', tab: 'Resumo', icon: 'chart', title: 'Resumo: para onde foi', text: 'Para onde foi o dinheiro, em gráficos por tipo.', tip: '' },
    { art: 'piggy', tab: 'Metas', icon: 'target', title: 'Metas: seus cofrinhos', text: 'Crie cofrinhos e guarde aos poucos.', tip: '' },
    { art: 'shield', tab: 'Perfil', icon: 'user', title: 'Perfil: você no controle', text: 'Nome, limite, Pix, cópia de segurança e trava do app.', tip: '' },
  ];

  const tourList = () => TOUR;

  function nextSteps() {
    const all = {
      tx: { id: 'tx', title: 'Anote a primeira entrada ou saída', sub: 'Toque no + dourado. Leva 5 segundos' },
      bill: { id: 'bill', title: 'Cadastre uma conta que vai vencer', sub: 'Eu lembro de você no dia' },
      pix: { id: 'pix', title: 'Cadastre a sua chave Pix', sub: 'Para cobrar com QR Code e WhatsApp' },
      goal: { id: 'goal', title: ANS.saveTitle && ANS.saveTarget ? 'Guarde o primeiro valor na meta' : 'Crie uma meta', sub: 'Veja a barrinha encher' },
      budget: { id: 'budget', title: 'Defina o limite de gastos do mês', sub: 'Eu aviso quando chegar perto' },
    };
    const by = { organizar: ['tx', 'bill', 'goal'], guardar: ['goal', 'tx', 'bill'], contas: ['bill', 'tx', 'goal'], cobrar: ['pix', 'bill', 'tx'], dividas: ['bill', 'tx', 'goal'] };
    let ids = (by[ANS.goal] || ['tx', 'bill', 'goal']).slice();
    if (!ANS.budget && ANS.goal === 'dividas') ids[2] = 'budget';
    if (ANS.charges && ANS.charges !== 'nao' && !ids.includes('pix')) ids[2] = 'pix';
    return ids.map((k) => all[k]);
  }

  /* ---------- Tema ao vivo (círculo que se abre onde você tocou) ---------- */
  function setThemePreview(theme, ev) {
    const rootEl = doc.documentElement;
    const apply = () => { if (theme === 'light' || theme === 'dark') rootEl.setAttribute('data-theme', theme); else rootEl.removeAttribute('data-theme'); };
    if (doc.startViewTransition && !reduced()) {
      const x = ev && ev.clientX ? ev.clientX : global.innerWidth / 2, y = ev && ev.clientY ? ev.clientY : global.innerHeight / 2;
      const r = Math.hypot(Math.max(x, global.innerWidth - x), Math.max(y, global.innerHeight - y));
      try {
        const vt = doc.startViewTransition(apply);
        vt.ready.then(() => rootEl.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 650, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
        return;
      } catch (e) { /* cai no simples */ }
    }
    apply();
  }

  /* ---------- Transições (uma diferente por tela) ---------- */
  const EASE = 'cubic-bezier(.2,.9,.25,1)', SPRING = 'cubic-bezier(.2,1.25,.4,1)';
  const an = (el, kf, o) => el.animate(kf, Object.assign({ duration: 520, easing: EASE, fill: 'both' }, o || {}));
  const ov = (cls, css) => { const e = doc.createElement('div'); e.className = 'ob-ov ' + (cls || ''); if (css) e.style.cssText = css; stage.appendChild(e); return e; };
  // troca de tela escondida atrás de um "pano" (persiana, mosaico, moeda)
  const swap = (o, n, T, r) => [
    an(o, [{ opacity: 1, offset: 0 }, { opacity: 1, offset: r }, { opacity: 0, offset: Math.min(0.999, r + 0.01) }, { opacity: 0, offset: 1 }], { duration: T, easing: 'linear' }),
    an(n, [{ opacity: 0, offset: 0 }, { opacity: 0, offset: r }, { opacity: 1, offset: Math.min(0.999, r + 0.01) }, { opacity: 1, offset: 1 }], { duration: T, easing: 'linear' }),
  ];
  function rings(x, y, n, gold) {
    const out = [];
    for (let i = 0; i < n; i++) {
      const r = ov('ob-ring' + (gold ? ' gold' : ''), `left:${x}px;top:${y}px`);
      out.push(an(r, [{ transform: 'translate(-50%,-50%) scale(.1)', opacity: 0.9 }, { transform: 'translate(-50%,-50%) scale(14)', opacity: 0 }], { duration: 950, delay: i * 130, easing: 'cubic-bezier(.2,.7,.3,1)' }));
    }
    return out;
  }
  function tiles(o, n, rows, cols, colors) {
    const W = stage.clientWidth, H = stage.clientHeight, th = H / rows, tw = W / cols, g = ov('ob-grid'), out = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const t = doc.createElement('i');
      t.style.cssText = `left:${(c * tw - 0.5).toFixed(1)}px;top:${(r * th - 0.5).toFixed(1)}px;width:${(tw + 1).toFixed(1)}px;height:${(th + 1).toFixed(1)}px;background:${colors[(r + c) % 2]}`;
      g.appendChild(t);
      out.push(an(t, [{ transform: 'scale(0)' }, { transform: 'scale(1.03)' }], { duration: 260, delay: ((r * 7 + c * 13) % 5) * 18, easing: SPRING }));
      out.push(an(t, [{ transform: 'scale(1.03)' }, { transform: 'scale(0) rotate(60deg)' }], { duration: 380, delay: 470 + (r + c) * 38, easing: 'ease-in' }));
    }
    return out.concat(swap(o, n, 1250, 0.34));
  }
  function strips(o, n, rows, colors) {
    const H = stage.clientHeight, th = H / rows, g = ov('ob-grid'), out = [];
    for (let r = 0; r < rows; r++) {
      const t = doc.createElement('i');
      t.style.cssText = `left:0;right:0;top:${(r * th - 0.5).toFixed(1)}px;height:${(th + 1).toFixed(1)}px;background:${colors[r % 2]}`;
      g.appendChild(t);
      out.push(an(t, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1.02)' }], { duration: 300, delay: r * 35, easing: SPRING }));
      out.push(an(t, [{ transform: 'scaleY(1.02)' }, { transform: 'scaleY(0)' }], { duration: 400, delay: 620 + r * 35, easing: 'ease-in' }));
    }
    return out.concat(swap(o, n, 1300, 0.46));
  }
  const TR = {
    slide: (o, n, d) => [an(n, [{ transform: `translateX(${100 * d}%)` }, { transform: 'none' }], { easing: SPRING, duration: 560 }), o && an(o, [{ transform: 'none', opacity: 1 }, { transform: `translateX(${-30 * d}%)`, opacity: 0.2 }])],
    rise: (o, n) => [an(n, [{ transform: 'translateY(100%)', borderRadius: '2.2rem 2.2rem 0 0' }, { transform: 'none', borderRadius: '0' }], { easing: SPRING, duration: 700 }), o && an(o, [{ transform: 'none', opacity: 1, filter: 'brightness(1)' }, { transform: 'scale(.92)', opacity: 0.4, filter: 'brightness(.75)' }])],
    zoom: (o, n) => [an(n, [{ transform: 'scale(.55)', opacity: 0 }, { transform: 'none', opacity: 1 }], { easing: SPRING, duration: 600 }), o && an(o, [{ transform: 'none', opacity: 1 }, { transform: 'scale(1.3)', opacity: 0 }], { duration: 320 })],
    // virar a página do caderno
    pageturn: (o, n, d) => {
      const dur = 860, ease = 'cubic-bezier(.5,0,.2,1)';
      o.style.transformOrigin = 'left center'; n.style.transformOrigin = 'left center';
      if (d > 0) {
        o.style.zIndex = 3; n.style.zIndex = 1;
        const sh = ov('ob-pgshade');
        return [an(o, [{ transform: 'rotateY(0)', filter: 'brightness(1)' }, { transform: 'rotateY(-104deg)', filter: 'brightness(.72)' }], { duration: dur, easing: ease }), an(n, [{ transform: 'scale(.95)', filter: 'brightness(.8)' }, { transform: 'none', filter: 'brightness(1)' }], { duration: dur, easing: ease }), an(sh, [{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { duration: dur })];
      }
      n.style.zIndex = 3; o.style.zIndex = 1;
      return [an(n, [{ transform: 'rotateY(-104deg)', filter: 'brightness(.72)' }, { transform: 'none', filter: 'brightness(1)' }], { duration: dur, easing: ease }), an(o, [{ transform: 'none', filter: 'brightness(1)' }, { transform: 'scale(.95)', filter: 'brightness(.8)' }], { duration: dur, easing: ease })];
    },
    // cubo girando
    cube: (o, n, d) => {
      const z = stage.clientWidth / 2, mk = (a) => `translateZ(${-z}px) rotateY(${a}deg) translateZ(${z}px)`, dur = 820, ease = 'cubic-bezier(.5,0,.2,1)';
      return [an(n, [{ transform: mk(90 * d), filter: 'brightness(.7)' }, { transform: mk(0), filter: 'brightness(1)' }], { duration: dur, easing: ease }), an(o, [{ transform: mk(0), filter: 'brightness(1)' }, { transform: mk(-90 * d), filter: 'brightness(.6)' }], { duration: dur, easing: ease })];
    },
    // moeda gigante gira e cobre a tela, e some revelando a próxima
    coin: (o, n) => {
      const c = ov('ob-coinwipe'), T = 1150, base = 'translate(-50%,-50%)';
      c.innerHTML = '<b>$</b>';
      return swap(o, n, T, 0.57).concat([an(c, [
        { transform: `${base} scale(0) rotateY(0deg)`, opacity: 1, offset: 0, easing: 'cubic-bezier(.2,1.3,.4,1)' },
        { transform: `${base} scale(1) rotateY(360deg)`, opacity: 1, offset: 0.3, easing: 'ease-in-out' },
        { transform: `${base} scale(1.2) rotateY(720deg)`, opacity: 1, offset: 0.43, easing: 'cubic-bezier(.6,0,.9,.6)' },
        { transform: `${base} scale(34) rotateY(720deg)`, opacity: 1, offset: 0.56, easing: 'linear' },
        { transform: `${base} scale(36) rotateY(720deg)`, opacity: 0, offset: 1 },
      ], { duration: T, easing: 'linear' })]);
    },
    // círculo que abre a partir de onde você tocou
    iris: (o, n, d, t) => {
      const W = stage.clientWidth, H = stage.clientHeight, x = t.x, y = t.y, R = Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) + 8;
      return [an(n, [{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${R}px at ${x}px ${y}px)` }], { duration: 900, easing: 'cubic-bezier(.5,0,.2,1)' }), o && an(o, [{ transform: 'none', filter: 'brightness(1)' }, { transform: 'scale(.93)', filter: 'brightness(.75)' }], { duration: 900 })].concat(rings(x, y, 2, true));
    },
    // portas do cofre se abrindo
    doors: (o) => {
      const L = o.cloneNode(true), R = o.cloneNode(true), sl = ov('ob-slit'), dur = 1000, ease = 'cubic-bezier(.65,0,.25,1)';
      const n = panel;
      [L, R].forEach((e) => { e.classList.add('ob-ov'); e.style.zIndex = 3; stage.appendChild(e); });
      L.style.clipPath = 'inset(0 50% 0 0)'; R.style.clipPath = 'inset(0 0 0 50%)'; o.style.visibility = 'hidden';
      return [an(L, [{ transform: 'none' }, { transform: 'translateX(-54%)' }], { duration: dur, delay: 160, easing: ease }), an(R, [{ transform: 'none' }, { transform: 'translateX(54%)' }], { duration: dur, delay: 160, easing: ease }),
        an(n, [{ transform: 'scale(1.18)', filter: 'brightness(1.5) blur(4px)' }, { transform: 'none', filter: 'none' }], { duration: dur + 160, easing: 'cubic-bezier(.3,.8,.3,1)' }),
        an(sl, [{ opacity: 0, transform: 'scaleX(.2)' }, { opacity: 1, transform: 'scaleX(1)', offset: 0.18 }, { opacity: 0, transform: 'scaleX(6)' }], { duration: dur + 160 })];
    },
    // persianas
    blinds: (o, n) => strips(o, n, 8, ['#1f7a4d', '#2e9a64']),
    // mosaico
    mosaic: (o, n) => tiles(o, n, 8, 4, ['#f2b632', '#1f7a4d']),
    // explosão de comemoração
    burst: (o, n) => {
      const x = stage.clientWidth / 2, y = stage.clientHeight * 0.4;
      return [an(n, [{ transform: 'scale(.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], { easing: SPRING, duration: 760 }), o && an(o, [{ transform: 'none', opacity: 1 }, { transform: 'scale(1.35)', opacity: 0 }], { duration: 380 })].concat(rings(x, y, 3, true));
    },
    flip: (o, n, d) => [an(n, [{ transform: `rotateY(${-90 * d}deg)`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 480, delay: 230, easing: SPRING }), o && an(o, [{ transform: 'none', opacity: 1 }, { transform: `rotateY(${90 * d}deg)`, opacity: 0 }], { duration: 300, easing: 'ease-in' })],
    rotate: (o, n, d) => [an(n, [{ transform: `rotate(${-14 * d}deg) translateY(45%) scale(.8)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 640, easing: SPRING }), o && an(o, [{ transform: 'none', opacity: 1 }, { transform: `rotate(${14 * d}deg) translateY(-35%) scale(.8)`, opacity: 0 }], { duration: 420 })],
  };
  const BASE = { flip: 420, coin: 780, blinds: 760, mosaic: 760, doors: 640, iris: 420, cube: 480, pageturn: 480, burst: 320, rise: 300 };
  const ENTRY = {
    up: [{ opacity: 0, transform: 'translateY(.9rem)' }, { opacity: 1, transform: 'none' }],
    pop: [{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1)' }],
    flip: [{ opacity: 0, transform: 'rotateX(-80deg) translateY(.5rem)' }, { opacity: 1, transform: 'none' }],
    left: [{ opacity: 0, transform: 'translateX(-2rem)' }, { opacity: 1, transform: 'none' }],
  };
  function stagger(p, base) {
    if (reduced()) return;
    let i = 0;
    p.querySelectorAll('[data-st]').forEach((el) => {
      let k = ENTRY[el.dataset.st] || ENTRY.up;
      /* botões e campos nunca ficam apagados: só se mexem (parecem desativados se ficarem fracos) */
      if (el.matches('button, label, input, select, a') || el.querySelector('button, input, select')) k = k.map((f) => { const g = Object.assign({}, f); delete g.opacity; return g; });
      el.animate(k, { duration: 420, delay: base + Math.min(i, 6) * 50, easing: SPRING, fill: 'backwards' });
      i++;
    });
  }

  /* ---------- Motor ---------- */
  const SHORT_SKIP = ['goal', 'income', 'budget', 'save', 'charges', 'look']; /* ficam para depois: Perfil e Metas */
  /* 6.4.35: o login fica depois do passeio e aparece para todo mundo no cadastro novo (a conta é opcional); no replay ele nunca aparece. */
  const visible = () => ORDER.filter((id) => !(SHORT_SKIP.indexOf(id) >= 0) && !(id === 'login' && replay) && !(DEF[id].skip && DEF[id].skip(ANS)));
  /* Se a tela atual saiu da lista (ex.: o login some depois que a conta é criada), segue pela ordem original em vez de voltar ao início */
  function nextId(from) {
    const v = visible(); const i = v.indexOf(from);
    if (i >= 0) return v[Math.min(v.length - 1, i + 1)];
    const k = ORDER.indexOf(from);
    return ORDER.slice(k + 1).find((id) => v.includes(id)) || v[v.length - 1];
  }

  function paintProgress(id) {
    const v = visible(); let i = v.indexOf(id); if (i < 0) i = v.filter((x) => ORDER.indexOf(x) < ORDER.indexOf(id)).length;
    const pct = (v.length > 1 ? Math.max(4, Math.round((i / (v.length - 1)) * 100)) : 100);
    root.querySelector('.ob-bar i').style.width = pct + '%';
    const run = root.querySelector('.ob-run'); if (run) run.style.left = Math.min(96, pct) + '%';
    root.querySelector('.ob-bar').setAttribute('aria-valuenow', String(Math.round((i / Math.max(1, v.length - 1)) * 100)));
  }

  function build(id) {
    const def = DEF[id];
    const f = def.foot ? def.foot() : { cta: 'Continuar' };
    const p = doc.createElement('section');
    p.className = 'ob-panel ' + (def.bg || '') + (def.center ? ' center' : '');
    p.dataset.id = id;
    p.setAttribute('aria-label', id);
    p.innerHTML = `<div class="ob-body">${def.html(ANS)}</div>
      <div class="ob-foot"><button type="button" class="ob-cta${f.pulse ? ' pulse' : ''}" ${f.off ? 'disabled' : ''}>${esc(f.cta)}</button>${f.ghost ? `<button type="button" class="ob-ghost" data-ghost>${esc(f.ghost)}</button>` : ''}${f.link ? `<button type="button" class="ob-link" data-link>${esc(f.link)}</button>` : ''}</div>`;
    // o fx (confete/moedas) fica atrás do conteúdo
    const fxEl = p.querySelector('.ob-body > .ob-fx'); if (fxEl) p.insertBefore(fxEl, p.firstChild);
    return p;
  }

  function go(id, dir, opts) {
    if (busy) return;
    dir = dir || 1; opts = opts || {};
    if (dir > 0 && cur) trail.push(cur);
    if (dir < 0) { id = trail.pop() || 'intro'; while (DEF[id] && DEF[id].skip && DEF[id].skip(ANS) && trail.length) id = trail.pop(); }  // voltar não reabre o login de quem já entrou
    const def = DEF[id], old = panel, p = build(id);
    busy = true;
    stage.appendChild(p);
    C.Icons.hydrate(p);
    root.dataset.bg = def.bg || 'paper';
    root.dataset.chrome = def.chrome === false ? '0' : def.chrome === 'skip' ? 's' : '1';
    root.querySelector('[data-back]').hidden = !(trail.length && def.chrome !== false && def.chrome !== 'skip');
    paintProgress(id);
    const cta = p.querySelector('.ob-cta');
    let handler = null;
    const x = {
      cta(label, enabled) { cta.textContent = label; cta.disabled = enabled === false; },
      onCta(fn) { handler = fn; },
      press() { if (!cta.disabled) cta.click(); },
      next() { go(nextId(id), 1); },
      go(to) { go(to, 1); },
      finish,
      later(fn, ms) { setTimeout(() => { if (doc.body.contains(p)) fn(); }, ms); },
    };
    cta.addEventListener('click', async (ev) => {
      if (busy) return;
      lastTap = { x: ev.clientX || stage.clientWidth / 2, y: ev.clientY || stage.clientHeight * 0.88 };
      if (handler) { const r = await handler(); if (r === false) return; }
      if (def.onNext && def.onNext(ANS) === false) return;
      if (id === 'final') { finish({}); return; }
      x.next();
    });
    const lk = p.querySelector('[data-link]');
    if (lk) lk.addEventListener('click', () => { const f = def.foot(); const to = (f.linkGo || def.linkGo); if (to === 'login') { ANS.wantLogin = true; go('login', 1); } else if (to && to !== 'next') { if (id === 'login') ANS.wantLogin = false; go(to, 1); } else x.next(); });
    cur = id; panel = p;
    if (def.mount) { try { def.mount(p, x); } catch (e) { console.error(e); } }
    const kind = reduced() ? null : TR[def.tr];
    const finishTr = () => { try { p.getAnimations().forEach((a) => a.cancel()); } catch (e) { /* ok */ } p.style.zIndex = ''; p.style.transformOrigin = ''; stage.querySelectorAll('.ob-ov').forEach((e) => e.remove()); if (old) { if (old._stop) old._stop(); old.remove(); } stage.style.perspective = ''; busy = false; };
    if (!old) { busy = false; if (!reduced()) an(p, [{ opacity: 0, transform: 'scale(1.04)' }, { opacity: 1, transform: 'none' }], { duration: 500 }); stagger(p, 250); return; }
    if (!kind) { an(p, [{ opacity: 0 }, { opacity: 1 }], { duration: 160 }).finished.then(finishTr).catch(finishTr); return; }
    const anims = kind(old, p, dir, lastTap || { x: stage.clientWidth / 2, y: stage.clientHeight * 0.88 }).filter(Boolean);
    stagger(p, BASE[def.tr] || 260);
    Promise.all(anims.map((a) => a.finished)).then(finishTr).catch(finishTr);
    setTimeout(() => { if (busy) finishTr(); }, 2400);
  }

  /* ---------- Fim: grava tudo de uma vez ---------- */
  function finish(opts) {
    opts = opts || {};
    if (!root) return;
    try {
      if (replay && opts.discard) { const t = Store.get().profile.theme; if (t === 'light' || t === 'dark') doc.documentElement.setAttribute('data-theme', t); else doc.documentElement.removeAttribute('data-theme'); }
      else {
        if (ANS.returning) Store.setProfile({ welcomed: true });
        else {
          const patch = { welcomed: true, theme: ANS.theme, hideValues: !!ANS.hideValues, hideHelp: !ANS.help };
          if (ANS.name) patch.name = ANS.name;
          if (ANS.budget > 0) patch.budget = ANS.budget;
          if (ANS.mode) patch.sells = ANS.mode === 'negocio';
          else if (ANS.charges) patch.sells = ANS.charges !== 'nao';
          Store.setProfile(patch);
          if (!opts.demo && ANS.saveTitle && ANS.saveTarget > 0) {
            const exists = Store.get().goals.some((g) => g.title.toLowerCase() === ANS.saveTitle.toLowerCase());
            if (!exists) { try { Store.addGoal({ title: ANS.saveTitle, target: ANS.saveTarget }); } catch (e) { console.error(e); } }
          }
          if (opts.demo) { Store.loadDemo(); if (C.Game) C.Game.evaluate({ silent: true }); UI.toast('Dados de exemplo carregados', 'success'); }
        }
        try { global.localStorage.setItem('caderninho:onb', JSON.stringify({ goal: ANS.goal, income: ANS.income, charges: ANS.charges, at: Date.now() })); } catch (e) { /* ok */ }
      }
    } catch (e) { console.error(e); }
    if (panel && panel._stop) panel._stop();
    const r = root; root = null; started = false;
    const end = () => { r.remove(); doc.body.classList.remove('ob-open'); try { C.App.render(); } catch (e) { /* ok */ } route(opts.then); };
    if (reduced()) end(); else { r.animate([{ clipPath: 'circle(150% at 50% 42%)' }, { clipPath: 'circle(0% at 50% 42%)' }], { duration: 700, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' }).finished.then(end).catch(end); }
  }
  function route(then) {
    if (!then) return;
    setTimeout(() => {
      try {
        if (then === 'tx') C.Actions['tx:new']({ dataset: { type: 'out' } });
        else if (then === 'bill') { global.location.hash = '#/contas'; setTimeout(() => C.Actions['bill:new']({ dataset: { kind: 'pay' } }), 150); }
        else if (then === 'pix') C.Actions['pix:settings']({ dataset: {} });
        else if (then === 'goal') global.location.hash = '#/metas';
        else if (then === 'budget') C.Actions['budget:edit']({ dataset: {} });
      } catch (e) { console.error(e); }
    }, 450);
  }

  /* ---------- Início ---------- */
  function start(o) {
    o = o || {};
    if (started) return;
    started = true; replay = !!o.replay;
    const p = Store.get().profile;
    ANS = { name: replay ? p.name : '', goal: '', income: '', budget: replay ? p.budget : 0, saveTitle: '', saveTarget: 0, charges: '', theme: replay ? p.theme : 'auto', hideValues: replay ? !!p.hideValues : false, help: replay ? !p.hideHelp : true, returning: false, wantLogin: false };
    trail = []; cur = null; panel = null; busy = false;
    root = doc.createElement('div');
    root.className = 'ob'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Apresentação do Caderninho');
    root.dataset.bg = 'green'; root.dataset.chrome = 's';
    root.innerHTML = `<div class="ob-top"><button type="button" class="ob-ico-btn" data-back aria-label="Voltar" hidden>${BACK}</button><div class="ob-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i><span class="ob-run">${C.Art.tim({ mood: 'happy', pose: 'rest', cls: 't-jump', track: false })}</span></div><button type="button" class="ob-skip" data-skip>Pular</button>${replay ? `<button type="button" class="ob-ico-btn ob-x" data-x aria-label="Fechar a apresentação">${I('x')}</button>` : ''}</div><div class="ob-stage"></div>`;
    stage = root.querySelector('.ob-stage');
    doc.body.appendChild(root); doc.body.classList.add('ob-open');
    root.querySelector('[data-back]').addEventListener('click', () => go(null, -1));
    const xb = root.querySelector('[data-x]'); if (xb) xb.addEventListener('click', () => finish({ discard: true }));
    /* Pular: sai das perguntas sem apagar nada. No primeiro acesso começa do zero; ao rever, só fecha. */
    root.querySelector('[data-skip]').addEventListener('click', () => finish(replay ? { discard: true } : {}));
    go('intro', 1);
  }

  /* Links de aba (#/contas...) dentro de um iframe srcdoc (APK) recarregavam o invólucro inteiro.
     Aqui o app muda o hash sozinho, sem deixar o navegador navegar. Em navegador comum faz o mesmo que antes. */
  doc.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (!a || e.defaultPrevented || e.button > 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const h = a.getAttribute('href');
    if (!h || h === '#') return;
    e.preventDefault();
    if (global.location.hash !== h) global.location.hash = h;
  }, true);

  C.Onboarding = { start };
  C.Actions = C.Actions || {};
  C.Actions['onb:replay'] = () => start({ replay: true });
})(typeof window !== 'undefined' ? window : globalThis);

(function () {
  try {
    var n = navigator, low = (n.deviceMemory && n.deviceMemory <= 4) || (n.hardwareConcurrency && n.hardwareConcurrency <= 4);
    var saved = null; try { saved = localStorage.getItem('cadPerf'); } catch (e) { /* ok */ }
    if (/[?&]lite=0/.test(location.search)) { saved = null; low = false; }
    if (low || saved === 'lite' || /[?&]lite=1/.test(location.search)) document.documentElement.classList.add('lite');
    // mede a fluidez na abertura; o resultado vale para os próximos inícios
    var hidden = false, d = [], last = 0, t0 = performance.now();
    document.addEventListener('visibilitychange', function () { hidden = true; });
    (function tick(now) {
      if (hidden) return;
      if (last && now - t0 > 700) d.push(now - last);
      last = now;
      if (now - t0 < 3200) return requestAnimationFrame(tick);
      if (d.length < 40) return;
      var slow = d.filter(function (x) { return x > 50; }).length / d.length;
      var avg = 1000 / (d.reduce(function (a, b) { return a + b; }, 0) / d.length);
      var bad = slow > 0.25 || avg < 30;
      try { localStorage.setItem('cadPerf', bad ? 'lite' : 'full'); } catch (e) { /* ok */ }
      if (bad && avg < 24) document.documentElement.classList.add('lite');
    })(t0);
  } catch (e) { /* ok */ }
})();

(function () {
  'use strict';
  var C = window.Caderninho; if (!C) return;
  var cur = window.__CAD_VERSION || '0';
  var base = location.protocol === 'https:' ? location.origin + location.pathname.replace(/[^\/]*$/, '') : null; // pasta do app
  var last = 0, shown = false;
  function num(v) { return String(v).split('.').map(function (x) { return +x || 0; }); }
  function newer(a, b) { var x = num(a), y = num(b); for (var i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; }
  function latest() {
    if (!base) return Promise.resolve(null);
    return fetch(base + 'index.html?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.text() : null; })
      .then(function (h) { var m = h && (/<meta name="cad-version" content="([\d.]+)"/.exec(h) || /const VERSION = '([\d.]+)'/.exec(h)); return m ? m[1] : null; })
      .catch(function () { return null; });
  }
  function apply() { location.replace(base + 'index.html?v=' + Date.now()); }
  function snack(v) {
    if (shown) return; shown = true;
    var d = document.createElement('div'); d.className = 'upd-snack'; d.setAttribute('role', 'status');
    d.innerHTML = '<span>Nova versão <b></b> pronta.</span><button type="button" class="btn small primary">Atualizar</button><button type="button" class="upd-x" aria-label="Fechar">×</button>';
    d.querySelector('b').textContent = 'v' + v;
    d.querySelector('.primary').addEventListener('click', apply);
    d.querySelector('.upd-x').addEventListener('click', function () { d.remove(); });
    document.body.appendChild(d);
  }
  function check(manual) {
    return latest().then(function (v) {
      last = Date.now();
      if (v && newer(v, cur)) { snack(v); if (manual) C.UI.toast('Nova versão v' + v + ' disponível. Toque em Atualizar.', 'info'); }
      else if (manual) C.UI.toast(v ? 'Você já está na versão mais nova (v' + cur + ').' : 'Não consegui verificar agora. Confira a internet.', v ? 'success' : 'info');
    });
  }
  C.Actions['app:checkupdate'] = function () { check(true); };
  setTimeout(function () { check(false); }, 5000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - last > 5 * 60000) check(false); });
})();

(function () {
  'use strict';
  var C = window.Caderninho; if (!C) return;
  var URLP = 'privacidade.html';
  function close() { var o = document.getElementById('legalOv'); if (o) o.remove(); }
  function open() {
    if (document.getElementById('legalOv')) return;
    var o = document.createElement('div'); o.id = 'legalOv'; o.className = 'legal-ov';
    o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Política de Privacidade e Termos');
    o.innerHTML = '<div class="legal-bar"><b>Privacidade e Termos</b><button type="button" class="btn small primary" data-x>Fechar</button></div><iframe title="Política de Privacidade e Termos de Uso"></iframe>';
    o.querySelector('iframe').src = URLP;
    o.querySelector('[data-x]').addEventListener('click', function () { close(); if (history.state && history.state.legal) history.back(); });
    document.body.appendChild(o);
    try { history.pushState({ legal: 1 }, ''); } catch (e) { /* ok */ }
  }
  window.addEventListener('popstate', function () { close(); });
  C.Actions['legal:open'] = open;
})();

(function () {
  'use strict';
  var N = window.CaderninhoNative; if (!N || typeof N.setBars !== 'function') return;
  function dark() {
    var t = document.documentElement.getAttribute('data-theme');
    return t === 'dark' || (t !== 'light' && !!window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function push() { try { N.setBars(dark()); } catch (e) { /* ok */ } }
  push();
  new MutationObserver(push).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (window.matchMedia) { var m = window.matchMedia('(prefers-color-scheme: dark)'); if (m.addEventListener) m.addEventListener('change', push); else if (m.addListener) m.addListener(push); }
})();
;
(function () {
  'use strict';
  var C = window.Caderninho, N = window.CaderninhoNative;
  if (!C || !N || typeof N.syncBills !== 'function') return;
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function build() {
    var S = C.Store, s = S.get(), d = new Date();
    var ym = d.getFullYear() + '-' + pad(d.getMonth() + 1);
    var open = S.openBills();
    var t = S.totals(S.txInRange(ym + '-01', ym + '-31'));
    return {
      bills: open.map(function (b) { return { t: b.title, a: b.amount, d: b.dueDate, k: b.kind }; }),
      widget: { s: t.net, m: d.toLocaleDateString('pt-BR', { month: 'long' }),
                p: open[0] ? { t: open[0].title, a: open[0].amount, d: open[0].dueDate } : null,
                h: !!(s.profile && s.profile.hideValues) }
    };
  }
  function push() {
    try { var o = build(); N.syncBills(JSON.stringify(o.bills)); N.syncWidget(JSON.stringify(o.widget)); } catch (e) { /* ok */ }
  }
  var timer = 0;
  C.Store.subscribe(function () { clearTimeout(timer); timer = setTimeout(push, 700); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) push(); });
  setTimeout(push, 1500);

  function toast(msg, tone) { try { if (C.UI) C.UI.toast(msg, tone); } catch (e) { /* ok */ } }
  function sw() { return document.querySelector('input[data-change="pref:notif"]'); }
  window.__cadNotif = function (ok) {   // resposta do Android ao pedido de permissão
    var el = sw(); if (el) el.checked = !!ok;
    if (ok) { push(); toast('Lembretes ligados: aviso todo dia às 9h', 'success'); }
    else toast('Sem permissão. Ative as notificações do Caderninho nas configurações do celular.');
  };
  C.Actions['widget:add'] = function () {
    var ok = false;
    try { ok = N.pinWidget(); } catch (e) { /* ok */ }
    if (ok) push();
    else toast('Seu celular não deixa adicionar por aqui. Segure a tela inicial, toque em Widgets e escolha Caderninho.');
  };
  C.Actions['pref:notif'] = function (el) {
    var ok = false;
    try { ok = N.setNotifications(!!el.checked); } catch (e) { /* ok */ }
    if (!el.checked) toast('Lembretes desligados');
    else if (ok) { push(); toast('Lembretes ligados: aviso todo dia às 9h', 'success'); }
    /* se ok for false, o Android mostra o pedido e responde em __cadNotif */
  };
})();
;
document.addEventListener('DOMContentLoaded', function () { if (window.Caderninho && Caderninho.Icons) Caderninho.Icons.hydrate(document); });
;

/* ===== 6.4.21: fiado, quanto cobrar, resumo do dia ===== */
(function (g) {
  const C = g.Caderninho, { Store, UI, Utils: U } = C;
  const F = U.formatMoney, esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const money = (n, l) => `<label class="field"><span>${l}</span><div class="money-input"><b>R$</b><input name="${n}" inputmode="decimal" placeholder="0,00"></div></label>`;
  const text = (n, l, extra) => `<label class="field"><span>${l}</span><input name="${n}" ${extra || ''}></label>`;
  const save = (l) => `<div class="actions"><button type="button" class="btn primary grow" data-save>${l}</button></div>`;
  function form(title, html, onSave) {
    UI.openSheet({ title, html: `<form class="form" novalidate>${html}</form>`, onMount(body, sheet) {
      const f = body.querySelector('form'), el = f.elements;
      f.querySelectorAll('.money-input input').forEach((i) => UI.bindMoney(i));
      f.addEventListener('submit', (e) => e.preventDefault());
      f.querySelector('[data-save]').addEventListener('click', () => { try { onSave(el, sheet, f); } catch (e) { UI.toast(e.message, 'error'); } });
    } });
  }
  const mark = (b, extra) => Store.update(() => Object.assign(b, extra, { updatedAt: Date.now() }));

  /* ---------- Fiado ---------- */
  function clients() {
    const m = new Map();
    Store.get().bills.filter((b) => b.fiado).forEach((b) => {
      const k = Store.normKey(b.person);
      const c = m.get(k) || { k, name: b.person, phone: '', open: [], all: [], debt: 0, credit: 0 };
      c.all.push(b); c.phone = c.phone || b.phone;
      if (b.status === 'open') { c.open.push(b); c.debt += b.amount; } else c.credit += b.credit || 0;
      m.set(k, c);
    });
    return Array.from(m.values()).map((c) => {
      c.open.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      c.late = c.open.length ? Math.max(0, -U.diffDays(U.today(), c.open[0].dueDate)) : 0;
      return c;
    }).sort((a, b) => b.late - a.late || b.debt - a.debt);
  }
  const status = (c) => c.debt ? `deve ${F(c.debt)}${c.late ? ` · atrasado há ${c.late} ${U.plural(c.late, 'dia', 'dias')}` : ''}` : c.credit > 0 ? `tem ${F(c.credit)} de crédito` : 'em dia';
  /* Conteúdo das telas do Fiado, separado para poder atualizar a tela que já está aberta depois de salvar uma venda ou um pagamento (sem isso, ela continua mostrando os valores velhos). */
  function fiadoListHtml() {
    const list = clients();
    return `<p class="hint">Fiado é quando o cliente leva agora e paga depois.</p>
      <button type="button" class="btn primary" data-action="f:new">Anotar venda fiada</button>
      <div class="list" data-fiado-list>${list.map((c) => `<button type="button" class="row" data-action="f:client" data-k="${esc(c.k)}"><span class="row-main"><b>${esc(c.name)}</b><small>${status(c)}</small></span></button>`).join('')}</div>`;
  }
  function clientHtml(c) {
    const done = c.all.filter((b) => b.status === 'done' && b.txId);
    const onTime = done.filter((b) => b.paidAt <= b.dueDate).length;
    const score = !done.length ? 'ainda sem pagamentos' : `pagou em dia ${onTime} de ${done.length} vez(es)`;
    return `<div data-fiado-client="${esc(c.k)}"><p><b>${status(c)}</b><br><small>Pontualidade: ${score}</small></p>
      ${c.debt ? `<button type="button" class="btn primary" data-action="f:pay" data-k="${esc(c.k)}">Recebi um pagamento</button>
      <button type="button" class="btn wa" data-action="bill:charge" data-id="${esc(c.open[0].id)}">Cobrar a conta mais antiga</button>` : ''}
      <button type="button" class="btn ghost" data-action="f:new" data-k="${esc(c.k)}">Nova venda fiada</button>
      <h3>Histórico</h3><div class="list">${c.all.slice().sort((a, b) => b.createdAt - a.createdAt).map((b) => `<button type="button" class="row" data-action="bill:open" data-id="${esc(b.id)}"><span class="row-main"><b>${esc(b.title)} · ${F(b.amount)}</b><small>${b.status === 'open' ? `falta pagar · combinado ${U.formatDate(b.dueDate)}${b.orig > b.amount ? ` · compra de ${F(b.orig)}` : ''}` : `${b.txId ? 'pago' : 'abatido'} em ${U.formatDate(b.paidAt)}`}</small></span></button>`).join('')}</div></div>`;
  }
  function refreshFiadoSheets() {
    document.querySelectorAll('.overlay .sheet-body').forEach((body) => {
      if (body.querySelector('[data-fiado-list]')) { body.innerHTML = fiadoListHtml(); return; }
      const cl = body.querySelector('[data-fiado-client]');
      if (cl) { const c = clients().find((x) => x.k === cl.dataset.fiadoClient); if (c) body.innerHTML = clientHtml(c); }
    });
  }
  C.Actions['f:list'] = () => {
    UI.openSheet({ title: 'Fiado', html: fiadoListHtml() });
  };
  C.Actions['f:new'] = (el0) => {
    const old = clients().find((c) => c.k === (el0 && el0.dataset.k));
    form('Venda fiada', text('person', 'Nome do cliente', `maxlength="40" value="${old ? esc(old.name) : ''}"`) + text('title', 'O que ele levou', 'maxlength="50"') + money('amount', 'Valor') +
      text('due', 'Combinou pagar em', `type="date" value="${U.addDays(U.today(), 30)}"`) + text('phone', 'WhatsApp (se quiser)', `inputmode="tel" value="${old ? esc(old.phone) : ''}"`) + save('Salvar'), (el, sheet) => {
      const person = el.person.value.trim(), total = U.parseMoney(el.amount.value);
      if (!person) throw new Error('Digite o nome do cliente.');
      const cur = clients().find((c) => c.k === Store.normKey(person));
      const used = Math.min(total, Math.max(0, cur ? cur.credit : 0));
      const d = { kind: 'receive', person, title: el.title.value.trim() || 'Venda fiada', dueDate: el.due.value, phone: el.phone.value, biz: true };
      const b = Store.addBill(Object.assign({}, d, { amount: total - used || total }));
      mark(b, { fiado: true, orig: total });
      if (used && used === total) mark(b, { status: 'done', paidAt: U.today(), credit: -used, xpAwarded: true });
      else if (used) { const u = Store.addBill(Object.assign({}, d, { title: 'Crédito usado', amount: used })); mark(u, { fiado: true, status: 'done', paidAt: U.today(), credit: -used, xpAwarded: true }); }
      UI.toast(used ? `Salvo. Usei ${F(used)} do crédito.` : 'Venda fiada salva.', 'success');
      sheet.close(); C.App.render(); refreshFiadoSheets();
    });
  };
  C.Actions['f:client'] = (el0) => {
    const c = clients().find((x) => x.k === el0.dataset.k); if (!c) return;
    UI.openSheet({ title: esc(c.name), html: clientHtml(c) });
  };
  C.Actions['f:pay'] = (el0) => {
    const c = clients().find((x) => x.k === el0.dataset.k); if (!c) return;
    form('Pagamento recebido', `<p class="hint">${esc(c.name)} deve ${F(c.debt)}. Pode ser só uma parte. Se pagar a mais, vira crédito para a próxima compra.</p>` + money('amount', 'Quanto recebeu') +
      `<label class="field"><span>Como pagou</span><select name="how"><option>Pix</option><option>Dinheiro</option><option>Cartão</option></select></label>` + save('Salvar'), (el, sheet) => {
      let left = U.parseMoney(el.amount.value);
      if (!(left > 0)) throw new Error('Digite quanto você recebeu.');
      const record = (amount, due, extra) => {
        const p = Store.addBill({ kind: 'receive', person: c.name, title: `Pagamento fiado (${el.how.value})`, amount, dueDate: due, biz: true });
        mark(p, Object.assign({ fiado: true, xpAwarded: true }, extra)); Store.settleBill(p.id);
      };
      c.open.forEach((b) => {
        if (!left) return;
        if (left >= b.amount) { left -= b.amount; Store.settleBill(b.id); }
        else { record(left, b.dueDate); mark(b, { amount: b.amount - left }); left = 0; }
      });
      if (left) record(left, U.today(), { credit: left, title: 'Crédito do cliente' });
      UI.toast('Pagamento anotado.', 'success'); sheet.close(); C.App.render(); refreshFiadoSheets();
    });
  };

  /* ---------- Quanto cobrar? ---------- */
  C.Actions['f:price'] = () => form('Quanto cobrar?', money('mat', 'Material de 1 venda') + text('hours', 'Horas de trabalho em 1 venda', 'inputmode="decimal"') + money('rate', 'Quanto vale sua hora') +
    money('fixed', 'Gastos fixos do mês (aluguel, luz...)') + text('qty', 'Quantas vendas por mês', 'inputmode="numeric"') + text('fee', 'Taxa da maquininha ou site (%)', 'inputmode="decimal"') +
    text('margin', 'Lucro que quer em cada venda (%)', 'inputmode="decimal" value="20"') + save('Calcular') + '<div data-out aria-live="polite"></div>', (el, sheet, f) => {
    const n = (i) => Math.max(0, Number(String(i.value).replace(',', '.')) || 0), m = (i) => U.parseMoney(i.value) || 0;
    if (m(el.fixed) && !n(el.qty)) throw new Error('Diga quantas vendas você faz por mês.');
    const cost = m(el.mat) + n(el.hours) * m(el.rate) + (n(el.qty) ? m(el.fixed) / n(el.qty) : 0);
    const fee = n(el.fee) / 100, mg = n(el.margin) / 100;
    if (!cost) throw new Error('Preencha pelo menos um custo.');
    if (fee + mg >= 1) throw new Error('Taxa mais lucro precisa ser menor que 100%.');
    const price = Math.ceil(cost / (1 - fee - mg));
    f.querySelector('[data-out]').innerHTML = `<p>Cobre pelo menos <b>${F(price)}</b><br>Custo: ${F(Math.round(cost))} · Taxa: ${F(Math.round(price * fee))} · <b>Lucro: ${F(Math.round(price * (1 - fee) - cost))}</b></p>`;
  });

  /* ---------- 6.4.23: agenda, estoque, lucro, perguntar ---------- */
  let redraw = () => {};
  const live = (k) => (Store.get()[k] || []).filter((x) => !x.del);
  const one = (k, id) => live(k).find((x) => x.id === id);
  const add = (k, o) => Store.update((s) => { (s[k] = s[k] || []).push(Object.assign({ id: U.uid(), createdAt: Date.now(), updatedAt: Date.now() }, o)); });
  const gb = (a, id, l, cls) => `<button type="button" class="btn small ${cls || 'ghost'}" data-g="${a}" data-id="${esc(id || '')}">${l}</button>`;
  const item = (title, sub, btns) => `<div class="g-item"><b>${esc(title)}</b><small>${sub}</small><div class="g-act">${btns}</div></div>`;
  function panel(title, build, on) {
    UI.openSheet({ title, html: '<div></div>', onMount(body) {
      const d = body.firstChild; redraw = () => { d.innerHTML = build(); }; redraw();
      d.addEventListener('click', (e) => { const b = e.target.closest('[data-g]'); if (b) try { on(b.dataset.g, b.dataset.id, b); } catch (x) { UI.toast(x.message, 'error'); } });
    } });
  }
  const remove = (k, id, btn) => {
    if (!btn.dataset.sure) { btn.dataset.sure = 1; btn.textContent = 'Toque de novo'; return; }
    const x = one(k, id), b = x.billId && Store.getBill(x.billId);
    const oldBill = b && b.status === 'open' ? Store.deleteBill(b.id) : null;
    mark(x, { del: true }); redraw();
    /* 6.5.9: dá para desfazer (devolve o item e a cobrança que foi junto) */
    UI.toast({ agenda: 'Horário excluído', stock: 'Produto excluído', bdays: 'Aniversário removido' }[k] || 'Item excluído', 'info', { action: { label: 'Desfazer', run: () => {
      mark(x, { del: false }); if (oldBill) Store.restore('bill', oldBill); redraw(); C.App.render(); UI.toast('De volta', 'success');
    } } });
  };
  const done = (sheet, msg) => { UI.toast(msg, 'success'); sheet.close(); redraw(); C.App.render(); };

  C.Actions['g:agenda'] = () => panel('Agenda', () => gb('new', '', 'Marcar atendimento', 'primary') + (live('agenda').filter((a) => a.date >= U.today())
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).map((a) => {
      const b = a.billId && Store.getBill(a.billId);
      const pay = b && b.status === 'open' ? `<button type="button" class="btn small wa" data-action="bill:charge" data-id="${esc(b.id)}">Pedir sinal</button>${gb('paid', b.id, 'Recebi o sinal')}` : '';
      return item(`${U.formatDate(a.date)} às ${a.time} · ${a.name}`, `${esc(a.what)} · ${!b ? 'sem sinal' : b.status === 'done' ? 'sinal pago, confirmado' : `esperando sinal de ${F(b.amount)}`}`, pay + gb('del', a.id, 'Desmarcar'));
    }).join('') || '<p class="hint">Nenhum horário marcado.</p>'), (a, id, btn) => {
    if (a === 'paid') { Store.settleBill(id); redraw(); C.App.render(); }
    if (a === 'del') remove('agenda', id, btn);
    if (a === 'new') form('Marcar atendimento', text('name', 'Cliente', 'maxlength="40"') + text('what', 'Serviço', 'maxlength="40"') + text('date', 'Dia', `type="date" value="${U.today()}"`) + text('time', 'Hora', 'type="time"') +
      text('phone', 'WhatsApp', 'inputmode="tel"') + money('amount', 'Sinal (parte paga antes para garantir o horário)') + save('Salvar'), (el, sheet) => {
      const o = { name: el.name.value.trim(), what: el.what.value.trim() || 'Atendimento', date: el.date.value, time: el.time.value, phone: el.phone.value };
      if (!o.name || !o.date || !o.time) throw new Error('Preencha cliente, dia e hora.');
      if (live('agenda').some((x) => x.date === o.date && x.time === o.time)) throw new Error('Já tem alguém nesse horário.');
      const v = U.parseMoney(el.amount.value);
      if (v > 0) o.billId = Store.addBill({ kind: 'receive', title: `Sinal: ${o.what}`, person: o.name, phone: o.phone, amount: v, dueDate: U.today(), biz: true }).id;
      add('agenda', o); done(sheet, 'Horário marcado.');
    });
  });

  const product = (p) => form(p ? 'Editar produto' : 'Novo produto', text('name', 'Produto', `maxlength="40" value="${p ? esc(p.name) : ''}"`) + text('qty', 'Quantos você tem', `inputmode="numeric" value="${p ? p.qty : ''}"`) +
    money('cost', p ? `Custo de cada um (hoje ${F(p.cost)}; vazio mantém)` : 'Quanto você pagou em cada um') + save('Salvar'), (el, sheet) => {
    const o = { name: el.name.value.trim(), qty: Math.max(0, parseInt(el.qty.value, 10) || 0), cost: U.parseMoney(el.cost.value) || (p ? p.cost : 0) };
    if (!o.name) throw new Error('Digite o nome do produto.');
    if (p) mark(p, o); else add('stock', o);
    done(sheet, 'Produto salvo.');
  });
  C.Actions['g:stock'] = () => panel('Estoque', () => gb('new', '', 'Novo produto', 'primary') + live('stock').map((p) => item(p.name, `${p.qty} no estoque${p.qty <= 2 ? ' · está acabando' : ''}`, gb('sell', p.id, 'Vender', 'primary') + gb('edit', p.id, 'Editar') + gb('del', p.id, 'Remover'))).join(''), (a, id, btn) => {
    const p = one('stock', id);
    if (a === 'new') product();
    if (a === 'edit') product(p);
    if (a === 'del') remove('stock', id, btn);
    if (a === 'sell') form(`Vender ${esc(p.name)}`, text('qty', 'Quantos', 'inputmode="numeric" value="1"') + money('price', 'Preço de cada um') + '<p class="hint">Use quando o cliente já pagou. O dinheiro entra nas suas anotações.</p>' + save('Salvar venda'), (el, sheet) => {
      const n = parseInt(el.qty.value, 10), price = U.parseMoney(el.price.value), now = one('stock', id);
      if (!(n > 0) || n > now.qty) throw new Error(`Você tem ${now.qty} no estoque.`);
      const tx = Store.addTransaction({ type: 'in', amount: price * n, category: 'vendas', note: `Venda: ${now.name} x${n}`, date: U.today(), biz: true });
      mark(tx, { cost: now.cost * n }); mark(now, { qty: now.qty - n }); done(sheet, 'Venda anotada e estoque atualizado.');
    });
  });

  C.Actions['g:profit'] = () => {
    const block = (iso) => {
      const mk = U.monthKey(iso), r = U.monthRange(mk), l = Store.txInRange(r.from, r.to).filter((t) => t.biz && t.category !== 'meta');
      const inn = U.sum(l.filter((t) => t.type === 'in'), (t) => t.amount), out = U.sum(l.filter((t) => t.type === 'out'), (t) => t.amount), cost = U.sum(l, (t) => t.cost || 0), x = inn - cost - out;
      return `<h3>${U.monthLabelFull(mk)}</h3><p>Entrou: ${F(inn)}<br>Custo do que você vendeu: ${F(cost)}<br>Outros gastos do negócio: ${F(out)}<br><b>${!l.length ? 'Sem anotações do negócio.' : x > 0 ? `Deu lucro: ${F(x)}` : x < 0 ? `Deu prejuízo: ${F(-x)}` : 'Não deu lucro nem prejuízo.'}</b></p>`;
    };
    UI.openSheet({ title: 'O mês deu lucro?', html: block(U.today()) + block(U.addMonths(U.today(), -1)) + '<p class="hint">Só conta o que está marcado como negócio. Não anote a compra da mercadoria como gasto, senão conta duas vezes.</p>' });
  };

  const plain = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  function answer(question) {
    let q = plain(question).replace(/[?.!]/g, '').trim();
    if (/me deve|devem|a receber|devo|a pagar/.test(q)) {
      const pay = /devo|a pagar/.test(q), all = Store.openBills().filter((b) => b.kind === (pay ? 'pay' : 'receive'));
      const named = all.filter((b) => b.person && q.includes(plain(b.person)));
      return `${pay ? 'Falta você pagar' : 'Falta você receber'}: ${F(U.sum(named.length ? named : all, (b) => b.amount))}`;
    }
    const kind = /sobrou/.test(q) ? 'net' : /entrou|ganhei|recebi|vendi/.test(q) ? 'in' : /gast|paguei|saiu/.test(q) ? 'out' : '';
    if (!kind) return 'Não entendi. Tente: “quanto gastei de mercado no mês?”';
    const t = U.today(); let r = U.monthRange(U.monthKey(t)), when = 'neste mês';
    if (/mes passado/.test(q)) { r = U.monthRange(U.monthKey(U.addMonths(t, -1))); when = 'no mês passado'; }
    else if (/hoje/.test(q)) { r = { from: t, to: t }; when = 'hoje'; }
    else if (/semana/.test(q)) { r = { from: U.addDays(t, -6), to: t }; when = 'nos últimos 7 dias'; }
    q = q.replace(/(no |neste |nesse |este |esse |na |nesta )?(mes passado|mes|semana)|hoje/g, '').trim();
    const m = / (?:de|com|em|no|na) (.+)$/.exec(q), term = m ? m[1].trim() : '';
    const list = Store.txInRange(r.from, r.to).filter((x) => !term || plain(`${x.note} ${Store.categoryInfo(x.type, x.category).label}`).includes(term));
    const sum = (type) => U.sum(list.filter((x) => x.type === type && (kind === 'net' || x.category !== 'meta')), (x) => x.amount);
    // 6.4.25: no Sobrou do mês atual, tira a caixinha do imposto, como a Início faz
    const jar = kind === 'net' && !term && when === 'neste mês' ? C.Day.tax(U.monthKey(t)) : 0;
    const v = kind === 'net' ? sum('in') - sum('out') - jar : sum(kind);
    return `${{ net: 'Sobrou', in: 'Entrou', out: 'Você gastou' }[kind]}${term ? ` (${term})` : ''} ${when}: ${F(v)}${jar ? ` (já separei ${F(jar)} para o imposto)` : ''}`;
  }
  C.Actions['g:ask'] = () => form('Perguntar ao app', '<p class="hint">Pergunte sobre o mês, como “quanto gastei de mercado?” ou “quanto sobrou?”.</p>' + text('q', 'Sua pergunta', 'placeholder="quanto gastei de mercado no mês?"') + save('Perguntar') + '<p data-out aria-live="polite"></p>', (el, sheet, f) => { f.querySelector('[data-out]').textContent = answer(el.q.value); });

  const away = (v) => document.documentElement.classList.toggle('cad-away', v);
  document.addEventListener('visibilitychange', () => away(document.hidden));
  g.addEventListener('blur', () => away(true)); g.addEventListener('focus', () => away(false));
  Store.on('bill:settled', (p) => { const b = p.bill; if (b.kind === 'receive') UI.toast('Pagamento recebido.', 'success', { key: 'recibo', action: { label: 'Enviar recibo', run: () => C.Views.contas.sendReceipt(b) } }); });

  /* ---------- Resumo do dia ---------- */
  /* 6.5.0: estas chaves agora moram dentro do estado (backup + nuvem) */
  const get = (k, d) => Store.kvGet(k, null) || d;
  const set = (k, v, quiet) => { try { Store.kvSet(k, v, quiet); } catch (e) { /* ok */ } };
  C.Actions['f:day'] = () => {
    const t = U.today(), open = Store.openBills(), n = (kind, fn) => open.filter((b) => b.kind === kind && fn(U.diffDays(t, b.dueDate))).length;
    const week = (kind) => F(U.sum(open.filter((b) => b.kind === kind && U.diffDays(t, b.dueDate) >= 0 && U.diffDays(t, b.dueDate) <= 7), (b) => b.amount));
    const hour = get('cad:day-hour', '8');
    UI.openSheet({ title: 'Resumo do dia', html: `<p>Cobranças atrasadas: <b>${n('receive', (d) => d < 0)}</b><br>Cobranças para hoje: <b>${n('receive', (d) => d === 0)}</b><br>
      Contas suas atrasadas: <b>${n('pay', (d) => d < 0)}</b><br>Contas para pagar hoje: <b>${n('pay', (d) => d === 0)}</b> · amanhã: <b>${n('pay', (d) => d === 1)}</b></p>
      <p>Próximos 7 dias: vai entrar <b>${week('receive')}</b> e sair <b>${week('pay')}</b>.</p>
      ${bdayLine()}<label class="field"><span>Mostrar sozinho a partir de</span><select data-h>${['off', 6, 7, 8, 9, 10, 12, 18].map((h) => `<option value="${h}" ${String(h) === hour ? 'selected' : ''}>${h === 'off' ? 'Não mostrar' : h + 'h'}</option>`).join('')}</select></label>
      <p class="hint">Ele aparece quando o app está aberto. Com o app fechado, não chega notificação.</p>`,
      onMount(body) { body.querySelector('[data-h]').addEventListener('change', (e) => set('cad:day-hour', e.target.value)); } });
  };
  function auto() {
    const h = get('cad:day-hour', '8'), t = U.today(), s = Store.get();
    if (document.hidden || h === 'off' || new Date().getHours() < +h || get('cad:day-seen', '') === t) return;
    if (!s.profile.welcomed || (!Store.openBills().length && !bdayLine()) || document.querySelector('.overlay, .lock')) return;
    set('cad:day-seen', t); C.Actions['f:day']();
  }
  /* ---------- 6.4.24: caixinha do imposto, teto do dia, fechar o dia ---------- */
  const M = (c) => `<span class="money">${F(c)}</span>`;
  const isTax = (s) => /\b(DAS|ISS)\b/.test(s) || /imposto|carn[eê][- ]le[aã]o/i.test(s);
  const month = () => { const r = U.monthRange(U.monthKey(U.today())); return { r, tx: Store.txInRange(r.from, r.to), bills: C.Ideas.scope(Store.openBills()).filter((b) => b.kind === 'pay' && b.dueDate <= r.to) }; };
  // Quanto está guardado: calculado das anotações do mês, sem mexer em nenhuma delas.
  function tax(mk) {
    const p = Store.get().profile;
    if (!p.taxMode || mk !== U.monthKey(U.today())) return 0;
    const { tx } = month(), all = tx.filter((x) => x.type === 'in' && x.category !== 'meta' && !/^Racha:/.test(x.note || '')), biz = all.filter((x) => x.biz);
    const income = U.sum(biz.length ? biz : all, (x) => x.amount);
    const paid = U.sum(tx.filter((x) => x.type === 'out' && isTax(x.note || '')), (x) => x.amount);
    if (p.taxMode === 'mei') return paid ? 0 : Math.min(p.taxVal, income);
    return Math.max(0, Math.round(income * p.taxVal / 100) - paid);
  }
  // Parte guardada que ainda não está numa conta aberta (evita descontar o imposto duas vezes).
  const extra = (mk) => Math.max(0, tax(mk) - U.sum(month().bills.filter((b) => isTax(b.title)), (b) => b.amount));
  /* 6.5.11: as contas do "dá para gastar por dia" ficam aqui, para o cartão e o "de onde vem?" usarem exatamente os mesmos números */
  function calc(mk, t, o) {
    o = o || {};
    const today = U.today();
    if (mk !== U.monthKey(today)) return null;
    const p = Store.get().profile, v = o.personal ? 0 : tax(mk), { r, tx: txAll, bills } = month();
    const tx = C.Ideas.scope(txAll); /* 6.5.0: o teto do dia só olha o lado escolhido (pessoal ou negócio) */
    const ex = o.personal ? 0 : extra(mk);
    const days = U.diffDays(today, r.to) + 1;
    const billsSum = U.sum(bills, (b) => b.amount);
    const free = t.net - v - (billsSum - (v - ex));
    const sc = C.Ideas.scopeNow(), outP = U.sum(txAll.filter((x) => x.type === 'out' && x.category !== 'meta' && !x.biz), (x) => x.amount);
    const budgetOn = !!(p.budget && sc !== 'negocio');
    const budgetLeft = budgetOn ? p.budget - (sc === 'all' || sc === 'pessoal' ? outP : t.out) : null;
    const left = budgetOn ? Math.min(budgetLeft, free) : free;
    const spent = U.sum(tx.filter((x) => x.date === today && x.type === 'out' && x.category !== 'meta' && !x.billId), (x) => x.amount);
    const cap = Math.max(0, Math.floor((left + spent) / days)), next = Math.max(0, Math.floor(left / Math.max(1, days - 1)));
    return { today, p, v, r, tx, ex, days, billsSum, free, sc, outP, budgetOn, budgetLeft, left, spent, cap, next };
  }
  function card(mk, t, o) {
    o = o || {};
    const c = calc(mk, t, o);
    if (!c) return '';
    const { today, p, v, r, tx, ex, days, free, left, spent, cap, next } = c;
    let day = left <= 0 ? 'Hoje, melhor não gastar: não há folga até o fim do mês.' : `Dá para gastar <b>${M(cap)} por dia</b> até o dia ${Number(r.to.slice(8))}.`;
    if (spent > cap) day = `Hoje passou do teto de ${M(cap)}.${days > 1 ? ` Nos próximos dias: ${M(next)} por dia.` : ''}`;
    else if (spent && left > 0) day += ` Hoje ainda pode: ${M(cap - spent)}.`;
    const missing = p.taxVal - v, paidMei = p.taxMode === 'mei' && tx.some((x) => x.type === 'out' && isTax(x.note || ''));
    const info = p.taxMode !== 'mei' ? `${p.taxVal}% do que entrou` : paidMei ? 'Guia do MEI deste mês já paga' : missing > 0 ? `falta ${M(missing)} para a guia do MEI` : 'sua guia do MEI já está separada';
    /* 6.4.29: caixinha e fechar o dia são do negócio — no pessoal, só aparecem se a caixinha já estiver ligada. */
    const biz = sells() && !o.personal;
    return `${shortage(t.net - ex, r.to)}<p class="day-cap">${day} <button type="button" class="why-link" data-action="why:open" data-k="dia" data-mk="${mk}">Como o app calculou?</button></p>
      ${p.taxMode && !o.personal || biz ? `<button type="button" class="tax-jar" data-action="d:tax">${p.taxMode ? `<b>Caixinha do imposto: ${M(v)}</b><small>${info}</small>` : '<b>Separar dinheiro para o imposto</b>'}</button>` : ''}
      ${biz && new Date().getHours() >= 16 ? '<button type="button" class="tax-jar" data-action="d:close"><b>Fechar o dia</b></button>' : ''}`;
  }
  C.Day = { tax, extra, card, week, calc };

  C.Actions['d:tax'] = () => panel('Caixinha do imposto', () => {
    const p = Store.get().profile;
    return `<p class="hint">É um cofrinho de mentirinha: o dinheiro continua na sua conta, mas o app tira do “Sobrou” para você não gastar.</p>
      <label class="field"><span>Se você é MEI, digite o valor da guia do DAS. Se não é, digite a % de cada entrada</span><input data-v inputmode="decimal" value="${p.taxMode === 'mei' ? U.centsToInput(p.taxVal) : p.taxVal || ''}"></label>
      <p class="hint">Sugerimos R$ 88,05. Confira o valor na sua guia, porque muda conforme o tipo de trabalho.</p>
      <div class="g-act">${gb('mei', '', 'Sou MEI (valor em R$)', 'primary')}${gb('pct', '', 'Usar porcentagem')}${p.taxMode ? gb('off', '', 'Desligar') : ''}</div>`;
  }, (a, id, btn) => {
    const input = btn.closest('.sheet-body').querySelector('[data-v]');
    // 6.4.25: primeiro toque em "Sou MEI" preenche a sugestão; o segundo confirma
    if (a === 'mei' && Store.get().profile.taxMode !== 'mei' && !btn.dataset.ok) {
      if (!input.value || input.value === input.defaultValue) input.value = '88,05';
      btn.dataset.ok = '1'; btn.textContent = 'Confirmar este valor'; return;
    }
    const raw = input.value;
    const v = a === 'mei' ? U.parseMoney(raw) : a === 'pct' ? Math.round(Number(raw.replace(',', '.'))) : 0;
    if (a !== 'off' && !(v > 0 && (a === 'mei' || v <= 50))) throw new Error(a === 'mei' ? 'Digite o valor da guia.' : 'Digite de 1 a 50.');
    Store.setProfile({ taxMode: a === 'off' ? '' : a, taxVal: v });
    // 6.4.30: o diálogo não fechava — o handler do painel não recebe a folha, então só redesenhava e ficava aberto sem confirmação. Agora fecha e avisa.
    const msg = a === 'off' ? 'Caixinha desligada.' : a === 'mei' ? `Caixinha ligada: ${U.formatMoney(v)} por mês para o DAS.` : `Caixinha ligada: ${v}% de cada entrada para o imposto.`;
    UI.toast(msg, 'success'); C.UI.closeAll(); C.App.render();
  });

  const WAYS = { pix: 'Pix', din: 'Dinheiro', car: 'Cartão' };
  function closing() {
    const t = U.today(), ins = Store.txInRange(t, t).filter((x) => x.type === 'in' && x.category !== 'meta');
    const due = Store.openBills().filter((b) => b.kind === 'receive' && U.toISO(new Date(b.createdAt)) === t);
    const sum = (l) => U.sum(l, (x) => x.amount), top = ins.slice().sort((a, b) => b.amount - a.amount)[0];
    const name = (x) => x.note || Store.categoryInfo('in', x.category).label;
    const lines = [`Entrou hoje: ${F(sum(ins))}`, ...Object.keys(WAYS).map((k) => `${WAYS[k]}: ${F(sum(ins.filter((x) => x.pm === k)))}`)];
    const none = ins.filter((x) => !x.pm);
    if (none.length) lines.push(`Sem forma marcada: ${F(sum(none))}`);
    lines.push(`Ficou para receber: ${F(sum(due))}`);
    if (top) lines.push(`Maior entrada: ${name(top)} (${F(top.amount)})`);
    return { ins, name, lines, text: `Fechamento de ${U.formatDate(t)}\n${lines.join('\n')}` };
  }
  C.Actions['d:close'] = () => panel('Fechar o dia', () => {
    const c = closing();
    return `<p>${c.lines.map(esc).join('<br>')}</p>${c.ins.length ? '<p class="hint">Toque para dizer como recebeu cada entrada.</p>' : ''}`
      + c.ins.map((x) => item(c.name(x), F(x.amount), Object.keys(WAYS).map((k) => gb(k, x.id, WAYS[k], x.pm === k ? 'primary' : 'ghost')).join(''))).join('')
      + gb('send', '', 'Enviar no WhatsApp', 'wa');
  }, (a, id) => {
    if (a === 'send') return void g.open('https://wa.me/?text=' + encodeURIComponent(closing().text), '_blank');
    Store.update((s) => { const x = s.transactions.find((y) => y.id === id); if (x) { x.pm = a; x.updatedAt = Date.now(); } }); redraw();
  });
  /* ---------- 6.4.26: encomendas, nota, falta de dinheiro, limites, campeão ---------- */
  const why = (s) => `<p class="hint">${s}</p>`;
  // Percorre as contas em aberto, dia a dia, e avisa quando o dinheiro acaba.
  function shortage(bal, end) {
    const t = U.today();
    const list = C.Ideas.scope(Store.openBills()).filter((b) => b.dueDate <= end && (b.kind === 'pay' || b.dueDate >= t))
      .map((b) => ({ d: b.dueDate < t ? t : b.dueDate, v: b.kind === 'pay' ? -b.amount : b.amount }))
      .sort((a, b) => a.d.localeCompare(b.d) || a.v - b.v);
    const days = new Map(); // 6.4.27: junta tudo o que entra e sai em cada dia
    list.forEach((x) => { const d = days.get(x.d) || { v: 0, pay: false }; d.v += x.v; d.pay = d.pay || x.v < 0; days.set(x.d, d); });
    for (const [d, x] of days) {
      bal += x.v;
      if (bal < 0 && x.pay) return `<p class="day-cap short"><b>Vai faltar dinheiro no dia ${Number(d.slice(8))}.</b> Faltam ${M(-bal)} para as contas até lá.</p>`;
    }
    return '';
  }
  const when = (d) => { const n = U.diffDays(U.today(), d); const q = Math.abs(n) === 1 ? '1 dia' : `${Math.abs(n)} dias`; return n < 0 ? `Atrasada há ${q}` : n === 0 ? 'Entregar hoje' : `Entregar em ${q}`; };
  const part = (id, label) => {
    const b = id && Store.getBill(id);
    if (!b) return { text: '', btns: '' };
    if (b.status !== 'open') return { text: `<br>${label}: recebido`, btns: '' };
    return { text: `<br>${label}: falta receber ${F(b.amount)}`, btns: `<button type="button" class="btn small wa" data-action="bill:charge" data-id="${esc(b.id)}">Cobrar ${label.toLowerCase()}</button>${gb('paid', b.id, 'Recebi ' + label.toLowerCase())}` };
  };
  C.Actions['e:orders'] = () => panel('Encomendas', () => why('Para não esquecer o que entregar nem o que falta receber.') + gb('new', '', 'Nova encomenda', 'primary')
    + live('orders').filter((o) => !o.done).sort((a, b) => a.date.localeCompare(b.date)).map((o) => {
      const s = part(o.billId, 'Sinal'), r = part(o.bill2, 'Restante');
      return item(`${when(o.date)} · ${o.name}`, `<small>${U.formatDate(o.date)}</small><br>${esc(o.what)} · total ${F(o.cost)}${s.text}${r.text}`, s.btns + r.btns + gb('done', o.id, 'Entreguei') + gb('del', o.id, 'Cancelar'));
    }).join(''), (a, id, btn) => {
    if (a === 'paid') { Store.settleBill(id); redraw(); C.App.render(); }
    if (a === 'done') { mark(one('orders', id), { done: '1' }); redraw(); }
    if (a === 'del') {
      if (!btn.dataset.sure) { btn.dataset.sure = '1'; btn.textContent = 'Toque de novo'; return; }
      const o = one('orders', id);
      // só apaga cobranças ainda abertas; o que já foi recebido continua anotado
      const oldBills = [o.billId, o.bill2].map((i) => { const b = i && Store.getBill(i); return b && b.status === 'open' ? Store.deleteBill(i) : null; }).filter(Boolean);
      mark(o, { del: true }); redraw(); C.App.render();
      UI.toast('Encomenda excluída', 'info', { action: { label: 'Desfazer', run: () => { mark(o, { del: false }); oldBills.forEach((b) => Store.restore('bill', b)); redraw(); C.App.render(); UI.toast('Encomenda de volta', 'success'); } } });
    }
    if (a === 'new') form('Nova encomenda', text('name', 'Cliente', 'maxlength="40"') + text('what', 'O que foi encomendado', 'maxlength="40"') + text('date', 'Entregar no dia', `type="date" min="${U.today()}"`)
      + text('phone', 'WhatsApp', 'inputmode="tel"') + money('total', 'Valor total') + money('down', 'Sinal (parte paga antes)') + save('Salvar'), (el, sheet) => {
      const o = { name: el.name.value.trim(), what: el.what.value.trim(), date: el.date.value, phone: el.phone.value, cost: U.parseMoney(el.total.value) };
      const down = U.parseMoney(el.down.value) || 0;
      if (!o.name || !o.what || !o.date || !(o.cost > 0)) throw new Error('Preencha cliente, pedido, dia e valor total.');
      if (down > o.cost) throw new Error('O sinal não pode ser maior que o total.');
      const bill = (title, amount, dueDate) => Store.addBill({ kind: 'receive', title: `${title}: ${o.what}`, person: o.name, phone: o.phone, amount, dueDate, biz: true }).id;
      if (down > 0) o.billId = bill('Sinal', down, U.today());
      if (o.cost > down) o.bill2 = bill('Restante', o.cost - down, o.date);
      add('orders', o); done(sheet, 'Encomenda salva.');
    });
  });
  C.Actions['e:note'] = () => form('Registrar nota fiscal', why('Anote a nota que você já emitiu para cobrar no dia certo. O app não emite nota.') + text('name', 'Cliente', 'maxlength="40"') + text('num', 'Número da nota', 'maxlength="20"')
    + money('amount', 'Valor') + text('date', 'Vencimento', 'type="date"') + text('phone', 'WhatsApp', 'inputmode="tel"') + save('Salvar'), (el, sheet) => {
    const amount = U.parseMoney(el.amount.value), name = el.name.value.trim(), num = el.num.value.trim();
    if (!name || !num || !(amount > 0) || !el.date.value) throw new Error('Preencha cliente, número, valor e vencimento.');
    Store.addBill({ kind: 'receive', title: `Nota fiscal nº ${num}`, person: name, phone: el.phone.value, amount, dueDate: el.date.value, biz: true });
    done(sheet, 'Nota anotada em Contas a receber.');
  });
  const monthTx = (type) => month().tx.filter((x) => x.type === type && x.category !== 'meta' && !(type === 'in' && /^Racha:/.test(x.note || '')));
  C.Actions['e:cats'] = () => panel('Limite por categoria', () => {
    const lim = Store.get().profile.catBudget || {}, out = monthTx('out');
    return why('Escolha quanto quer gastar em cada coisa neste mês.') + Store.CATEGORY_GROUPS.out.map((c) => {
      const used = U.sum(out.filter((x) => Store.rootCat('out', x.category) === c.id), (x) => x.amount), l = lim[c.id];
      const info = !l ? `Gastou ${F(used)} · sem limite` : `Gastou ${F(used)} de ${F(l)}. ${used > l ? `Passou ${F(used - l)}` : `Ainda dá para gastar ${F(l - used)}`}`;
      return item(c.label, info, gb('set', c.id, l ? 'Mudar limite' : 'Pôr limite'));
    }).join('');
  }, (a, id) => form('Limite desta categoria', money('amount', 'Quanto no máximo? (vazio tira o limite)') + save('Salvar'), (el, sheet) => {
    Store.setProfile({ catBudget: Object.assign({}, Store.get().profile.catBudget, { [id]: U.parseMoney(el.amount.value) || 0 }) });
    done(sheet, 'Limite salvo.');
  }));
  C.Actions['e:top'] = () => panel('O que mais vendeu', () => {
    const map = new Map();
    monthTx('in').forEach((x) => {
      const name = x.note || Store.categoryInfo('in', x.category).label, k = plain(name);
      const r = map.get(k) || { name, total: 0, n: 0 };
      r.total += x.amount; r.n++; map.set(k, r);
    });
    const top = [...map.values()].sort((a, b) => b.total - a.total).slice(0, 5);
    return why('Mostra o que mais trouxe dinheiro neste mês, pelo nome das entradas.') + (top.map((r, i) => item(`${i + 1}º ${r.name}`, `${F(r.total)} em ${r.n} ${U.plural(r.n, 'entrada', 'entradas')}`, '')).join('') || why('Ainda não há entradas neste mês.'));
  }, () => {});

  /* ---------- 6.4.27: plano semanal, rachar conta, aniversários, venda rápida ---------- */
  function week(g) {
    if (!g.due) return '';
    const t = U.today(), n = U.diffDays(t, g.due);
    if (n < 0) return why('O prazo passou. Mude o prazo para refazer o plano.');
    const got = U.sum(Store.txInRange(U.addDays(t, -6), t).filter((x) => x.goalId === g.id), (x) => (x.type === 'out' ? x.amount : -x.amount));
    // 6.4.28: (valor da meta − o que já foi guardado) ÷ semanas que faltam. Não soma de volta o guardado na semana.
    const per = Math.ceil(Math.max(0, g.target - g.saved) / Math.max(1, Math.ceil(n / 7)));
    return why(`Para chegar lá, guarde <b>${M(per)} por semana</b>.<br>Nos últimos 7 dias: ${got >= per ? 'feito ✓' : `falta ${M(per - Math.max(0, got))}`}`);
  }
  C.Day.week = week;

  function daysTo(md) { const t = U.today(), y = Number(t.slice(0, 4)); return U.diffDays(t, `${y}-${md}` < t ? `${y + 1}-${md}` : `${y}-${md}`); }
  function bdayLine() {
    const names = live('bdays').filter((p) => daysTo(p.date) === 0).map((p) => esc(p.name));
    return names.length ? `<p><b>Aniversário hoje:</b> ${names.join(', ')}. Mande parabéns em Contas, “Aniversários”.</p>` : '';
  }
  C.Actions['e:bday'] = () => panel('Aniversários', () => why('Lembre do cliente e mande parabéns com uma oferta. Você pode mudar o texto no WhatsApp.') + gb('new', '', 'Novo aniversário', 'primary')
    + live('bdays').sort((a, b) => daysTo(a.date) - daysTo(b.date)).map((p) => {
      const n = daysTo(p.date), [m, d] = p.date.split('-');
      return item(p.name, `${d}/${m} · ${n === 0 ? '<b>é hoje!</b>' : n === 1 ? 'amanhã' : `em ${n} dias`}`, gb('send', p.id, 'Mandar parabéns', 'wa') + gb('del', p.id, 'Remover'));
    }).join(''), (a, id, btn) => {
    if (a === 'del') remove('bdays', id, btn);
    if (a === 'send') { const p = one('bdays', id); C.Ideas.wa(U.normalizePhoneBR(p.phone) || '', `Parabéns, ${U.firstName(p.name)}! Para comemorar, separei um mimo para você esta semana. Quer aproveitar?`); }
    if (a === 'new') form('Novo aniversário', text('name', 'Cliente', 'maxlength="40"') + text('day', 'Dia e mês', 'placeholder="25/03"') + text('phone', 'WhatsApp', 'inputmode="tel"') + save('Salvar'), (el, sheet) => {
      const m = /^(\d{1,2})\/(\d{1,2})$/.exec(el.day.value.trim()), name = el.name.value.trim();
      const md = m ? `${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
      if (!name || !U.isValidISO(`2028-${md}`)) throw new Error('Preencha o nome e o dia assim: 25/03.');
      add('bdays', { name, phone: el.phone.value, date: md }); done(sheet, 'Aniversário salvo.');
    });
  });

  C.Actions['e:quick'] = () => {
    // os 6 nomes de venda que mais se repetem, com o último valor cobrado
    const map = new Map();
    // 6.4.28: também entram as vendas recebidas por conta, pelo nome da conta (sem sinais, restantes, rachas e pagamentos de fiado)
    const skip = /^(sinal|restante|racha):|^pagamento fiado|^cr[eé]dito usado/i;
    Store.txInRange('2000-01-01', U.today()).filter((x) => x.type === 'in' && x.note && x.category !== 'meta').forEach((x) => {
      const b = x.billId && Store.getBill(x.billId), name = b ? b.title : x.note;
      if (!name || skip.test(name) || skip.test(x.note) || (b && b.kind !== 'receive')) return;
      const k = plain(name), r = map.get(k) || { name, amount: x.amount, category: x.category, n: 0 };
      r.n++; map.set(k, r);
    });
    const top = [...map.values()].sort((a, b) => b.n - a.n).slice(0, 6);
    let sel = null;
    panel('Venda rápida', () => {
      if (sel) return `<p><b>${esc(sel.name)}: ${F(sel.amount)}</b></p><div class="g-big">${gb('qr', '', 'Mostrar Pix', 'primary')}${gb('ok', 'pix', 'Recebi no Pix')}${gb('ok', 'din', 'Recebi em dinheiro')}${gb('ok', 'car', 'Recebi no cartão')}</div>${gb('back', '', 'Voltar')}`;
      return why('Toque no que vendeu para anotar sem preencher nada.') + (top.length ? `<div class="g-big">${top.map((r, i) => gb('sel', String(i), `${esc(r.name)}<br>${F(r.amount)}`, 'primary')).join('')}</div>` : why('Anote suas vendas com um nome e elas aparecem aqui.'));
    }, (a, id) => {
      if (a === 'sel') sel = top[Number(id)];
      if (a === 'back') sel = null;
      if (a === 'qr') {
        C.Actions['pix:quick']();
        const all = document.querySelectorAll('.overlay input[name="amount"]'), input = all[all.length - 1];
        if (input) { input.value = U.centsToInput(sel.amount); input.form.requestSubmit(); }
        return;
      }
      if (a === 'ok') {
        const tx = Store.addTransaction({ type: 'in', amount: sel.amount, category: sel.category, note: sel.name, date: U.today(), biz: true });
        Store.update((s) => { const x = s.transactions.find((y) => y.id === tx.id); if (x) { x.pm = id; x.updatedAt = Date.now(); } }); // 6.5.0: com updatedAt, para a nuvem não perder a forma de pagamento
        UI.toast('Venda anotada.', 'success'); sel = null; C.App.render();
      }
      redraw();
    });
  };

  /* ---------- 6.4.28: virada de ano, dica da semana, DASN anual, resumo para a IA ---------- */
  const is = (k) => get(k, '') === '1';
  const sells = () => !!Store.sellsOn();
  const ICON = (n) => C.Icons.svg(n);

  // 14. Virada de ano: aparece em dezembro e janeiro (em Contas) e some quando o usuário termina.
  const nyYear = () => { const t = U.today(), m = Number(t.slice(5, 7)); return m === 12 ? Number(t.slice(0, 4)) + 1 : m === 1 ? Number(t.slice(0, 4)) : 0; };
  const nyKey = (k) => `cad:ny:${nyYear()}:${k}`;
  const NY = [['fixed', 'Contas fixas de janeiro'], ['xmas', 'Fatura do Natal parcelada'], ['ipva', 'IPVA'], ['iptu', 'IPTU'], ['school', 'Material escolar']];
  /* 6.4.29: IPVA, IPTU e material criam uma conta — "feito" só vale se a conta ainda existir. Apagou a conta, volta a pedir para anotar. O título também vale, para as contas anotadas antes desta versão. */
  const NY_BILL = ['ipva', 'iptu', 'school'];
  const nyDone = (k) => is(nyKey(k)) && (!NY_BILL.includes(k) || Store.get().bills.some((b) => b.ny === k || (b.kind === 'pay' && b.title === NY.find((r) => r[0] === k)[1])));
  const NYSUB = {
    ipva: 'Imposto do carro ou da moto. A data muda de estado para estado.',
    iptu: 'Imposto da casa. Muitas prefeituras dão desconto para pagar tudo de uma vez no começo do ano.',
    school: 'Caderno, lápis, uniforme, mochila. Anote quanto pretende gastar.',
  };
  const sameBill = (x, b) => x.kind === b.kind && x.title === b.title && (x.person || '') === (b.person || '');
  // Contas fixas abertas com vencimento no mês anterior a janeiro e ainda sem a conta de janeiro.
  function janFixed() {
    const jan = `${nyYear()}-01`, prev = U.shiftMonth(jan, -1), open = Store.openBills();
    return open.filter((b) => b.recurring && U.monthKey(b.dueDate) === prev
      && !(b.nextId && open.some((x) => x.id === b.nextId)) && !open.some((x) => sameBill(x, b) && U.monthKey(x.dueDate) === jan));
  }
  function copyFixed() {
    let n = 0;
    janFixed().forEach((b) => {
      const c = Store.addBill({ kind: b.kind, title: b.title, person: b.person, phone: b.phone, amount: b.amount, dueDate: U.addMonths(b.dueDate, 1, b.recurDay), recurring: true, biz: b.biz, sub: b.sub });
      mark(b, { nextId: c.id }); // liga a conta de dezembro à de janeiro: pagar dezembro não cria uma segunda de janeiro
      n++;
    });
    return n;
  }
  function xmas() {
    const jan = `${nyYear()}-01`, l = Store.openBills().filter((b) => b.kind === 'pay' && b.inst && U.monthKey(b.dueDate) === jan);
    return { l, sum: U.sum(l, (b) => b.amount) };
  }
  const nyBill = (key, title) => form(`Anotar ${title}`, why('Anote o valor e a data para o app lembrar de pagar. Se for pagar em parcelas, diga quantas.') + money('amount', 'Valor total')
    + text('due', 'Primeiro vencimento', `type="date" min="${U.today()}"`) + text('n', 'Em quantas vezes? (1 = de uma vez)', 'type="number" min="1" max="12" inputmode="numeric" value="1"') + save('Salvar'), (el, sheet) => {
    const total = U.parseMoney(el.amount.value), n = U.clamp(parseInt(el.n.value, 10) || 1, 1, 12);
    if (!(total > 0)) throw new Error('Digite o valor.');
    if (!U.isValidISO(el.due.value)) throw new Error('Escolha a data do primeiro vencimento.');
    const d = { kind: 'pay', title, dueDate: el.due.value, ny: key };
    if (n > 1) Store.addInstallments(Object.assign(d, { total, count: n })); else Store.addBill(Object.assign(d, { amount: total }));
    set(nyKey(key), '1'); done(sheet, `${title} anotado em Contas.`);
  });
  function nyRows() {
    const fx = janFixed(), x = xmas();
    return NY.map(([k, t]) => {
      let sub, btns;
      if (k === 'fixed') {
        sub = fx.length ? `${fx.length} ${U.plural(fx.length, 'conta fixa', 'contas fixas')} de dezembro ainda não ${U.plural(fx.length, 'tem', 'têm')} a de janeiro.` : 'Nenhuma conta fixa de dezembro está faltando em janeiro.';
        btns = (fx.length ? gb('copy', k, 'Copiar para janeiro', 'primary') : '') + gb('ok', k, fx.length ? 'Pular' : 'Marcar como feito');
      } else if (k === 'xmas') {
        sub = x.l.length ? `Já caem em janeiro: <b>${F(x.sum)}</b> em ${x.l.length} ${U.plural(x.l.length, 'parcela', 'parcelas')}.<br>${x.l.slice(0, 5).map((b) => `${esc(b.title)} ${b.inst.n}/${b.inst.of}: ${F(b.amount)}`).join('<br>')}` : 'Nenhuma parcela anotada para janeiro. Se comprou parcelado no Natal, anote.';
        btns = gb('inst', k, 'Anotar compra parcelada', 'primary') + gb('card', k, 'Ver meu cartão') + gb('ok', k, 'Conferi');
      } else {
        sub = NYSUB[k];
        btns = gb('bill', k, 'Anotar', 'primary') + gb('ok', k, 'Não tenho');
      }
      return { k, t, sub, btns, ok: nyDone(k) };
    });
  }
  C.Actions['e:ny'] = () => panel('Preparar janeiro', () => {
    const rows = nyRows(), left = rows.filter((r) => !r.ok).length;
    return why('Em 5 minutos você deixa janeiro organizado: as contas que se repetem, as parcelas e os gastos grandes do começo do ano.')
      + `<p><b>${left ? (left === 1 ? `Falta 1 de ${rows.length}` : `Faltam ${left} de ${rows.length}`) : 'Tudo pronto!'}</b></p>`
      + rows.map((r) => item(r.t, r.ok ? 'feito ✓' : r.sub, r.ok ? gb('undo', r.k, 'Desfazer') : r.btns)).join('');
  }, (a, id) => {
    if (a === 'card') return void C.Actions['ideas:card']();
    if (a === 'inst') return void C.Actions['bill:new']({ dataset: { kind: 'pay' } });
    if (a === 'bill') return void nyBill(id, NY.find((r) => r[0] === id)[1]);
    if (a === 'copy') { const n = copyFixed(); set(nyKey('fixed'), '1'); UI.toast(`${n} ${U.plural(n, 'conta copiada', 'contas copiadas')} para janeiro.`, 'success'); }
    if (a === 'ok') set(nyKey(id), '1');
    if (a === 'undo') set(nyKey(id), '');
    if (NY.every((r) => nyDone(r[0]))) { set(nyKey('end'), '1'); UI.toast('Janeiro preparado!', 'success'); }
    redraw(); C.App.render();
  });
  C.Actions['e:ny-hide'] = () => { set(nyKey('end'), '1'); C.App.render(); };
  function nyCard() {
    if (!nyYear() || is(nyKey('end'))) return '';
    const left = NY.filter((r) => !nyDone(r[0])).length;
    return `<section class="card ny-card" aria-label="Preparar janeiro"><div class="sh"><h2><span class="sh-ic">${ICON('calendar')}</span>Preparar janeiro</h2></div>
      <p class="hint exp-t">Deixe janeiro organizado em 5 minutos: contas fixas, parcelas do Natal, IPVA, IPTU e material escolar. ${left === 1 ? `Falta 1 de ${NY.length}.` : `Faltam ${left} de ${NY.length}.`}</p>
      <div class="actions"><button type="button" class="btn ghost small" data-action="e:ny-hide">Agora não</button><button type="button" class="btn primary small grow" data-action="e:ny">Abrir a lista</button></div></section>`;
  }

  // 15. Caderninho Ensina: 1 dica por semana, na Início, some quando o usuário dispensa.
  const TIPS = [
    ['Anote na hora', 'Anotar logo depois de gastar leva 5 segundos. Deixar para depois faz você esquecer metade das coisas.'],
    ['Dinheiro de casa não se mistura com o do negócio', 'Marque o que é do negócio. Assim você descobre quanto sobrou de verdade.'],
    ['Guarde antes de gastar', 'Quando o dinheiro entrar, separe um pouquinho para uma meta. O que sobra você gasta; o que já foi guardado fica.'],
    ['Preço não é lucro', 'Lucro é o que você cobra menos o que gastou para fazer ou comprar. Use o “Quanto cobrar?” antes de fechar um preço.'],
    ['Comece a reserva pequena', 'Um bom primeiro passo é guardar o valor de um mês de gastos. Depois, tente chegar a três meses.'],
    ['Conta cadastrada não atrasa', 'Cadastre suas contas em Contas. O app lembra antes de vencer e você evita juros e multa.'],
    ['Fiado com data combinada', 'Antes de vender fiado, combine o dia do pagamento e anote. Quem tem data combinada costuma pagar em dia.'],
    ['Lembrar o cliente é normal', 'Quase sempre o cliente esqueceu, não fugiu. Um lembrete simples, antes do vencimento, resolve a maioria.'],
    ['Cartão é dinheiro do mês que vem', 'Anote a compra no cartão no mesmo dia. Quando a fatura chegar, não vai ter susto.'],
    ['Antes de parcelar, some as parcelas', 'Veja quanto você já paga de parcelas por mês. Uma parcela nova só cabe se sobrar espaço.'],
    ['Separe o imposto na hora', 'Quem paga imposto todo mês, como o MEI com o DAS, pode usar a Caixinha do imposto: ela guarda um pouco a cada venda.'],
    ['Olhe o que pesa mais', 'No Resumo, veja em que categoria você mais gasta. Cortar um pouco da maior ajuda mais que cortar tudo da menor.'],
    ['Meta com prazo vira plano', 'Com uma data, a meta mostra quanto guardar por semana. Sem data, ela vira só vontade.'],
    ['Espere 24 horas', 'Quer comprar algo caro sem ter planejado? Espere um dia. Muitas vezes a vontade passa.'],
    ['Dez minutos por semana', 'Reserve um momento por semana para olhar o Resumo. Um hábito pequeno vale mais que uma planilha enorme.'],
  ];
  const weekId = () => Math.floor(U.diffDays('1970-01-05', U.today()) / 7); // 05/01/1970 foi uma segunda-feira
  function tipCard() {
    if (!Store.get().profile.welcomed) return '';
    const w = String(weekId());
    if (get('cad:tip-off', '') === w) return '';
    let start = Number(get('cad:tip-start', ''));
    if (!start) { start = Number(w); set('cad:tip-start', w, true); }
    const [t, body] = TIPS[(((Number(w) - start) % TIPS.length) + TIPS.length) % TIPS.length];
    return `<section class="card tip-card" aria-label="Caderninho Ensina"><div class="sh"><h2><span class="sh-ic">${ICON('bulb')}</span>Caderninho Ensina</h2></div>
      <p><b>${t}</b><br>${body}</p>
      <p class="hint exp-t">Uma dica curta por semana, para você entender melhor o seu dinheiro.</p>
      <div class="actions"><button type="button" class="btn ghost small grow" data-action="e:tip-ok">Entendi</button></div></section>`;
  }
  C.Actions['e:tip-ok'] = () => { set('cad:tip-off', String(weekId())); C.App.render(); };

  // 16. DASN anual: checklist (em Contas, perto do DAS), com o faturamento do ano e o aviso do prazo.
  function dasnInfo() {
    const t = U.today(), y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7)), ref = m <= 5 ? y - 1 : y, due = `${ref + 1}-05-31`;
    return { ref, due, left: U.diffDays(t, due), open: m <= 5, sent: is(`cad:dasn:${ref}:sent`) };
  }
  function dasnMoney(ref) {
    const l = Store.txInRange(`${ref}-01-01`, `${ref}-12-31`).filter((x) => x.type === 'in' && x.category !== 'meta' && !/^Racha:/.test(x.note || '')), biz = l.filter((x) => x.biz);
    const das = Store.txInRange(`${ref}-01-01`, `${ref}-12-31`).filter((x) => x.type === 'out' && /\bDAS\b/i.test(x.note || ''));
    return { sum: U.sum(biz.length ? biz : l, (x) => x.amount), onlyBiz: biz.length > 0, das: new Set(das.map((x) => x.date.slice(0, 7))).size };
  }
  function dasnLabel() {
    const i = dasnInfo();
    return i.open && !i.sent ? (i.left === 1 ? 'Declaração anual do MEI (DASN): falta 1 dia' : `Declaração anual do MEI (DASN): faltam ${i.left} dias`) : 'Declaração anual do MEI (DASN)';
  }
  function dasnWarn() {
    const i = dasnInfo();
    if (!sells() || !i.open || i.sent || i.left > 45) return '';
    return `<p class="day-cap short"><b>DASN de ${i.ref}: ${i.left > 0 ? (i.left === 1 ? 'falta 1 dia' : `faltam ${i.left} dias`) : 'o prazo é hoje'}.</b> Entregue até 31/05. Abra Contas, depois Ferramentas do negócio, MEI e impostos, e toque em “DASN” para ver o passo a passo.</p>`;
  }
  const DASN = [
    ['split', 'Separar comércio e serviços', 'A declaração pede quanto veio de comércio ou indústria e quanto veio de serviços. O app soma tudo junto: separe pelas suas anotações.', 'Já separei'],
    ['staff', 'Funcionário', 'Diga se teve um funcionário contratado em algum momento do ano. O app não guarda isso: confira no seu registro.', 'Conferi'],
    ['das', 'DAS do ano', '', 'Conferi'],
    ['sent', 'Entregar a declaração', 'Entregue no aplicativo do MEI. O Caderninho não envia a declaração por você.', 'Já entreguei'],
  ];
  C.Actions['e:dasn'] = () => panel('Declaração anual do MEI (DASN)', () => {
    const i = dasnInfo(), m = dasnMoney(i.ref), k = (x) => `cad:dasn:${i.ref}:${x}`;
    const note = i.sent ? `<p><b>Declaração de ${i.ref} entregue ✓</b></p>`
      : !i.open ? `<p class="day-cap">A declaração de ${i.ref} só abre em janeiro. O prazo vai até 31/05/${i.ref + 1}. Até lá, o app vai juntando quanto você ganhou no ano.</p>`
      : `<p class="day-cap${i.left <= 30 ? ' short' : ''}">${i.left > 60 ? `Faltam ${i.left} dias para o prazo (31/05). Não deixe para maio: entregue assim que puder.` : i.left > 0 ? `<b>${i.left === 1 ? 'Falta 1 dia' : `Faltam ${i.left} dias`}</b> para o prazo (31/05).` : '<b>O prazo é hoje (31/05).</b>'}</p>`;
    const rev = item(`Quanto você ganhou em ${i.ref}`, `<b>${F(m.sum)}</b><br>${m.onlyBiz ? 'Soma das entradas que você marcou como negócio.' : 'Soma de todas as entradas anotadas.'} Confira com as suas vendas e notas antes de declarar.`, gb('copy', '', 'Copiar valor', 'primary'));
    return why('A DASN é a declaração que todo MEI entrega uma vez por ano, até 31 de maio. Aqui você junta o que precisa.') + note + rev
      + DASN.map(([id, t, sub, label]) => item(t, is(k(id)) ? 'feito ✓' : (id === 'das' ? `DAS anotado como pago em <b>${m.das}</b> de 12 meses. Veja se algum mês ficou sem pagar no App MEI.` : sub),
        is(k(id)) ? gb('undo', id, 'Desfazer') : gb('ok', id, label, id === 'sent' ? 'primary' : 'ghost'))).join('');
  }, async (a, id) => {
    const i = dasnInfo(), k = (x) => `cad:dasn:${i.ref}:${x}`;
    if (a === 'copy') { const ok = await C.Pix.copyText(U.centsToInput(dasnMoney(i.ref).sum)); return void UI.toast(ok ? 'Valor copiado.' : 'Não consegui copiar.', ok ? 'success' : 'error'); }
    if (a === 'ok') set(k(id), '1');
    if (a === 'undo') set(k(id), '');
    redraw(); C.App.render();
  });

  /* ======================================================================
     6.5.11 — CLAREZA: dicionário ("o que é MEI?") e "de onde vem esse número?"
     ====================================================================== */
  const GLOSS = [
    { id: 'mei', re: 'MEI', cs: true, title: 'O que é MEI?', text: 'MEI quer dizer <b>Microempreendedor Individual</b>. É um jeito de trabalhar por conta própria com CNPJ, pagando uma guia pequena e fixa por mês (o DAS) em vez de vários impostos. Existe um limite de faturamento por ano, definido em lei.', more: 'Regras e valores: Portal do Empreendedor, no site gov.br.' },
    { id: 'das', re: 'DAS', cs: true, title: 'O que é DAS?', text: 'É a <b>guia mensal do MEI</b>: o imposto fixo que o MEI paga todo mês, com vencimento no dia 20. O valor está na sua guia e muda quando o salário mínimo muda.', more: 'O Caderninho só lembra você. Ele não paga nada por você.' },
    { id: 'dasn', re: 'DASN', cs: true, title: 'O que é DASN?', text: 'É a <b>declaração anual do MEI</b>. Uma vez por ano (até 31 de maio) você informa quanto faturou no ano anterior. É de graça e se faz pelo site do governo.', more: 'Atrasar pode gerar multa.' },
    { id: 'cnpj', re: 'CNPJ', cs: true, title: 'O que é CNPJ?', text: 'É o número que identifica o seu negócio, como o CPF identifica você. O MEI tem um CNPJ.' },
    { id: 'boleto', re: 'boleto', title: 'O que é boleto?', text: 'É um documento de cobrança com código de barras. Dá para pagar pelo app do banco, na lotérica ou no caixa eletrônico.' },
    { id: 'notafiscal', re: 'nota fiscal', title: 'O que é nota fiscal?', text: 'É o documento que comprova uma venda. O MEI precisa emitir quando vende para outra empresa (que tem CNPJ).' },
    { id: 'faturamento', re: 'faturamento', title: 'O que é faturamento?', text: 'É todo o dinheiro que o negócio recebeu vendendo, <b>antes</b> de tirar os gastos.' },
    { id: 'lucro', re: 'lucro', title: 'O que é lucro?', text: 'É o que sobra depois de pagar os gastos do negócio: o que entrou <b>menos</b> o que saiu.' },
    { id: 'fatura', re: 'fatura', title: 'O que é fatura?', text: 'É a conta do cartão de crédito: soma tudo o que você comprou no período e vence uma vez por mês.' },
    { id: 'juros', re: 'juros', title: 'O que são juros?', text: 'É o preço de pagar depois ou de atrasar: um valor extra que cresce sobre a dívida.' },
    { id: 'reserva', re: 'reserva de emergência', title: 'O que é reserva de emergência?', text: 'É um dinheiro guardado para imprevistos, como doença, conserto ou ficar sem trabalho. O comum é juntar de 3 a 6 meses de gastos.' },
    { id: 'teto', re: 'teto', title: 'O que é o teto do dia?', text: 'É o máximo que dá para gastar por dia sem faltar dinheiro até o fim do mês. É uma conta que o app faz sozinho.', more: 'Toque em “Como o app calculou?” para ver a conta.' },
    { id: 'xp', re: 'XP', cs: true, title: 'O que é XP?', text: 'São <b>pontos de experiência</b>. Você ganha usando o app e eles servem para subir de nível e ganhar medalhas. Não valem dinheiro.' },
    { id: 'sequencia', re: 'sequência', title: 'O que é sequência?', text: 'É quantos dias seguidos você usou o app para anotar. Se pular um dia, ela recomeça.' },
  ];
  const glById = (id) => GLOSS.find((g) => g.id === id);
  const GL_SKIP = 'button,a,summary,label,input,textarea,select,option,script,style,svg,h1,h2,h3,h4,.gl,[data-nogl],[contenteditable]';
  const isLetter = (ch) => !!ch && /[\p{L}\d]/u.test(ch);
  function glFind(text, g) {
    const src = g.re, hay = g.cs ? text : text.toLowerCase(), needle = g.cs ? src : src.toLowerCase();
    let i = hay.indexOf(needle);
    while (i >= 0) {
      if (!isLetter(text[i - 1]) && !isLetter(text[i + needle.length])) return i;
      i = hay.indexOf(needle, i + 1);
    }
    return -1;
  }
  /** Sublinha a 1ª vez que cada palavra difícil aparece numa tela. Não mexe em botões, links, títulos de caixas nem campos. */
  function glWrap(root) {
    if (!root || !root.isConnected || (root.closest && root.closest('[data-nogl]'))) return;
    const seen = new Set(Array.from(root.querySelectorAll('.gl')).map((e) => e.dataset.term));
    let todo = GLOSS.filter((g) => !seen.has(g.id)); if (!todo.length) return;
    const flexOk = new Map(); /* em caixas flex/grid cada pedaço de texto vira um bloco solto: não mexemos nelas */
    const plain = (el) => { if (!flexOk.has(el)) flexOk.set(el, !/flex|grid/.test(window.getComputedStyle(el).display)); return flexOk.get(el); };
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeValue.length >= 3 && n.parentElement && !n.parentElement.closest(GL_SKIP) && plain(n.parentElement) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
    const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
    for (let k = 0; k < nodes.length && todo.length; k++) {
      const n = nodes[k]; if (!n.parentNode) continue;
      const text = n.nodeValue; let best = null;
      for (const g of todo) { const i = glFind(text, g); if (i >= 0 && (!best || i < best.i)) best = { g, i }; }
      if (!best) continue;
      const { g, i } = best, len = g.re.length;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'gl'; b.dataset.action = 'gl:open'; b.dataset.term = g.id;
      b.setAttribute('aria-label', g.title); b.textContent = text.slice(i, i + len);
      const after = document.createTextNode(text.slice(i + len));
      n.nodeValue = text.slice(0, i); n.parentNode.insertBefore(b, n.nextSibling); n.parentNode.insertBefore(after, b.nextSibling);
      todo = todo.filter((x) => x.id !== g.id);
      nodes.splice(k + 1, 0, after); // o resto do texto ainda pode ter outras palavras
    }
  }
  function glOpen(id) {
    const g = glById(id); if (!g) return;
    UI.openSheet({ title: g.title, html: `<div class="gl-sheet" data-nogl><p>${g.text}</p>${g.more ? `<p class="hint">${g.more}</p>` : ''}<button type="button" class="btn ghost small" data-action="gl:all">Ver todas as palavras</button></div>` });
  }
  C.Actions['gl:open'] = (el) => glOpen(el.dataset.term);
  C.Actions['gl:all'] = () => UI.openSheet({ title: 'Dicionário do app', html: `<div class="gl-sheet" data-nogl><p class="hint">Toque numa palavra para ver o que ela quer dizer.</p>${GLOSS.map((g) => `<details class="gl-item"><summary>${esc(g.title.replace(/^O que (é|são) (o |a )?/, '').replace('?', ''))}</summary><p>${g.text}</p>${g.more ? `<p class="hint">${g.more}</p>` : ''}</details>`).join('')}</div>` });
  (function glWatch() {
    if (typeof MutationObserver === 'undefined' || !document.body) return;
    let timer = 0;
    const run = () => { timer = 0; glWrap(document.getElementById('view')); document.querySelectorAll('.overlay .sheet-body').forEach(glWrap); };
    new MutationObserver((recs) => {
      if (timer) return;
      const fresh = recs.some((r) => Array.prototype.some.call(r.addedNodes, (n) => n.nodeType === 1 && !(n.closest && n.closest('svg')) && !n.classList.contains('gl')));
      if (fresh) timer = setTimeout(run, 60);
    }).observe(document.body, { childList: true, subtree: true });
    setTimeout(run, 100);
  })();

  /* ---------- "De onde vem esse número?" ---------- */
  const scLabel = () => ({ pessoal: 'só o que é pessoal', negocio: 'só o que é do negócio', all: 'pessoal + negócio' }[C.Ideas.scopeNow()] || '');
  const wrow = (sign, label, val, sub, cls) => `<div class="why-row ${cls || ''}"><span class="why-s" aria-hidden="true">${sign}</span><span class="why-l">${label}${sub ? `<small>${sub}</small>` : ''}</span><b class="why-v">${val}</b></div>`;
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const topCats = (list, type, n) => {
    const m = new Map(); list.filter((x) => x.type === type && x.category !== 'meta').forEach((x) => { const g = Store.rootCat(type, x.category); m.set(g, (m.get(g) || 0) + x.amount); });
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([c, v]) => `${esc(Store.categoryInfo(type, c).label)} ${F(v)}`);
  };
  function whySobrou(mk) {
    const r = U.monthRange(mk), list = C.Ideas.scope(Store.txInRange(r.from, r.to)), t = Store.totals(list);
    const jar = C.Ideas.scopeNow() === 'pessoal' ? 0 : C.Day.tax(mk);
    const nIn = list.filter((x) => x.type === 'in' && x.category !== 'meta').length, nOut = list.filter((x) => x.type === 'out' && x.category !== 'meta').length;
    const outs = topCats(list, 'out', 3), ins = topCats(list, 'in', 2);
    return `<p class="hint">Conta de ${esc(U.monthName(mk))}, ${scLabel()}. Só entram as anotações deste mês.</p>
      <div class="why-box">
        ${wrow('', 'Entrou', F(t.in), plural(nIn, 'anotação', 'anotações') + (ins.length ? ' · ' + ins.join(' · ') : ''), 'pos')}
        ${wrow('−', 'Saiu', F(t.out), plural(nOut, 'anotação', 'anotações') + (outs.length ? ' · mais: ' + outs.join(' · ') : ''), 'neg')}
        ${t.saved ? wrow(t.saved > 0 ? '−' : '+', t.saved > 0 ? 'Guardado nas metas' : 'Tirado das metas', F(Math.abs(t.saved)), 'É dinheiro seu, só separado para um sonho. Não é gasto.') : ''}
        ${jar ? wrow('−', 'Caixinha do imposto', F(jar), 'Dinheiro separado para o imposto. Continua na sua conta, mas sai do “Sobrou”.') : ''}
        ${wrow('=', 'Sobrou', F(t.net - jar), '', 'total ' + (t.net - jar < 0 ? 'neg' : 'pos'))}
      </div>
      <button type="button" class="btn ghost small" data-why-go="#/lancamentos">Ver as anotações</button>`;
  }
  function whyDia(mk) {
    const r = U.monthRange(mk), t = Store.totals(C.Ideas.scope(Store.txInRange(r.from, r.to)));
    const c = C.Day.calc(mk, t, { personal: C.Ideas.scopeNow() === 'pessoal' });
    if (!c) return '<p class="hint">Essa conta só existe para o mês que está acontecendo agora.</p>';
    const last = Number(c.r.to.slice(8));
    const nB = Store.openBills().filter((b) => b.kind === 'pay' && b.dueDate <= c.r.to && C.Ideas.scope([b]).length).length;
    const rows = [wrow('', 'Sobrou até agora', F(t.net), 'Entrou − Saiu − Guardado nas metas')];
    rows.push(wrow('−', 'Contas ainda por pagar', F(c.billsSum), plural(nB, 'conta', 'contas') + ' que vencem até o dia ' + last));
    if (c.ex > 0) rows.push(wrow('−', 'Caixinha do imposto', F(c.ex), 'Ainda não virou conta'));
    rows.push(wrow('=', 'Folga do mês', F(c.free), c.free <= 0 ? 'Não sobra nada depois das contas' : '', 'total'));
    if (c.budgetOn) rows.push(wrow('', 'Seu limite do mês', F(c.p.budget), 'Já saiu ' + F(c.p.budget - c.budgetLeft) + ' · resta ' + F(c.budgetLeft) + '. Vale o menor valor entre a folga e o que resta do limite.'));
    if (c.left <= 0) return `<p class="hint">Conta de hoje, ${scLabel()}.</p><div class="why-box">${rows.join('')}${wrow('=', 'Pode gastar', F(0), 'Por isso o app diz para não gastar hoje.', 'total neg')}</div>`;
    rows.push(wrow('+', 'Já gasto hoje', F(c.spent), 'Soma de volta para o teto valer o dia inteiro'));
    rows.push(wrow('÷', 'Dias até o fim do mês', String(c.days), 'Hoje conta, até o dia ' + last));
    rows.push(wrow('=', 'Pode gastar por dia', F(c.cap), '', 'total pos'));
    return `<p class="hint">Conta de hoje, ${scLabel()}. A conta muda a cada anotação que você faz.</p><div class="why-box">${rows.join('')}</div>`;
  }
  function whyPrev(mk) {
    const r = U.monthRange(mk), t = Store.totals(C.Ideas.scope(Store.txInRange(r.from, r.to)));
    const personal = C.Ideas.scopeNow() === 'pessoal';
    const fc = C.Ideas.forecastCalc(mk, U.today(), t.net - (personal ? 0 : C.Day.extra(mk)));
    if (!fc) return '<p class="hint">Ainda não tenho dados para prever. Anote por alguns dias e eu faço a conta.</p>';
    const last = Number(fc.end.slice(8));
    const rows = [wrow('', 'Sobrou até agora', F(fc.net), 'Entrou − Saiu − Guardado' + (personal ? '' : ' − caixinha ainda sem conta'))];
    if (fc.recv) rows.push(wrow('+', 'Contas a receber', F(fc.recv), plural(fc.nRecv, 'conta', 'contas') + ' que vencem até o dia ' + last + '. Conto como se fossem pagar em dia.'));
    if (fc.pay) rows.push(wrow('−', 'Contas a pagar', F(fc.pay), plural(fc.nPay, 'conta', 'contas') + ' que vencem até o dia ' + last));
    rows.push(wrow(fc.proj < 0 ? '−' : '+', 'Seu ritmo até o fim do mês', F(Math.abs(fc.proj)), 'Nos últimos 15 dias, ' + (fc.pace < 0 ? 'saiu' : 'entrou') + ' em média ' + F(Math.abs(Math.round(fc.pace))) + ' por dia (sem as contas já lançadas e sem as metas) × ' + fc.days + ' ' + (fc.days === 1 ? 'dia' : 'dias') + ' que faltam'));
    rows.push(wrow('=', fc.total < 0 ? 'Faltaria no fim do mês' : 'Você termina com', F(Math.abs(fc.total)), '', 'total ' + (fc.total < 0 ? 'neg' : 'pos')));
    return `<p class="hint">Conta de hoje, ${scLabel()}. É uma estimativa: se o seu ritmo mudar, o número muda.</p><div class="why-box">${rows.join('')}</div>`;
  }
  function whyContas() {
    const today = U.today(), open = C.Ideas.scope(Store.openBills()).filter((b) => U.diffDays(today, b.dueDate) <= 30);
    const part = (kind, title, sign) => {
      const list = open.filter((b) => b.kind === kind).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
      if (!list.length) return '';
      const lines = list.slice(0, 10).map((b) => wrow(sign, esc(b.title), F(b.amount), (U.diffDays(today, b.dueDate) < 0 ? 'atrasada · ' : '') + U.formatDate(b.dueDate))).join('');
      return `<h3 class="why-h">${title}</h3><div class="why-box">${lines}${list.length > 10 ? `<p class="hint">e mais ${list.length - 10}</p>` : ''}${wrow('=', 'Total', F(U.sum(list, (b) => b.amount)), plural(list.length, 'conta', 'contas'), 'total ' + (kind === 'pay' ? 'neg' : 'pos'))}</div>`;
    };
    const body = part('pay', 'A pagar · 30 dias', '+') + part('receive', 'A receber · 30 dias', '+');
    return `<p class="hint">Soma das contas abertas que vencem em até 30 dias, mais as que já estão atrasadas, ${scLabel()}.</p>${body || '<p class="hint">Nenhuma conta aberta.</p>'}`;
  }
  C.Actions['why:open'] = (el) => {
    const k = el.dataset.k, mk = el.dataset.mk || U.monthKey(U.today());
    const [title, html] = k === 'prev' ? ['Como calculei a previsão?', whyPrev(mk)] : k === 'dia' ? ['Como o app calculou?', whyDia(mk)] : k === 'contas' ? ['De onde vem esse número?', whyContas()] : ['De onde vem o “Sobrou”?', whySobrou(mk)];
    UI.openSheet({ title, html: `<div class="why-sheet" data-nogl>${html}</div>`, onMount(body, sheet) {
      const go = body.querySelector('[data-why-go]');
      if (go) go.addEventListener('click', () => { sheet.close(); setTimeout(() => { window.location.hash = go.dataset.whyGo; }, 200); });
    } });
  };
  C.Gloss = { open: glOpen, wrap: glWrap, terms: GLOSS };

  C.Year = { card: nyCard, dasnLabel, dasnWarn };
  C.Learn = { card: tipCard };

  C.App.render(); // redesenha já com as funções novas

  setTimeout(auto, 4000); setInterval(auto, 60000);
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 6.5.14: Caixinha de categorias (Todas as categorias, busca, criar a minha) ===== */
(function (global) {
  'use strict';
  const C = (global.Caderninho = global.Caderninho || {});
  const U = C.Utils, UI = C.UI, Store = C.Store, I = (n) => C.Icons.svg(n), esc = U.escapeHTML;
  const plain = (s) => U.stripAccents(String(s || '')).toLowerCase().trim();
  const TYPE_TXT = { out: 'Saiu', in: 'Entrou' };

  /** As categorias que mais aparecem nas suas anotações dos últimos 6 meses. */
  function mostUsed(type, n) {
    const from = U.addDays(U.today(), -180), m = new Map();
    Store.get().transactions.forEach((t) => { if (t.type === type && t.category !== 'meta' && t.date >= from) m.set(t.category, (m.get(t.category) || 0) + 1); });
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map((e) => Store.categoryInfo(type, e[0])).filter((i) => i && Store.isCategory(type, i.id));
  }
  const chip = (it, cur, extra) => `<button type="button" class="chip-b cat-opt${it.id === cur ? ' active' : ''}" data-pick="${esc(it.id)}" aria-pressed="${it.id === cur}" style="--cat:${it.color || '#8a98a8'}"><span class="cat-dot" aria-hidden="true"></span>${esc(it.label)}${extra || ''}</button>`;
  const groupName = (type, it) => (Store.CATEGORY_GROUPS[type].find((g) => g.id === it.group) || {}).label || '';

  /** Abre a caixinha. opts: { type: 'in'|'out', current, onPick(id) } */
  function pick(opts) {
    const type = opts.type === 'in' ? 'in' : 'out';
    let cur = opts.current, term = '', mode = opts.createOnly ? 'new' : 'list', draft = '';
    const total = () => Store.CATEGORY_GROUPS[type].reduce((a, g) => a + g.items.length, 0) + Store.customCats(type).length;
    UI.openSheet({ title: `Categoria · ${TYPE_TXT[type]}`, html: '<div class="cat-sheet" data-nogl></div>',
      onMount(body, sheet) {
        const root = body.querySelector('.cat-sheet');
        const choose = (id) => { sheet.close(); try { opts.onPick(id); } catch (e) { UI.toast(e.message, 'error'); } };
        const groupHtml = (g, open) => {
          const items = g.items.concat(Store.customCats(type).filter((c) => c.g === g.id).map((c) => Store.categoryInfo(type, c.id)));
          return `<details class="cat-g"${open ? ' open' : ''} data-g="${g.id}"><summary><span class="cat-gi" style="--cat:${g.color}">${I(g.icon)}</span><b>${esc(g.label)}</b><small>${items.length}</small></summary><div class="chips">${items.map((i) => chip(i, cur, i.self && g.items.length > 1 ? '<small> (geral)</small>' : '')).join('')}</div></details>`;
        };
        const listView = () => {
          const mine = Store.customCats(type).map((c) => Store.categoryInfo(type, c.id));
          if (term) {
            const q = plain(term), words = q.split(/\s+/).filter(Boolean);
            const hits = [];
            Store.CATEGORY_GROUPS[type].forEach((g) => g.items.forEach((it) => { const hay = plain(it.label + ' ' + it.kw + ' ' + g.label); if (words.every((w) => hay.includes(w))) hits.push(it); }));
            mine.forEach((it) => { if (words.every((w) => plain(it.label).includes(w))) hits.push(it); });
            return `<p class="hint" role="status">${hits.length ? `${hits.length} ${hits.length === 1 ? 'categoria' : 'categorias'}` : 'Nenhuma categoria com esse nome.'}</p>
              <div class="chips">${hits.slice(0, 60).map((i) => chip(i, cur, `<small> · ${esc(groupName(type, i))}</small>`)).join('')}</div>
              <button type="button" class="btn ghost small cat-new-btn" data-new="${esc(term)}">${I('plus')} Criar “${esc(term.slice(0, 30))}”</button>`;
          }
          const top = mostUsed(type, 6);
          return `${top.length ? `<div class="cat-top"><span class="cat-h">Mais usadas por você</span><div class="chips">${top.map((i) => chip(i, cur)).join('')}</div></div>` : ''}
            ${mine.length ? `<div class="cat-top"><span class="cat-h">Minhas categorias</span><div class="chips">${mine.map((i) => chip(i, cur)).join('')}</div></div>` : ''}
            <span class="cat-h">Todas, por assunto</span>
            ${Store.CATEGORY_GROUPS[type].map((g) => groupHtml(g, g.id === Store.rootCat(type, cur))).join('')}
            <button type="button" class="btn ghost small cat-new-btn" data-new="">${I('plus')} Criar a minha categoria</button>`;
        };
        const newView = () => `<form class="cat-new" novalidate>
            <p class="hint">Crie uma categoria só sua. Ela soma junto com o assunto que você escolher, nos totais e nos limites.</p>
            <label class="field"><span>Nome</span><input name="nm" maxlength="30" autocomplete="off" value="${esc(draft)}" placeholder="Ex.: Marmita da firma"></label>
            <label class="field"><span>É um tipo de…</span><select name="gr">${Store.CATEGORY_GROUPS[type].map((g) => `<option value="${g.id}">${esc(g.label)}</option>`).join('')}</select></label>
            <p class="hint err" data-err role="alert" hidden></p>
            <div class="btn-row"><button type="button" class="btn ghost" data-back>Voltar</button><button type="submit" class="btn primary">Criar e usar</button></div></form>`;
        function draw(keep) {
          if (mode === 'new') { root.innerHTML = newView(); const f = root.querySelector('form'); setTimeout(() => { try { f.nm.focus(); } catch (e) { /* ignore */ } }, 60); bindNew(f); return; }
          root.innerHTML = `<label class="cat-search">${I('search')}<input type="search" placeholder="Buscar: gasolina, ração, dízimo…" aria-label="Buscar categoria" autocomplete="off" value="${esc(term)}"></label>
            <p class="hint cat-count">${total()} opções. Toque numa para usar.</p><div data-list>${listView()}</div>`;
          const inp = root.querySelector('input[type=search]'), list = root.querySelector('[data-list]');
          inp.addEventListener('input', () => { term = inp.value; list.innerHTML = listView(); });
          if (keep) { inp.focus(); }
        }
        function bindNew(f) {
          root.querySelector('[data-back]').addEventListener('click', () => { if (opts.createOnly) { sheet.close(); return; } mode = 'list'; draw(); });
          f.addEventListener('submit', (e) => {
            e.preventDefault(); draft = f.nm.value;
            try { choose(Store.addCustomCategory(type, f.nm.value, f.gr.value)); }
            catch (err) { const m = root.querySelector('[data-err]'); m.textContent = err.message; m.hidden = false; }
          });
        }
        root.addEventListener('click', (e) => {
          const b = e.target.closest('[data-pick]'); if (b) { choose(b.dataset.pick); return; }
          const n = e.target.closest('[data-new]'); if (n) { draft = n.dataset.new || ''; mode = 'new'; draw(); }
        });
        draw();
      } });
  }

  /** Perfil › "Minhas categorias": ver as que você criou, criar mais e apagar as que não usa. */
  C.Actions['cats:mine'] = () => {
    const render = (body) => {
      const sections = ['out', 'in'].map((type) => {
        const mine = Store.customCats(type);
        return `<h3 class="cat-h">${TYPE_TXT[type]}</h3>${mine.length ? mine.map((c) => { const i = Store.categoryInfo(type, c.id); return `<div class="row"><span class="row-ico cat" style="--cat:${i.color}" aria-hidden="true">${I(i.icon)}</span><span class="row-main"><b>${esc(c.label)}</b><small>${esc(groupName(type, i))}</small></span><button type="button" class="btn ghost small" data-del="${type}:${c.id}">Apagar</button></div>`; }).join('') : '<p class="hint">Você ainda não criou nenhuma.</p>'}<button type="button" class="btn ghost small cat-new-btn" data-mk="${type}">${I('plus')} Criar categoria de ${TYPE_TXT[type].toLowerCase()}</button>`;
      }).join('');
      body.innerHTML = `<div class="cat-sheet" data-nogl><p class="hint">Além das ${Store.CATEGORY_GROUPS.out.reduce((a, g) => a + g.items.length, 0) + Store.CATEGORY_GROUPS.in.reduce((a, g) => a + g.items.length, 0)} categorias prontas, você pode criar as suas. Para usar, escolha na hora de anotar (botão “Ver todas”).</p>${sections}</div>`;
    };
    UI.openSheet({ title: 'Minhas categorias', html: '<div></div>', onMount(body) {
      render(body);
      body.addEventListener('click', (e) => {
        const d = e.target.closest('[data-del]');
        if (d) { const [type, id] = d.dataset.del.split(':'); if (Store.deleteCustomCategory(type, id)) { UI.toast('Categoria apagada.', 'info'); render(body); } else UI.toast('Essa categoria já tem anotações, então não dá para apagar.', 'info'); return; }
        const m = e.target.closest('[data-mk]');
        if (m) pick({ type: m.dataset.mk, current: null, createOnly: true, onPick: () => { render(body); UI.toast('Categoria criada.', 'success'); } });
      });
    } });
  };

  C.Cats = { pick, mostUsed };
})(typeof window !== 'undefined' ? window : globalThis);

/* ===== 20-lista.js ===== */
/* ==========================================================================
   Lista de compras (6.5.19) — tela interna do app (#/lista).
   Antes era um arquivo separado (list.html); agora o HTML é renderizado
   aqui, o CSS mora em estilos-*.css (prefixo .lista-*) e voltar para
   Contas é só trocar a rota, sem reiniciar o app.
   Os dados continuam na MESMA chave de antes: caderninho-list-v1
   (e o esconder/mostrar sugestões em caderninho-list-v1:sugg).
   Também ficam aqui a caixinha de Novidades e o aviso único de
   ferramenta nova.
   ========================================================================== */
(function (global) {
  'use strict';

  const C = (global.Caderninho = global.Caderninho || {});
  const U = C.Utils;
  const esc = U.escapeHTML;
  const doc = global.document;

  /* ================= Lista de compras ================= */
  const KEY = 'caderninho-list-v1';
  const SUGGESTIONS = [
    'Arroz', 'Feijão', 'Leite', 'Ovos', 'Pão', 'Café', 'Açúcar', 'Óleo',
    'Frango', 'Carne', 'Frutas', 'Verduras', 'Banana', 'Tomate', 'Cebola',
    'Alho', 'Batata', 'Macarrão', 'Farinha', 'Manteiga', 'Queijo', 'Presunto',
    'Papel higiênico', 'Sabão', 'Detergente', 'Shampoo', 'Sabonete',
    'Pasta de dente', 'Água sanitária', 'Gás de cozinha',
  ];

  let lastRaw = '__nunca__';
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw === lastRaw) return items;
      lastRaw = raw;
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((i) => i && typeof i.name === 'string' && i.name.trim()) : [];
    } catch (e) { return []; }
  }
  let items = load();
  let lastAddedId = null;
  let flashId = null;
  let checkingId = null;
  let undoSnapshot = null;
  let toastState = null; /* { msg, undo } */
  let toastTimer = null;
  let suggVisible = true;
  try { suggVisible = localStorage.getItem(KEY + ':sugg') !== '0'; } catch (e) { /* ok */ }

  function save() {
    try { lastRaw = JSON.stringify(items); localStorage.setItem(KEY, lastRaw); } catch (e) { /* ok */ }
  }
  function norm(s) {
    return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  }
  function parsePrice(v) {
    if (v == null || v === '') return null;
    const n = parseFloat(String(v).replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
    return isNaN(n) || n < 0 ? null : Math.round(n * 100) / 100;
  }
  function qtyMultiplier(qty) {
    const m = String(qty || '').replace(',', '.').match(/^\s*(\d+(?:\.\d+)?)/);
    const n = m ? parseFloat(m[1]) : 1;
    return n > 0 ? n : 1;
  }
  function money(n) {
    return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
  function priceText(p) {
    return p == null ? '' : p.toFixed(2).replace('.', ',');
  }
  function rerender() { if (C.App && C.App.render) C.App.render(); }

  /* aviso com desfazer (próprio da lista) */
  function toast(msg, snapshot) {
    toastState = { msg, undo: !!snapshot };
    undoSnapshot = snapshot || null;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastState = null; undoSnapshot = null; rerender(); }, snapshot ? 7000 : 3200);
    rerender();
  }

  function itemRow(it) {
    const cls = 'lista-item' + (it.done ? ' lista-done' : '') + (it.id === checkingId ? ' lista-checking' : '')
      + (it.id === lastAddedId ? ' lista-enter' : '') + (it.id === flashId ? ' lista-flash' : '');
    const meta = (it.qty || it.price != null)
      ? `<div class="lista-meta">${it.qty ? `<span class="lista-qty">${esc(it.qty)}</span>` : ''}${it.qty && it.price != null ? '<span class="lista-dot" aria-hidden="true">·</span>' : ''}${it.price != null ? `<span>R$ ${priceText(it.price)}</span>` : ''}</div>`
      : '';
    return `<li class="${cls}" data-lista-id="${esc(it.id)}">
      <button type="button" class="lista-check" data-action="lista:toggle" data-id="${esc(it.id)}" aria-pressed="${!!it.done}" aria-label="${it.done ? 'Desmarcar ' : 'Marcar que já pegou '}${esc(it.name)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 12.8 9.8 18 19.5 6.2"/></svg></button>
      <div class="lista-body" data-action="lista:toggle" data-id="${esc(it.id)}"><span class="lista-name">${esc(it.name)}</span>${meta}</div>
      <button type="button" class="lista-del" data-action="lista:del" data-id="${esc(it.id)}" aria-label="Apagar ${esc(it.name)} da lista"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    </li>`;
  }

  function listaRender() {
    /* relê do aparelho ao abrir a tela, para nunca perder o que já estava salvo */
    items = load();
    const total = items.length;
    const done = items.filter((i) => i.done).length;
    const pending = items.filter((i) => !i.done);
    const doneItems = items.filter((i) => i.done);
    const priced = items.filter((i) => i.price != null);
    const sum = priced.reduce((a, i) => a + i.price * qtyMultiplier(i.qty), 0);
    const cart = priced.filter((i) => i.done).reduce((a, i) => a + i.price * qtyMultiplier(i.qty), 0);
    const counter = !total ? 'Nada anotado ainda'
      : done === total ? `Tudo pego <span class="lista-of">· ${done} de ${total}</span>`
      : `${done} <span class="lista-of">de</span> ${total} <span class="lista-of">no carrinho</span>`;
    const inList = {};
    items.forEach((i) => { inList[norm(i.name)] = true; });
    const available = SUGGESTIONS.filter((s) => !inList[norm(s)]);
    const today = new Date();
    const dateStr = today.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
    const html = `<section class="lista-sheet" aria-label="Lista de compras">
      <a class="lista-back" href="#/contas"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>Voltar para Contas</a>
      <div class="lista-head">
        <h1>Lista de compras</h1>
        <p class="lista-date">${esc(dateStr.charAt(0).toUpperCase() + dateStr.slice(1))}</p>
        <div class="lista-summary" aria-live="polite">
          <span class="lista-counter">${counter}</span>
          ${priced.length ? `<span class="lista-total">Total estimado <strong>${money(sum)}</strong>${cart > 0 && cart < sum ? `<span class="lista-cart">· já no carrinho ${money(cart)}</span>` : ''}</span>` : ''}
        </div>
        ${total ? `<div class="lista-progress"><div style="width:${Math.round(done / total * 100)}%"></div></div>` : ''}
      </div>
    <form class="lista-addbar" id="listaAddForm" autocomplete="off">
      <div class="lista-addbar-inner">
        <label class="sr-only" for="listaFName">O que vai comprar</label>
        <input class="lista-f-name" id="listaFName" type="text" placeholder="O que comprar?" enterkeyhint="done" maxlength="60">
        <label class="sr-only" for="listaFQty">Quantidade (opcional)</label>
        <input class="lista-f-qty" id="listaFQty" type="text" placeholder="Qtd" enterkeyhint="done" maxlength="14">
        <label class="sr-only" for="listaFPrice">Preço estimado (opcional)</label>
        <input class="lista-f-price" id="listaFPrice" type="text" inputmode="decimal" placeholder="R$" enterkeyhint="done" maxlength="10">
        <button class="lista-add-btn" type="submit" aria-label="Adicionar item"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg></button>
      </div>
    </form>
      ${!total ? `<div class="lista-empty">
        <svg viewBox="0 0 80 80" fill="none" stroke="#b98a2f" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 14h7l6.5 38a6 6 0 0 0 5.9 5h33.2a6 6 0 0 0 5.8-4.6L71 26H19"/><circle cx="29" cy="68" r="4.5"/><circle cx="58" cy="68" r="4.5"/><path d="M30 38h26M32 47h20" stroke="#55645c"/></svg>
        <p><strong>Sua lista está vazia.</strong><br>Anote aqui em cima o que vai comprar,<br>ou toque numa sugestão aqui embaixo.</p>
      </div>` : ''}
      <ul class="lista-items" aria-label="Para pegar">${pending.map(itemRow).join('')}</ul>
      ${total > 0 && done === total ? '<div class="lista-all-done">Tudo no carrinho. Boa compra!</div>' : ''}
      ${done ? `<h2 class="lista-section-title">Já peguei</h2><ul class="lista-items" aria-label="Já peguei">${doneItems.map(itemRow).join('')}</ul>` : ''}
      <div aria-label="Sugestões rápidas">
        <div class="lista-sugg-head">
          <h2>Faltou algum?</h2>
          <button type="button" data-action="lista:sugg" aria-expanded="${suggVisible}">${suggVisible ? 'esconder' : 'mostrar'}</button>
        </div>
        ${suggVisible && available.length ? `<div class="lista-chips">${available.map((s) => `<button type="button" class="lista-chip" data-action="lista:chip" data-name="${esc(s)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg>${esc(s)}</button>`).join('')}</div>` : ''}
      </div>
      <p class="lista-note">A lista fica salva neste aparelho, mesmo se fechar a tela.<br>No mercado, toque no item que já pegou.</p>
      <div class="lista-actions">
        <button class="lista-act lista-whats" type="button" data-action="lista:whats" ${!total ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1.1 2.2 1.4 2.5 1.6.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.3.6.4 0 .1 0 .7-.2 1.1Z"/></svg>Mandar no WhatsApp</button>
        <button class="lista-act" type="button" data-action="lista:copy" ${!total ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>Copiar lista</button>
        <button class="lista-act" type="button" data-action="lista:clear-done" ${!done ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg>Limpar marcados</button>
        <button class="lista-act lista-danger" type="button" data-action="lista:clear-all" ${!total ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2m3 0-1 12.5a2 2 0 0 1-2 1.5H9a2 2 0 0 1-2-1.5L6 7"/></svg>Limpar tudo</button>
      </div>
    </section>
    <div class="lista-toast${toastState ? ' lista-show' : ''}" role="status">
      <span>${toastState ? esc(toastState.msg) : ''}</span>
      ${toastState && toastState.undo ? '<button type="button" data-action="lista:undo">Desfazer</button>' : ''}
    </div>`;
    lastAddedId = null;
    flashId = null;
    return html;
  }

  function addItem(name, qty, price) {
    name = String(name || '').trim().replace(/\s+/g, ' ');
    if (!name) return false;
    const existing = items.filter((i) => norm(i.name) === norm(name))[0];
    if (existing) {
      flashId = existing.id;
      toast('"' + existing.name + '" já está na lista.');
      setTimeout(() => {
        const row = doc.querySelector('li.lista-item[data-lista-id="' + existing.id + '"]');
        if (row) row.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }, 60);
      return false;
    }
    const it = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      name: name.charAt(0).toUpperCase() + name.slice(1),
      qty: String(qty || '').trim(),
      price: price,
      done: false,
    };
    items.push(it);
    lastAddedId = it.id;
    save(); rerender();
    return true;
  }

  function listText() {
    const lines = ['Lista de compras', ''];
    const fmt = (i) => {
      let s = (i.done ? '☑ ' : '☐ ') + i.name;
      if (i.qty) s += ' (' + i.qty + ')';
      if (i.price != null) s += ' — ' + money(i.price * qtyMultiplier(i.qty));
      return s;
    };
    items.filter((i) => !i.done).forEach((i) => lines.push(fmt(i)));
    const doneItems = items.filter((i) => i.done);
    if (doneItems.length) {
      lines.push('', 'Já peguei:');
      doneItems.forEach((i) => lines.push(fmt(i)));
    }
    const priced = items.filter((i) => i.price != null);
    if (priced.length) {
      lines.push('', 'Total estimado: ' + money(priced.reduce((a, i) => a + i.price * qtyMultiplier(i.qty), 0)));
    }
    return lines.join('\n');
  }

  C.Views.lista = { render: listaRender };

  C.Actions['lista:toggle'] = (el) => {
    const it = items.filter((i) => i.id === el.dataset.id)[0];
    if (!it || checkingId) return;
    if (!it.done) {
      it.done = true; save();
      checkingId = it.id;
      rerender();
      setTimeout(() => { checkingId = null; if ((global.location.hash || '').indexOf('lista') >= 0) rerender(); }, 340);
    } else {
      it.done = false; save(); rerender();
    }
  };
  C.Actions['lista:del'] = (el) => {
    const it = items.filter((i) => i.id === el.dataset.id)[0];
    if (!it) return;
    const snap = items.slice();
    items = items.filter((x) => x.id !== it.id);
    save();
    toast('"' + it.name + '" saiu da lista.', snap);
  };
  C.Actions['lista:chip'] = (el) => { addItem(el.dataset.name, '', null); };
  C.Actions['lista:sugg'] = () => {
    suggVisible = !suggVisible;
    try { localStorage.setItem(KEY + ':sugg', suggVisible ? '1' : '0'); } catch (e) { /* ok */ }
    rerender();
  };
  C.Actions['lista:undo'] = () => {
    if (undoSnapshot) { items = undoSnapshot; save(); }
    undoSnapshot = null; toastState = null; clearTimeout(toastTimer);
    rerender();
  };
  C.Actions['lista:clear-done'] = () => {
    const snap = items.slice();
    const n = items.filter((i) => i.done).length;
    items = items.filter((i) => !i.done);
    save();
    toast(n === 1 ? '1 item marcado foi limpo.' : n + ' itens marcados foram limpos.', snap);
  };
  C.Actions['lista:clear-all'] = () => {
    const snap = items.slice();
    items = [];
    save();
    toast('Lista limpa. Começando do zero.', snap);
  };
  C.Actions['lista:whats'] = () => {
    global.open('https://wa.me/?text=' + encodeURIComponent(listText()), '_blank');
  };
  C.Actions['lista:copy'] = () => {
    const text = listText();
    const doneCopy = () => toast('Lista copiada. É só colar onde quiser.');
    const fallback = () => {
      const ta = doc.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      doc.body.appendChild(ta);
      ta.select();
      try { doc.execCommand('copy'); doneCopy(); } catch (e) { toast('Não consegui copiar neste aparelho.'); }
      doc.body.removeChild(ta);
    };
    if (global.navigator && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(doneCopy, fallback);
    } else fallback();
  };

  /* formulário de adicionar (submit não passa pela delegação de clique) */
  doc.addEventListener('submit', (e) => {
    if (!e.target || e.target.id !== 'listaAddForm') return;
    e.preventDefault();
    const nameEl = doc.getElementById('listaFName');
    const qtyEl = doc.getElementById('listaFQty');
    const priceEl = doc.getElementById('listaFPrice');
    if (!nameEl || !nameEl.value.trim()) { if (nameEl) nameEl.focus(); return; }
    const ok = addItem(nameEl.value, qtyEl ? qtyEl.value : '', parsePrice(priceEl ? priceEl.value : ''));
    if (ok) {
      /* a tela redesenha; devolve o foco para anotar o próximo item */
      setTimeout(() => { const n = doc.getElementById('listaFName'); if (n) n.focus(); }, 60);
    } else {
      nameEl.focus();
    }
  });

  /* ================= Novidades ================= */
  /* Histórico curto, só o que de fato entrou em cada versão. */
  const NOVIDADES = [
    { v: '6.5.19', titulo: 'Lista de compras dentro do app', texto: 'A lista virou tela do Caderninho: anote em casa, marque no mercado tocando no item e volte para Contas sem o app reiniciar. Fica em Contas, Ferramentas do dia a dia.' },
    { v: '6.5.16', titulo: 'Chegou a Lista de compras', texto: 'Ferramenta nova para anotar o que comprar, com sugestões rápidas, total estimado e envio pelo WhatsApp.' },
    { v: '6.5.15', titulo: 'Agora é NEKTRY', texto: 'A marca do app mudou para NEKTRY e entrou a página de Privacidade e Termos de Uso, que abre até sem internet.' },
    { v: '6.5.14', titulo: 'Suas categorias, do seu jeito', texto: 'Dá para criar categorias próprias em Perfil, Preferências, Minhas categorias. E a sugestão de categoria pelo nome ficou mais esperta.' },
    { v: '6.5.13', titulo: 'Anotou duas vezes? Ele percebe', texto: 'O app avisa antes de salvar uma anotação repetida. Também chegaram exportar planilha, Meu Início e Meus filtros.' },
  ];

  function novidadesHTML() {
    return '<div class="novidades">' + NOVIDADES.map((n, i) =>
      `<div class="novidade${i === 0 ? ' novidade-nova' : ''}">
        <span class="novidade-v">v${n.v}${i === 0 ? ' · NOVO' : ''}</span>
        <b>${esc(n.titulo)}</b>
        <p>${esc(n.texto)}</p>
      </div>`).join('') + '</div>';
  }

  C.Actions['novidades:open'] = () => {
    C.UI.openSheet({ title: 'Novidades', html: novidadesHTML() });
  };

  /* ================= Aviso semanal de ferramenta nova ================= */
  const AVISO_KEY = 'cad:novidade-lista-6.5.19';
  const AVISO_SEMANA = 7 * 24 * 60 * 60 * 1000;
  function avisoVisto() {
    try {
      const v = localStorage.getItem(AVISO_KEY);
      if (!v) return false;
      if (v === '1') { localStorage.setItem(AVISO_KEY, String(Date.now())); return true; }
      return (Date.now() - Number(v)) < AVISO_SEMANA;
    } catch (e) { return true; }
  }
  function marcarAvisoVisto() {
    try { localStorage.setItem(AVISO_KEY, String(Date.now())); } catch (e) { /* ok */ }
  }
  function mostrarAvisoLista() {
    if (avisoVisto()) return;
    /* não interrompe a apresentação de quem está chegando agora */
    try {
      const s = C.Store && C.Store.get && C.Store.get();
      if (!s || !s.profile || !s.profile.welcomed) return;
    } catch (e) { return; }
    if (doc.querySelector('.lock, .ob-panel')) { setTimeout(mostrarAvisoLista, 4000); return; }
    if ((global.location.hash || '').indexOf('lista') >= 0) { marcarAvisoVisto(); return; }
    marcarAvisoVisto();
    const sheet = C.UI.openSheet({
      title: 'Chegou a Lista de compras!',
      html: `<div class="novidade-aviso">
        <p>Agora tem uma ferramenta nova no Caderninho: anote em casa o que vai comprar e, no mercado, toque no item que já pegou.</p>
        <p>Fica em <b>Contas</b>, em <b>Ferramentas do dia a dia</b>.</p>
        <div class="novidade-aviso-acoes">
          <button type="button" class="btn primary" data-aviso-lista>Abrir a lista</button>
          <button type="button" class="btn ghost" data-aviso-fechar>Agora não</button>
        </div>
      </div>`,
      onMount(body) {
        const abrir = body.querySelector('[data-aviso-lista]');
        const fechar = body.querySelector('[data-aviso-fechar]');
        if (abrir) abrir.addEventListener('click', () => { sheet.close(); setTimeout(() => { global.location.hash = '#/lista'; }, 200); });
        if (fechar) fechar.addEventListener('click', () => sheet.close());
      },
    });
  }
  /* espera a abertura terminar para não atropelar a tela inicial */
  setTimeout(mostrarAvisoLista, 2200);

  C.Lista = { render: listaRender, novidadesHTML };
})(typeof window !== 'undefined' ? window : globalThis);
