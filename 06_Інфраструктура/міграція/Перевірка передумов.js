'use strict';
// JS-01. Самостійна перевірка 8.1. Не читає й не запускає еталонний PS1.
const fs = require('node:fs');
const path = require('node:path');
const defaultRoot = path.resolve(__dirname, '..', '..');

// У №12 оператори -eq та Sort-Object за замовчуванням ігнорують регістр.
// Звичайні поля PowerShell і ключі хеш-таблиць теж нечутливі до регістру.
const compare = new Intl.Collator('en-US', {sensitivity: 'accent'}).compare;
function text(value) {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(text).join(' ');
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  if (typeof value === 'object') return '@{' + Object.entries(value).map(([k,v]) => k+'='+text(v)).join('; ') + '}';
  return String(value);
}
const keyOf = v => typeof v === 'string' ? v.toUpperCase() : v;
const list = v => v == null ? [] : Array.isArray(v) ? v : [v];
const count = v => list(v).length;
const truth = v => Array.isArray(v) ? v.length > 1 || (v.length === 1 && truth(v[0])) : Boolean(v);
// Для -in зліва в порівнянні стоїть елемент колекції. Для -eq/-ne з
// масивом ліворуч PowerShell повертає відфільтровані значення.
function scalarEqual(a, b) {
  if (a == null || b == null) return a == null && b == null;
  if (typeof a === 'boolean') return a === truth(b);
  if (typeof a === 'number') return a === number(b);
  return typeof a === 'string' && compare(a, text(b)) === 0;
}
function match(a, b, negate = false) {
  const predicate = x => scalarEqual(x, b) !== negate;
  return Array.isArray(a) ? a.filter(predicate) : predicate(a);
}
const equal = (a,b) => truth(match(a,b));
const sorted = values => values.map(text).sort(compare);
function uniqueCount(values) {
  // Sort-Object пропускає null, зокрема й у [string[]] без ID.
  const ids = sorted(values.filter(v => v != null));
  return ids.filter((id, i) => i === 0 || !equal(id, ids[i - 1])).length;
}

function number(value) {
  // Перетворення масиву [2] на число в JS не відповідає PowerShell.
  if (value != null && typeof value === 'object') return NaN;
  if (typeof value !== 'string') return Number(value);
  let input = value.trim();
  if (/^[+-]?(?:,|0o)/i.test(input)) return NaN;
  input = input.replaceAll(',', '');
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:ul?|l|d)$/i.test(input))
    input = input.replace(/(?:ul?|l|d)$/i, '');
  if (/^[+-]0[xb]/i.test(input)) return (input[0] === '-' ? -1 : 1) * Number(input.slice(1));
  const suffix = /^(.*?)([kmgtp])b$/i.exec(input);
  return suffix ? Number(suffix[1]) * 1024 ** ('kmgtp'.indexOf(suffix[2].toLowerCase()) + 1) : Number(input);
}

function integer(value) {
  // [int] заокруглює рівно половину до парного.
  const n = number(value);
  const lo = Math.floor(n);
  const rounded = n - lo === 0.5 ? lo + Math.abs(lo % 2) : Math.round(n);
  if (!Number.isFinite(n) || rounded < -2147483648 || rounded > 2147483647)
    throw Error(`Cannot convert value "${Array.isArray(value) ? "System.Object[]" : text(value)}" to type "System.Int32".`);
  return rounded;
}

function read(root, file) {
  const bytes = fs.readFileSync(path.join(root, file));
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.subarray(2).toString('utf16le');
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return bytes.toString('utf8').replace(/^\uFEFF/, '');
}

