'use strict';
// Лише перехідна перевірка JS-01. Потрібні Node і pwsh. Усі зміни — в mkdtemp.
const fs = require('node:fs');
const path = require('node:path');
const {compareRuns} = require('./Парні запуски.js');
const assert = require('node:assert/strict');
const {validate, testContract} = require('./Перевірка передумов.js');

const repo = path.resolve(__dirname, '../..');
const ps = '05_Перевірки/Перевірка передумов.ps1';
const js = path.relative(repo, path.join(__dirname, 'Перевірка передумов.js'));
const files = {
  d: '03_Граф/Передумови макрографа.json',
  f: '02_Драматургія/Сімейства маршрутів.json',
  e: '02_Драматургія/Модель фіналів.json',
  facts: '01_Канон/Факти.json',
  map: '01_Канон/Карта локацій.md',
};
const bytes = Object.fromEntries(Object.entries(files).map(([k, name]) => [k, fs.readFileSync(path.join(repo, name))]));
const json = key => JSON.parse(bytes[key].toString('utf8').replace(/^\uFEFF/, ''));
const mutate = (key, change) => {
  const obj = json(key);
  change(obj);
  return {[key]: JSON.stringify(obj)};
};
const edit = change => mutate('d', change);
const sc = change => edit(d => change(d.symbolic_contracts[0]));
const walk = value => edit(d => { d.timeline_baseline.walking_days['LOC-04'] = value; });
const raw = bytes.d.toString('utf8');
const map = bytes.map.toString('utf8');
const road = '| LOC-03 | LOC-04 | 2 |';
assert.ok(map.includes(road));

