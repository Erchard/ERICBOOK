'use strict';
// Відтворення від первинного виходу, окремо від збережених станів та маніфестів.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const root = path.resolve(__dirname,'..'), graph = '03_Граф/';
const read = file => fs.readFileSync(path.join(root,file),'utf8').replace(/\r\n/g,'\n');
const json = file => JSON.parse(read(file));
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
let checks = 0;
function eq(a,b,msg) { assert.deepStrictEqual(a,b,msg); checks++; }
function ok(x,msg) { assert.ok(x,msg); checks++; }

const file = 'Підграф визволення зі Сходів II.json', d = json(graph+file);
const book = read(graph+'Макрограф визволення зі Сходів II.md');
const audit = json(graph+'Реєстр ранніх кульмінацій.json');
const prior = json(graph+'Підграф визволення зі Сходів I.json');
const [T,Q,R,S,I,V,F] = 'CH-02 NPC-11 CH-01 CH-05 ST-PER-01 ANT-01 OP-WARDEN-01'.split(' ');
const [W,O,G,L] = 'ST-W ST-O ST-G LOC-01'.split(' ');
const inputs = ['ST-BX008','ST-EX010'];
eq([d.stage,d.status,d.family],['8.4а.2б.5г.2','candidate','FAM-03']);
eq(d.entries.map(x=>x.id),inputs);
eq(audit.packages.find(p=>p.id==='8.4а.2б.5г').members,[...prior.entries.map(e=>e.id),...inputs]);
eq(d.stats,{entries:2,nodes:2,edges:4,exits:4,open_interfaces:4,conditional_local:0,
  activated_endings:0,activated_crossings:0,canon_facts:61});
eq(json('01_Канон/Факти.json').facts.length,61);
eq(json('02_Драматургія/Модель фіналів.json').endings.length,25);
eq([d.nodes.length,d.edges.length,d.exits.length,d.route_manifest.length],[2,4,4,4]);
const ids = new Set([...d.nodes,...d.edges,...d.exits].map(n=>n.id));
eq(ids.size,10);
for(const f of fs.readdirSync(path.join(root,graph)).filter(f=>/^Підграф .*\.json$/.test(f)&&f!==file)){
  const other=json(graph+f);
  for(const key of ['nodes','edges','exits']) ok(!(other[key]||[]).some(n=>ids.has(n.id)),f+' '+key);
}
ok(read('01_Канон/Карта локацій.md').includes('| LOC-01 | LOC-09 | 1 |'));
const chronology = [
  'terms bench hands_open backed_refusal demand cord_demand',
  'wipe wiped separate led_to_threshold move remeasure new_measure',
  'untie round_rock saved_by_free_hands seize numbers rebind move interrogate post_again demand_site',
  'wants_help step_out take_rope last_O out_of_sight move order_call lure move frame shoulder report_O report_O watch_offer limits'
];
// Хто може засвідчити подію, від кого і де. У W після повороту Рути немає.
const channels = [
  [[T,Q,W],[Q,T,W],[T,V,W]],
  [[T,Q,W],[T,Q,W],[Q,V,G]],
  [[R,Q,O],[V,R,O],[R,Q,W],[R,V,W]],
  [[R,Q,O],[R,Q,O],[Q,V,W],[R,S,L],[I,R,L],[S,R,L],[R,I,L]]
];
const trips = [
  [], [[W,G,5,5,[V,Q]]], [[O,W,10,10,[V,Q,R,F]]],
  [[O,W,10,10,[V,Q,F]],[O,L,10,11,[R]]]
];
const cast = {
  terms:[V,F,T,Q],bench:[V,T,Q,F],demand:[V,T,Q],wipe:[Q,T,F],separate:[V,F,T,Q],
  remeasure:[V,Q],untie:[R,Q],round_rock:[V,F,R,Q],seize:[V,R,Q,F],rebind:[V,Q],
  interrogate:[V,F,Q,R],step_out:[Q,V,F],take_rope:[V,Q,R,F],out_of_sight:[R],
  order_call:[V,Q,F],watch_offer:[I,S,R]
};
const targets = ['joint_refusal_at_bench','separated_measure_at_G','question_over_seized_note','verify_bend_before_approach'];
function replay(start,edge,i){
  const s=structuredClone(start);
  eq(edge.events.map(e=>e.topic||e.type),chronology[i].split(' '),edge.id+' order');
  const heard=[],moved=[];
  function present(who,site){
    eq(s.positions[who],site,who+' site'); eq(s.positionDays[who],s.day,who+' date');
  }
  for(const e of edge.events){
    if(e.type==='move'){
      moved.push([e.from,e.to,e.depart,e.arrive,e.actors]);
      eq(e.depart,s.day); ok(e.why.length>20);
      for(const who of e.actors) present(who,e.from);
      if(e.actors.includes(Q)){
        eq(s.restraint[Q],'wrists_bound_led'); ok(e.actors.includes(V));
        ok(s.condition[Q].startsWith('exhausted')); ok([W,O].includes(e.from));
      }
      if(e.to===L) eq(s.ruta,'past_bend_O');
      for(const who of e.actors) { s.positions[who]=e.to; s.positionDays[who]=e.arrive; }
      if(s.resources.measuring_cord && e.actors.includes(V)) s.resources.measuring_cord.site=e.to;
      s.day=e.arrive;
      continue;
    }
    eq(e.day,s.day);
    if(e.type==='frame'){
      eq([i,e.site,e.day,e.actors],[3,L,11,[I,S]]); present(R,L);
      for(const a of e.actors){eq(s.positions[a],L);eq(s.positionDays[a],10);s.positionDays[a]=11;}
    } else if(e.type==='knowledge'){
      const {type,...k}=e;
      present(k.observer,k.site); present(k.source,k.site);
      heard.push([k.observer,k.source,k.site]); ok(k.fact.length>20);
      s.knowledge_events.push(k);
      if(k.source===Q && [T,R].includes(k.observer))
        s.orest_observations.push({observer:k.observer,day:s.day,site:k.site,kind:k.topic});
    } else {
      eq(e.type,'act'); eq(e.actors,cast[e.topic]); ok(e.detail.length>20);
      for(const a of e.actors) present(a,e.site);
      if(e.actors.includes(V)) s.enemy_progress.push(e.topic);
      if(e.topic==='round_rock') eq(s.restraint[Q],'hands_free');
      if(e.topic==='step_out') eq(s.restraint[Q],'wrists_bound_mobile');
      if(e.topic==='seize') {
        eq(s.resources.pocket_note.holder,R); eq(e.site,O);
        eq(e.changes.resources.pocket_note,{holder:V,condition:'dry_partial_repeat_measurement'});
      }
      if(e.topic==='rebind') eq(s.restraint[Q],'hands_free');
      if(e.topic==='order_call') eq(s.ruta,'past_bend_O');
      for(const [key,value] of Object.entries(e.changes)){
        if(['orest','teren','ruta','kit','guide','consent','alert'].includes(key)){
          ok(typeof value==='string' && Object.hasOwn(s,key)); s[key]=value;
        } else {
          ok(['resources','access','condition','restraint'].includes(key),key+' mutable');
          if(key==='resources') ok(['wipe','seize'].includes(e.topic));
          for(const part of Object.keys(value)) ok(Object.hasOwn(s[key],part));
          s[key]={...s[key],...value};
        }
      }
      if(e.topic==='untie') eq(s.restraint[Q],'hands_free');
      if(e.topic==='wipe') eq(s.resources.bench_scale.condition,'charcoal_smeared_repeatable');
    }
  }
  eq(heard,channels[i]); eq(moved,trips[i]); s.next=targets[i];
  for(const key of ['plate','gate','practice','inner_anchor','outer_anchor','throat','C_access','author_unknown'])
    eq(s[key],start[key],edge.id+' '+key);
  eq(s.access.P,start.access.P);eq(s.access.C,start.access.C);
  eq(s.condition,start.condition);eq(s.gate,'not_opened');eq(s.plate.verified,false);
  if(i>=2) for(const key of ['field_case','archive_copy','probe'])
    eq(s.resources[key],{holder:'lost_slope',condition:'unavailable'});
  return s;
}

