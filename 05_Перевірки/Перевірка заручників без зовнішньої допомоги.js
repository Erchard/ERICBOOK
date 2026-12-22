'use strict';
// Незалежний маршрут від первинного паспорта. У сценаріях нижче задано
// рух, склад кожної дії та напрям свідчення, а не копії кінцевих станів.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8').replaceAll('\r\n','\n');
const json = f => JSON.parse(read(f));
const digest = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
let checks = 0;
function eq(actual, expected, label) { assert.deepEqual(actual, expected, label); checks++; }
function ok(value, label) { assert.ok(value, label); checks++; }

const dir = '03_Граф/';
const file = 'Підграф заручників без зовнішньої допомоги.json';
const d = json(dir+file), book = read(dir+'Макрограф заручників без зовнішньої допомоги.md');
const audit = json(dir+'Реєстр ранніх кульмінацій.json');
const prev = json(dir+'Підграф порога й виступу.json').frontier_balance;
const [T,Q,R,S,I,V,F] = 'CH-02 NPC-11 CH-01 CH-05 ST-PER-01 ANT-01 OP-WARDEN-01'.split(' ');
const [O,W,L] = ['ST-O','ST-W','LOC-01'];
const actor = {T,Q,R,I,V,F};
const inputs = ['ST-BX003','ST-EX004'];
const stage = '8.4а.2б.5д.1';
const id = (prefix, i) => 'ST-R'+prefix+String(i+1).padStart(3,'0');
eq([d.stage,d.status,d.family,d.proposal],[stage,'candidate','FAM-03','PROP-038']);
const parent='8.4а.2б.5д';
eq(audit.packages.find(p=>p.id===parent).members,
  [inputs[0],'ST-BX012','ST-BX014','ST-BX015','ST-DX003','ST-DX011',inputs[1]]);
eq(d.entries.map(e=>e.id),inputs);
eq(d.stats,{entries:2,nodes:2,edges:4,exits:4,open_interfaces:4,conditional_local:0,
  activated_endings:0,activated_crossings:0,canon_facts:61});
eq(json('01_Канон/Факти.json').facts.length,61);
eq(json('02_Драматургія/Модель фіналів.json').endings.length,25);
eq([d.nodes.length,d.edges.length,d.exits.length,d.route_manifest.length],[2,4,4,4]);
const ids = new Set([...d.nodes,...d.edges,...d.exits].map(e=>e.id));
eq(ids.size,10);
for (const f of fs.readdirSync(path.join(root,dir)).filter(f=>/^Підграф .*\.json$/.test(f)&&f!==file)) {
  const other = json(dir+f);
  for (const key of ['nodes','edges','exits']) ok(!(other[key]||[]).some(x=>ids.has(x.id)),f+' '+key);
}

// Простежити зв’язність від зав’язки, зокрема точний вихід кожного попередника.
function follow(edge, rec) {
  const op=json(dir+"Підграф зав'язки.json"), early=json(dir+'Підграф ранніх Сходів.json');
  const o=rec.origin;
  let at=op.start;
  eq(at,'OP-001');
  eq(o.opening_exit,rec.id===inputs[0]?'EX-005':'EX-011');
  for(const [g,path,end] of [[op,o.opening_edges,o.opening_exit],[early,o.early_edges,rec.entry],
    [json(rec.source.file),o.underground_edges,rec.id],[d,[edge.id],edge.to]]) {
    if(g!==op) {
      const en=g.entries.find(e=>e.id===at);
      at=en.root??en.start;
    }
    const visited=[];
    for(const id of path) {
      visited.push(at);
      const e=g.edges.find(e=>e.id===id);
      eq(e.from??e.source,at,id);
      at=e.to??e.target;
    }
    eq(at,end);
    eq(visited,g===op?o.opening_blocks:g===early?o.early_nodes:g===d?[edge.from]:o.underground_nodes);
  }
}