// Третє поле — клас або мітка відмови, четверте — режим передавання шляху.
const cases = [
  ['типовий шлях', {}, null, 'default'],
  ['явний шлях', {}, null, 'absolute'],
  ['відносний шлях', {}, null, 'relative'],
  ['позиційний корінь', {}, null, 'positional'],
  ['UTF-16 LE із BOM', {d: Buffer.from('\uFEFF' + raw, 'utf16le')}],
  ['UTF-16 BE із BOM', {map: Buffer.from('\uFEFF' + map, 'utf16le').swap16()}],
  ['пошкоджений байт у статусі', {d: Buffer.concat([Buffer.from('{"status":"'), Buffer.of(255),
    Buffer.from(raw.split('candidate_stage_8_1')[1])])}, 'candidate status'],
  ['порожній файл', {d: ''}, 'candidate status'],
  ['помилки на різних етапах', {...edit(d => { d.status = 'error'; d.rules.pop(); }), map:null}, 'candidate status'],
  ['BOM і CRLF', Object.fromEntries(Object.entries(bytes).map(([k,b]) =>
    [k, '\uFEFF' + b.toString('utf8').replace(/\r?\n/g, '\r\n')]))],
  ['коментар та кінцева кома', {d: '/* // */' + raw.trimEnd().slice(0, -1) + ',}'}],
  ['Unicode та коми всередині рядка', edit(d => { d.end_audit[0].required = 'Є💧а // x,} /* ✓ */ " \\'; })],
  ['одержано один об’єкт', {d:'['+raw+']'}],
  ['помилка JSON', {d: '{"status": ]'}, 'JSON'],
  ['колізія ключів', {d: '{"Status":"x",' + raw.slice(1)}, 'CASE'],
  ['немає карти', {map: null}, 'ENOENT'],
  ['немає JSON', {e: null}, 'ENOENT'],
  ['ключ без назви', {d: '{"":"x",' + raw.slice(1)}, 'EMPTY'],
  ['справжній дубль ключа', {d: '{"status":"x",' + raw.slice(1)}],
  ['немає ID правила', edit(d => { delete d.rules[0].id; }), 'unique rule IDs'],
  ['немає ID порту', edit(d => { delete d.entry_ports[0].id; }), 'unique port IDs'],
  ['статус у списку', edit(d => { d.status = ['other', d.status]; }), 'BOOL'],
  ['лівий операнд true', edit(d => { d.status = true; })],
  ['лівий операнд false', edit(d => { d.status = false; }), 'candidate status'],
  ['статус', edit(d => { d.status = 'other'; }), 'candidate status'],
  ['кількість', edit(d => d.rules.pop()), '20 rules'],
  ['дублікат у різному регістрі', edit(d => { d.rules[1].id = 'mr-01'; }), 'unique rule IDs'],
  ['регістр назв і посилань', edit(d => {
    d.STATUS = d.status.toUpperCase(); delete d.status;
    d.end_audit[0].mechanics[0] = 'mr-04'; d.end_audit[0].ending = 'end-01';
    d.symbolic_contracts[0].rule = 'and'; d.timeline_baseline.origin = 'loc-03';
  })],
  ['перестановка', edit(d => { d.end_audit.reverse(); d.crossing_audit.reverse(); d.entry_ports.reverse(); })],
  ['пропущений фінал', edit(d => d.end_audit.pop()), 'endings count'],
  ['дублікат фіналу', edit(d => { d.end_audit[1].ending = 'END-01'; }), 'endings duplicate IDs'],
  ['сторонній фінал', edit(d => { d.end_audit[0].ending = 'END-99'; }), 'endings IDs'],
  ['немає ID фіналу', edit(d => { delete d.end_audit[0].ending; }), 'endings duplicate IDs'],
  ['порожній ID фіналу', edit(d => { d.end_audit[0].ending = ''; }), 'endings IDs'],
  ['null ID перетину', edit(d => { d.crossing_audit[0].id = null; }), 'crossings duplicate IDs'],
  ['масив у TIME статусі', edit(d => { d.end_audit[0].status = ['other']; }), 'BOOL'],
  ['булеве посилання', edit(d => { d.end_audit[0].mechanics = [true]; }), 'unknown rule True in END-01'],
  ['доказ відсутній', edit(d => { delete d.end_audit[0].chain; }), 'end audit incomplete END-01'],
  ['хибна умова', edit(d => { d.end_audit[0].required = [false]; }), 'end audit incomplete END-01'],
  ['дві хибні умови як масив', edit(d => { d.end_audit[0].required = [false, false]; })],
  ['посилання MR', edit(d => { d.end_audit[0].mechanics[0] = 'MR-00'; }), 'unknown rule MR-00 in END-01'],
  ['TIME рядок false', mutate('e', e => { e.endings[0].requires_TIME = 'false'; }), 'TIME flag disagreement END-01'],
  ['TIME булеве false', mutate('e', e => { e.endings[20].requires_TIME = false; }), 'TIME flag disagreement END-21'],
  ['перетини ID', edit(d => { d.crossing_audit[0].id = 'X-00'; }), 'crossings IDs'],
  ['змінене джерело', mutate('f', f => { f.candidate_crossings[0].from = 'FAM-99'; }), 'crossing endpoints X-01'],
  ['порожнє застереження', edit(d => { d.crossing_audit[0].warning = []; }), 'incomplete crossing X-01'],
  ['порт сімейства', edit(d => { d.entry_ports[0].family = 'FAM-00'; }), 'family ports IDs'],
  ['повтор порту', edit(d => { d.entry_ports[1].id = 'IN-01'; }), 'unique port IDs'],
  ['немає примітки', edit(d => { d.entry_ports[0].note = null; }), 'incomplete entrance IN-01'],
  ['часовий порт', edit(d => { d.entry_ports[5].status = 'ready'; }), 'TIME port IN-06'],
  ['кількість фактів', mutate('facts', f => f.facts.pop()), 'canon count'],
  ['порожній AND', sc(c => { c.required = []; }), 'empty requirement list SC-01'],
  ['повтор ключа', sc(c => c.required.push(c.required[0].toUpperCase())), 'duplicate conditions SC-01'],
  ['пробіл у вимогах', sc(c => { c.required = [' ']; })],
  ['дата в полі доказу', edit(d => { d.end_audit[0].chain = '2026-12-22T07:02:00Z'; })],
  ['кириличний ID', sc(c => { c.id = 'ІІб'; c.rule = 'АND'; }), 'Unsupported rule: АND'],
  ['список операцій', sc(c => { c.rule = ['AND','OR']; }), 'Unsupported rule: AND OR'],
  ['невідома операція', sc(c => { c.rule = 'OR'; }), 'Unsupported rule: OR'],
  ['один ключ', sc(c => { c.required = ['стан']; })],
  ['скаляр замість списку', sc(c => { c.required = 'стан'; })],
  ['змінна кількість SC', edit(d => d.symbolic_contracts.pop())],
  ['нульовий ключ', sc(c => { c.required = [null]; }), 'duplicate conditions SC-01'],
  ['нормалізація ключів', sc(c => { c.required = ['é', 'e\u0301']; }), 'duplicate conditions SC-01'],
  ['кирилиця та латиниця', sc(c => { c.required = ['а', 'a']; })],
  ['булеві ключі', sc(c => { c.required = [true, false]; })],
  ['однакові ID контрактів', edit(d => { d.symbolic_contracts[1].id = 'SC-01'; })],
  ['правила поза таблицею', {map: 'LOC-03 | LOC-04 | 2'}, 'canonical walking table not parsed'],
  ['змінена вага', {map: map.replace(road, road.replace('2', '3'))}, 'map distance LOC-04: 3 != 2'],
  ['недосяжна ціль', {map: map.replace(road, '')}, 'map distance LOC-04: Infinity != 2'],
  ['нове місце', edit(d => { d.timeline_baseline.origin = 'LOC-99'; }), 'unknown locations'],
  ['альтернативний обхід', {map: map + '\n| LOC-04 | LOC-05 | 9 |\n'}, 'map distance LOC-05: 6 != 4'],
  ['остання вага і зворотний шлях', {map: map.replace(road, '| LOC-03 | LOC-04 | 9 |') + '\n| LOC-04 | LOC-03 | 2 |'}],
  ['пробіли карти', {map: map.replace(road, '|\tLOC-03|LOC-04|2|')}],
  ['null діб', walk(null), 'map distance LOC-04: 2 !='],
  ['нетипове вісімкове число', walk('0o2'), 'INT'],
  ['суфікс long', walk('2L')],
  ['знак перед шістнадцятковим', walk('+0x02')],
  ['нуль діб', walk(0), 'map distance LOC-04: 2 != 0'],
  ['поза безпечним діапазоном JS', walk('9007199254740993'), 'INT'],
  ['числовий рядок', walk('02')],
  ['округлення до парного', walk(2.5)],
  ['шістнадцяткове число', walk('0x02')],
  ['масив замість числа', walk([2]), 'INT'],
  ['хибне число', walk('oops'), 'INT'],
  ['переповнення ваги', {map: map.replace(road, road.replace('2','2147483648'))}, 'INT'],
  ['число Олвіра в масиві', edit(d => { d.timeline_baseline.olvir_to_stairs_days = [8]; }), 'Olvir -> Stairs walking time'],
  ['число Олвіра в рядку', edit(d => { d.timeline_baseline.olvir_to_stairs_days = '8'; })],
  ['перевірка Олвіра', edit(d => { d.timeline_baseline.olvir_to_stairs_days = 7; }), 'Olvir -> Stairs walking time'],
];

