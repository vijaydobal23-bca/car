import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const glbSource = path.resolve(rootDir, 'lambo.glb');

/**
 * Serves the existing root-level `lambo.glb` at `/lambo.glb` in dev/preview
 * and copies it into `dist/lambo.glb` on build without duplicating the 40 MB asset.
 */
function serveRootGlb() {
  const attachMiddleware = (middlewares) => {
    middlewares.use('/lambo.glb', (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (!fs.existsSync(glbSource)) return next();
      const stat = fs.statSync(glbSource);
      res.setHeader('Content-Type', 'model/gltf-binary');
      res.setHeader('Content-Length', stat.size);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      if (req.method === 'HEAD') {
        res.statusCode = 200;
        return res.end();
      }
      fs.createReadStream(glbSource).pipe(res);
    });
  };

  return {
    name: 'serve-root-glb',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
    closeBundle() {
      const distDir = path.resolve(rootDir, 'dist');
      if (fs.existsSync(glbSource) && fs.existsSync(distDir)) {
        fs.copyFileSync(glbSource, path.resolve(distDir, 'lambo.glb'));
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serveRootGlb()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          three: ['three'],
        },
      },
    },
  },
});
