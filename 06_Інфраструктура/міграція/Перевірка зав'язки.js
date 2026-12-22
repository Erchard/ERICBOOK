'use strict';
// №09. Граф зав’язки 8.2. Відтворені стани не залежать від маніфесту.
const {
  compare, text, keyOf, list, count, truth, scalarEqual, match, equal, sorted,
  uniqueCount, number, integer, readJson, roadRows, projectRoot
} = require('./Читання PowerShell.js');

const exclusions = [
  ['T_CHOICE_SHADOW','T_CHOICE_RESCUE','T_OFFSTAGE_PROTECT_ATTEMPT'],
  ['DRAFT_SHARED_EARLY','DRAFT_SHARED_LATER','DRAFT_NOT_YET_SHARED'],
  ['MSG01_SENT','MSG02_SENT'],
  ['I_DISCLOSED_ROLE','I_ROLE_WITHHELD'],
];
const implications = {
  T_STAIRS_WORD_HEARD: ['T_CHOICE_SHADOW'],
  MSG01_SENT: ['T_LOCAL_GROUP_HELPED','T_CHOICE_RESCUE'],
  MSG02_SENT: ['T_CHOICE_SHADOW','T_STAIRS_WORD_HEARD','T_SHADOW_LOST'],
  MSG01_AT_LOC04_RELAY: ['MSG01_SENT'],
  MSG01_AT_LOC05_RELAY: ['MSG01_AT_LOC04_RELAY'],
  MSG01_AT_LOC05: ['MSG01_AT_LOC04_RELAY'],
  MSG01_AT_LOC06: ['MSG01_AT_LOC05_RELAY'],
  MSG01_AT_LOC07: ['MSG01_AT_LOC06'],
  ILAR_REPORT_KNOWN: ['MSG01_AT_LOC04'],
  LADA_REPORT_KNOWN: ['MSG01_AT_LOC06'],
  BOREN_REPORT_KNOWN: ['MSG01_AT_LOC07'],
  R_S_REPORT_KNOWN: ['MSG01_AT_LOC05'],
  R_S_STAIRS_CLUE: ['SOURCE01_SEEN','R_ANOMALY_OBSERVED'],
  T_KNOWS_ISARA_CLAIM: ['I_DISCLOSED_ROLE'],
  LADA_AT_LOC07: ['LADA_TRAVEL_FROM_LOC06','LADA_REPORT_KNOWN','LADA_HANDOFF_AVAILABLE'],
};
const minimum = {
  MSG01_AT_LOC04: 2, MSG01_AT_LOC04_RELAY: 2, MSG01_AT_LOC05: 4, MSG01_AT_LOC05_RELAY: 4,
  MSG01_AT_LOC06: 5, MSG01_AT_LOC07: 7, REFUGEE_WITNESS_AT_LOC06: 6, LADA_AT_LOC07: 8,
};

const includes = (values, v) => values.some(x => scalarEqual(x, v));
// @($items.id) у PS дає один null і для відсутньої, і для порожньої колекції.
const ids = items => count(items) ? list(items).map(x => x?.id) : [null];
const joined = items => list(items).map(text).join('|');
const key = v => {
  if (v == null) throw Error('Value cannot be null. (Parameter \'key\')');
  return keyOf(v);
};
// Порівняння PS за типом лівого операнда, зокрема для числових рядків.
function ordered(a, b, direction) {
  if (Array.isArray(a)) return a.filter(x => ordered(x,b,direction));
  if (a == null || b == null) return direction === 'le' ? a == null : b == null;
  const sign = direction === 'le' ? 1 : -1;
  if (typeof a === 'string') return sign * compare(a,text(b)) <= 0;
  if (Number.isNaN(number(b))) {
    const type = Number.isInteger(a) ? 'Int64' : 'Double';
    throw Error(`Cannot convert value "${text(b)}" to type "System.${type}".`);
  }
  return sign * number(a) <= sign * number(b);
}
function floor(value) {
  if (Array.isArray(value)) throw Error('Cannot find an overload for "Floor".');
  const n = number(value ?? 0);
  if (Number.isNaN(n)) throw Error(`Cannot convert value "${text(value)}" to type "System.Double".`);
  return Math.floor(n);
}
function elapsed(end, start) {
  if (end && typeof end === 'object') throw Error("No method named 'op_Subtraction'.");
  const days = number(end ?? 0) - number(start ?? 0);
  if (Number.isNaN(days)) throw Error('Cannot convert value for subtraction to type "System.Int32".');
  return days;
}
function pattern(value, re, negate = false) {
  const test = v => re.test(text(v)) !== negate;
  return Array.isArray(value) ? value.filter(test) : test(value);
}

