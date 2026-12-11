// Keep the native crate and the React source below src/ without relying on discovery.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../../', import.meta.url));
const cli = join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
const result = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], {
  cwd: root,
  env: { ...process.env, TAURI_APP_PATH: join(root, 'src', 'backend'), TAURI_FRONTEND_PATH: root },
  stdio: 'inherit',
  shell: false,
});
if (result.error) { console.error(result.error.message); process.exitCode = 1; }
else { process.exitCode = result.status ?? 1; }
