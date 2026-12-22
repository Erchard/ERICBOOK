'use strict';
// JS-03б. Параметр запису отримують виключно тимчасові копії обох програм.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const assert = require('node:assert/strict');

const repo = path.resolve(__dirname,'../..');
const ps = '05_Перевірки/Перевірка переслідування.ps1';
const js = '06_Інфраструктура/міграція/Перевірка переслідування.js';
const graph = '03_Граф/Підграф переслідування.json';
const opening = "03_Граф/Підграф зав'язки.json";
const facts = '01_Канон/Факти.json';
const files = [graph,opening,facts,ps,js,path.join(path.dirname(js),'Читання PowerShell.js')];
const baseline = new Map(files.map(f => [f,fs.readFileSync(path.join(repo,f))]));
const hash = b => createHash('sha256').update(b).digest('hex');
const raw = baseline.get(graph).toString('utf8').replace(/^\uFEFF/,'');
const original = JSON.parse(raw);
const update = ['-UpdateManifest'];
const edit = fn => {
  const g = JSON.parse(raw);
  fn(g);
  return JSON.stringify(g);
};
const stale = edit(g => { g.exit_manifest = []; g.stats = {terminals:91}; });
const good = [
  ['базові байти',baseline.get(graph)],
  ['порожні паспорти',stale],
  ['пошкоджені похідні поля',edit(g => {
    g.exit_manifest[0].day = 0;
    g.exit_manifest[1].new_knowledge.reverse();
    g.stats = null;
  })],
  ['відсутні обидва поля',edit(g => {delete g.stats;delete g.exit_manifest;})],
  ['інший порядок і регістр ключів',JSON.stringify({
    STATS:0, EXIT_MANIFEST:'old',
    ...JSON.parse(edit(g => {delete g.stats;delete g.exit_manifest;})), extra:{nested:[false,null,1]},
  })],
  ['BOM, CRLF, символи й екранування','\uFEFF'+edit(g => {
    g.nodes[0].evidence[0].claim = 'Тест 💧 / «О» і O,} // " \\ \u0085\u2028\u2029\n\t';
    g.notes = ['\u001f\u000b',{},[]];
  }).replaceAll('},{','},\r\n{')],
  ['числа і порядок цифрових ключів',raw.replace(/^{/,
    '{"more":{"z":1,"9":2,"1":3,"a":[9007199254740993,4.0,1e-5,1.25e17,-0.0,0.0001]},')],
  ['дата і дрібні секунди',edit(g => {g.notes=['2026-12-22','2026-12-22T08:15:00.1200000Z'];})],
  ['відновлення після зміни джерел',edit(g => {
    g.nodes[0].adds.push('ПРОБА_А');g.nodes[0].evidence[0].source='інше свідчення';
    g.entries.reverse();g.edges.reverse();
  }),1],
  ['пошкоджено лише статистику',edit(g => {g.stats={partial_paths:1,terminals:2};})],
];
const bad = [
  ['синтаксис',graph,'{"nodes":]',/Conversion from JSON failed/],
  ['відсутні дані',opening,null,/Cannot find path|ENOENT/],
  ['чужий вхід',opening,JSON.stringify({...JSON.parse(baseline.get(opening)),exit_manifest:[]}),/FAIL: original exit EX-001/],
  ['канон',facts,'{"facts":[]}',/FAIL: canon count including MAG-011/],
  ['хронологія',graph,edit(g => g.nodes[0].moves[0].depart=-1),/FAIL: calendar CH-02/],
  ['джерело',graph,edit(g => g.edges[2].adds.push('MSG02_SENT')),/FAIL: MSG02 provenance/],
  ['відмова наприкінці обходу',graph,edit(g => g.exits[11].day=7),/FAIL: exit calendar RX-012/],
];

const temp = fs.mkdtempSync(path.join(os.tmpdir(),"ERICBOOK D26 ' "));
const roots = [path.join(temp,'Еталон'),path.join(temp,'Порт')];
const home = path.join(temp,'home');
const read = (root,file=graph) => fs.readFileSync(path.join(root,file));
const write = (root,file,data) => fs.writeFileSync(path.join(root,file),data);
function reset(data) {
  for (const root of roots) for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});
    write(root,file,file === graph ? data : baseline.get(file));
  }
}
function snapshot(root,skip = []) {
  return fs.readdirSync(root,{recursive:true}).sort().flatMap(file => {
    const name = path.join(root,file);
    const stat = fs.lstatSync(name);
    if (stat.isDirectory()) return [[file,'dir']];
    assert.ok(stat.isFile(),file);
    return skip.includes(file.split(path.sep).join('/')) ? [] : [[file,stat.size,hash(fs.readFileSync(name))]];
  });
}
function run(root,script,args=[],preload) {
  assert.ok(roots.includes(root));
  const legacy = script === ps;
  const flags = legacy ? ['-NoProfile','-NoLogo','-NonInteractive','-File'] : preload ? ['--require',preload] : [];
  const r = spawnSync(legacy ? 'pwsh' : process.execPath,[...flags,path.join(root,script),...args],{
    cwd:temp,encoding:'utf8',shell:false,env:{...process.env,HOME:home,POWERSHELL_TELEMETRY_OPTOUT:'1'},
  });
  if (r.error) throw r.error;
  assert.equal(r.signal,null);
  return {code:r.status,out:r.stdout.replaceAll('\r\n','\n'),err:r.stderr.replace(/\x1b\[[0-9;]*m/g,'')};
}

// Фіксуємо також створення й негайне вилучення тимчасових файлів.
async function watch(root,operation,allowWrite=false) {
  const before = snapshot(root,allowWrite ? [graph] : []);
  const events = [];
  const watches = [];
  try {
    const dirs = ['',...before.filter(r => r[1] === 'dir').map(r => r[0])];
    for (const dir of dirs) watches.push(fs.watch(path.join(root,dir),(_,name) =>
      events.push(path.join(dir,name ?? '').split(path.sep).join('/'))));
    const result = operation();
    await new Promise(resolve=>setTimeout(resolve,20));
    for (const name of events) assert.ok(allowWrite &&
      (name === graph || /^03_Граф\/\.D26-[a-f\d-]+\.tmp$/.test(name)), 'Сторонній запис '+name);
    assert.deepEqual(snapshot(root,allowWrite ? [graph] : []),before);
    return result;
  } finally { for (const w of watches) w.close(); }
}
function ok(r,n) {
  assert.equal(r.code,0,r.err);
  assert.equal(r.err,'');
  assert.equal(r.out,`PASS: ${n} assertions; 3 entry ports; 9 nodes; 18 choices; 12 nonterminal paths; 0 END.\n`);
}
function failure(r,re) {
  assert.equal(r.code,1);
  assert.equal(r.out,'');
  assert.match(r.err,re);
}

async function positive(label,data,extra=0) {
  reset(data);
  const [a,b] = roots;
  assert.deepEqual(snapshot(a),snapshot(b));
  for (const [i,root] of roots.entries()) {
    const script = i ? js : ps;
    ok(await watch(root,()=>run(root,script,update),true),1720+extra);
  }
  const bytes = read(a);
  const candidate = read(b);
  if (!bytes.equals(candidate)) {
    const i = bytes.findIndex((v,k) => v !== candidate[k]);
    throw Error(`${label}, різні байти від ${i}: ${bytes.subarray(i,i+70)} / ${candidate.subarray(i,i+70)}`);
  }
  assert.ok(bytes[0] === 123 && bytes.at(-1) === 125,'BOM або кінцевий перенос');
  const actual = JSON.parse(bytes);
  assert.deepEqual(Object.keys(actual).slice(-2),['exit_manifest','stats']);
  assert.deepEqual(actual.stats,{nodes:9,choices:18,exits:12,partial_paths:12,terminals:0});
  assert.deepEqual(actual.exit_manifest.map(p => p.exit),original.exit_manifest.map(p => p.exit));
  if (extra) {
    const affected = actual.exit_manifest.filter(p => p.block_path.includes('RS-001'));
    assert.equal(affected.length,4);
    for (const p of actual.exit_manifest) {
      assert.equal(p.tags.some(t => t.tag === 'ПРОБА_А' && t.source === 'RS-001'),affected.includes(p));
      assert.equal(p.new_knowledge.some(e => e.source_id === 'RS-001' && e.source === 'інше свідчення'),affected.includes(p));
    }
  }
  const rest = obj => Object.entries(obj).filter(([k]) => !/^(stats|exit_manifest)$/i.test(k));
  const clean = JSON.parse(data.toString().replace(/^\uFEFF/,''));
  if (label === 'дата і дрібні секунди') clean.notes[1]='2026-12-22T08:15:00.12Z';
  assert.deepEqual(rest(actual),rest(clean));
  if (label === 'базові байти') {
    assert.equal(bytes.toString(),raw.replace(/\r?\n/g,os.EOL));
    console.log('D26 SHA-256',hash(bytes));
  }
  // Обидва читачі перевіряють результат іншої програми.
  for (const [i,root] of roots.entries()) {
    ok(await watch(root,()=>run(root,i ? ps : js)),1723+extra);
    ok(await watch(root,()=>run(root,i ? js : ps,update),true),1720+extra);
    assert.ok(read(root).equals(bytes),'Повтор змінив байти: '+label);
  }
}

async function negative(label,file,data,re) {
  reset(stale);
  for (const [i,root] of roots.entries()) {
    if (data === null) fs.unlinkSync(path.join(root,file));
    else write(root,file,data);
    failure(await watch(root,()=>run(root,i ? js : ps,update)),re);
  }
}

async function permissions() {
  if (process.platform !== 'linux' || process.getuid() === 0) {
    console.log('Права 0444/0555 пропущено поза Linux без привілеїв.');
    return;
  }
  reset(stale);
  for (const [i,root] of roots.entries()) {
    const target = path.join(root,graph);
    fs.chmodSync(target,0o444);
    try {
      failure(await watch(root,()=>run(root,i ? js : ps,update)),/denied|EACCES/i);
    } finally { fs.chmodSync(target,0o644); }
  }
  // PS1 відкриває файл напряму. Для безпечної заміни потрібен запис у каталог.
  for (const [i,root] of roots.entries()) {
    const dir = path.dirname(path.join(root,graph));
    fs.chmodSync(dir,0o555);
    try {
      if (i) failure(await watch(root,()=>run(root,js,update)),/EACCES/);
      else ok(await watch(root,()=>run(root,ps,update),true),1720);
    } finally { fs.chmodSync(dir,0o755); }
  }
  console.log('PASS: 0444 і 0555, Linux');
}

// Підміна файлових операцій тільки в окремих дочірніх процесах на копії.
function faults() {
  const root = roots[1];
  const hook = path.join(temp,'fault.cjs');
  const probes = [
    ['частковий запис',`const write=fs.writeFileSync;fs.writeFileSync=(fd,b)=>{write(fd,b.subarray(0,20));throw Error('test write')}`,/test write/],
    ['неповні байти',`const write=fs.writeFileSync;fs.writeFileSync=(fd,b)=>write(fd,b.subarray(0,20))`,/Неповний запис D26/],
    ['синхронізація',`fs.fsyncSync=()=>{throw Error('test sync')}`,/test sync/],
    ['заміна',`fs.renameSync=()=>{throw Error('test rename')}`,/test rename/],
  ];
  for (const [name,patch,re] of probes) {
    reset(stale);
    fs.writeFileSync(hook,"const fs=require('node:fs');"+patch);
    const before = snapshot(root);
    failure(run(root,js,update,hook),re);
    assert.deepEqual(snapshot(root),before,name);
  }
  for (const file of [graph,opening,facts]) {
    reset(stale);
    const before = snapshot(root,[file]);
    const expected = Buffer.concat([read(root,file),Buffer.from(' ')]);
    fs.writeFileSync(hook,`const fs=require('node:fs'),sync=fs.fsyncSync;
      fs.fsyncSync=fd=>{sync(fd);fs.appendFileSync(${JSON.stringify(path.join(root,file))},' ')};`);
    failure(run(root,js,update,hook),/Вхід змінився/);
    assert.deepEqual(read(root,file),expected);
    assert.deepEqual(snapshot(root,[file]),before);
  }
}

async function safeguards() {
  const root = roots[1];
  reset(stale);
  failure(await watch(root,()=>run(root,js,[...update,'extra'])),/Дозволено тільки/);
  ok(await watch(root,()=>run(root,js,['-updatemanifest']),true),1720);
  assert.equal(read(root).toString(),raw.replace(/\r?\n/g,os.EOL));

  reset(edit(g => {g.notes = Array.from({length:51}).reduce(v=>[v],'ціле поле');}));
  failure(await watch(root,()=>run(root,js,update)),/глибину 50/);
  if (process.platform === 'linux') {
    reset(stale);
    const link = path.join(temp,'копія');
    fs.linkSync(path.join(root,graph),link);
    try {
      failure(await watch(root,()=>run(root,js,update)),/посилання/);
      assert.equal(fs.readFileSync(link).toString(),stale);
    } finally { fs.unlinkSync(link); }
  }
}

async function main() {
  fs.mkdirSync(home);
  for (const test of good) await positive(...test);
  for (const test of bad) await negative(...test);
  await permissions();
  faults();
  await safeguards();
  for (const [file,bytes] of baseline) assert.ok(fs.readFileSync(path.join(repo,file)).equals(bytes));
  console.log(`PASS: ${good.length} пар оновлень з повтором і перехресним читанням, ${bad.length} пар відмов, 4 збої запису, 3 сторонні зміни.`);
}
main().finally(()=>fs.rmSync(temp,{recursive:true,force:true}));
