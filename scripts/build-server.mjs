import { build } from "esbuild";
import { buildOptions } from "./esbuild-server.mjs";

// Build sekali untuk produksi -> .server-dist/server.mjs
await build(buildOptions);
console.log("[build-server] OK -> .server-dist/server.mjs");
