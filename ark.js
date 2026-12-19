'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync, spawn } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const presets = require('./CMakePresets.json');
const root = __dirname;
const app = path.join(root, 'ArkFramework.exe');

function run(file, args, cwd = root, env = process.env, capture = false) {
  const result = spawnSync(file, args, {
    cwd, env, encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit'
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.exitCode = result.status || 1;
    throw new Error(path.basename(file) + ' failed (' + (result.signal || result.status) + ')');
  }
  return result.stdout;
}

function parseEnv(output) {
  const env = {};
  for (const line of output.split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i > 0) env[line.slice(0, i)] = line.slice(i + 1);
  }
  return env;
}

function buildEnv() {
  if (process.env.VSCMD_ARG_TGT_ARCH === 'x64') return process.env;
  const vswhere = path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft Visual Studio/Installer/vswhere.exe');
  if (!fs.existsSync(vswhere)) throw new Error('Install Visual Studio C++ tools or use an x64 Developer Prompt.');
  const vs = run(vswhere, ['-latest', '-prerelease', '-products', '*', '-requires',
    'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath', '-utf8'],
    root, process.env, true).trim();
  if (!vs) throw new Error('Visual Studio x64 C++ tools are missing.');
  // Only the fixed Visual Studio bootstrap runs in cmd. Never interpolate user arguments.
  return parseEnv(run(path.join(process.env.SystemRoot, 'System32/cmd.exe'),
    ['/d', '/c', 'chcp 65001>nul && call VsDevCmd.bat -no_logo -arch=x64 -host_arch=x64 >nul && set'],
    path.join(vs, 'Common7/Tools'), process.env, true));
}

function build(preset, test) {
  const env = buildEnv();
  if (preset === 'integration') {
    const op = path.resolve(root, '../ArkOperation');
    run('cmake', ['--preset', 'release'], op, env);
    run('cmake', ['--build', 'out/msvc', '-j', '4'], op, env);
    if (test) run('ctest', ['--test-dir', 'out/msvc', '--output-on-failure', '--no-tests=error'], op, env);
  }
  run('cmake', ['--preset', preset], root, env);
  run('cmake', ['--build', '--preset', preset], root, env);
  if (test) run('ctest', ['--preset', preset, '--no-tests=error', '-j', '2'], root, env);
}


function restart() {
  const child = spawn(app, ['--restart'], { cwd: root, detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', error => {
    console.error('ark:', error.message);
    process.exitCode = 1;
  });
  child.on('spawn', () => console.log('Workbench restart requested.'));
  child.unref();
}

function digest(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function install(candidate, target, dryRun, check) {
  const hash = digest(candidate);
  const unchanged = digest(target) === hash;
  if (unchanged) {
    check(target);
    return 'Already installed';
  }
  const id = randomUUID();
  const staged = target + '.' + id + '.exe';
  const previous = target + '.' + id + '.old';
  fs.copyFileSync(candidate, staged, fs.constants.COPYFILE_EXCL);
  try {
    if (digest(staged) !== hash) throw new Error('Staged executable checksum mismatch');
    check(staged);
    if (dryRun) return 'Would replace';
    // Windows can keep an executable mapped while the workbench or broker is running.
    fs.renameSync(target, previous);
    try {
      fs.renameSync(staged, target);
    } catch (error) {
      fs.renameSync(previous, target);
      throw error;
    }
    try { fs.unlinkSync(previous); }
    catch { console.warn('Remove after the old process exits:', path.basename(previous)); }
    return 'Installed';
  } finally {
    fs.rmSync(staged, { force: true });
  }
}

function deploy(dryRun) {
  const candidate = path.join(root, 'build/msvc-browser/dist/ArkFramework.exe');
  const result = install(candidate, app, dryRun, file => run(file, ['--check']));
  console.log(result, path.basename(app), '\nSHA-256', digest(candidate));
  if (result === 'Installed') console.log('Run node ark restart to reload a running workbench.');
}

module.exports = { parseEnv, install };

function main([command = 'help', ...args]) {
  if (['help', '-h', '--help'].includes(command)) {
    console.log('node ark doctor [--paths] | check | restart | deploy [--dry-run] | verify [--stage ID] [--watch SECONDS] [--csv FILE]\n' +
      'node ark build [browser|web|core|daily|integration]\n' +
      'node ark test  [browser|web|core|integration]\n' +
      'Default preset: browser. Deploy tests and updates only the local workbench executable.');
    return;
  }
  if (command === 'doctor' && (!args.length || (args.length === 1 && args[0] === '--paths'))) {
    const paths = args.length === 1;
    console.log('Node', process.version, ...(paths ? [process.execPath] : []));
    const env = buildEnv();
    for (const name of ['cl', 'cmake', 'ctest', 'ninja']) {
      run(path.join(process.env.SystemRoot, 'System32/where.exe'), [name + '.exe'], root, env, !paths);
      if (!paths) console.log(name + '.exe found');
    }
    return;
  }
  if (command === 'build' || command === 'test') {
    const preset = args[0] ?? 'browser';
    if (args.length > 1 || !presets[command + 'Presets'].some(p => p.name === preset))
      throw new Error('Invalid ' + command + ' preset. Run node ark help.');
    return build(preset, command === 'test');
  }
  if (command === 'verify') {
    if (!args.includes('--watch') && !args.includes('--latest')) args.unshift('--latest');
    return run(process.execPath, ['--experimental-strip-types', 'tools/verify-battle.mjs', ...args]);
  }
  if (command === 'check' && !args.length) {
    run(app, ['--check']);
    console.log('Runtime check passed.');
    return;
  }
  if (command === 'restart' && !args.length) return restart();
  if (command === 'deploy' && (!args.length || (args.length === 1 && args[0] === '--dry-run'))) {
    build('browser', true);
    return deploy(args.length === 1);
  }
  throw new Error('Unknown command or unexpected arguments. Run node ark help.');
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (error) {
    console.error('ark:', error.message);
    process.exitCode ||= 1;
  }
}