const routes=[];
for(const [j,en] of d.entries.entries()){
  const rec=audit.routes.find(r=>r.id===en.id), meta=rec.source;
  eq(en.source_file,graph+'Підграф підземних Сходів '+(j?'IIб':'I')+'.json');
  eq(en.source_file,meta.file);
  const old=json(en.source_file), src=old.exits.find(x=>x.id===en.id);
  const manifest=old.route_manifest.find(x=>x.route===en.id);
  eq(src,en.source_exit);eq(hash(src),meta.exit_sha256);eq(hash(src.state),meta.state_sha256);
  eq(hash(manifest),meta.manifest_sha256);eq(en.source_manifest_sha256,meta.manifest_sha256);
  eq(en.audit_state_sha256,meta.state_sha256);
  eq(rec.origin.underground_edges,j?['ST-EE013','ST-EE014']:['ST-BE004','ST-BE016']);
  eq([src.entry,src.day,src.focus],j?['ST-AX010',10,R]:['ST-AX002',5,T]);
  const s=structuredClone(src.state);
  if(!j) {
    eq(s.orest,'unbound_blocked_in_W');
    s.positionDays=Object.fromEntries(Object.keys(s.positions).map(a=>[a,5]));
    s.resources={bench_scale:{site:W,condition:'charcoal_intact'},measuring_cord:{holder:V,site:W}};
  } else {
    eq(s.orest,'escaped_post_not_rescued_wrists_bound_hiding_O');
    eq(s.condition[S],'shoulder_injury_needs_rest');eq(s.resources.pocket_note.holder,R);
  }
  s.condition[Q]='exhausted_can_walk';
  s.restraint=j?{[R]:'hidden_free',[Q]:'wrists_bound_mobile'}:{[T]:'cornered',[Q]:'unbound_cornered'};
  s.consent=j?'offers_surrender_if_Ruta_leaves':'refuses_anchor_identification';
  s.enemy_progress=[];
  const seed=en.initial_state.knowledge_events.at(-1);
  eq([seed.observer,seed.source,seed.topic,seed.site,seed.day],[s.focus,Q,j?'warning':'marks',j?O:W,s.day]);
  ok(seed.fact.length>25);s.knowledge_events.push(seed);
  eq(s,en.initial_state);
  const n=d.nodes.find(n=>n.id===en.start);
  eq(n.id,'ST-N00'+(j+1));eq(n.entry,en.id);eq(n.state,s);eq([n.day,n.focus],[s.day,s.focus]);
  ok(book.includes('## '+n.id+' — '+n.title));ok(book.includes(n.scene));
  const choices=d.edges.filter(e=>e.from===n.id);
  eq(choices.length,2);eq(new Set(choices.map(e=>e.label)).size,2);
  for(const [k,e] of choices.entries()){
    const i=2*j+k, suffix='00'+(i+1);
    eq([e.id,e.entry,e.to,e.focus,e.terminal],['ST-NE'+suffix,en.id,'ST-NX'+suffix,s.focus,false]);
    const out=d.exits.find(x=>x.id===e.to), m=d.route_manifest.find(x=>x.route===e.to);
    const state=replay(s,e,i);routes.push(state);
    eq(out.state,state,e.id+' independent replay');
    eq([out.day,e.day,out.focus,out.entry,out.title,out.price],[state.day,state.day,s.focus,en.id,e.label,e.price]);
    eq([out.kind,out.status,out.development_target,out.next],['interface','pending_review',targets[i],'8.4а.2б.5к.4']);
    eq([out.terminal,out.active_ending,out.candidate_ending,out.active_crossing],[false,null,null,null]);
    ok(out.remaining_requirements.length>=3);
    eq(m,{route:e.to,entry:en.id,origin_manifest_sha256:meta.manifest_sha256,origin_state_sha256:meta.state_sha256,
      node_path:[n.id],edge_path:[e.id],day:state.day,state,terminal:false,candidate_ending:null});
    ok(book.includes('**'+e.id+' — '+e.label+' → '+out.id+'**\n\n'+e.action+'\n\nЦіна. '+e.price+'\n\nДалі. '+out.objective));
  }
}
const [a,b,c,h]=routes;
eq(a.restraint,{[T]:'tied_to_bench',[Q]:'guarded_hands_free'});
eq(a.resources.bench_scale.condition,'charcoal_intact');eq(a.consent,'joint_custody_no_mark_confirmed');
eq(b.restraint,{[T]:'guarded_no_ties',[Q]:'wrists_bound_led'});
eq([b.positions[F],b.positions[T],b.positions[V],b.positions[Q],b.resources.measuring_cord.site],[W,W,G,G,G]);
eq(b.resources.bench_scale.site,W);eq(b.consent,'refuses_to_identify_anchor_G');
eq([c.restraint[Q],h.restraint[Q]],['wrists_bound_post','wrists_bound_post']);
eq(c.consent,'forced_return_refuses_location');
eq([c.positions[V],c.positions[F],c.positions[Q],c.positions[R]],[W,W,W,W]);
eq([h.positions[V],h.positions[F],h.positions[Q],h.positions[R]],[W,W,W,L]);
eq([c.kit,h.kit],['no_note_probe_lost','pocket_repeat_note_only_probe_lost']);
eq([a.orest,b.orest,c.orest,h.orest],['captive_hands_free_W','captive_seated_G','captive_post_W','captive_post_W_last_T10']);
eq([a.teren,b.teren,c.restraint[R],h.restraint[R]],['captive_bench_W','detained_wall_W','detained_no_ties','free']);
eq([a.access.G,b.access.G,c.access.G,h.access.G],['unverified','first_slab_only_Varek_Orest','not_crossed_by_Ruta','not_crossed_by_Ruta']);
eq([c.ruta,c.resources.pocket_note.holder,c.positionDays[S]],['captive_W_unbound',V,10]);
eq([h.ruta,h.resources.pocket_note.holder,h.guide],['free_LOC01_with_note',R,'conditional_lookout_offer_only']);
eq([h.positionDays[Q],h.positionDays[V],h.positionDays[F],h.positionDays[S],h.positionDays[I]],[10,10,10,11,11]);
eq(h.consent,'refused_call_no_cooperation');eq(h.orest_observations.at(-1).kind,'last_O');
eq(new Set(routes.map(hash)).size,4);
const prev=prior.frontier_balance, count=d.exits.length;
eq(d.frontier_balance,{open_before:prev.open_frontier,original_open_developed:inputs.length,
  original_open_remaining:prev.original_open_remaining-inputs.length,prior_new_open:prev.prior_new_open+prev.new_open,
  new_open:count,open_frontier:prev.open_frontier-inputs.length+count,prior_conditional_local:prev.conditional_local_total,
  new_conditional_local:0,conditional_local_total:prev.conditional_local_total});
eq(d.frontier_balance.open_frontier,72);
console.log('PASS: '+checks+' перевірок, 2 точні входи, 4 відтворені відкриті траси, 0 активних END/X, 72 відкриті + 2 умовні.');
