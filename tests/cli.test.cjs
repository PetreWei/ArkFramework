const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { parseEnv, install } = require('../ark.js');

test('preserve paths, Unicode and values containing equals signs', () => {
  assert.deepEqual(parseEnv('=C:=C:\\\r\nPath=C:\\a b;D:\\é\r\nFLAG=a=b\r\n'), {
    Path: 'C:\\a b;D:\\é', FLAG: 'a=b'
  });
});

test('reject invalid commands before building or modifying files', () => {
  for (const args of [['test', 'daily'], ['build', 'web & echo bad'], ['deploy', '--force'],
    ['restart', '--broker'], ['unknown']]) {
    const result = spawnSync(process.execPath, [require.resolve('../ark.js'), ...args], { encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /node ark help/);
  }
});

test('check a copy beside the installed executable before replacing it', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ark cli '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const candidate = path.join(dir, 'new.exe');
  const target = path.join(dir, 'old.exe');
  fs.writeFileSync(candidate, 'updated');
  fs.writeFileSync(target, 'original');
  const check = file => {
    assert.equal(path.dirname(file), dir);
    assert.equal(fs.readFileSync(file, 'utf8'), 'updated');
  };
  assert.throws(() => install(candidate, target, false, () => { throw Error('check failed'); }), /check failed/);
  assert.equal(install(candidate, target, true, check), 'Would replace');
  assert.equal(fs.readFileSync(target, 'utf8'), 'original');
  assert.equal(install(candidate, target, false, check), 'Installed');
  assert.equal(install(candidate, target, false, check), 'Already installed');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['new.exe', 'old.exe']);
});
