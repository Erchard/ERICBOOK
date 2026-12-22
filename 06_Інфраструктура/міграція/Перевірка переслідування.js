'use strict';
// №13. Читання за замовчуванням. Оновлення лише за повною назвою параметра.
const fs = require('node:fs');
const path = require('node:path');
const {EOL} = require('node:os');
const {randomUUID} = require('node:crypto');
const graph = '03_Граф/Підграф переслідування.json';
const opening = "03_Граф/Підграф зав'язки.json";
const canon = '01_Канон/Факти.json';
const {
  compare, text, keyOf, list, count, truth, equal, sorted, uniqueCount, number, readJson, projectRoot
} = require('./Читання PowerShell.js');

// Власна таблиця №13. Ціна — мінімум для одного прямого відрізка.
const roads = new Map();
for (const [a,b,days] of [
  ['01','02',1], ['02','03',2], ['03','04',2], ['04','05',2], ['05','06',1],
  ['06','07',2], ['07','08',1], ['01','09',1], ['04','10',1], ['05','10',3],
]) {
  roads.set(`LOC-${a}/LOC-${b}`,days);
  roads.set(`LOC-${b}/LOC-${a}`,days);
}
const world = 'Orеst alive in custody; Marta, Danko coerced; full tuning absent; gate not opened; no plate confirmed';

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
const byName = (a,b) => compare(text(a),text(b));

