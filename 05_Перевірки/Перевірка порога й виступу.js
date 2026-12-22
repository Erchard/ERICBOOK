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
const file = 'Підграф порога й виступу.json';
const d = json(dir+file), book = read(dir+'Макрограф порога й виступу.md');
const audit = json(dir+'Реєстр ранніх кульмінацій.json');
const prev = json(dir+'Підграф визволення зі Сходів II.json').frontier_balance;
const [T,Q,R,S,I,V,F] = 'CH-02 NPC-11 CH-01 CH-05 ST-PER-01 ANT-01 OP-WARDEN-01'.split(' ');
const [O,W,G,P,L] = 'ST-O ST-W ST-G ST-P LOC-01'.split(' ');
// Q — Орест, I — Орися, F — єдина засвідчена форма, L — Рудна Брама.
const actor = {T,Q,R,S,I,V,F}, site = {O,W,G,P,L};
const inputs = ['ST-BX002','ST-BX005','ST-BX006','ST-BX013','ST-DX005'];
const stage = '8.4а.2б.5ґ';
const id = (prefix, i) => 'ST-Q'+prefix+String(i+1).padStart(3,'0');
eq([d.stage,d.status,d.family,d.proposal],[stage,'candidate','FAM-03','PROP-037']);
eq(audit.packages.find(p=>p.id===stage).members,inputs);
eq(d.entries.map(e=>e.id),inputs);
eq(d.stats,{entries:5,nodes:5,edges:10,exits:10,open_interfaces:10,conditional_local:0,
  activated_endings:0,activated_crossings:0,canon_facts:61});
eq(json('01_Канон/Факти.json').facts.length,61);
eq(json('02_Драматургія/Модель фіналів.json').endings.length,25);
ok(read('01_Канон/Карта локацій.md').includes('| LOC-01 | LOC-09 | 1 |'));
eq([d.nodes.length,d.edges.length,d.exits.length,d.route_manifest.length],[5,10,10,10]);
const ids = new Set([...d.nodes,...d.edges,...d.exits].map(e=>e.id));
eq(ids.size,25);
for (const f of fs.readdirSync(path.join(root,dir)).filter(f=>/^Підграф .*\.json$/.test(f)&&f!==file)) {
  const other = json(dir+f);
  for (const key of ['nodes','edges','exits']) ok(!(other[key]||[]).some(x=>ids.has(x.id)),f+' '+key);
}

// Позиції на вході, зокрема єдина форма F, провідниця I і віхар Q.
// Розподіл речей та пута з нових кадрів перевіряємо окремо від успадкованого.
const starts = [
  [4,T,'ST-AX001','ST-BE001 ST-BE010',{[T]:G,[Q]:W,[V]:P,[F]:P,[I]:O},
    {[T]:'free',[Q]:'bench_W'},{pack:T},'scout_only'],
  [5,T,'ST-AX002','ST-BE003 ST-BE013',{[T]:O,[Q]:P,[V]:P,[F]:W,[I]:L},
    {[T]:'free',[Q]:'wrists_bound_front'},{},'no_bargain'],
  [5,T,'ST-AX002','ST-BE003 ST-BE014',{[T]:P,[Q]:P,[V]:P,[F]:P,[I]:L},
    {[T]:'detained_disarmed',[Q]:'wrists_bound_front'},
    {weapon:'P_under_Varek_control',wedge:'under_prop_P',rope:'wrists_Orest'},'mechanical_only_if_both_agree'],
  [11,R,'ST-AX012','ST-BE007 ST-BE021',{[R]:G,[S]:O,[Q]:G,[V]:G,[F]:G,[I]:O},
    {[R]:'under_guard',[Q]:'wrists_bound_front'},{copy:S,backup:S,calibrated_kit:R,sheet:R},'escort_or_report_only'],
  [10,S,'ST-AX005','ST-DE006 ST-DE007 ST-DE009',{[R]:P,[S]:O,[Q]:P,[V]:P,[F]:P,[I]:L},
    {[R]:'detained',[Q]:'wrists_bound_front'},{copy:S,probe:R,field_kit:R},'refused_frame_confirmation']
];
function initial(j) {
  const en=d.entries[j], n=d.nodes[j], [day,focus,ax,path,positions,restraint,resources,consent]=starts[j];
  const rec=audit.routes.find(x=>x.id===en.id), src=rec.source;
  eq(rec.package,stage); eq(rec.origin.underground_edges,path.split(' '));
  eq(src.file,dir+'Підграф підземних Сходів '+(j===4?'IIа':'I')+'.json');
  eq(en.source_file,src.file);
  const g=json(src.file), x=g.exits.find(x=>x.id===en.id), m=g.route_manifest.find(m=>m.route===en.id);
  eq([x.entry,x.day,x.focus],[ax,day,focus]); eq(m.state,x.state);
  eq(digest(x),src.exit_sha256); eq(digest(x.state),src.state_sha256); eq(digest(m),src.manifest_sha256);
  eq(en.source_exit,x); eq(en.source_manifest_sha256,src.manifest_sha256); eq(en.audit_state_sha256,src.state_sha256);
  eq([en.start,n.id,n.entry,n.day,n.focus],[id('',j),en.start,en.id,day,focus]);
  const s=structuredClone(x.state);
  eq(s.positions,positions); eq(s.condition,j===1?{[T]:'forearm_contusion'}:{});
  if(j<3) s.condition[Q]='limp_observed_T4_no_recovery_confirmed';
  s.positionDays ??= Object.fromEntries(Object.keys(positions).map(a=>[a,day]));
  Object.assign(s,{restraint,resources,consent,enemy_progress:[],support:'no_new_contact'});
  eq(n.state,s);
  const header='## '+n.id+' — '+n.title+'\n\n'+en.id+' · '+ax+' → '+path.replaceAll(' ',' → ')+' · T'+day+' · '+positions[focus].slice(-1);
  ok(book.includes(header+' · '+['Терен','Терен','Терен','Рута','Сейра'][j]+'\n\n'+n.scene+'\n\n**'+id('E',2*j)));
  const choices=d.edges.filter(e=>e.from===n.id);
  eq(choices.length,2); eq(new Set(choices.map(e=>e.label)).size,2);
  return s;
}

