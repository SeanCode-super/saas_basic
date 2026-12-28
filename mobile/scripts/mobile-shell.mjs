import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Only files from this H5 build can enter the cache. No request-derived
// cache keys, API responses, downloads, or user records.
const root = process.env.MOBILE_OUTPUT_ROOT || "dist/h5";
const files = ["index.html", ...readdirSync(root, { recursive: true })
  .filter((path) => /^(js\/.+\.js|css\/.+\.css|static\/(tabs|images)\/(workbench|workflow|crm|contact|profile)(-active)?\.png)$/.test(path)).sort()];
const hash = createHash("sha256");
for (const file of files) hash.update(file).update(readFileSync(join(root, file)));
const worker = readFileSync(new URL("./mobile-worker.js", import.meta.url), "utf8");
const revision = hash.update(worker).digest("hex").slice(0, 24);
writeFileSync(join(root, "mobile-shell.js"),
  `const files = ${JSON.stringify(files)}, revision = "${revision}";\n${worker}`);
