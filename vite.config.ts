import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          // Inject full list of built assets into dist/sw.js for instant offline precaching
          const swPath = path.join(distDir, 'sw.js');
          if (fs.existsSync(distDir) && fs.existsSync(swPath)) {
            const collected: string[] = [];
            const walk = (dir: string) => {
              for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                  walk(full);
                } else {
                  const rel = '/' + path.relative(distDir, full).replace(/\\/g, '/');
                  if (
                    rel === '/sw.js' ||
                    rel === '/_headers' ||
                    rel === '/_redirects' ||
                    rel === '/404.html' ||
                    rel === '/robots.txt' ||
                    rel === '/sitemap.xml' ||
                    rel === '/llms.txt' ||
                    rel.endsWith('.map') ||
                    rel.endsWith('.md')
                  ) continue;
                  collected.push(rel);
                }
              }
            };
            walk(distDir);
            const buildId = Date.now().toString(36);
            let swContent = fs.readFileSync(swPath, 'utf8');
            swContent = swContent
              .replace('__BUILD_ID__', buildId)
              .replace('[/* __PRECACHE_INJECT__ */]', JSON.stringify(collected));
            fs.writeFileSync(swPath, swContent, 'utf8');
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
