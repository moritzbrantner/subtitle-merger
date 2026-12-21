import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => JSON.parse(readFileSync(new URL("../" + path, import.meta.url), "utf8"));
const { dependencies } = read("frontend/package.json");
const { overrides = {} } = read("package.json");
const { repositories } = read(".coding-tooling.source-deps.json").javascript;
const name = "@moritzbrantner/timeline-editor";
const timeline = repositories.find(repo => repo.packages.some(pkg => pkg.package === name));
const slug = timeline.git.replace(/^https:\/\/github.com\//, "").replace(/\.git$/, "");
const expected = { [name]: `github:${slug}#${timeline.rev}` };

// Timeline ships from source. Its shared dependencies ship from distribution commits.
const shared = read(`${timeline.localPath}/package.json`).dependencies;
for (const pkg of ["@moenarch/editor-core", "@moritzbrantner/ui"]) {
  assert.ok(shared[pkg], `Timeline Editor must declare ${pkg}`);
  expected[pkg] = shared[pkg];
}
for (const [pkg, pin] of Object.entries(expected)) {
  assert.equal(dependencies[pkg], pin, `Frontend and Timeline Editor disagree on ${pkg}`);
  if (pkg in overrides) assert.equal(overrides[pkg], pin, `Root override changes ${pkg}`);
}
