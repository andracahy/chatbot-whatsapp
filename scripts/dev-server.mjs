import { context } from "esbuild";
import { spawn } from "node:child_process";
import { buildOptions } from "./esbuild-server.mjs";

// Dev: watch + rebuild + restart child node. Next HMR untuk app/ ditangani
// sendiri oleh Next di dalam handler; esbuild hanya mengurus server + lib.
let child = null;

function restart() {
  if (child) child.kill();
  child = spawn(process.execPath, [".server-dist/server.mjs"], {
    stdio: "inherit",
    env: process.env,
  });
}

const ctx = await context({
  ...buildOptions,
  plugins: [
    ...buildOptions.plugins,
    {
      name: "restart-on-rebuild",
      setup(build) {
        build.onEnd((result) => {
          if (result.errors.length) {
            console.error("[dev-server] build error, tidak restart");
            return;
          }
          console.log("[dev-server] rebuilt, restart server...");
          restart();
        });
      },
    },
  ],
});

await ctx.watch();
console.log("[dev-server] watching...");
