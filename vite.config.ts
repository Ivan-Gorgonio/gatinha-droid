import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { serviceWorkerSource } from './tools/service-worker.ts';
function offlinePlugin(): Plugin {
  let outDir: string;
  return {
    name: 'gatinha-offline',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    async closeBundle() {
      const files: string[] = [];
      async function walk(dir: string) {
        for (const item of await readdir(dir, {
          withFileTypes: true
        })) {
          const file = join(dir, item.name);
          if (item.isDirectory()) await walk(file);else if (item.name !== 'sw.js') files.push(file);
        }
      }
      await walk(outDir);
      files.sort();
      const hash = createHash('sha256');
      for (const file of files) {
        hash.update(relative(outDir, file));
        hash.update(await readFile(file));
      }
      const cache = `gatinha-${hash.digest('hex').slice(0, 16)}`,
        urls = files.map(f => './' + relative(outDir, f).replaceAll('\\', '/'));
      await writeFile(join(outDir, 'sw.js'), serviceWorkerSource(cache, urls));
    }
  };
}
export default defineConfig({
  base: './',
  plugins: [preact({
    prefreshEnabled: false
  }), offlinePlugin()],
  build: {
    target: 'es2022'
  }
});
