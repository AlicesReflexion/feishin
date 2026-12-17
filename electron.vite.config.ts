import { defineConfig, UserConfig } from 'electron-vite';
import { resolve } from 'path';
import conditionalImportPlugin from 'vite-plugin-conditional-import';
import dynamicImportPlugin from 'vite-plugin-dynamic-import';
import { ViteEjsPlugin } from 'vite-plugin-ejs';

import { kuromojiDictionaryPlugin } from './vite.kuromoji-plugin';
import { pdfAssets } from './vite.pdf-assets';
import { createReactPlugin } from './vite.react-plugin';

const currentOSEnv = process.platform;
const electronRendererTarget = 'chrome150';

const createConfig = (isDevelopment: boolean): UserConfig => {
    const enableSourcemaps = isDevelopment || process.env.FEISHIN_SOURCEMAPS === 'true';

    return {
        main: {
            build: {
                sourcemap: enableSourcemaps,
            },
            define: {
                'import.meta.env.IS_LINUX': JSON.stringify(currentOSEnv === 'linux'),
                'import.meta.env.IS_MACOS': JSON.stringify(currentOSEnv === 'darwin'),
                'import.meta.env.IS_WIN': JSON.stringify(currentOSEnv === 'win32'),
            },
            plugins: [
                dynamicImportPlugin(),
                conditionalImportPlugin({
                    currentEnv: currentOSEnv,
                    envs: ['win32', 'linux', 'darwin'],
                }),
            ],
            resolve: {
                alias: {
                    '/@/main': resolve('src/main'),
                    '/@/shared': resolve('src/shared'),
                },
            },
        },
        preload: {
            build: {
                sourcemap: enableSourcemaps,
            },
            resolve: {
                alias: {
                    '/@/preload': resolve('src/preload'),
                    '/@/shared': resolve('src/shared'),
                },
            },
        },
        renderer: {
            build: {
                cssMinify: 'esbuild',
                minify: 'esbuild',
                modulePreload: {
                    polyfill: false,
                },
                sourcemap: enableSourcemaps,
                target: electronRendererTarget,
            },
            css: {
                modules: {
                    generateScopedName: 'fs-[name]-[local]',
                    localsConvention: 'camelCase',
                },
            },
            plugins: [
                createReactPlugin(),
                pdfAssets(),
                ...(isDevelopment ? [kuromojiDictionaryPlugin({ emitDictionary: false })] : []),
                ViteEjsPlugin({ web: false }),
            ],
            resolve: {
                alias: {
                    '/@/i18n': resolve('src/i18n'),
                    '/@/lyrics-conversion-api': resolve(
                        isDevelopment
                            ? 'src/renderer/features/lyrics/api/development-lyrics-conversion-api.ts'
                            : 'src/renderer/features/lyrics/api/electron-lyrics-conversion-api.ts',
                    ),
                    '/@/remote': resolve('src/remote'),
                    '/@/renderer': resolve('src/renderer'),
                    '/@/shared': resolve('src/shared'),
                    ...(isDevelopment ? { path: resolve('src/renderer/shims/path.ts') } : {}),
                },
            },
        },
    };
};

export default defineConfig(({ command }) => createConfig(command === 'serve'));