// GW:T — перехід G→W. Назва:VQ — дія за участі Варека й Ореста.
// Назва:Q>T — від Ореста до Терена. Через межу кімнат канал обов’язковий.
const show='PG:VQ GW:VQ show_terrace:VQF';
const relocate='seize_probe:VRQF PG:VQRF GW:VQRF display_Ruta:VQRF last_inside:Q>R refusal:R>V';
const scripts=[
  'GW:T space_for_two:T>Q request_escort:Q>T WO:T relay_bench:T>I/report shelter:I>T wait_shelter:TI PG:VF GW:VF unheard_sign:QVF OL:I appeal:I',
  'rocking_board:V>T/sight_G_P PG:F catch_pack:FT PG:V search:VFT name_demand:V>T',
  'leave_view:T '+show+' refuse_alone:VQF OL:T frame:I meet_guide:I>T route_P:T>I/report model:TI',
  show+' offer:V>T/threshold hurt_arm:T>Q/threshold slacken:QVF speak_here:Q>T/threshold',
  'loosen:VQT permission:Q>T brace:TQV gap:Q>V/sight take_wedge:VQTF',
  'fear:T>Q reject:Q>T threat:V>T isolate:TVQF PG:T PG:F pin:FT lose_wedge:VQ fall:V>Q',
  'chip:Q>R rubbing:RV GW:VQRF seated:Q>R guard_door:VQFR WO:R hand_sheet:RS chip_report:R>S/report seat_report:R>I/report compare:S>R cover:IS no_reading:R>V/threshold demands_reader:V>R/threshold',
  'support_step:Q>R GP:RQVF block_return:VFQR gap_seen:R>R/sight beside:Q>R limit:I>S OL:SI testimony_W:SI last_W:S>I/report',
  'past_turn:S '+relocate+' OL:S frame:I two_names:S>I/report receive:I>S trail_foot:IS',
  'watch:S '+relocate+' visible_Ruta:R>S/threshold call_name:S>R/threshold companion:S>V/threshold relay_inside:R>S/threshold_report pull_back:VRF leave_now:R>S/voice_only step_back:S'
];
const targets=['verify_meeting_shelter','answer_during_search','carry_two','first_word_W','stop_trimming',
  'bring_friend_back','check_backup','verify_door','find_climber','departure_exposed'];