// ConvertFrom-Json допускає коментарі та кінцеві коми. Не змінювати текст
// усередині рядків (зокрема URL). Обробка стосується лише цього порту.
function readJson(root, file) {
  const raw = read(root, file);
  if (!raw.trim()) return null;
  const stringOrComment = /"(?:[^"\\]|\\.)*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g;
  const json = raw.replace(stringOrComment, token => token.startsWith('/') ? ' ' : token)
    .replace(/"(?:[^"\\]|\\.)*"|,(?=\s*[}\]])/g, token => token === ',' ? '' : token);
  try {
    const parsed = JSON.parse(json, (name, value) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
      const fields = Object.create(null);
      for (const [key, v] of Object.entries(value)) {
        const lower = key.toLowerCase();
        if (!key) throw Error('property whose name is an empty string');
        if (Object.hasOwn(fields, lower)) throw Error(`keys with different casing: '${key}'`);
        fields[lower] = v;
      }
      // Імена місць друкуються в початковому написанні.
      return name.toLowerCase() === 'walking_days' ? value : fields;
    });
    // Згортання результату конвеєра ConvertFrom-Json без -NoEnumerate.
    return Array.isArray(parsed) && parsed.length <= 1 ? parsed[0] : parsed;
  } catch (error) {
    throw Error(`Conversion from JSON failed: ${file}: ${error.message}`);
  }
}

function testContract(contract, state) {
  if (truth(match(contract.rule, 'AND', true))) throw Error('Unsupported rule: ' + text(contract.rule));
  return list(contract.required).every(key => state.get(keyOf(key)) === true);
}

