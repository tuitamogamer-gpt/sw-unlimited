'use strict';
// Exercise selected vendored integration suites against the installed engine.
// Stage only test code in the ignored build folder so this never rewrites a
// running server or changes which tests are enabled by the upstream suite.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { spawnSync } = require('node:child_process');
const vendor = path.resolve(__dirname, '../vendor/forceteki');
const stage = 'build/command-interactions';
const suites = [
  '05_LOF/units/OppoRancisisAncientCouncilor',
  '07_LAW/units/LattsRazziDeadlyWhipmaster',
  '09_HMW/events/Migrate',
];
process.chdir(vendor);
if (!fs.existsSync('build/server/game/cards/Index.js')) throw new Error('Run npm run engine:setup first.');
function stageFile(relative) {
  const source = fs.readFileSync(path.join('test', relative), 'utf8');
  const dest = path.join(stage, relative.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const javascript = relative.endsWith('.ts') ? ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText : source;
  fs.writeFileSync(dest, javascript);
}
for (const file of fs.readdirSync('test/helpers', { recursive: true })) {
  if (/\.[jt]s$/.test(file) && !file.endsWith('.d.ts')) stageFile(path.join('helpers', file));
}
for (const file of fs.readdirSync('test/json')) if (file.endsWith('.json')) stageFile('json/' + file);
for (const suite of suites) stageFile('server/cards/' + suite + '.spec.ts');
const config = { ...require(path.join(vendor,'jasmine.json')), spec_dir:stage,
  spec_files:suites.map(s => 'server/cards/' + s + '.spec.js') };
fs.writeFileSync(stage + '/jasmine.json', JSON.stringify(config));
const child = spawnSync(process.execPath,['node_modules/jasmine/bin/jasmine', '--config=' + stage + '/jasmine.json', '--random=false'], {
  stdio:'inherit', env:{...process.env,NODE_ENV:'test'}, windowsHide:true,
});
if (child.error) throw child.error;
process.exitCode = child.status ?? 1;