function run(root,write,observe,inputs = [],replace) {
  let checks = 0;
  function check(ok, message) {
    checks++;
    observe(['check',truth(ok),message]);
    if (!truth(ok)) throw Error('FAIL: ' + message);
  }
  const g = readJson(root,graph,{preserveKeys:true,parseNumber,bytes:inputs[0]});
  const op = readJson(root,opening,{bytes:inputs[1]});
  const facts = readJson(root,canon,{bytes:inputs[2]});
  const initial = new Map(Object.entries(g?.initial_positions ?? {}).map(([actor,site]) => [key(actor),site]));
  const nodes = list(g?.nodes), edges = list(g?.edges), exits = list(g?.exits), entries = list(g?.entries);
  const ids = [nodes,edges,exits,list(g?.candidate_entities)].flatMap(items =>
    items.length ? items.map(x => x?.id) : [null]);
  check(uniqueCount(ids) === ids.length,'unique IDs');
  check(same(g.family,'FAM-01') && nodes.length === 9 && exits.length === 12 && edges.length === 18,'counts');
  check(count(facts?.facts) === 61,'canon count including MAG-011');
  check(same(sorted(entries.map(e => e?.exit).filter(x => x != null)).join(','),'EX-001,EX-002,EX-004'),'three exact entry IDs');
  const blocks = new Map(nodes.map(n => [key(n.id),n]));
  const targets = new Map(exits.map(x => [key(x.id),x]));
  const outgoing = id => edges.filter(e => same(e.from,id));
  for (const x of exits)
    check(!truth(scalar(x.terminal)) && same(x.status,'pending_8.3a-2'),`exit ${x.id} partial`);
  for (const n of nodes) {
    const out = outgoing(n.id);
    check(out.length === 2,'two choices ' + n.id);
    check(uniqueCount(out.map(e => e.label)) === 2,'distinct labels ' + n.id);
    check([...edges,...entries].filter(e => same(e.to,n.id)).length === 1,'unique parent ' + n.id);
  }
  for (const e of edges) {
    check(blocks.has(key(e.from)),'source ' + e.id);
    check(blocks.has(key(e.to)) || targets.has(key(e.to)),'target ' + e.id);
    check(same(blocks.get(key(e.from)).focus,e.actor),'decision holder ' + e.id);
    check(e.scene?.length > 20,'concrete consequence ' + e.id);
    const x = targets.get(key(e.to));
    if (x) check(same(x.from,e.from),'exit parent ' + e.to);
  }

  function startPositions(trackTeren = false) {
    const pos = new Map([...initial].map(([id,site]) => [id,{site,last:0}]));
    const tracked = new Map();
    if (trackTeren) tracked.set('CH-02','CH-02');
    return {pos,tracked};
  }
  function copy({pos,tracked}) {
    // Під час руху записи позицій замінюються цілком.
    return {pos:new Map(pos),tracked:new Map(tracked)};
  }
  function track(state,actor) {
    if (!state.tracked.has(key(actor))) state.tracked.set(key(actor),actor);
  }
  function move(moves,state,min,max) {
    for (const m of array(moves)) {
      const actor = key(m?.actor);
      check(initial.has(actor),'actor ' + text(m.actor));
      const before = state.pos.get(actor);
      check(same(before.site,m.from),`origin ${m.actor} ${text(m.from)}`);
      check(ge(m.depart,before.last) && ge(m.depart,min) && le(m.arrive,max),'calendar ' + m.actor);
      const road = text(m.from) + '/' + text(m.to);
      check(roads.has(key(road)),'map ' + road);
      if (Array.isArray(m.arrive)) throw Error("No method named 'op_Subtraction'.");
      const elapsed = number(scalar(m.arrive)) - number(scalar(m.depart));
      check(elapsed >= roads.get(key(road)),'duration ' + road);
      state.pos.set(actor,{site:m.to,last:m.arrive});
      track(state,m.actor);
      observe(['move',m.actor,m.from,m.to,m.depart,m.arrive,min,max]);
    }
  }
  function common(day) {
    const state = startPositions();
    move(list(g.common_moves).filter(m => le(m.arrive,day)),state,0,day);
    return state;
  }
  function positions({pos,tracked}) {
    return [...tracked.values()].sort(byName).map(actor => {
      const record = pos.get(key(actor));
      return {actor,site:record?.site ?? null,last_arrival:record?.last ?? null};
    });
  }
  function addTags(tags,obj,source,kind) {
    for (const tag of list(obj.requires))
      check(tags.has(key(tag)),source + ' requires ' + text(tag));
    const next = new Map(tags);
    for (const tag of list(obj.adds)) {
      check(!next.has(key(tag)),kind + text(tag));
      next.set(key(tag),{tag,source});
    }
    return next;
  }
  function evidence(obj,source_id) {
    return array(obj.evidence).map(e => ({
      source_id, who:e?.who ?? null, claim:e?.claim ?? null, source:e?.source ?? null,
    }));
  }
  const manifest = [], seenNodes = new Set(), seenEdges = new Set(), seenExits = new Set();
  function walk(id,tags,state,day,entry,blocksSoFar,edgesSoFar,knowledge) {
    const n = blocks.get(key(id));
    check(!blocksSoFar.some(b => same(b,id)) && le(day,n?.day),'acyclic chronological ' + id);
    seenNodes.add(key(id));
    const after = addTags(tags,n,id,'duplicate addition ');
    const here = copy(state);
    move(n.moves,here,day,n.day);
    const convoy = common(n.day);
    if (same(n.focus,'NPC-11')) {
      check(same(convoy.pos.get(key(n.focus))?.site,n.site),id + ' prisoner focus placement');
    } else {
      check(same(here.pos.get(key(n.focus))?.site,n.site),id + ' focus placement');
      track(here,n.focus);
    }
    const block_path = [...blocksSoFar,id];
    const known = [...knowledge,...evidence(n,id)];
    for (const e of outgoing(id)) {
      seenEdges.add(key(e.id));
      const next = addTags(after,e,e.id,'duplicate edge addition ');
      const branch = copy(here);
      const new_knowledge = [...known,...evidence(e,e.id)];
      const edge_path = [...edgesSoFar,e.id];
      if (blocks.has(key(e.to))) {
        move(e.moves,branch,n.day,blocks.get(key(e.to)).day);
        walk(e.to,next,branch,n.day,entry,block_path,edge_path,new_knowledge);
        continue;
      }
      const x = targets.get(key(e.to));
      check(ge(x.day,n.day) && le(x.day,6),'exit calendar ' + x.id);
      check(!seenExits.has(key(x.id)),'single route to ' + x.id);
      seenExits.add(key(x.id));
      move(e.moves,branch,n.day,x.day);
      const enemy = common(x.day);
      const at = (actor,site) => same(enemy.pos.get(actor)?.site,site);
      if (same(x.focus,'NPC-11')) check(at(key(x.focus),x.site),'exit prisoner location ' + x.id);
      else check(same(branch.pos.get(key(x.focus))?.site,x.site),'exit focus location ' + x.id);
      check(at('NPC-11','LOC-09') && at('ANT-01','LOC-09'),'enemy and captive in outer complex');
      check(at('RS-PER-03','LOC-09') && at('RS-PER-07','LOC-09') && at('RS-PER-01','LOC-01'),'workers and driver locations');
      const has = tag => next.has(tag);
      check(has('MSG01_SENT') === same(entry,'EX-002'),'MSG01 provenance');
      check(has('MSG02_SENT') === same(entry,'EX-004'),'MSG02 provenance');
      check(has('T_ISARA_CONFESSED_PART') === same(entry,'EX-004'),'Isara confession scope');
      if (same(entry,'EX-002'))
        check(!has('T_STAIRS_WORD_HEARD') && has('T_STAIRS_NEW_WITNESS'),'new source not inherited overhearing');
      check(!(has('O_MARTA_WORK_PAIR') && has('O_SEPARATED_FROM_WORKERS')),'two prisoner modes exclusive');
      check(!(has('I_GUARD_CONFESSION') && has('I_NOT_CONFESSED_TO_GUARD')),'two confession modes exclusive');
      if (has('O_MARTA_WORK_PAIR') || has('O_DANKO_REST_GRANTED'))
        check(!has('T_MIRON_WITNESS'),'prisoner perspective not transmitted');
      manifest.push({
        exit:x.id,entry,day:x.day,block_path,edge_path,
        tags:[...next.values()].sort((a,b) => byName(a.tag,b.tag)),
        tracked_positions:positions(branch),common_enemy_positions:positions(enemy),
        new_knowledge,world,status:'partial_not_terminal',
      });
    }
  }
  for (const en of entries) {
    const origins = list(op?.exit_manifest).filter(x => same(x?.exit,en.exit));
    check(origins.length === 1 && same(origins[0].port,'IN-01'),'original exit ' + en.exit);
    const tags = new Map();
    for (const tag of list(origins[0].state_tags))
      if (!tags.has(key(tag))) tags.set(key(tag),{tag,source:en.exit});
    walk(en.to,tags,startPositions(true),0,en.exit,[],[],[]);
  }
  check(seenNodes.size === nodes.length && seenEdges.size === edges.length && seenExits.size === exits.length,'coverage');
  for (const en of entries)
    check(manifest.filter(x => same(x.entry,en.exit)).length === 4,'four paths ' + en.exit);
  manifest.sort((a,b) => byName(a.exit,b.exit));
  observe(['manifest',manifest]);
  if (replace) {
    replace(g,manifest,{nodes:nodes.length,choices:edges.length,exits:exits.length,partial_paths:manifest.length,terminals:0});
  } else {
    check(count(g.exit_manifest) === manifest.length,'stored manifest count');
    check(ceq(JSON.stringify(g.exit_manifest),JSON.stringify(manifest)) === 0,'stored manifest exact reproduction');
    check(same(g.stats?.partial_paths,12) && same(g.stats?.terminals,0),'stored statistics');
  }
  write(`PASS: ${checks} assertions; ${entries.length} entry ports; ${seenNodes.size} nodes; ${seenEdges.size} choices; ${seenExits.size} nonterminal paths; 0 END.`);
}

