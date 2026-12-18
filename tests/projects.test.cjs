const { test } = require("node:test"),
  assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { detect } = require("../src/projects");
test("detect a relocatable CMake sample", () => {
  const folder = path.resolve(__dirname, "../examples/MazeRouter");
  const x = detect({ scheme: "file", fsPath: folder }, os.tmpdir());
  assert.equal(x.matched, true);
  assert.equal(x.cfg.run, '"{build}/maze_router"');
  assert.equal(x.cfg.output, "routed.def");
});
test("an ambiguous executable needs settings", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "routing-lab-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(
    path.join(dir, "CMakeLists.txt"),
    "add_executable(a a.cpp)\nadd_executable(b b.cpp)",
  );
  assert.equal(
    detect({ scheme: "file", fsPath: dir }, os.tmpdir()).cfg.run,
    "",
  );
});
test("no remote path guessing", () =>
  assert.equal(
    detect(
      {
        scheme: "vscode-remote",
        authority: "ssh-remote+server",
        path: "/root",
      },
      os.tmpdir(),
    ),
    null,
  ));

const { wireDiff } = require("../webview/wire-diff");
test("partial overlap, opposite directions, different metal layers", () => {
  const v = wireDiff(
    [
      ["M2", 0, 10, 12, 10],
      ["M3", 2, 0, 2, 4],
    ],
    [
      ["M2", 18, 10, 8, 10],
      ["M2", 2, 0, 2, 4],
    ],
  );
  assert.deepEqual(v.shared, [["M2", 8, 10, 12, 10]]);
  assert.deepEqual(v.current, [
    ["M2", 0, 10, 8, 10],
    ["M3", 2, 0, 2, 4],
  ]);
  assert.deepEqual(v.reference, [
    ["M2", 12, 10, 18, 10],
    ["M2", 2, 0, 2, 4],
  ]);
});
test("a wire split at an extra point is still the same wire", () => {
  const v = wireDiff(
    [["M1", 2, 0, 2, 10]],
    [
      ["M1", 2, 0, 2, 4],
      ["M1", 2, 4, 2, 10],
    ],
  );
  assert.deepEqual(v.current, []);
  assert.deepEqual(v.reference, []);
  assert.equal(v.shared.length, 2);
});