const changesAllowed=['access','resources','restraint','alert','support','consent','guide','kit','ruta','seyra','teren','orest','outer_anchor','throat'];
// Контроль передавання навіть у разі однаково зміненого паспорта й маніфесту.
const itemChanges = {
  search:{pack:'on_Teren_opened_by_Varek'}, loosen:{rope:V}, take_wedge:{wedge:V},
  lose_wedge:{wedge:'lost_below_P'}, rubbing:{sheet:'rubbing_with_Ruta'},
  hand_sheet:{sheet:S}, seize_probe:{probe:V}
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
      if(channel==='sight_G_P') eq([e.source_site,e.site],[P,G]);
      else if(['threshold','threshold_report','voice_only'].includes(channel)) eq([e.source_site,e.site].sort(),[O,W]);
      else eq(e.source_site,e.site);
      const {type,...record}=e; s.knowledge_events.push(record);
      if(source===Q && [T,R,S].includes(observer))
        s.orest_observations.push({observer,day:s.day,site:e.source_site,kind:topic});
      continue;
    }
    const people=[...cast].map(a=>actor[a]);
    eq(e.actors,people);
    if(/^[OWGPL]{2}$/.test(topic)){
      const from=site[topic[0]],to=site[topic[1]],arrive=s.day+Number(to===L);
      eq(e,{type:'move',from,to,depart:s.day,arrive,actors:people});
      if(people.includes(Q)){
        ok(people.includes(V)); eq(s.restraint[Q],'wrists_bound_front');
      }
      for(const person of people) {
        present(person,from); s.positions[person]=to; s.positionDays[person]=arrive;
      }
      s.day=arrive;
    } else if(topic==='frame'){
      eq(e,{type:'frame',actors:[I],site:L,day:s.day}); eq(s.positions[I],L); eq(s.positionDays[I],s.day-1);
      present(s.focus,L); s.positionDays[I]=s.day;
    } else {
      eq([e.type,e.topic,e.day],['act',topic,s.day]);
      for(const person of people) present(person,e.site);
      if(people.includes(V)) s.enemy_progress.push(topic);
      eq(e.changes.resources,itemChanges[topic],topic+' носій');
      if(topic==='unheard_sign') eq([s.positions[T],s.positions[I]],[O,O]);
      if(topic==='display_Ruta') eq([s.resources.probe,s.resources.copy,s.positions[S]],[V,S,O]);
      if(topic==='show_terrace') eq(s.teren,i===2?'out_of_sight':'free_if_present');
      if(topic==='block_return') eq([s.resources.sheet,s.positions[S],s.positions[I]],[R,O,O]);
      if(topic==='hand_sheet') eq([s.resources.sheet,e.site],['rubbing_with_Ruta',O]);
      if(topic==='seize_probe') eq([s.resources.probe,e.site],[R,P]);
      if(topic==='brace') eq([s.restraint[Q],s.resources.wedge],['free_hands_guarded','under_prop_P']);
      if(topic==='lose_wedge') eq([s.positions[T],s.positions[F],s.restraint[T]],[G,G,'pinned']);
      for(const [key,value] of Object.entries(e.changes)){
        ok(changesAllowed.includes(key),topic+' '+key);
        if(['access','resources','restraint'].includes(key)){
          for(const part in value) ok(Object.hasOwn(s[key],part),part);
          Object.assign(s[key],value);
        } else {
          ok(typeof value==='string' && Object.hasOwn(s,key)); s[key]=value;
        }
      }
    }
  }
  s.next=targets[i];
  for(const key of ['condition','plate','gate','inner_anchor','practice','author_unknown','C_access','physical_door_P_C','source','arms'])
    eq(s[key],start[key],edge.id+' '+key);
  eq(s.access.C,start.access.C);
  if(i!==7) for(const key of ['throat','outer_anchor']) eq(s[key],start[key]);
  if(i<2||i===6) eq(s.access.P,'seen_from_G_not_reached');
  eq(s.gate,'not_opened'); eq(s.plate.verified,false);
  return s;
}

const seeds=inputs.map((_,j)=>initial(j));
const routes=d.edges.map((edge,i)=>{
  const j=Math.floor(i/2), entry=inputs[j], start=seeds[j], focus=start.focus;
  const origin=audit.routes.find(r=>r.id===entry).source;
  const out=d.exits[i], m=d.route_manifest[i];
  const day=[5,4,6,5,5,5,11,12,11,10][i];
  eq([edge.id,edge.from,edge.to,edge.entry,edge.day,edge.focus,edge.terminal],
    [id('E',i),id('',j),id('X',i),entry,day,focus,false]);
  const state=replay(start,edge,i);
  eq(state.day,day); eq(out.state,state,edge.id+' паспорт');
  eq([out.id,out.entry,out.day,out.focus,out.title,out.price],[edge.to,entry,day,focus,edge.label,edge.price]);
  eq([out.kind,out.status,out.development_target,out.next],['interface','pending_review',targets[i],
    '8.4а.2б.5к.5'+(i<4?'а':i<6?'б':'в')]);
  eq([out.terminal,out.candidate_ending,out.active_ending,out.active_crossing],[false,null,null,null]);
  ok(out.remaining_requirements.length>=3);
  eq(m,{route:out.id,entry,origin_manifest_sha256:origin.manifest_sha256,origin_state_sha256:origin.state_sha256,
    node_path:[edge.from],edge_path:[edge.id],day,state,terminal:false,candidate_ending:null});
  ok(book.includes('**'+edge.id+' — '+edge.label+' → '+out.id+'**\n\n'+edge.action+'\n\nЦіна. '+edge.price+'\n\nДалі. '+out.objective));
  return state;
});
eq(new Set(routes.map(digest)).size,10);
eq(routes.map(s=>s.consent),['withholds_names','withholds_friend_name','declines_grooves',
  'talk_only_in_sight','joint_mechanical_only','both_refused','answer_from_O_only',
  'assisted_step_refused_kit','refused_probe_instruction','refused_probe_instruction']);
