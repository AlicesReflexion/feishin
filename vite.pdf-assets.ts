import type { Plugin } from 'vite';

import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

// PDF.js requests these by their original names when a page uses a specific font or codec.
export const pdfAssets = (): Plugin => {
    const root = path.dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
    const files = new Map<string, string>();
    for (const dir of ['cmaps', 'iccs', 'standard_fonts', 'wasm']) {
        for (const name of fs.readdirSync(path.join(root, dir))) {
            if (!name.startsWith('quickjs-'))
                files.set(`${dir}/${name}`, path.join(root, dir, name));
        }
    }
    return {
        configureServer(server) {
            server.middlewares.use('/assets/pdfjs', (req, res, next) => {
                const file = files.get(req.url?.slice(1) ?? '');
                if (!file) return next();
                if (file.endsWith('.js')) res.setHeader('Content-Type', 'text/javascript');
                if (file.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm');
                fs.createReadStream(file).on('error', next).pipe(res);
            });
        },
        generateBundle() {
            for (const [name, file] of files) {
                this.emitFile({
                    fileName: `assets/pdfjs/${name}`,
                    source: fs.readFileSync(file),
                    type: 'asset',
                });
            }
        },
        name: 'pdf-assets',
    };
};