const starts = [
  [5,T,'ST-AX001','ST-BE002 ST-BE011',{[T]:'detained_disarmed',[Q]:'wrists_bound_bench'},
    {weapon:'shelf_W_out_of_reach',rope:'wrists_to_bench'},'refused_reading'],
  [11,R,'ST-AX008','ST-EE005 ST-EE006',{[R]:'exit_guarded',[Q]:'wrists_bound_front'},
    {archive_copy:{holder:R,condition:'intact_working_copy_not_plate'},probe:{holder:R,condition:'basic_probe'},
      stone:'floor_W',rope:'wrists_Orest',wedge:'loose_under_bench'},'conversation_only']
];
function initial(j) {
  const en=d.entries[j], n=d.nodes[j], [day,focus,ax,path,restraint,resources,consent]=starts[j];
  const rec=audit.routes.find(x=>x.id===en.id), src=rec.source;
  eq(rec.package,parent); eq(rec.origin.underground_edges,path.split(' '));
  eq(src.file,dir+'Підграф підземних Сходів '+(j?'IIб':'I')+'.json');
  eq(en.source_file,src.file);
  const g=json(src.file), x=g.exits.find(x=>x.id===en.id), m=g.route_manifest.find(m=>m.route===en.id);
  eq([x.entry,x.day,x.focus],[ax,day,focus]); eq(m.state,x.state);
  eq(digest(x),src.exit_sha256); eq(digest(x.state),src.state_sha256); eq(digest(m),src.manifest_sha256);
  eq(en.source_exit,x); eq(en.source_manifest_sha256,src.manifest_sha256); eq(en.audit_state_sha256,src.state_sha256);
  eq([en.start,n.id,n.entry,n.day,n.focus],[id('',j),en.start,en.id,day,focus]);
  const s=structuredClone(x.state);
  eq(s.positions,{[focus]:W,[V]:W,[Q]:W,[F]:W,[I]:L});
  eq(s.condition,j?{[I]:'minor_knee_injury_able_to_walk_slowly'}:{});
  if(!j) {
    eq([s.orest,s.teren,s.arms],['captive_tethered','detained_disarmed','weapon_left_in_W']);
    s.condition[Q]='limp_T4_difficulty_rising_T5';
  } else {
    eq(s.offstage_last_seen,{[S]:{site:'LOC-05',last_seen:2}});
    eq(s.resources,{archive_copy:resources.archive_copy,probe:resources.probe});
    eq(s.resource_events,[]); eq(s.ruta,'under_supervised_admission_exit_not_free');
  }
  s.positionDays ??= Object.fromEntries(Object.keys(s.positions).map(a=>[a,day]));
  for(const p of Object.keys(s.positions)) eq(s.positionDays[p],day);
  Object.assign(s,{restraint,resources,consent,enemy_progress:[],support:'no_new_contact',
    door:'open',guard:'door_W',work:j?'boards_on_uneven_floor_bench_unsafe':'wall_marks',
    cup:j?'floor_at_Orest':'absent_from_scene',request:j?'ease_sleeve_no_work':'shoulder_stop_or_relay_refusal'});
  eq(n.state,s);
  const header='## '+n.id+' — '+n.title+'\n\n'+en.id+' · '+ax+' → '+path.replaceAll(' ',' → ')+' · T'+day+' · W';
  ok(book.includes(header+' · '+['Терен','Рута'][j]+'\n\n'+n.scene+'\n\n**'+id('E',2*j)));
  const choices=d.edges.filter(e=>e.from===n.id);
  eq(choices.length,2); eq(new Set(choices.map(e=>e.label)).size,2);
  return s;
}

