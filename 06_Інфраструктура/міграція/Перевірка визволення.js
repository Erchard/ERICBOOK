'use strict';
// №07. Два варіанти кожного контакту успадковують один стан і рухаються окремо.
const {
  compare, text, list, count, truth, sorted, uniqueCount, number, readJson, projectRoot,
  parseNumber, scalar, same, ceq, key, array, ge, le,
} = require('./Читання PowerShell.js');

const roads = new Set(['LOC-01/LOC-09','LOC-09/LOC-01','LOC-01/LOC-02','LOC-02/LOC-01']);
const props = (items,name) => list(items).map(x => x?.[name]);
const inside = (v,items) => list(items).some(x => same(x,v));
const joined = values => sorted(list(values).filter(x => x != null)).join(',');
const setEqual = (a,b) => ceq(joined(a),joined(b)) === 0;
const matches = (value,re) => truth(Array.isArray(value) ? value.filter(x=>re.test(text(x))) : re.test(text(value)));
const length = v => v == null ? 0 : v.length ?? 1;
const snapshot = positions => [...positions.values()].sort((a,b)=>compare(text(a.actor),text(b.actor)));
// Як у PowerShell, оновлення значення в таблиці зберігає написання першого ключа.
function put(positions,actor,site,last_arrival) {
  const k = key(actor);
  positions.set(k,{actor:positions.get(k)?.actor ?? actor,site,last_arrival});
}
function validate(root = projectRoot([]),write = console.log,observe = () => {}) {
  const load = file => readJson(root,file,{preserveKeys:true,parseNumber});
  const g = load('03_Граф/Підграф визволення.json');
  const prior = load('03_Граф/Підграф переслідування.json');
  const end = load('02_Драматургія/Модель фіналів.json');
  const canon = load('01_Канон/Факти.json');
  let checks = 0;
  function check(ok,why) {
    checks++;
    observe(['check',truth(ok),why]);
    if (!truth(ok)) throw Error('FAIL: '+why);
  }
  function move(moves,pos,min,max) {
    for (const m of array(moves)) {
      const actor = m?.actor;
      const old = pos.get(key(actor));
      check(!!old,'unknown traveler '+text(actor));
      check(same(old.site,m.from),'origin '+text(actor)+' '+text(m.from));
      check(ge(m.depart,old.last_arrival) && ge(m.depart,min) && le(m.arrive,max),'time '+text(actor));
      const road = text(m.from)+'/'+text(m.to);
      check(roads.has(key(road)),'map '+road);
      if (Array.isArray(m.arrive)) throw Error('System.Object[] does not contain a method named op_Subtraction');
      check(number(scalar(m.arrive))-number(scalar(m.depart)) >= 1,'duration '+road);
      put(pos,actor,m.to,m.arrive);
      observe(['move',actor,m.from,m.to,m.depart,m.arrive,min,max]);
    }
  }
  const nodes = list(g?.nodes), branches = list(g?.branches), links = list(g?.links);
  check(count(canon?.facts) === 61,'canon count including MAG-011');
  check(nodes.length === 12 && branches.length === 24 && count(g.pending) === 2,'package cardinality');
  check(setEqual(props(nodes,'entry'),props(prior?.exits,'id')),'all 12 previous interfaces');
  check(uniqueCount(props(nodes,'id')) === 12 && uniqueCount(props(branches,'id')) === 24,'unique nodes and choices');

  // Граф перевіряємо до читання заявлених шляхів рішень.
  const adj = new Map(), vertices = new Set(), visited = new Set(), leaves = new Set();
  for (const l of links) {
    const from = key(l?.from);
    vertices.add(from);
    vertices.add(key(l.to));
    if (!adj.has(from)) adj.set(from,[]);
    const edges = adj.get(from);
    check(!inside(l.to,props(edges,'to')),'duplicate link '+text(l.from)+' '+text(l.to));
    edges.push(l);
  }
  function dfs(id,stack) {
    check(!inside(id,stack),'cycle at '+id);
    const k = key(id);
    visited.add(k);
    observe(['dfs',id,stack]);
    if (!adj.has(k)) leaves.add(k);
    else for (const l of adj.get(k)) dfs(text(l.to),[...stack,id]);
  }
  for (const n of nodes) dfs(text(n.id),[]);
  check(visited.size === vertices.size && leaves.size === 24,'coverage of all graph vertices and leaves');

  const manifest = [];
  for (const n of nodes) {
    const source = list(prior.exit_manifest).filter(s => same(s?.exit,n.entry));
    check(source.length === 1,'unique predecessor '+text(n.entry));
    const src = source[0];
    check(le(src.day,n.day) && same(n.day,6),'contact chronology '+n.id);
    for (const req of list(n.requires))
      check(inside(req,props(src.tags,'tag')),'requirement '+text(req)+' '+n.id);
    const pos = new Map();
    for (const a of [...array(src.tracked_positions),...array(src.common_enemy_positions)]) {
      const old = pos.get(key(a?.actor));
      if (old) check(same(old.site,a.site),'consistent inherited actor '+a.actor);
      put(pos,a.actor,a.site,a.last_arrival);
    }
    if (!pos.has('RS-PER-04')) put(pos,'RS-PER-04','LOC-01',3);
    move(n.advance,pos,src.day,6);
    const at = actor => pos.get(key(actor))?.site;
    for (const actor of list(n.team))
      check(same(at(actor),'LOC-09'),'contact team location '+actor+' '+n.id);
    check(same(at(n.focus),n.site),'focus whereabouts '+n.id);
    for (const actor of ['NPC-11','ANT-01','OP-WARDEN-01','RS-PER-03','RS-PER-07'])
      check(same(at(actor),'LOC-09'),'captor/captive whereabouts '+actor);
    check(length(n.prep)>100 && length(n.knowledge)>40 && length(n.motive)>40,'scene content '+n.id);
    const options = branches.filter(b => same(b.from,n.id));
    check(options.length === 2 && uniqueCount(props(options,'label')) === 2,'two distinct decisions '+n.id);
    check(count(adj.get(key(n.id))) === 2,'two choice links '+n.id);
    for (const b of options) {
      check(same(b.focus,n.focus) && same(b.day,7) && same(b.site,'LOC-09'),'decision actor and day '+b.id);
      check(length(b.action)>100 && length(b.result)>70 && length(b.reflection)>50,'causal scenes '+b.id);
      const path = list(b.path);
      check(same(path[0],n.id) && inside(path.at(-1),[...leaves]),'path endpoints '+b.id);
      for (let i=0;i<path.length-1;i++) {
        const from = path[i], to = path[i+1], links = adj.get(key(from)) ?? [];
        const matches = links.filter(l => same(l.to,to) && same(l.route,b.id));
        check(matches.length === 1,'declared path link '+text(from)+' '+text(to));
        const l = matches[0];
        if (!i) check(same(l.kind,'choice') && same(l.actor,n.focus) && same(l.label,b.label),'choice wording '+b.id);
        else check(same(l.kind,'continuation') && links.length === 1,'consequence link '+from);
      }
      const bp = new Map(pos);
      const site = actor => bp.get(actor)?.site;
      const common = {
        route:b.id,entry:n.entry,opening_entry:src.entry ?? null,prior_blocks:src.block_path ?? null,
        prior_edges:src.edge_path ?? null,inherited_tags:src.tags ?? null,path:b.path,
        contact_positions:snapshot(bp),new_contact_knowledge:n.knowledge,
      };
      if (same(b.kind,'bargain')) {
        const s = b.state ?? {};
        check(path.length === 3 && inside(b.interface,props(g.pending,'id')) && b.terminal == null,'pending bargain not terminal '+b.id);
        check([s.orests_status,s.marta,s.danko].every(v=>same(v,'alive_captive')),'no bargain release');
        check(same(s.plate,'not_confirmed') && same(s.replacement,'not_demonstrated') &&
          same(s.deal,'proposal_only') && same(s.gate,'not_opened'),'no bargain resource invented');
        check(same(s.throat,'not_collapsed_confirmed') && same(s.warden,'with_varek'),'no import of rescue collapse');
        check(same(b.status,'interface_pending'),'scope');
        manifest.push({...common,result_scene:b.result,last_state:s,interface:b.interface,status:b.status});
        continue;
      }
      const {crisis:c={},flight:f={},resolution:r={},terminal:t={}} = b;
      check(path.length === 5 && same(t?.id,path.at(-1)),'terminal path '+b.id);
      check(inside(b.ending,props(end?.endings,'id')),'ending catalogue '+text(b.ending));
      check(same(c?.day,7) && same(f?.day,9) && same(r?.day,11) && same(t.day,11),'explicit two-day retreat');
      check(same(c.varek,'P') && same(c.warden,'P') && same(c.throat,'collapsed'),'physical obstruction');
      check(same(c.marta,'O_alive') && same(c.danko,'O_alive_weak'),'worker survival at crisis');
      check(same(c.plate,'not_confirmed') && same(c.tuning,'not_completed') && same(c.gate,'not_opened'),'no completed gate');
      const partial = same(b.kind,'partial'), sacrifice = same(b.kind,'sacrifice');
      const group = [...array(n.team),'RS-PER-03','RS-PER-07'];
      if (!partial) group.push('NPC-11');
      check(setEqual(group,c.group_out),'exit group manifest '+b.id);
      check(setEqual(group,props(f.moves,'actor')),'retreat group '+b.id);
      check(list(f.moves).every(m => same(m.from,'LOC-09') && same(m.to,'LOC-01') &&
        same(m.depart,7) && same(m.arrive,9)),'first retreat leg exact');
      move(f.moves,bp,7,9);
      if (sacrifice) check(same(site('NPC-11'),'LOC-01') && matches(f.scene,/помирає при Теренові/iu),'death physically confirmed in Rudna');
      if (partial) check(same(site('NPC-11'),'LOC-09'),'captivity not teleported');
      const refuge = snapshot(bp);
      const onward = group.filter(a => !(sacrifice && same(a,'NPC-11')));
      if (!inside('RS-PER-04',onward)) onward.push('RS-PER-04');
      check(setEqual(onward,props(r.moves,'actor')),'onward group '+b.id);
      check(list(r.moves).every(m => same(m.from,'LOC-01') && same(m.to,'LOC-02') &&
        same(m.depart,9) && same(m.arrive,11)),'second retreat leg exact');
      move(r.moves,bp,9,11);
      const world = t.truth ?? {};
      check(['RS-PER-03','RS-PER-07','RS-PER-04','CH-02'].every(a=>same(site(a),'LOC-02')),'safe arrival group');
      check(same(site('ANT-01'),'LOC-09') && same(site('OP-WARDEN-01'),'LOC-09') &&
        same(world.throat,'blocked_through_T11'),'enemy not teleported');
      check(same(t.site,'LOC-02') && truth(t.immediate_rescue_closed) && truth(t.terminal_candidate),'closed current attempt');
      check(same(world.gate,'not_opened') && same(world.plate,'not_confirmed') && same(world.replacement,'none_demonstrated_here')
        && same(world.full_tuning,'not_completed'),'local outcome not global victory');
      if (sacrifice) {
        check(same(b.ending,'END-02') && !truth(t.active) && same(b.status,'conditional_magic'),'magic conditional');
        check(same(world.orest,'dead_confirmed_T9') && same(site('NPC-11'),'LOC-01') &&
          same(world.frame,'inaccessible_under_debris'),'death and disrupted physical access');
        check(matches(b.conditional,/OPEN-013/i),'open mechanics');
      } else if (partial) {
        check(same(b.ending,'END-03') && truth(t.active) && same(world.orest,'alive_captive_author_T11_last_seen_alive_T7')
          && same(site('NPC-11'),'LOC-09'),'partial rescue state');
        check(matches(t.character_knowledge,/невідомий/iu),'reader and character knowledge distinct');
      } else {
        check(same(b.ending,'END-01') && truth(t.active) && same(world.orest,'alive_safe_Kleniv')
          && same(site('NPC-11'),'LOC-02'),'complete rescue state');
      }
      manifest.push({...common,crisis:c,refuge_positions:refuge,final_positions:snapshot(bp),terminal:t,status:b.status ?? null});
    }
  }
  const statuses = value => manifest.filter(m => same(m.status,value)).length;
  const endings = value => branches.filter(b => same(b.ending,value)).length;
  check(manifest.length === 24 && uniqueCount(props(manifest,'route')) === 24,'24 unique partial/full paths');
  check(statuses('candidate_local_terminal') === 20,'20 local candidate terminal paths');
  check(statuses('conditional_magic') === 2,'2 conditional terminal paths');
  check(statuses('interface_pending') === 2,'2 pending interfaces');
  check(endings('END-01') === 12 && endings('END-03') === 8 && endings('END-02') === 2,'real ending counts');
  manifest.sort((a,b) => compare(a.route,b.route));
  observe(['manifest',manifest]);
  check(count(g.route_manifest) === 24,'manifest count');
  check(ceq(JSON.stringify(g.route_manifest),JSON.stringify(manifest)) === 0,'manifest exact reproduction');
  write(`PASS: ${checks} assertions; 12 entries; 24 choices; ${vertices.size} vertices; ${links.length} links; 20 local candidate terminal paths (12 END-01, 8 END-03); 2 conditional END-02; 2 pending CX for END-04.`);
  write('LIMIT: macrograph candidate only; no proof of engineering/magic, final literary length, or complete FAM-01. END-02 inactive pending OPEN-013.');
}

if (require.main === module) {
  try {
    if (process.argv.length !== 2) throw Error('JS-04а: лише читання без параметрів.');
    validate();
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = {validate};