const [a,b,c,h,e,f,g,u,v,w]=routes;
eq([a.positions[I],a.positionDays[I],a.positionDays[T],a.positionDays[Q],a.orest],[L,5,4,4,'tethered_guard_at_bench']);
eq([a.support,a.guide,a.alert],['workshop_asked_no_recruits','offers_to_shelter_only','suspects_listener']);
eq([b.positions[T],b.positions[Q],b.positions[F],b.resources.pack,b.restraint[Q]],[G,W,G,'on_Teren_opened_by_Varek','bench_W']);
eq([c.positions[T],c.positionDays[Q],c.orest_observations.at(-1).kind,c.guide],
  [L,5,'last_direct_live_P_before_retreat','declines_return']);
eq([h.positions[T],h.positions[Q],h.restraint[Q],h.orest_observations.at(-1).kind],[O,W,'wrists_bound_slack_held','speak_here']);
eq([c.condition[T],h.condition[T],f.condition[T]],['forearm_contusion','forearm_contusion',undefined]);
eq([e.resources.wedge,e.resources.rope,e.restraint[Q],e.consent],[V,V,'free_hands_guarded','joint_mechanical_only']);
eq([f.resources.wedge,f.restraint[Q],f.positions[T],f.positions[Q]],['lost_below_P','wrists_bound_front',G,P]);
for(const s of [e,f]) eq([s.resources.weapon,s.arms],['P_under_Varek_control','weapon_confiscated_at_P']);
eq(g.resources,{copy:S,backup:S,calibrated_kit:R,sheet:S});
eq([g.positions[R],g.positions[Q],g.positions[S],g.support],[O,W,O,'archive_copy_and_rubbing_together']);
eq([u.positions[R],u.resources.sheet,u.outer_anchor,u.positionDays[R],u.positionDays[S],u.positions[I]],
  [P,R,'seen_gap_not_tested',11,12,L]);
eq(u.orest_observations.filter(x=>x.observer===S).at(-1).kind,'last_direct_live_W');
eq(d.edges[2].events.slice(1,4),d.edges[3].events.slice(0,3));
eq(d.edges[8].events.slice(1,7),d.edges[9].events.slice(1,7));
eq(d.edges[8].action.split('\n\n')[1],d.edges[9].action.split('\n\n')[1]);
for(const s of [v,w]){
  eq(s.resources,{copy:S,probe:V,field_kit:R});
  eq([s.positionDays[Q],s.positions[Q],s.positions[R],s.positions[F]],[10,W,W,W]);
  eq(s.orest_observations.filter(x=>x.observer===S).at(-1).kind,'last_direct_live_P');
}
eq([v.positions[S],v.positionDays[I],v.support,v.alert],[L,11,'names_relayed_LOC01','guards_workroom']);
eq([w.positions[S],w.positionDays[I],w.support,w.alert],[O,10,'first_warning_only','saw_companion_not_copy']);
eq(d.frontier_balance,{open_before:prev.open_frontier,original_open_developed:inputs.length,
  original_open_remaining:prev.original_open_remaining-inputs.length,prior_new_open:prev.prior_new_open+prev.new_open,
  new_open:routes.length,open_frontier:prev.open_frontier-inputs.length+routes.length,
  prior_conditional_local:prev.conditional_local_total,new_conditional_local:0,conditional_local_total:prev.conditional_local_total});
eq([d.frontier_balance.open_frontier,d.frontier_balance.original_open_remaining],[77,44]);
console.log('PASS: '+checks+' перевірок, 5 точних входів, 10 відтворених трас. 77 відкритих + 2 умовні, 0 активних END/X.');
