import { readFileSync, writeFileSync } from "node:fs";

const read = path => JSON.parse(readFileSync(path, "utf8"));
const version = read("public/changelog.json").entries[0].version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error("Invalid Web release version");
for (const path of ["package.json", "package-lock.json"]) {
  const pkg = read(path);
  const targets = pkg.packages ? [pkg, pkg.packages[""]] : [pkg];
  if (targets.every(item => item.version === version)) continue;
  if (process.argv.includes("--check")) throw new Error(path + " is stale. Run npm run version:sync");
  for (const item of targets) item.version = version;
  writeFileSync(path, JSON.stringify(pkg, null, 2) + "\n");
}
