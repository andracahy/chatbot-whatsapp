// Konfigurasi esbuild untuk membundel custom server (server.ts + src/lib).
// Kenapa esbuild, bukan tsx: Baileys v7 menarik `whatsapp-rust-bridge` yang
// ESM-only (export hanya kondisi "import"). Loader tsx gagal me-resolve-nya.
// Dengan esbuild + node_modules EXTERNAL, baileys di-resolve oleh Node ESM
// native saat runtime (yang menangani ESM-only dengan benar).

// Plugin: jadikan semua bare import (node_modules) external, KECUALI alias "@/".
// Bedakan alias project "@/..." dari scoped package "@scope/...".
const externalNodeModules = {
  name: "external-node-modules",
  setup(build) {
    build.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.path.startsWith("@/")) return undefined; // alias project, biarkan di-bundle
      return { path: args.path, external: true };
    });
  },
};

/** @type {import('esbuild').BuildOptions} */
export const buildOptions = {
  entryPoints: ["server.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20",
  outfile: ".server-dist/server.mjs",
  sourcemap: true,
  logLevel: "info",
  plugins: [externalNodeModules],
  // esbuild otomatis membaca tsconfig.json untuk resolve paths "@/*".
};
