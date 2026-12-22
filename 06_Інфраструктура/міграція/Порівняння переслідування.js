'use strict';
// JS-03а. Звірка звичайних запусків і спостереження за копією PS1 без запису D26.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {compareRuns} = require('./Парні запуски.js');
const {validate} = require('./Перевірка переслідування.js');
const repo = path.resolve(__dirname,'../..');
const ps = '05_Перевірки/Перевірка переслідування.ps1';
const js = path.relative(repo,path.join(__dirname,'Перевірка переслідування.js'));
const files = {
  g:'03_Граф/Підграф переслідування.json',
  op:"03_Граф/Підграф зав'язки.json",
  canon:'01_Канон/Факти.json',
};

function trace(reference,{roots,invoke,temp}) {
  // Додаємо журнал після обчислення, не підміняючи жодного предиката.
  let source = fs.readFileSync(path.join(roots[0],ps),'utf8');
  function after(marker,expr) {
    assert.equal(source.split(marker).length,2,marker);
    source = source.replace(marker, () => marker +
      '\n  [Console]::Error.WriteLine((ConvertTo-Json -Depth 50 -Compress -InputObject @(' + expr + ')))');
  }
  after('$script:checks++',"'check',[bool]$ok,$message");
  after('$tracked[$m.actor]=$true',"'move',$m.actor,$m.from,$m.to,$m.depart,$m.arrive,$minDay,$maxDay");
  after('$sorted=@($manifest|Sort-Object exit)',"'manifest',$sorted");
  const debug = '05_Перевірки/trace.ps1';
  fs.writeFileSync(path.join(roots[0],debug),source);
  const old = invoke(roots[0],debug,temp,[]);
  assert.equal(old.code,reference.code,old.err.slice(-600));
  assert.equal(old.out,reference.out);
  const rows = [], out = [];
  validate(roots[1],line => out.push(line),row => rows.push(row));
  assert.equal(out.join('\n')+'\n',reference.out);
  const expected = old.err.trimEnd().split('\n');
  assert.equal(rows.length,expected.length);
  for (const [i,row] of rows.entries()) {
    const ref = JSON.parse(expected[i]);
    assert.deepEqual(row,ref,'Розбіжність у записі ' + (i+1));
    if (row[0] === 'manifest') assert.equal(JSON.stringify(row),expected[i],'Порядок, регістр або тип полів');
  }
  const checks = rows.filter(r => r[0] === 'check').length;
  const moves = rows.filter(r => r[0] === 'move').length;
  const manifests = rows.filter(r => r[0] === 'manifest');
  assert.deepEqual([checks,moves,manifests.length],[1723,266,1]);
  const paths = manifests[0][1];
  for (const [i,entry] of ['EX-001','EX-002','EX-004'].entries()) {
    const exits = paths.filter(p => p.entry === entry).map(p => p.exit);
    assert.deepEqual(exits,Array.from({length:4},(_,j) => 'RX-' + String(4*i+j+1).padStart(3,'0')));
  }
  const totals = ['tags','tracked_positions','common_enemy_positions','new_knowledge']
    .map(k => paths.flatMap(p => p[k]).length);
  assert.deepEqual(totals,[310,26,72,41]);
  // У №13 не передаємо PS1 жодних параметрів. Неточні прапорці не повинні викликати запис.
  const data = path.join(roots[1],files.g);
  const before = fs.readFileSync(data);
  for (const flag of ['--UpdateManifest','-U','-ProjectRoot','-UpdateManifest:false']) {
    const result = invoke(roots[1],js,temp,[flag]);
    assert.equal(result.code,1);
    assert.equal(result.out,'');
    assert.match(result.err,/Дозволено тільки -UpdateManifest/);
    assert.deepEqual(fs.readFileSync(data),before);
  }
  // Прибрати еталон лише з тестових копій. Обидва обходи мають видати
  // ті самі 12 паспортів і лише потім відмовити за кількістю.
  const empty = change(g => g.exit_manifest=[]).g;
  for (const root of roots) fs.writeFileSync(path.join(root,files.g),empty);
  const missing = invoke(roots[0],debug,temp,[]);
  assert.equal(missing.code,1);
  assert.match(missing.err,/FAIL: stored manifest count/);
  const found = missing.err.split('\n').find(s => s.startsWith('["manifest",'));
  assert.equal(found,JSON.stringify(manifests[0]));
  const replay = [];
  assert.throws(() => validate(roots[1],()=>{},row => {
    if (row[0] === 'manifest') replay.push(row);
  }),/^Error: FAIL: stored manifest count$/);
  assert.deepEqual(replay,manifests);
  for (const root of roots) assert.equal(fs.readFileSync(path.join(root,files.g),'utf8'),empty);
  return {checks,moves,paths:paths.length,totals};
}