// Формат ConvertTo-Json 7 для D26. Зберігаємо порядок первинних полів.
// Add-Member -Force вилучає дві старі властивості й додає їх у кінець.
function isoDate(value) {
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(\.\d{1,7})?(Z|[+-]\d\d:\d\d)?$/.exec(value);
  if (!match) return value;
  const [,time,fraction='',zone=''] = match;
  const date = new Date(time + (zone || 'Z'));
  if (!Number.isFinite(+date)) return value;
  const decimals = fraction.replace(/0+$/,'').replace(/^\.$/,'');
  if (!zone || zone === 'Z') return time + decimals + zone;
  const offset = -date.getTimezoneOffset();
  const local = new Date(+date + offset*60000).toISOString().slice(0,19);
  const pad = n => String(Math.abs(n)).padStart(2,'0');
  return local + decimals + (offset < 0 ? '-' : '+') + pad(Math.trunc(offset/60)) + ':' + pad(offset%60);
}
function serialize(g,manifest,stats) {
  const keep = Object.keys(g).filter(k => !/^(exit_manifest|stats)$/i.test(k));
  const fields = [...keep,'exit_manifest','stats'];
  const doc = Object.fromEntries(keep.map(k => [k,g[k]]));
  doc.exit_manifest = manifest;
  doc.stats = stats;
  // Не дозволяємо тихого обрізання вкладених полів за межею Depth 50.
  function checkDepth(value,depth) {
    if (!value || typeof value !== 'object' || value instanceof Number) return;
    if (depth > 50) throw Error('D26: перевищено глибину 50, файл не змінено.');
    for (const item of Object.values(value)) checkDepth(item,depth+1);
  }
  checkDepth(doc,0);
  const json = JSON.stringify(new Proxy(doc,{ownKeys: () => fields}),
    (_,v) => typeof v === 'string' ? isoDate(v) : v, 2);
  return Buffer.from(json.replace(/[\u0085\u2028\u2029]/g,
    c => '\\u' + c.charCodeAt(0).toString(16).padStart(4,'0')).replaceAll('\n',EOL));
}

