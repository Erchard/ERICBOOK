'use strict';
// Лише перехідна перевірка №12, №09 та №13. Потрібні Node і pwsh. Усі зміни — в mkdtemp.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const assert = require('node:assert/strict');
const sha = b => createHash('sha256').update(b).digest('hex');
const clean = s => s.replace(/\r\n/g, '\n').replace(/\x1b\[[0-9;]*m/g, '');
const snapshot = root => fs.readdirSync(root, {recursive: true}).sort().map(file => {
  const name = path.join(root, file);
  const stat = fs.lstatSync(name);
  if (stat.isDirectory()) return [file, 'dir'];
  assert.ok(stat.isFile(), name);
  return [file, 'file', stat.size, sha(fs.readFileSync(name))];
});
function diagnostic(err, expected) {
  const flat = err.replace(/\s+\|\s+/g, ' ').replace(/\s+/g, ' ').trim();
  const classes = {
    JSON: /Conversion from JSON failed/i, CASE: /keys with different casing/i,
    EMPTY: /property whose name is an empty string/i,
    ENOENT: /ENOENT|Cannot find path/i,
    FLOOR: /overload for "Floor"/i, SUB: /op_Subtraction/i,
    KEY: /Value cannot be null/i, INT: /Int32/i, LONG: /Int64/i, DOUBLE: /System\.Double/i,
    BOOL: /System\.Boolean/i,
  };
  if (!expected) return flat;
  if (classes[expected]) return classes[expected].test(flat) ? expected : flat;
  const exact = expected.startsWith('Unsupported') ? expected : 'FAIL: ' + expected;
  return flat.endsWith(exact) ? expected : flat;
}

// Кожна пара виконує обидва незмінені CLI, а trace окремо вивчає
// тимчасову діагностичну копію еталона на початкових даних.
async function compareRuns({repo, ps, js, files, cases, trace, explicitRoot = true}) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ERICBOOK-'));
  const home = path.join(temp, 'home');
  const roots = ['Еталон', 'Порт'].map(name => path.join(temp, name, "Копія з апострофом ' і пробілами"));
  const bytes = Object.fromEntries(Object.entries(files).map(([k, name]) => [k, fs.readFileSync(path.join(repo, name))]));
  function invoke(root, file, cwd, args) {
    const legacy = file.endsWith('.ps1');
    const command = legacy ? 'pwsh' : process.execPath;
    const flags = legacy ? ['-NoLogo', '-NoProfile', '-NonInteractive', '-File'] : [];
    const result = spawnSync(command, [...flags, path.join(root, file), ...args], {
      cwd, encoding: 'utf8', shell: false, env: {...process.env, HOME: home, POWERSHELL_TELEMETRY_OPTOUT: '1'},
    });
    if (result.error) throw result.error;
    assert.equal(result.signal, null);
    return {code: result.status, out: clean(result.stdout), err: clean(result.stderr)};
  }

  async function pair(mode, changes) {
    const useDefault = !explicitRoot || mode === 'default';
    const inputs = useDefault ? roots : roots.map(root => path.join(root, "Інші дані '"));
    for (const [key, file] of Object.entries(files)) {
      const value = Object.hasOwn(changes,key) ? changes[key] : bytes[key];
      for (const data of inputs) {
        const name = path.join(data, file);
        fs.mkdirSync(path.dirname(name), {recursive:true});
        if (value === null) fs.rmSync(name, {force:true});
        else fs.writeFileSync(name, value);
      }
    }
    const before = roots.map(snapshot);
    assert.deepEqual(before[0], before[1], 'Різні байти в копіях');
    const events = [];
    // На Linux рекурсивний fs.watch може загубити файл, вилучений до
    // обробки події. Окремо стежимо за кожним каталогом, включно з коренями.
    const watchers = [];
    try {
      for (const [i, root] of roots.entries()) {
        const dirs = before[i].filter(([,kind]) => kind === 'dir').map(([name]) => name);
        for (const dir of ['', ...dirs]) {
          watchers.push(fs.watch(path.join(root, dir), (event, name) => events.push([i, dir, event, name])));
        }
      }
      const results = roots.map((root, n) => {
        const cwd = mode === 'absolute' || mode === 'repo' ? root : temp;
        const arg = mode === 'relative' ? path.relative(cwd, inputs[n]) : inputs[n];
        const args = useDefault ? [] : mode === 'positional' ? [arg] : ['-ProjectRoot', arg];
        return invoke(root, n ? js : ps, cwd, args);
      });
      // Дати циклу подій прочитати також короткочасні зміни.
      await new Promise(resolve => setTimeout(resolve, 15));
      assert.deepEqual(events, [], 'Запис у копії');
      assert.deepEqual(roots.map(snapshot), before, 'Зміна дерева');
      return results;
    } finally {
      for (const watcher of watchers) watcher.close();
    }
  }

  async function run() {
    fs.mkdirSync(home);
    for (const root of roots) for (const file of [ps, js, path.join(path.dirname(js), "Читання PowerShell.js")]) {
      const name = path.join(root, file);
      fs.mkdirSync(path.dirname(name), {recursive:true});
      fs.copyFileSync(path.join(repo,file), name);
    }
    let failures = 0, traceResult;
    for (const [name, changes, expected, mode] of cases) {
      const [a,b] = await pair(mode, changes);
      const reason = expected ?? '';
      if (a.code !== (expected ? 1 : 0) || a.code !== b.code || a.out !== b.out ||
          diagnostic(a.err,expected) !== reason || diagnostic(b.err,expected) !== reason) {
        failures++;
        console.error(name, 'очікування', reason, 'PS', a.code, diagnostic(a.err,expected),
          'Node', b.code, diagnostic(b.err,expected), a.out === b.out ? '' : 'різний stdout');
      }
      if (mode === 'default') {
        traceResult = trace(a, {roots, invoke, temp});
        fs.unlinkSync(path.join(roots[0], '05_Перевірки/trace.ps1'));
        // Решта проб повинна знайти дані тільки через переданий корінь.
        if (explicitRoot) for (const root of roots) fs.unlinkSync(path.join(root, Object.values(files)[0]));
      }
    }
    assert.ok(traceResult);
    const negative = cases.filter(c => c[2]).length;
    assert.equal(failures, 0, 'Розбіжності запусків: ' + failures);
    return {positive: cases.length - negative, negative, ...traceResult};
  }

  try { return await run(); }
  finally { fs.rmSync(temp, {recursive:true, force:true}); }
}

module.exports = {compareRuns};
