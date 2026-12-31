// Run the network-independent regression suite with one command.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const cwd = fileURLToPath(new URL('../BuildingScore_v03/', import.meta.url));
function run(...args) {
  const result = spawnSync(process.execPath, args, {cwd, encoding: 'utf8'});
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error(args.join(' '), result.stdout, result.stderr);
    process.exit(result.status || 1);
  }
  const summary = result.stdout.split('\n').find(s => /^(PASS|Verified)/.test(s));
  console.log(summary || 'PASS ' + args[0]);
}
run('../tools/build_library.mjs','--check');
for (const test of ['engine','structure','segmentation','density','visual','arrangement',
                    'performance','detail','library','styles','style_match','upload_recovery']) {
  run('test_' + test + '.mjs');
}