// Q — Орест, F — єдиний Вартовий. Q>T означає, що Терен чує або бачить Ореста.
// Окремий сценарій визначає порядок дій та свідків, а словник — дозволені наслідки.
const friend='offer:V>T stop_or_relay:Q>T heard_terms:Q>V ';
const craft='sleeve:Q>R surface:V>R slots:R>R/sight no_order:Q>R no_answer:Q>V ';
const scripts=[
  friend+'lead:TVQ stop:Q>T kneel:TQ leg:Q>V respect_stop:T>Q divide:VFQT side_wall:Q>T',
  friend+'relay:T>V last_sight:Q>T escort:VTF WO:TF bar:FT repeat_offer:V>T/voice_only wait:T>Q/voice_only heard:Q>T/voice_only shut:V no_contact:T>T/sight',
  craft+'terms:R>V unbind:VQF drinks:Q>R lift:VR stable:V>V/touch sort:VQ declines:Q>V refuses_sort:Q>R separate:VQR test:V>R',
  craft+'decline_bench:R>V take_probe:RV pain:Q>R cuff:RQ hold_cup:Q>R aid:RQ slip:V drop:V>R carry:V>R'
];
const targets=['reach_side_wall','look_for_witness','return_slat','clear_carry_path'];
const effects={
  lead:{restraint:{[Q]:'wrists_bound_lead'},resources:{rope:'wrists_held_by_Varek'},
    consent:'support_only',orest:'assisted_walk_under_guard'},
  kneel:{orest:'seated_midroom_supported',teren:'kneeling_disarmed'},
  divide:{guard:'between_bench_and_pair',resources:{rope:'short_lead_held_by_Varek'},
    alert:'orders_separation',support:'shoulder_until_separated'},
  escort:{consent:'relay_only',orest:'tethered_bench_W',guard:'escort_to_O'},
  bar:{guard:'blocks_descent_O',teren:'detained_disarmed_O',access:{W:'outside_under_guard'}},
  shut:{door:'closed_by_Varek',alert:'isolates_Orest',support:'last_voice_before_shut'},
  unbind:{restraint:{[Q]:'free_hands_guarded'},resources:{rope:'belt_Varek'},
    consent:'lift_only',orest:'captive_free_hands_W'},
  lift:{work:'board_flat_floor_unloaded'},
  sort:{work:'slats_on_board_one_turned'},
  separate:{work:'one_slat_at_Ruta_others_on_board',alert:'tests_Ruta_between_them',
    cup:'beside_Orest_away_from_slats',support:'separated_by_Varek'},
  take_probe:{resources:{probe:{holder:V,condition:'basic_probe'}},kit:'archive_copy_only',
    alert:'probe_seized_allows_cuff'},
  cuff:{consent:'cuff_and_cup_only',orest:'captive_bound_sleeve_smoothed_W'},
  aid:{cup:'held_by_Orest_supported_by_Ruta',support:'cuff_smoothed_cup_supported'},
  slip:{resources:{wedge:'shifted_under_bench'},work:'board_one_end_down_unsafe'}
};
function replay(start,edge,i) {
  const s=structuredClone(start), script=scripts[i].split(' ');
  eq(edge.events.length,script.length,edge.id);
  function present(person,where) {
    eq(s.positions[person],where,edge.id+' '+person);
    eq(s.positionDays[person],s.day,edge.id+' дата '+person);
  }
  for(const [k,e] of edge.events.entries()) {
    const [topic,who]=script[k].split(':'), [cast,channel='direct']=who.split('/');
    if(cast.includes('>')) {
      const [source,observer]=cast.split('>').map(a=>actor[a]);
      eq([e.type,e.topic,e.source,e.observer,e.channel,e.day],['knowledge',topic,source,observer,channel,s.day]);
      present(source,e.source_site); present(observer,e.site); ok(e.fact.length>18);
      if(channel==='voice_only') {
        eq([e.source_site,e.site].sort(),[O,W]);
        eq([s.door,s.guard],['open','blocks_descent_O']);
      } else if(topic==='no_contact') {
        eq([e.source_site,e.site,s.door],[O,O,'closed_by_Varek']);
      } else eq([e.source_site,e.site],[W,W]);
      const {type,...record}=e; s.knowledge_events.push(record);
      if(source===Q && [T,R,S].includes(observer))
        s.orest_observations.push({observer,day:s.day,site:e.source_site,kind:topic});
      continue;
    }
    const people=[...cast].map(a=>actor[a]);
    if(topic==='WO') {
      eq(e,{type:'move',from:W,to:O,depart:s.day,arrive:s.day,actors:[T,F]});
      eq([s.guard,s.door],['escort_to_O','open']);
      for(const p of people) { present(p,W); s.positions[p]=O; }
      continue;
    }
    const site=topic==='bar'?O:W;
    eq(e,{type:'act',topic,day:s.day,site,actors:people,changes:effects[topic]},topic);
    for(const p of people) present(p,site);
    if(people.includes(V)) s.enemy_progress.push(topic);
    if(topic==='take_probe') {
      eq(s.resources.probe.holder,R);
      s.resource_events.push({resource:'probe',from:R,to:V,condition:'basic_probe',
        day:11,site:W,reason:'умова доступу до рукава',after_moves:0});
    }
    if(topic==='slip') eq([s.resources.probe.holder,s.resources.wedge],[V,'loose_under_bench']);
    if(topic==='lift') eq([s.restraint[Q],s.resources.stone],['free_hands_guarded','floor_W']);
    if(topic==='kneel') eq(s.resources.rope,'wrists_held_by_Varek');
    for(const [key,value] of Object.entries(effects[topic])) {
      if(typeof value==='object') Object.assign(s[key],value);
      else s[key]=value;
    }
  }
  s.next=targets[i];
  for(const key of ['condition','plate','gate','inner_anchor','outer_anchor','throat','practice',
    'author_unknown','C_access','source','arms','offstage_last_seen','guide','source_knowledge_inherited'])
    eq(s[key],start[key],edge.id+' '+key);
  for(const site of ['P','C','G']) eq(s.access[site],start.access[site]);
  eq(s.gate,'not_opened'); eq(s.plate.verified,false);
  return s;
}

