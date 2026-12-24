// The commands of src-tauri/src/main.rs, in Node. Shared by the dev server and the tests; never shipped.
import { spawn } from 'node:child_process';
import { copyFile, mkdtemp, rename, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const FFMPEG = process.env.FFMPEG || 'ffmpeg';

export async function createHost() {
  const dir = await mkdtemp(join(tmpdir(), 'clipforge-'));
  const jobs = new Map();
  return {
    dir,
    ffmpeg: ({ id, args }) => new Promise((resolve, reject) => {
      const p = spawn(FFMPEG, ['-progress', 'pipe:1', '-nostats', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
      jobs.set(id, p);
      let log = '';
      p.stdout.resume();
      p.stderr.on('data', (d) => { log = (log + d).slice(-65536); });
      p.on('error', reject);
      p.on('close', (code) => { jobs.delete(id); resolve({ ok: code === 0, log }); });
    }),
    cancel: async ({ id }) => { jobs.get(id)?.kill(); return null; },
    temp_dir: async () => dir,
    file_size: async ({ path }) => stat(path).then((s) => s.size, () => null),
    copy_file: async ({ from, to }) => { await copyFile(from, to); return null; },
    move_temp: async ({ from, to }) => { await rename(from, to); return null; },
    remove_temp: async ({ path }) => { await rm(path, { force: true }); return null; },
    reveal: async () => null,
    close: () => rm(dir, { recursive: true, force: true }),
  };
}
