'use strict';
// Node.js, без зовнішніх залежностей. Виконувати з будь-якого каталогу.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const digest = (v) => crypto.createHash('sha256').update(JSON.stringify(v), 'utf8').digest('hex');
const ptr = (o, p) => p.split('/').slice(1).reduce((v, k) => v[k], o);
let passed = 0;
const eq = (a, b, m) => { assert.deepStrictEqual(a, b, m); passed++; };
const ok = (v, m) => { assert.ok(v, m); passed++; };
const graph = '03_Граф/';
const audit = read(graph + 'Реєстр ранніх кульмінацій.json');
const early = read(graph + 'Підграф ранніх Сходів.json');
const opening = read(graph + "Підграф зав'язки.json");
const endingModel = read('02_Драматургія/Модель фіналів.json');
const crossModel = read(graph + 'Передумови макрографа.json');
const parts = ['I', 'IIа', 'IIб', 'III', 'IV'].map(k => graph + 'Підграф підземних Сходів ' + k + '.json');
const source = new Map(parts.map(p => [p, read(p)]));
const all = parts.flatMap(p => source.get(p).exits.map(x => x.id));
eq(audit.source_files, parts, 'source partitions');
eq(parts.map(p=>source.get(p).exits.length), [16,12,12,12,8], 'partition totals');
eq(audit.routes.map(x => x.id).sort(), all.sort(), 'exact complete partition');
eq(audit.routes.length, 60, 'all 60');
eq(new Set(audit.routes.map(x=>x.id)).size, 60, 'unique records');
eq(new Set(audit.routes.map(x=>x.entry)).size, 16, 'all 16 roots');
eq([...new Set(audit.routes.map(x=>x.entry))].sort(), early.exits.map(x=>x.id).sort(), 'no missing early root');
eq(read('01_Канон/Факти.json').facts.length, 61, 'canon baseline');
eq(endingModel.endings.length, 25, 'ending baseline');
const expected = {
 'б':'DX001 DX002 DX007 JX006','в':'JX005 JX008','г':'BX001 BX007 BX008 EX010',
 'ґ':'BX002 BX005 BX006 BX013 DX005','д':'BX003 BX012 BX014 BX015 DX003 DX011 EX004',
 'е':'EX007 FX002 FX005 FX007 FX010','є':'FX011 FX012',
 'ж':'BX011 DX004 DX008 DX009 EX001 FX001 FX004 FX008',
 'з':'JX001 JX002 JX003 JX004 JX007','и':'DX006 DX010 EX002 EX006 EX009 EX012 EX008',
 'і':'BX004 BX010 BX016 EX005 FX006 EX011 FX003 FX009','ї':'DX012 EX003','й':'BX009'
};
eq(audit.packages.map(p=>p.id.slice(-1)), Object.keys(expected), 'work sequence');
eq(audit.packages.flatMap(p=>p.members).sort(), all, 'each route assigned once');
for (const p of audit.packages) {
 eq(p.members, expected[p.id.slice(-1)].split(' ').map(id=>'ST-'+id), p.id+' exact membership');
 eq(p.kind, p.id.endsWith('й')?'conditional_review':'development', p.id+' type');
 ok(p.guard.length>30 && p.title.length>10, p.id+' unique scope');
}
const verifyPath = (nodes, edges, ids, eids, exit, label) => {
 eq(ids.length, eids.length, label+' edge/node count');
 for (let i=0;i<eids.length;i++) {
  ok(nodes.find(n=>n.id===ids[i]), label+' node '+ids[i]);
  const e=edges.find(e=>e.id===eids[i]);
  ok(e, label+' edge '+eids[i]);
  eq(e.from??e.source, ids[i], label+' source');
  eq(e.to??e.target, ids[i+1]||exit, label+' destination');
 }
};
const byID = new Map(audit.routes.map(x=>[x.id,x]));
for (const a of audit.routes) {
 const d=source.get(a.source.file);
 ok(d,a.id+' valid source');
 const x=ptr(d,a.source.exit_pointer),m=ptr(d,a.source.manifest_pointer),s=x.state,o=m.origin_manifest;
 eq(x.id,a.id,a.id+' source exit'); eq(m.route,a.id,a.id+' source manifest');
 eq(x.entry,m.entry,a.id+' source entry'); eq(a.entry,x.entry,a.id+' audit entry');
 eq(a.day,x.day,a.id+' day'); eq(m.day,x.day,a.id+' manifest day');
 eq(a.title,x.title,a.id+' title'); eq(a.price,x.price,a.id+' price'); eq(a.focus,x.focus,a.id+' focus');
 eq(a.source_kind,x.kind,a.id+' kind'); eq(a.source_status,x.status,a.id+' status');
 eq(a.source_candidate,x.candidate_ending||x.ending||null,a.id+' candidate');
 eq(m.state,s,a.id+' exit state = manifest'); eq(digest(s),a.source.state_sha256,a.id+' exact state hash');
 eq(digest(x),a.source.exit_sha256,a.id+' exact exit hash'); eq(digest(m),a.source.manifest_sha256,a.id+' exact manifest hash');
 eq(o,early.route_manifest.find(z=>z.route===a.entry),a.id+' early origin exact');
 eq(o.opening_manifest,opening.exit_manifest.find(z=>z.exit===o.entry),a.id+' opening origin exact');
 eq(a.origin,{opening_exit:o.opening_manifest.exit,opening_blocks:o.opening_manifest.block_path,opening_edges:o.opening_manifest.edge_path,early_entry:o.entry,early_nodes:o.node_path,early_edges:o.edge_path,underground_nodes:m.node_path,underground_edges:m.edge_path},a.id+' path index');
 verifyPath(d.nodes,d.edges,m.node_path,m.edge_path,a.id,a.id+' underground');
 verifyPath(early.nodes,early.edges,o.node_path,o.edge_path,a.entry,a.id+' early');
 const k=['positions','condition','plate','access','orest','gate','inner_anchor','outer_anchor','practice'];
 for (const key of k) { ok(Object.hasOwn(a.physical_snapshot,key),a.id+' required '+key); eq(a.physical_snapshot[key],s[key],a.id+' '+key); }
 for (const [key,value] of Object.entries(a.physical_snapshot)) eq(value,s[key],a.id+' no inference '+key);
 for (const key of ['positionDays','lastSeenPositions','last_seen_positions','offstage_last_seen','restraint','resources','kit','kit_inherited','proof','core','physical_door_P_C','contract']) {
  eq(Object.hasOwn(a.physical_snapshot,key),Object.hasOwn(s,key),a.id+' preserve optional '+key);
 }
 eq(a.source.knowledge_fields,Object.keys(s).filter(k=>/knowledge|observations|unknown|^source$/.test(k)),a.id+' knowledge links');
 eq(a.source.causal_fields,Object.keys(s).filter(k=>/event|proof|contract/.test(k)),a.id+' evidence links');
 eq(x.terminal,false,a.id+' source nonterminal'); eq(a.terminal,false,a.id+' no terminal');
 eq(a.activated_ending,null,a.id+' no ending'); eq(a.crossing_status,'unproven',a.id+' no crossing');
 eq(a.targets_status,'questions_for_development_not_edges',a.id+' target status');
 eq(audit.packages.find(p=>p.members.includes(a.id)).id,a.package,a.id+' correct package');
 ok(a.challenge.length>55,a.id+' actionable challenge');
 ok(a.focus_targets.length>=1 && a.focus_targets.length<=3,a.id+' prioritised targets');
 eq(new Set(a.focus_targets).size,a.focus_targets.length,a.id+' no duplicate target');
 for (const t of a.focus_targets) {
  if(t.startsWith('END-')) ok(endingModel.endings.some(e=>e.id===t&&e.family==='FAM-03'&&e.status==='candidate'),a.id+' candidate '+t);
  else ok(['X-02','X-06'].includes(t)&&crossModel.crossing_audit.some(e=>e.id===t&&e.from==='FAM-03'&&e.status==='candidate'),a.id+' permitted candidate '+t);
 }
 eq(s.gate,'not_opened',a.id+' gate');
 eq(s.practice,'not_demonstrated',a.id+' skill');
}
const s = id=>byID.get('ST-'+id).physical_snapshot;
eq(audit.routes.filter(r=>r.source_kind==='conditional_local_ending').map(r=>r.id),['ST-BX009'],'only conditional local');
eq(s('BX009').orest,'free_with_party','local candidate actual rescue');
eq(s('BX010').orest,'trapped_last_seen_alive_P_fate_unverified','contrast: no rescue');
eq(s('DX001').contract,'ST-C03','specific incomplete contract');
eq(s('DX001').proof.both_modes_unavailable_verified.status,'missing','no magical test');
eq(s('DX001').proof.uniqueness_demonstrated.status,'partial','unique inner anchor not proved');
eq(s('DX001').proof.irreversible_anchor_damage_confirmed.status,'partial','irreversibility not proved');
eq(s('EX010').orest,'escaped_post_not_rescued_wrists_bound_hiding_O','breakout not completed');
eq(s('BX007').orest,'free_in_O_not_yet_safe','another escape still incomplete');
eq(audit.routes.filter(a=>a.physical_snapshot.plate.scope==='last_confirmed_observation_not_current').length,12,'dated only');
eq(audit.routes.filter(a=>a.physical_snapshot.plate.verified===false).length,40,'unverified plate');
eq(audit.routes.filter(a=>a.physical_snapshot.plate.holder==='ANT-01').map(a=>a.id),['ST-JX006','ST-JX008'],'enemy custody');
eq(s('JX006').plate.placement,'laid_in_recess_unlatched_not_verified','no proper installation');
eq(s('JX008').plate.zone,'ST-W','enemy not in C');
eq(s('JX004').plate.site,'LOC-02','physical journey');
eq(s('JX001').plate.permission,'safe_withdrawal_only','permission limited');
eq(s('JX007').plate.permission,'research_and_safe_withdrawal_only','different permission');
eq(audit.stats,{early_entries:16,partial_routes:60,open_interfaces:59,conditional_local:1,packages:13,development_packages:12,active_ending_count:0,new_edges:0},'audited statistics');
eq(audit.status,'candidate_audit_no_new_edges','no graph modification');
const distinct = new Set(audit.routes.map(a=>a.source.state_sha256));
console.log('PASS: '+passed+' assertions; 60 routes, 16 origins, 13 packages; '+distinct.size+' distinct exact state hashes; no new transitions or active endings.');
