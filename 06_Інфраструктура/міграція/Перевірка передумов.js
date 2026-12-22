'use strict';
// JS-01. Самостійна перевірка 8.1. Не читає й не запускає еталонний PS1.
const {
  text, keyOf, list, count, truth, scalarEqual, match, equal, sorted, uniqueCount,
  number, integer, readJson, roadRows, projectRoot
} = require('./Читання PowerShell.js');

function testContract(contract, state) {
  if (truth(match(contract.rule, 'AND', true))) throw Error('Unsupported rule: ' + text(contract.rule));
  return list(contract.required).every(key => state.get(keyOf(key)) === true);
}

function validate(root = projectRoot([]), write = console.log, observe = () => {}) {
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

  const roads = roadRows(root);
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

if (require.main === module) {
  try { validate(projectRoot(process.argv.slice(2))); }
  catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {validate, testContract};