const bytes = Object.fromEntries(Object.entries(files).map(([k,f]) => [k,fs.readFileSync(path.join(repo,f))]));
const raw = bytes.g.toString('utf8').replace(/^\uFEFF/,'');
function mutate(k,fn) {
  const obj = JSON.parse(bytes[k].toString('utf8').replace(/^\uFEFF/,''));
  fn(obj);
  return {[k]:JSON.stringify(obj)};
}
const change = fn => mutate('g',fn);
const node = (i,fn) => change(g => fn(g.nodes[i-1]));
const edge = (i,fn) => change(g => fn(g.edges[i-1]));
const exit = (i,fn) => change(g => fn(g.exits[i-1]));
const route = fn => change(g => fn(g.exit_manifest[0]));
const origin = (id,fn) => mutate('op',op => fn(op.exit_manifest.find(p => p.exit === id)));
const exact = 'stored manifest exact reproduction';
const cases = [
  ['звичайний запуск',{},null,'default'],
  ['масив замість тегу',edge(1,e=>e.adds=[null]),'KEY'],
  ['дубль у джерельному стані',origin('EX-001',p=>p.state_tags.push(p.state_tags[0]))],
  ['інший регістр джерела',origin('EX-001',p=>p.state_tags[0]=p.state_tags[0].toLowerCase()),exact],
  ['зміна порядку початкових тегів',origin('EX-001',p=>p.state_tags.reverse())],
  ['оновлений вхід у паспорті',route(r=>r.entry='EX-004'),exact],
  ['підміна виходу в паспорті',route(r=>r.exit='RX-002'),exact],
  ['термінальний паспорт',route(r=>r.status='terminal'),exact],
  ['одна позиція замість списку',route(r=>r.tracked_positions=r.tracked_positions[0]),exact],
  ['час конвою',route(r=>r.common_enemy_positions[0].last_arrival--),exact],
  ['втрата свідчення',route(r=>r.new_knowledge.pop()),exact],
  ['порожній шлях ребер',route(r=>r.edge_path=[]),exact],
  ['однакові дні Double з двох боків',{g:raw.replace(/("id":\s*"RX-001",\s*"from":\s*"RS-002",\s*"day":\s*)4,/,'$14.0,')
    .replace(/("exit":\s*"RX-001",\s*"entry":\s*"EX-001",\s*"day":\s*)4,/,'$14.0,')}],
  ['пошкоджений байт у FAM',{g:Buffer.concat([Buffer.from(raw.split('FAM-01')[0]),Buffer.of(255),
    Buffer.from(raw.slice(raw.indexOf('FAM-01')+6))])},'counts'],
  ['комірка знання підроблена двічі',change(g=>{
    g.nodes[0].adds.push('MSG02_SENT');
    for (const r of g.exit_manifest.slice(0,4)) r.tags.push({tag:'MSG02_SENT',source:'RS-001'});
  }),'MSG02 provenance'],
  ['з кореня репозиторію',{},null,'repo'],
  ['BOM і LF',Object.fromEntries(Object.entries(bytes).map(([k,v])=>[k,'\uFEFF'+v.toString('utf8').replace(/\r\n/g,'\n')]))],
  ['UTF-16 LE',{g:Buffer.from('\uFEFF'+raw,'utf16le')}],
  ['коментар і кома',{g:'/* T0 */'+raw.trimEnd().slice(0,-1)+',}'}],
  ['порожній D26',{g:''},'unique IDs'],
  ['помилка JSON',{g:'{"bad":]'},'JSON'],
  ['втрачено D23',{op:null},'ENOENT'],
  ['колізія ключів',{g:'{"FAMILY":"x",'+raw.slice(1)},'CASE'],
  ['регістр полів',change(g=>{g.FAMILY='fam-01';delete g.family;})],
  ['інше сімейство',change(g=>g.family='FAM-02'),'counts'],
  ['бракує ребра',change(g=>g.edges.pop()),'counts'],
  ['повторений ID',change(g=>g.candidate_entities[0].id='re-001'),'unique IDs'],
  ['немає ID',edge(1,e=>delete e.id),'unique IDs'],
  ['кілька вад',change(g=>{g.edges[0].id=null;g.nodes.pop();g.stats.terminals=1;}),'unique IDs'],
  ['факти',mutate('canon',c=>c.facts.pop()),'canon count including MAG-011'],
  ['вхід',change(g=>g.entries[0].exit='EX-003'),'three exact entry IDs'],
  ['перестановка маршрутів',change(g=>{g.entries.reverse();g.nodes.reverse();g.edges.reverse();g.exits.reverse();})],
  ['хибний порт',origin('EX-001',p=>p.port='IN-03'),'original exit EX-001'],
  ['дубль D23',mutate('op',op=>op.exit_manifest.push(op.exit_manifest[0])),'original exit EX-001'],
  ['булевий статус',exit(1,x=>x.terminal=true),'exit RX-001 partial'],
  ['рядок false',exit(1,x=>x.terminal='false'),'exit RX-001 partial'],
  ['масив false',exit(1,x=>x.terminal=[false])],
  ['неповний статус',exit(1,x=>x.status='other'),'exit RX-001 partial'],
  ['вибори',edge(1,e=>e.from='RS-002'),'two choices RS-001'],
  ['однакові підписи',change(g=>g.edges[0].label=g.edges[1].label.toUpperCase()),'distinct labels RS-001'],
  ['два батьки',edge(1,e=>e.to='RS-003'),'unique parent RS-002'],
  ['невідома ціль',edge(3,e=>e.to='RX-999'),'target RE-003'],
  ['підміна діяча',edge(3,e=>e.actor='CH-02'),'decision holder RE-003'],
  ['довжина 20 UTF-16',edge(1,e=>e.scene='💧'.repeat(10)),'concrete consequence RE-001'],
  ['довжина 21 UTF-16',edge(1,e=>e.scene='💧'.repeat(10)+'я')],
  ['батько виходу',exit(1,x=>x.from='RS-001'),'exit parent RX-001'],
  ['злиття виходів',edge(4,e=>e.to='RX-001'),'single route to RX-001'],
  ['час входу',node(1,n=>n.day=-1),'acyclic chronological RS-001'],
  ['час наступного кадру',node(2,n=>n.day=1),'acyclic chronological RS-002'],
  ['вимога вузла',node(1,n=>n.requires.push('X')),'RS-001 requires X'],
  ['вимога ребра',edge(1,e=>e.requires.push('X')),'RE-001 requires X'],
  ['null у вимозі',node(1,n=>n.requires=[null]),'KEY'],
  ['регістр вимоги',node(1,n=>n.requires[0]='t_track_window')],
  ['повторна подія вузла',node(1,n=>n.adds.push('t_track_window')),'duplicate addition t_track_window'],
  ['повторна подія ребра',edge(1,e=>e.adds.push('T_NEDA_MET')),'duplicate edge addition T_NEDA_MET'],
  ['невідомий подорожній',node(1,n=>n.moves[0].actor='X'),'actor X'],
  ['початкова позиція',change(g=>g.initial_positions['CH-02']='LOC-07'),'origin CH-02 LOC-03'],
  ['надто рано',node(1,n=>n.moves[0].depart=-1),'calendar CH-02'],
  ['пізніше за кадр',node(1,n=>n.moves[0].arrive=3),'calendar CH-02'],
  ['до попереднього прибуття',node(2,n=>n.moves[1].depart=2),'calendar CH-02'],
  ['рядок у даті',node(1,n=>n.moves[0].depart='0')],
  ['масив дати',node(1,n=>n.moves[0].arrive=[2]),'SUB'],
  ['немає дороги',node(1,n=>n.moves[0].to='LOC-09'),'map LOC-03/LOC-09'],
  ['тривалість',node(1,n=>n.moves[0].depart=0.5),'duration LOC-03/LOC-02'],
  ['довше за мінімум',node(4,n=>n.moves[0].depart=0)],
  ['до дня вузла на ребрі',edge(5,e=>e.moves[0].depart=2),'calendar CH-02'],
  ['рух до наступного блоку',change(g=>{g.edges[0].moves=[g.nodes[1].moves.shift()];})],
  ['порожні рухи',edge(1,e=>e.moves=null),'KEY'],
  ['рух ворога раніше прибуття',change(g=>g.common_moves[1].depart=1),'calendar ANT-01'],
  ['порядок спільних рухів',change(g=>g.common_moves.reverse()),'origin RS-PER-01 LOC-02'],
  ['майбутній рух не залучено',change(g=>g.common_moves.push({actor:'X',arrive:7}))],
  ['локальний фокус',node(1,n=>n.site='LOC-03'),'RS-001 focus placement'],
  ['фокус полоненого',node(2,n=>n.site='LOC-01'),'RS-002 prisoner focus placement'],
  ['фокус на виході',exit(3,x=>x.site='LOC-01'),'exit focus location RX-003'],
  ['полонений на виході',exit(1,x=>x.site='LOC-01'),'exit prisoner location RX-001'],
  ['ворог у дорозі',change(g=>g.common_moves[2].arrive=5),'enemy and captive in outer complex'],
  ['робітники',change(g=>g.common_moves.pop()),'workers and driver locations'],
  ['надто ранній вихід',exit(1,x=>x.day=3),'exit calendar RX-001'],
  ['пізніше T6',exit(7,x=>x.day=7),'exit calendar RX-007'],
  ['чуже повідомлення',origin('EX-001',p=>p.state_tags.push('MSG01_SENT')),'MSG01 provenance'],
  ['змішано повідомлення',edge(3,e=>e.adds.push('MSG02_SENT')),'MSG02 provenance'],
  ['зізнання в іншій історії',node(1,n=>n.adds.push('T_ISARA_CONFESSED_PART')),'Isara confession scope'],
  ['успадковане знання',origin('EX-002',p=>p.state_tags.push('T_STAIRS_WORD_HEARD')),'new source not inherited overhearing'],
  ['немає нового джерела',node(5,n=>n.adds.splice(2,1)),'new source not inherited overhearing'],
  ['несумісні режими полону',edge(3,e=>e.adds.push('O_SEPARATED_FROM_WORKERS')),'two prisoner modes exclusive'],
  ['два зізнання',edge(17,e=>e.adds.push('I_GUARD_CONFESSION')),'two confession modes exclusive'],
  ['підроблено перехід і паспорт',change(g=>{
    g.edges[2].adds.push('T_MIRON_WITNESS');
    g.exit_manifest[0].tags.push({tag:'T_MIRON_WITNESS',source:'RE-003'});
  }),'prisoner perspective not transmitted'],
  ['перспектива Данька',edge(4,e=>e.adds.push('T_MIRON_WITNESS')),'prisoner perspective not transmitted'],
  ['порожній маніфест',change(g=>g.exit_manifest=[]),'stored manifest count'],
  ['зворотний порядок паспортів',change(g=>g.exit_manifest.reverse()),exact],
  ['регістр поля',route(r=>{r.DAY=r.day;delete r.day;}),exact],
  ['порядок полів',route(r=>{const d=r.day;delete r.day;r.day=d;}),exact],
  ['ключ іншого регістру',{g:raw.replace('"exit": "RX-001"','"EXIT": "RX-001"')},exact],
  ['стан світу — інша абетка',route(r=>r.world=r.world.replace('Orеst','Orest')),exact],
  ['день-рядок',route(r=>r.day='4'),exact],
  ['день Double',{g:raw.replace(/("exit":\s*"RX-001",\s*"entry":\s*"EX-001",\s*"day":\s*)4,/,'$14.0,')},exact],
  ['нове поле',route(r=>r.extra=null),exact],
  ['маршрут блоків',route(r=>r.block_path.reverse()),exact],
  ['маршрут ребер',route(r=>r.edge_path.reverse()),exact],
  ['джерело тегу',route(r=>r.tags[0].source='EX-002'),exact],
  ['порядок тегів',route(r=>r.tags.reverse()),exact],
  ['час прибуття',route(r=>r.tracked_positions[0].last_arrival=3),exact],
  ['позиція ворога',route(r=>r.common_enemy_positions[0].site='LOC-01'),exact],
  ['черга свідчень',route(r=>r.new_knowledge.reverse()),exact],
  ['джерело свідчення',route(r=>r.new_knowledge[0].source_id='RS-002'),exact],
  ['свідок у даних',node(1,n=>n.evidence[0].who='ANT-01'),exact],
  ['змінено висновок',edge(3,e=>e.evidence[0].claim='Інша звістка'),exact],
  ['точна зміна свідчення з двох боків',change(g=>{
    const source='Власний досвід // 💧,}';
    g.nodes[0].evidence[0].source=source;
    for (const r of g.exit_manifest.slice(0,4)) r.new_knowledge[0].source=source;
  })],
  ['підміна кількості',change(g=>g.stats.partial_paths=11),'stored statistics'],
  ['активований фінал',change(g=>g.stats.terminals=1),'stored statistics'],
  ['рядки статистики',change(g=>{g.stats.partial_paths='12';g.stats.terminals='0';})],
  ['неперевірювані поля статистики',change(g=>g.stats.nodes=0)],
];
compareRuns({repo,ps,js,files,cases,trace,explicitRoot:false}).then(counts => console.log('PASS: №13', counts));