const seeds=inputs.map((_,j)=>initial(j));
const routes=d.edges.map((edge,i)=>{
  const j=Math.floor(i/2), entry=inputs[j], start=seeds[j], focus=start.focus;
  const origin=audit.routes.find(r=>r.id===entry).source;
  const out=d.exits[i], m=d.route_manifest[i];
  const day=j?11:5;
  follow(edge,audit.routes.find(r=>r.id===entry));
  eq([edge.id,edge.from,edge.to,edge.entry,edge.day,edge.focus,edge.terminal],
    [id('E',i),id('',j),id('X',i),entry,day,focus,false]);
  const state=replay(start,edge,i);
  eq(state.day,day); eq(out.state,state,edge.id+' паспорт');
  eq([out.id,out.entry,out.day,out.focus,out.title,out.price],[edge.to,entry,day,focus,edge.label,edge.price]);
  eq([out.kind,out.status,out.development_target,out.next],['interface','pending_review',targets[i],
    '8.4а.2б.5к.6']);
  eq([out.terminal,out.candidate_ending,out.active_ending,out.active_crossing],[false,null,null,null]);
  ok(out.remaining_requirements.length>=3);
  eq(m,{route:out.id,entry,origin_manifest_sha256:origin.manifest_sha256,origin_state_sha256:origin.state_sha256,
    node_path:[edge.from],edge_path:[edge.id],day,state,terminal:false,candidate_ending:null});
  ok(book.includes('**'+edge.id+' — '+edge.label+' → '+out.id+'**\n\n'+edge.action+'\n\nЦіна. '+edge.price+'\n\nДалі. '+out.objective));
  return state;
});
eq(new Set(routes.map(digest)).size,4);
for(const [i,len] of [[0,3],[2,5]]) eq(d.edges[i].events.slice(0,len),d.edges[i+1].events.slice(0,len));
const [a,b,c,h]=routes;
eq([a.positions[T],a.guard,a.orest_observations.at(-1).kind],[W,'between_bench_and_pair','side_wall']);
eq([b.positions[T],b.positions[F],b.positions[Q],b.positions[V],b.door],[O,O,W,W,'closed_by_Varek']);
eq([b.orest_observations.at(-1).kind,b.knowledge_events.at(-2).channel],['heard','voice_only']);
for(const s of [a,b]) eq([s.condition[T],s.resources.weapon],[undefined,'shelf_W_out_of_reach']);
for(const s of [c,h]) {
  eq([s.resources.archive_copy.holder,s.resources.stone,s.guard],[R,'floor_W','door_W']);
  eq(s.positions,{[R]:W,[V]:W,[F]:W,[Q]:W,[I]:L});
}
eq([c.resources.probe.holder,c.resources.rope,c.resource_events.length],[R,'belt_Varek',0]);
eq([h.resources.probe.holder,h.resources.rope,h.resource_events.length],[V,'wrists_Orest',1]);
eq(d.frontier_balance,{open_before:prev.open_frontier,original_open_developed:inputs.length,
  original_open_remaining:prev.original_open_remaining-inputs.length,prior_new_open:prev.prior_new_open+prev.new_open,
  new_open:routes.length,open_frontier:prev.open_frontier-inputs.length+routes.length,
  prior_conditional_local:prev.conditional_local_total,new_conditional_local:0,conditional_local_total:prev.conditional_local_total});
eq([d.frontier_balance.open_frontier,d.frontier_balance.original_open_remaining],[79,42]);
console.log('PASS: '+checks+' перевірок, 2 точні входи, 4 траси від OP-001. 79 відкритих + 2 умовні, 0 активних END/X.');
