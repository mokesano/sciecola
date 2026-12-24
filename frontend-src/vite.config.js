import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import mdx from '@mdx-js/rollup';
import remarkGfm from 'remark-gfm';
import remarkFrontmatter from 'remark-frontmatter';

// Deployment target is controlled by DEPLOY_TARGET at build time.
// - 'php' (default): built app is served under /app/ alongside the PHP entry
//   point in public/. Matches the existing on-prem hosting layout.
// - 'cloudflare': built app is served from the site root. Use this when
//   uploading the build output to Cloudflare Pages or any static host that
//   serves the app at /. Set `DEPLOY_TARGET=cloudflare` (or VITE_BASE=/) in
//   the Cloudflare Pages build env.
const deployTarget = (process.env.DEPLOY_TARGET || 'php').toLowerCase();
const explicitBase = process.env.VITE_BASE;
const buildBase    = explicitBase || (deployTarget === 'cloudflare' ? '/' : '/app/');

// Pemecahan berkas JS menjadi tiga, tanpa subfolder:
//   sciecola-app.js                 kerangka + beranda (main.jsx dan semua yang diimpor langsung)
//   sciecola-app-public-<hash>.js   halaman publik       (src/routes/publicPages.js)
//   sciecola-app-private-<hash>.js  dasbor, akun, admin  (src/routes/privatePages.js)
// Setiap modul ditempatkan menurut siapa yang mengimpornya: yang dipakai kerangka tetap di
// berkas utama; yang dipakai halaman publik (termasuk yang juga dipakai halaman privat) ke
// "public"; sisanya yang hanya dipakai halaman privat ke "private".
const GROUP_ROOTS = [
  ['entry',   /[\\/]src[\\/]main\.jsx$/],
  ['public',  /[\\/]src[\\/]routes[\\/]publicPages\.js$/],
  ['private', /[\\/]src[\\/]routes[\\/]privatePages\.js$/],
];
function makeGrouper() {
  const memo = new Map();
  // Kembalikan [himpunan kelompok, lengkap?]; hasil yang terpotong siklus impor tidak disimpan.
  const rootsOf = (id, getModuleInfo, stack) => {
    if (memo.has(id)) return [memo.get(id), true];
    const own = GROUP_ROOTS.find(([, re]) => re.test(id));
    if (own) { const s = new Set([own[0]]); memo.set(id, s); return [s, true]; }
    if (stack.has(id)) return [new Set(), false];
    stack.add(id);
    const info = getModuleInfo(id);
    const out = new Set();
    let complete = true;
    const visit = (imp, mapEntry) => {
      const [s, ok] = rootsOf(imp, getModuleInfo, stack);
      if (!ok) complete = false;
      s.forEach((r) => out.add(mapEntry && r === 'entry' ? 'public' : r));
    };
    for (const imp of info?.importers ?? []) visit(imp, false);
    // Hanya diimpor dinamis (mis. import.meta.glob di halaman dokumen): ikut kelompok pengimpornya.
    if (out.size === 0) for (const imp of info?.dynamicImporters ?? []) visit(imp, true);
    stack.delete(id);
    if (complete) memo.set(id, out);
    return [out, complete];
  };
  return (id, meta) => {
    if (typeof meta?.getModuleInfo !== 'function') return undefined; // pembagian bawaan bundler
    const [roots] = rootsOf(id, meta.getModuleInfo, new Set());
    if (roots.has('entry')) return undefined;   // tetap di sciecola-app.js
    if (roots.has('public')) return 'public';
    if (roots.has('private')) return 'private';
    return undefined;
  };
}

export default defineConfig(({ command }) => ({
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/__tests__/setup.js',
    css: false,
  },
  plugins: [
    mdx({ remarkPlugins: [remarkGfm, remarkFrontmatter] }),
    react(),
    // Tailwind dikompilasi ke sciecola-app.css (menggantikan cdn.tailwindcss.com).
    tailwindcss(),
  ],

  publicDir: command === 'build' ? false : '../public',

  base: command === 'build' ? buildBase : '/',

  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path,
      },
    },
  },

  build: {
    outDir: '../public/app',
    emptyOutDir: true,
    // Satu berkas CSS (sciecola-app.css, dirujuk includes/sciecolaUI.php) walau JS dipecah per halaman.
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        entryFileNames: 'sciecola-app.js',
        assetFileNames: 'sciecola-app.[ext]',
        // Dua kelompok halaman (lihat GROUP_ROOTS di atas), langsung di public/app/.
        // Hash isi di nama berkas: .htaccess men-cache JS 1 bulan, jadi versi baru = nama baru.
        manualChunks: makeGrouper(),
        chunkFileNames: 'sciecola-app-[name]-[hash].js',
      },
    },
  },
}));