function validate(root = projectRoot([]), write = console.log, observe = () => {}) {
  let assertions = 0;
  function check(pass, label) {
    if (Array.isArray(pass)) throw Error('Cannot convert "System.Object[]" to type "System.Boolean" for condition.');
    observe(['check', Boolean(pass), label]);
    if (!pass) throw Error('FAIL: ' + label);
    assertions++;
  }
  function sameIds(a, b, label) {
    check(a.length === b.length, label + ' count mismatch');
    const other = sorted(b.filter(v => v != null));
    const items = sorted(a.filter(v => v != null));
    check(items.length === other.length && items.every((v,i) => equal(v, other[i])), label + ' values mismatch');
  }
  const g = readJson(root, "03_Граф/Підграф зав'язки.json");
  const f = readJson(root, '03_Граф/Передумови макрографа.json');
  const c = readJson(root, '01_Канон/Персонажі.json');
  const v = readJson(root, '02_Драматургія/Нова модель подій.json');
  const canon = readJson(root, '01_Канон/Факти.json');
  const actors = [...ids(c?.characters), ...ids(v?.antagonist), ...ids(v?.supporting)];
  const blocks = list(g?.nodes), ports = list(g?.exits), edges = list(g?.edges);
  const nodes = new Map(), exits = new Map();
  const all = [...ids(blocks), ...ids(edges), ...ids(ports)];
  check(all.length === uniqueCount(all), 'duplicate ID');
  check(blocks.length === 14 && ports.length === 18 && edges.length === 31, 'unexpected counts');
  check(equal(g.start,'OP-001') && equal(g.status,'candidate_opening_subgraph_8_2'), 'start/status');
  check(match(g.stats?.complete_endings,0), 'opening must not invent complete endings');
  sameIds(list(g.fixed_world_events).map(x => x?.event), ['NEW-EV-01','NEW-EV-02','NEW-EV-03'], 'fixed world events');

  for (const n of blocks) {
    nodes.set(key(n.id), n);
    check(includes(actors,n.pov) && truth(pattern(n.location,/^LOC-\p{Nd}+$/iu)), 'unknown person/location ' + n.id);
    check(truth(ordered(n.start_order,n.end_order,'le')) && equal(floor(n.start_order), n.day_start) &&
      equal(floor(n.end_order), n.day_end), 'invalid day/order ' + n.id);
    for (const event of list(n.context_events)) check(includes(ids(v?.events),event), 'unknown event ' + text(event));
    check([n.scene,n.emotion,n.boundary].every(truth), 'empty scene ' + n.id);
    observe(['node',n.id,n.pov,n.location,n.start_order,n.end_order,n.day_start,n.day_end]);
  }
  for (const p of ports) {
    exits.set(key(p.id), p);
    check(includes(ids(f?.entry_ports),p.port) && truth(match(p.port,'IN-06',true)), 'bad early entry port ' + p.id);
    check(!truth(p.terminal) && equal(p.status,'interface_pending_next_package'), 'exit presented as ending ' + p.id);
    check(includes(actors,p.focus) && includes(ids(blocks),p.from), 'exit actor/source ' + p.id);
    const source = nodes.get(key(p.from));
    check(equal(p.location,source?.location) && equal(p.day,source?.day_end), 'exit location/day changed ' + p.id);
    check(truth(p.entry) && truth(p.carry) && count(p.requires) > 0, 'empty exit ' + p.id);
  }
  const families = [];
  for (const p of ports) {
    const group = families.find(x => equal(x.name,p.port));
    if (group) group.size++;
    else families.push({name:p.port, size:1});
  }
  sameIds(families.map(x => x.name), ['IN-01','IN-02','IN-03','IN-04','IN-05'], 'five early ports');
  for (const e of edges) {
    const source = nodes.get(key(e.from));
    check(source && (nodes.has(key(e.to)) || exits.has(key(e.to))), 'unresolved edge ' + e.id);
    check(includes(['action','perspective','action_then_pov'],e.kind), 'bad edge kind ' + e.id);
    if (equal(e.kind,'perspective')) check(match(e.actor,'reader'), 'perspective actor ' + e.id);
    else check(match(e.actor,source.pov), 'decision actor differs from current focus ' + e.id);
    check(truth(e.label) && truth(e.reason), 'missing reader choice ' + e.id);
    check(pattern(e.label,/якщо (ви|раніше|читали|записали|обрали)/iu,true), 'conditional reader choice ' + e.id);
    const target = nodes.get(key(e.to));
    if (target) check(ordered(target.start_order,source.end_order,'ge'), 'chronology reversal ' + e.id);
    else check(match(exits.get(key(e.to)).from,e.from), 'exit source mismatch ' + e.id);
    observe(['edge',e.id,e.from,e.to,e.kind,e.actor]);
  }
  const outgoing = id => edges.filter(e => equal(e.from,id));
  const incoming = id => edges.filter(e => equal(e.to,id)).length;
  for (const n of blocks) {
    check(incoming(n.id) === (equal(n.id,g.start) ? 0 : 1), 'opening joins/orphan ' + n.id);
    const size = outgoing(n.id).length;
    check(size >= 2 && size <= 3, 'invalid choice count ' + n.id);
  }
  for (const p of ports) check(incoming(p.id) === 1, 'unreachable or merged exit ' + p.id);
  write('PASS: structural IDs, 2–3 choices per block, five early entry ports, all references, no premature TIME entry or terminal final.');

  function requireTags(required, state, where) {
    for (const tag of list(required)) check(state.has(key(tag)), `missing ${text(tag)} at ${where}`);
  }
  function update(obj, state) {
    const next = new Map(state);
    for (const tag of list(obj.removes)) {
      check(next.has(key(tag)), `cannot remove absent ${text(tag)} at ${obj.id}`);
      next.delete(key(tag));
    }
    for (const tag of list(obj.adds)) {
      check(!next.has(key(tag)), `duplicated state event ${text(tag)} at ${obj.id}`);
      next.set(key(tag),tag);
    }
    return next;
  }
  function knowledge(state, value, where) {
    const day = integer(value);
    observe(['state',where,day,[...state.values()]]);
    for (const group of exclusions) {
      const present = group.filter(t => state.has(t));
      check(present.length <= 1, `mutually exclusive flags ${present.join(', ')} at ${where}`);
    }
    for (const [tag, required] of Object.entries(implications))
      if (state.has(tag)) requireTags(required,state,where + ' / ' + tag);
    for (const [tag, earliest] of Object.entries(minimum))
      if (state.has(tag)) check(day >= earliest, `premature arrival ${tag} at ${where}`);
  }

  const seen = new Set(), routes = new Map(), manifest = list(g.exit_manifest);
  function walk(id, state, path, edgePath) {
    check(!includes(path,id), 'cycle ' + id);
    check(!seen.has(key(id)), 'unexpected merge ' + id);
    seen.add(key(id));
    if (exits.has(key(id))) {
      const p = exits.get(key(id));
      requireTags(p.requires,state,id);
      knowledge(state,p.day,id);
      observe(['route',id,p.port,p.focus,p.location,p.day,path,edgePath,[...state.values()]]);
      const matches = manifest.filter(r => equal(r?.exit,id));
      // Where-Object дає скаляр для одного збігу та колекцію для кількох.
      const field = name => matches.length === 1 ? matches[0][name] : matches.flatMap(r => list(r[name]));
      check(matches.length && equal(field('port'),p.port), 'manifest missing ' + id);
      check(equal(joined(field('block_path')),joined(path)), 'manifest block path mismatch ' + id);
      check(equal(joined(field('edge_path')),joined(edgePath)), 'manifest edge path mismatch ' + id);
      sameIds(list(field('state_tags')), [...state.values()], 'manifest state ' + id);
      routes.set(key(id),path);
      return;
    }
    const n = nodes.get(key(id));
    requireTags(n.requires,state,id);
    const after = update(n,state);
    knowledge(after,n.day_end,id);
    for (const e of outgoing(id)) {
      requireTags(e.requires,after,e.id);
      const next = update(e,after);
      const day = nodes.has(key(e.to)) ? nodes.get(key(e.to)).day_start : exits.get(key(e.to)).day;
      knowledge(next,day,e.id);
      walk(e.to,next,[...path,id],[...edgePath,e.id]);
    }
  }
  walk(g.start,new Map(),[],[]);
  check(seen.size === blocks.length + ports.length, 'disconnected opening nodes or exits');
  check(routes.size === manifest.length && routes.size === 18, 'partial path count');

  // Для естафети потрібен саме цей відрізок, без пошуку коротшого обходу.
  const links = new Map();
  for (const [,a,b,raw] of roadRows(root)) {
    const days = integer(raw);
    links.set(a + '|' + b,days);
    links.set(b + '|' + a,days);
    observe(['road',a,b,days]);
  }
  const stops = list(g.messages).filter(m => equal(m?.id,'MSG-01')).flatMap(m => list(m.stops));
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i-1], b = stops[i];
    const leg = text(a?.site) + '|' + text(b?.site);
    check(links.has(key(leg)), 'message route missing map leg ' + leg);
    const days = links.get(key(leg));
    observe(['leg',leg,a.day,b.day,days]);
    check(elapsed(b.day,a.day) >= days, 'message travels too quickly ' + leg);
  }
  const start = nodes.get('OP-009')?.day_end, finish = nodes.get('OP-012')?.day_start;
  const required = links.get('LOC-06|LOC-07');
  check(elapsed(finish,start) >= (required ?? 0), 'Lada travel too fast');
  observe(['Lada',start,finish,required]);
  sameIds(manifest.map(r => r?.exit),ids(ports),'route manifest exits');
  check(count(canon?.facts) === 61, 'canonical fact count');
  write('PASS: 14 opening blocks, 31 choice edges, 18 nonterminal exits; 18 unique partial paths, zero merges, zero cycles.');
  write('PASS: every possible entry state meets all visible choice requirements; 18 exit-tag snapshots match traversal; knowledge flags, contradictory route states, and physical relay timing verified.');
  for (const {name,size} of families.sort((a,b) => compare(a.name,b.name))) write(`${name}: ${size} exit variant(s)`);
  write(`PASS: ${assertions} structural/state/chronological assertions.`);
  write('LIMITATION: Candidate opening only. No full END reaches yet, no final paragraph count, no exact clock or validated complete physical/magical state. All later events must be connected and checked in future packages.');
}

if (require.main === module) {
  try { validate(projectRoot(process.argv.slice(2))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = {validate};