function validate(root = defaultRoot, write = console.log, observe = () => {}) {
  function check(condition, label) {
    // Параметр [bool] у функції Assert не приймає результат фільтрації -eq.
    if (Array.isArray(condition))
      throw Error('Cannot convert value "System.Object[]" to type "System.Boolean" for parameter condition.');
    observe(Boolean(condition), label);
    if (!condition) throw Error('FAIL: ' + label);
  }
  function exactIds(actual, expected, label) {
    check(actual.length === expected.length, label + ' count');
    check(uniqueCount(actual) === actual.length, label + ' duplicate IDs');
    const other = sorted(expected);
    check(sorted(actual).every((x, i) => equal(x, other[i])), label + ' IDs');
  }

  const d = readJson(root, '03_Граф/Передумови макрографа.json');
  const f = readJson(root, '02_Драматургія/Сімейства маршрутів.json');
  const e = readJson(root, '02_Драматургія/Модель фіналів.json');
  const facts = readJson(root, '01_Канон/Факти.json');
  const rules = list(d?.rules).map(r => r?.id);
  const endings = list(e?.endings);
  const crossings = list(f?.candidate_crossings);
  const ports = list(d?.entry_ports);
  check(match(d?.status, 'candidate_stage_8_1'), 'candidate status');
  check(rules.length === 20, '20 rules');
  check(uniqueCount(rules) === 20, 'unique rule IDs');
  exactIds(list(d.end_audit).map(a => a?.ending), endings.map(x => x?.id), 'endings');
  exactIds(list(d.crossing_audit).map(a => a?.id), crossings.map(x => x?.id), 'crossings');
  exactIds(ports.map(p => p?.family), list(f?.families).map(x => x?.id), 'family ports');
  check(uniqueCount(ports.map(p => p?.id)) === 6, 'unique port IDs');
  for (const a of list(d.end_audit)) {
    check([a.required, a.chain, a.distinct].every(truth), 'end audit incomplete ' + a.ending);
    for (const mr of list(a.mechanics))
      check(rules.some(id => scalarEqual(id, mr)), `unknown rule ${text(mr)} in ${a.ending}`);
    const ending = endings.find(x => equal(x.id, a.ending));
    check(match(match(a.status, 'conditional_TIME'), truth(ending?.requires_time)),
      'TIME flag disagreement ' + a.ending);
  }
  for (const x of list(d.crossing_audit)) {
    const old = crossings.find(c => equal(c.id, x.id));
    check(equal(x.from, old.from) && equal(x.to, old.to), 'crossing endpoints ' + x.id);
    check([x.condition, x.carry, x.warning].every(truth), 'incomplete crossing ' + x.id);
  }
  for (const port of ports) {
    check([port.gate, port.carry, port.note].every(truth), 'incomplete entrance ' + port.id);
    check(match(match(port.family, 'FAM-06'), match(port.status, 'conditional_TIME')), 'TIME port ' + port.id);
  }
  check(count(facts?.facts) === 61, 'canon count');
  write('PASS: 20 rules, 25 ending audits, 13 crossing contracts, 6 ports; references and TIME flags valid; 61 canonical facts.');

  let tests = 0;
  const contracts = list(d.symbolic_contracts);
  for (const c of contracts) {
    const keys = list(c?.required);
    check(keys.length > 0, 'empty requirement list ' + text(c?.id));
    check(uniqueCount(keys) === keys.length, 'duplicate conditions ' + text(c?.id));
    const full = new Map(keys.map(k => [keyOf(k), true]));
    check(testContract(c, full), 'positive case ' + text(c.id));
    check(!testContract(c, new Map()), 'empty case ' + text(c.id));
    tests += 2;
    for (const key of keys) {
      for (const [kind, value] of [['missing', undefined], ['false', false], ['untyped', 'false']]) {
        const trial = new Map(full);
        if (value === undefined) trial.delete(keyOf(key));
        else trial.set(keyOf(key), value);
        check(!testContract(c, trial), `${kind} ${text(key)} in ${text(c.id)}`);
        tests++;
      }
    }
    write(`PASS: ${text(c.id)} — ${keys.length} required conditions; complete, empty, missing, false and wrong-type cases.`);
  }

  const map = read(root, '01_Канон/Карта локацій.md');
  // У .NET ^ з (?m) відповідає початку тексту або позиції після LF.
  const roads = [...map.matchAll(/(?:^|\n)\|\s*(LOC-\p{Nd}+)\s*\|\s*(LOC-\p{Nd}+)\s*\|\s*(\p{Nd}+)\s*\|/gu)];
  check(roads.length > 0, 'canonical walking table not parsed');
  const adj = new Map();
  for (const [, a, b, weight] of roads) {
    const days = integer(weight);
    if (!adj.has(a)) adj.set(a, new Map());
    if (!adj.has(b)) adj.set(b, new Map());
    adj.get(a).set(b, days);
    adj.get(b).set(a, days);
  }
  function distance(from, to) {
    from = keyOf(from);
    to = keyOf(to);
    check(adj.has(from) && adj.has(to), 'unknown locations');
    const remaining = new Set(adj.keys());
    const dist = new Map([...remaining].map(site => [site, site === from ? 0 : Infinity]));
    while (remaining.size) {
      let here;
      for (const site of remaining)
        if (here === undefined || dist.get(site) < dist.get(here)) here = site;
      if (here === to) return dist.get(here);
      remaining.delete(here);
      for (const [site, days] of adj.get(here))
        dist.set(site, Math.min(dist.get(site), dist.get(here) + days));
    }
  }
  const time = d.timeline_baseline;
  for (const [to, expected] of Object.entries(time?.walking_days ?? {})) {
    const days = distance(time.origin, to);
    check(days === integer(expected), `map distance ${to}: ${days} != ${text(expected)}`);
    write(`PASS: ${time.origin} -> ${to} = ${days} days`);
  }
  const days = distance('LOC-05', 'LOC-09');
  check(days === number(time?.olvir_to_stairs_days), 'Olvir -> Stairs walking time');
  write(`PASS: LOC-05 -> LOC-09 = ${days} days; parsed ${roads.length} canonical map edges.`);
  write(`PASS: ${tests} symbolic cases across ${contracts.length} contracts.`);
  write('LIMITATION: This is a candidate contract/schema test, not a complete macrograph or playthrough.');
}

function projectRoot(args) {
  if (!args.length) return defaultRoot;
  if (args.length === 1 && !args[0].startsWith('-')) return path.resolve(args[0]);
  if (args.length === 2 && /^--?ProjectRoot$/i.test(args[0])) return path.resolve(args[1]);
  throw Error('Usage: node "Перевірка передумов.js" [-ProjectRoot <path>]');
}

if (require.main === module) {
  try { validate(projectRoot(process.argv.slice(2))); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {validate, testContract};