function trace(reference, {roots, invoke, temp}) {
  const target = file => path.join(roots[0], file);
  const badValues = [null, 0, 1, 'true', 'false', [], {}];
  // Додаємо вивід міток тільки до тимчасової копії Assert, без заміни предикатів.
  const original = fs.readFileSync(target(ps), 'utf8');
  const marker = 'function Assert([bool]$condition, [string]$message) {';
  assert.equal(original.split(marker).length, 2);
  const debug = '05_Перевірки/trace.ps1';
  fs.writeFileSync(target(debug), original.replace(marker, marker +
    '\n    [Console]::Error.WriteLine("TRACE $condition $message")') + `
$badValues = ConvertFrom-Json -InputObject '${JSON.stringify(badValues)}' -NoEnumerate
foreach ($c in $d.symbolic_contracts) {
    $full = @{}
    foreach ($key in $c.required) { $full[$key] = $true }
    foreach ($key in $c.required) {
        $index = 0
        foreach ($bad in $badValues) {
            $trial = $full.Clone()
            $trial[$key] = $bad
            $result = Test-Contract $c $trial
            [Console]::Error.WriteLine("TYPE $($c.id) $key $index $result")
            $index++
        }
    }
}
`);
  const old = invoke(roots[0], debug, temp, []);
  assert.equal(old.code, reference.code);
  assert.equal(old.out, reference.out);
  const output = [], checks = [];
  validate(roots[1], line => output.push(line), (pass, label) => checks.push('TRACE ' + (pass ? 'True ' : 'False ') + label));
  assert.equal(output.join('\n') + '\n', old.out);
  const types = [];
  for (const c of json('d').symbolic_contracts) {
    const full = new Map(c.required.map(k => [k.toUpperCase(), true]));
    assert.equal(testContract(c, full), true);
    for (const key of c.required) for (const [i, bad] of badValues.entries()) {
      const result = testContract(c, new Map(full).set(key.toUpperCase(), bad));
      assert.equal(result, false);
      types.push(`TYPE ${c.id} ${key} ${i} False`);
    }
  }
  assert.equal(types.length, 273);
  assert.deepEqual([...checks, ...types], old.err.trimEnd().split('\n'));
  assert.equal(checks.length, 362);
  assert.equal(checks.filter(l => / (positive case|empty case|missing |false |untyped )/.test(l)).length, 129);
  return {checks: checks.length, types: types.length};
}

compareRuns({repo, ps, js, files, cases, trace}).then(({positive, negative, checks, types}) => {
  console.log(`PASS: ${cases.length} пар (успішних — ${positive}, відмов — ${negative}), ${checks} мітки, перевірок типів у кожній реалізації — ${types}.`);
});
