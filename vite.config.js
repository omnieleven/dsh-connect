import { cloudflare } from "@cloudflare/vite-plugin";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Workers Builds invokes cf build on a clean checkout, without npm run deploy.
// Use the same audited asset table as the standalone server and the Web ZIP.
const id = "virtual:connect-assets";
export default {
  plugins: [
    cloudflare(),
    {
      name: "connect-assets",
      resolveId(source) {
        if (source === id) return "\0" + id;
      },
      load(source) {
        if (source !== "\0" + id) return;
        if (process.env.RELAY_ONLY === "1") return "export default null";
        execFileSync(process.execPath, ["build.js"], { stdio: "inherit" });
        return "export default " + readFileSync("dist/assets.json", "utf8");
      },
    },
  ],
};
