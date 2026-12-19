const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { toolchainEnv, install } = require('../../ark.js');

test('select a complete x64 SDK without replacing the parent environment', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ark é= '));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const env = {Path: 'other', INCLUDE: 'extra', FLAG: 'a=b'};
  const write = (file, value = '') => {
    const dest = path.join(root, file);
    fs.mkdirSync(path.dirname(dest), {recursive:true});
    fs.writeFileSync(dest, value);
  };
  write('VC/Auxiliary/Build/Microsoft.VCToolsVersion.default.txt', '14.52\r\n');
  write('Include/10.0.110.0/um/windows.h');
  assert.throws(() => toolchainEnv(root, root, env), /complete x64/);
  for (const v of ['10.0.99.0','10.0.100.0']) {
    for (const file of ['um/windows.h','ucrt/stdio.h']) write('Include/'+v+'/'+file);
    for (const file of ['um/x64/kernel32.lib','ucrt/x64/ucrt.lib']) write('Lib/'+v+'/'+file);
    for (const file of ['rc.exe','mt.exe']) write('bin/'+v+'/x64/'+file);
  }
  const next = toolchainEnv(root, root, env);
  assert(next.Path.includes('10.0.100.0') && next.Path.endsWith(';other'));
  assert(next.INCLUDE.endsWith(';extra') && next.LIB.includes('14.52'));
  assert.equal(next.FLAG,'a=b');
  assert.equal(env.Path,'other');
});

test('reject invalid commands before building or modifying files', () => {
  for (const args of [['test', 'daily'], ['build', 'web & echo bad'], ['deploy', '--force'],
    ['restart', '--broker'], ['unknown']]) {
    const result = spawnSync(process.execPath, [require.resolve('../../ark.js'), ...args], { encoding: 'utf8' });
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
