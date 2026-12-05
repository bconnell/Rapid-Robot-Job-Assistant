import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { PACKAGED_DOCS } from './scripts/validate-build-output.mjs';

function copyManifest(): Plugin {
  return {
    name: 'copy-extension-manifest',
    writeBundle() {
      mkdirSync(resolve('dist'), { recursive: true });
      copyFileSync(resolve('src/manifest/manifest.json'), resolve('dist/manifest.json'));
    }
  };
}

function copyHtmlEntries(): Plugin {
  const pages = ['popup', 'sidepanel', 'options'];
  return {
    name: 'copy-extension-html',
    writeBundle() {
      for (const page of pages) {
        const source = resolve(`src/${page}/${page}.html`);
        const target = resolve(`dist/${page}/${page}.html`);
        mkdirSync(dirname(target), { recursive: true });
        copyFileSync(source, target);
      }
    }
  };
}

function copySharedStyles(): Plugin {
  return {
    name: 'copy-shared-styles',
    writeBundle() {
      const target = resolve('dist/shared/styles.css');
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(resolve('src/shared/styles.css'), target);
    }
  };
}

function copyDocs(): Plugin {
  return {
    name: 'copy-docs',
    writeBundle() {
      const target = resolve('dist/docs');
      mkdirSync(target, { recursive: true });
      for (const doc of PACKAGED_DOCS) {
        copyFileSync(resolve('docs', doc), resolve(target, doc));
      }
    }
  };
}

export default defineConfig({
  plugins: [react(), copyManifest(), copyHtmlEntries(), copySharedStyles(), copyDocs()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        'background/serviceWorker': resolve(__dirname, 'src/background/serviceWorker.ts'),
        'popup/main': resolve(__dirname, 'src/popup/main.tsx'),
        'sidepanel/main': resolve(__dirname, 'src/sidepanel/main.tsx'),
        'options/main': resolve(__dirname, 'src/options/main.tsx')
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]'
      }
    }
  }
});