function snapshot(root,file) {
  const name = path.join(root,file);
  const info = fs.lstatSync(name,{bigint:true});
  if (!info.isFile() || fs.lstatSync(path.dirname(name)).isSymbolicLink() ||
      (file === graph && info.nlink !== 1n))
    throw Error('Неочікуваний шлях або посилання: ' + file);
  const {dev,ino,mode,mtimeNs,ctimeNs} = info;
  return {name,mode:Number(mode)&0o777,stamp:[dev,ino,mode,mtimeNs,ctimeNs].join('/'),bytes:fs.readFileSync(name)};
}
function update(root) {
  const files = [graph,opening,canon];
  const sources = files.map(file => snapshot(root,file));
  const data = sources.map(s => s.bytes);
  const [target] = sources;
  let report;
  run(root,line => {report = line;},()=>{},data,(g,manifest,stats) => {
    const output = serialize(g,manifest,stats);
    fs.accessSync(target.name,fs.constants.W_OK);
    const tmp = path.join(path.dirname(target.name),'.D26-' + randomUUID() + '.tmp');
    const fd = fs.openSync(tmp,'wx',0o600);
    let replaced = false;
    try {
      try {
        fs.writeFileSync(fd,output);
        fs.fchmodSync(fd,target.mode);
        fs.fsyncSync(fd);
      } finally { fs.closeSync(fd); }
      const prepared = fs.readFileSync(tmp);
      if (!output.equals(prepared)) throw Error('Неповний запис D26.');
      // Повторити звичайний обхід на підготовлених байтах до заміни.
      run(root,()=>{},()=>{},[prepared,data[1],data[2]]);
      for (const [i,file] of files.entries()) {
        const current = snapshot(root,file);
        if (sources[i].stamp !== current.stamp || !current.bytes.equals(data[i]))
          throw Error('Вхід змінився під час оновлення: ' + file);
      }
      fs.renameSync(tmp,target.name);
      replaced = true;
    } finally {
      if (!replaced) fs.rmSync(tmp,{force:true});
    }
  });
  console.log(report);
}

function validate(root = projectRoot([]),write = console.log,observe = () => {}) {
  run(root,write,observe);
}
if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    if (!args.length) validate();
    else if (args.length === 1 && /^-UpdateManifest$/i.test(args[0])) update(projectRoot([]));
    else throw Error('Дозволено тільки -UpdateManifest без додаткових аргументів.');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = {validate};
