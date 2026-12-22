'use strict';
// Семантика читання й приведення типів, перевірена для №12, №09, №13 та №07.
const fs = require('node:fs');
const path = require('node:path');
const defaultRoot = path.resolve(__dirname, '..', '..');

// У №12 і №09 оператори -eq та Sort-Object за замовчуванням ігнорують регістр.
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

function read(root, file, bytes = fs.readFileSync(path.join(root, file))) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return bytes.subarray(2).toString('utf16le');
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  return bytes.toString('utf8').replace(/^\uFEFF/, '');
}

// ConvertFrom-Json допускає коментарі та кінцеві коми. Не змінювати текст
// усередині рядків (зокрема URL). Обробка стосується лише цих портів.
function readJson(root, file, {preserveKeys = false, parseNumber, bytes} = {}) {
  const raw = read(root, file, bytes);
  if (!raw.trim()) return null;
  const stringOrComment = /"(?:[^"\\]|\\.)*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g;
  const json = raw.replace(stringOrComment, token => token.startsWith('/') ? ' ' : token)
    .replace(/"(?:[^"\\]|\\.)*"|,(?=\s*[}\]])/g, token => token === ',' ? '' : token);
  try {
    // JSON.parse переносить індексні ключі на початок об’єкта. Для точного
    // запису тимчасово додаємо префікс до імен, не торкаючись рядків-значень.
    const input = preserveKeys ? json.replace(/("(?:[^"\\]|\\.)*")(\s*:)?/g,
      (token, name, colon) => colon ? '"_' + name.slice(1) + colon : token) : json;
    const parsed = JSON.parse(input, (name, value, context) => {
      if (parseNumber && typeof value === 'number') return parseNumber(value, context.source);
      if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
      const fields = Object.create(null);
      const entries = Object.entries(value).map(([k,v]) => [preserveKeys ? k.slice(1) : k,v]);
      for (const [key, v] of entries) {
        const lower = key.toLowerCase();
        if (!key) throw Error('property whose name is an empty string');
        if (Object.hasOwn(fields, lower)) throw Error(`keys with different casing: '${key}'`);
        fields[lower] = v;
      }
      // №13 порівнює серіалізацію з початковими іменами та порядком.
      // Псевдоніми для доступу через крапку не потрапляють у JSON.
      if (preserveKeys) {
        const original = Object.fromEntries(entries);
        for (const [key,v] of Object.entries(fields))
          if (!Object.hasOwn(original,key))
            Object.defineProperty(original,key,{value:v,configurable:true});
        const keys = entries.map(([k]) => k);
        return keys.some(k => /^\d+$/.test(k))
          ? new Proxy(original,{ownKeys: () => keys}) : original;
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

function roadRows(root) {
  const map = read(root, '01_Канон/Карта локацій.md');
  // У .NET ^ з (?m) відповідає початку тексту або позиції після LF.
  return [...map.matchAll(/(?:^|\n)\|\s*(LOC-\p{Nd}+)\s*\|\s*(LOC-\p{Nd}+)\s*\|\s*(\p{Nd}+)\s*\|/gu)];
}

function projectRoot(args) {
  if (!args.length) return defaultRoot;
  if (args.length === 1 && !args[0].startsWith('-')) return path.resolve(args[0]);
  if (args.length === 2 && /^--?ProjectRoot$/i.test(args[0])) return path.resolve(args[1]);
  throw Error(`Usage: node "${path.basename(process.argv[1])}" [-ProjectRoot <path>]`);
}

// ConvertTo-Json розрізняє цілі числа та Double навіть для 4 і 4.0.
// Залишаємо відмінність при перенесенні днів із джерела у вихід.
class JsonNumber extends Number {
  constructor(n,token) { super(n); this.token = token; }
  toJSON() { return JSON.rawJSON(this.token); }
}
function parseNumber(n, source) {
  if (!/[.eE]/.test(source))
    return Number.isSafeInteger(n) ? n : new JsonNumber(n,source);
  if (!Number.isFinite(n)) throw Error('Число поза діапазоном Double');
  const abs = Math.abs(n);
  if (abs >= 1e17 || (abs > 0 && abs < 1e-4)) {
    const [mantissa,exponent] = n.toExponential().split('e');
    const sign = +exponent < 0 ? '-' : '+';
    return new JsonNumber(n,mantissa+'E'+sign+String(Math.abs(+exponent)).padStart(2,'0'));
  }
  return Number.isInteger(n) ? new JsonNumber(n,(Object.is(n,-0) ? '-0' : String(n))+'.0') : n;
}
const scalar = n => n instanceof JsonNumber ? +n : n;
const same = (a,b) => equal(scalar(a),scalar(b));
const ceq = new Intl.Collator('en-US',{sensitivity:'variant'}).compare;
const key = value => {
  if (value == null) throw Error("Value cannot be null. (Parameter 'key')");
  return keyOf(value);
};
const array = v => Array.isArray(v) ? v : [v];
function ordered(a,b,sign) {
  if (Array.isArray(a)) return truth(a.filter(x => ordered(x,b,sign)));
  if (a == null || b == null) return sign > 0 ? b == null : a == null;
  if (typeof a === 'string') return sign * compare(a,text(b)) >= 0;
  const right = number(scalar(b));
  if (Number.isNaN(right)) {
    const type = Number.isInteger(a) ? 'Int64' : 'Double';
    throw Error(`Cannot convert value "${text(b)}" to type "System.${type}".`);
  }
  return sign * number(scalar(a)) >= sign * right;
}
const ge = (a,b) => ordered(a,b,1);
const le = (a,b) => ordered(a,b,-1);

module.exports = {
  parseNumber, scalar, same, ceq, key, array, ge, le,
  compare, text, keyOf, list, count, truth, scalarEqual, match, equal, sorted, uniqueCount,
  number, integer, readJson, roadRows, projectRoot
};
