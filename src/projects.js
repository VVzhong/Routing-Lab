"use strict";
const fs = require("fs"),
  path = require("path"),
  crypto = require("crypto");
const win = process.platform === "win32";
let distro = "Ubuntu";
function setDistro(d) {
  if (!/^[a-zA-Z0-9._-]+$/.test(d)) throw Error("Invalid WSL distribution");
  distro = d;
}
function linux(p) {
  if (!win) return p;
  const s = p.replaceAll("\\", "/");
  const unc = s.match(/^\/\/wsl(?:\.localhost|\$)\/([^/]+)(\/.*)/i);
  if (unc && unc[1].toLowerCase() === distro.toLowerCase()) return unc[2];
  if (!/^[A-Za-z]:\//.test(s))
    throw Error("Expected a local drive or matching WSL distribution");
  return "/mnt/" + s[0].toLowerCase() + s.slice(2);
}
function local(uri) {
  if (uri.scheme === "file") return uri.fsPath;
  if (
    uri.scheme !== "vscode-remote" ||
    uri.authority.toLowerCase() !== "wsl+" + distro.toLowerCase()
  )
    return null;
  if (/^\/mnt\/[a-z]\//i.test(uri.path))
    return path.win32.normalize(uri.path[5] + ":" + uri.path.slice(6));
  return path.win32.normalize("\\\\wsl.localhost\\" + distro + uri.path);
}
function detect(uri, storage) {
  const folder = local(uri);
  if (!folder) return null;
  const name = path.basename(folder);
  const id = crypto
    .createHash("sha256")
    .update(win && !folder.startsWith("\\\\") ? folder.toLowerCase() : folder)
    .digest("hex")
    .slice(0, 16);
  const sourceTree = "openroad/drt/src/dr/FlexGridGraph_maze.cpp";
  const legacy =
    fs.existsSync(path.join(folder, sourceTree)) &&
    fs.existsSync(path.join(folder, "MODULE.bazel"));
  const base = path.join(storage, "projects", id);
  const project = {
    folder,
    uri,
    name,
    id,
    legacy,
    base,
    dir: path.join(base, "runs"),
  };
  if (legacy)
    return {
      ...project,
      matched: true,
      method: "OpenROAD · Bazel",
      source: sourceTree,
      cfg: {
        mode: win ? "wsl" : "native",
        build:
          "bazelisk build --//:platform=gui --jobs=3 --remote_cache= --color=no --curses=no //:openroad",
        run: "bazel-bin/openroad/openroad",
        source: sourceTree,
        units: "1000",
        args: "",
        cases: "",
        output: "",
      },
    };
  const files = [],
    dirs = [];
  function scan(sub) {
    try {
      for (const x of fs
        .readdirSync(path.join(folder, sub), { withFileTypes: true })
        .slice(0, 700)) {
        if (x.isSymbolicLink() || x.name.startsWith(".")) continue;
        const n = sub ? sub + "/" + x.name : x.name;
        if (x.isFile()) files.push(n);
        if (
          x.isDirectory() &&
          !sub &&
          /^(src|source|test|cases|data|inputs?|examples?|benchmarks?|bin)$/i.test(
            n,
          )
        )
          dirs.push(n);
      }
    } catch {}
  }
  scan("");
  dirs.forEach(scan);
  const read = (f) => {
    try {
      const t = path.join(folder, f);
      return files.includes(f) && fs.statSync(t).size < 600000
        ? fs.readFileSync(t, "utf8")
        : "";
    } catch {
      return "";
    }
  };
  const sources = files.filter((x) => /\.(cpp|cc|cxx)$/i.test(x));
  let source =
    sources.find((x) => /maze|route/i.test(x)) ||
    sources.find((x) => /main\./.test(x)) ||
    sources[0] ||
    "";
  const quote = (s) => '"' + s.replaceAll('"', "") + '"';
  const one = (matches) => (matches.length === 1 ? matches[0] : "");
  const cmake = read("CMakeLists.txt"),
    make = read("Makefile") || read("makefile"),
    bazel = read("BUILD.bazel") || read("BUILD");
  const best = (list) =>
    one(list) || one(list.filter((x) => /rout|maze/i.test(x)));
  let method = "Custom",
    build = "",
    run = "";
  if (cmake) {
    method = "CMake";
    const target = best(
      [
        ...cmake
          .replace(/#.*/g, "")
          .matchAll(/add_executable\s*\(\s*([\w.+-]+)/gi),
      ].map((m) => m[1]),
    );
    build =
      'cmake -S . -B "{build}"\ncmake --build "{build}" --config Release --parallel 3';
    if (target) run = '"{build}/' + target + '"';
  } else if (make) {
    method = "Make";
    build = "make -j3";
    const target =
      make.match(
        /^(?:TARGET|EXE|PROGRAM|BIN_NAME|EXECUTABLE)\s*[:?+]?=\s*([\w./-]+)\s*$/m,
      )?.[1] ||
      make.match(/^all\s*:\s*([\w./-]+)\s*$/m)?.[1] ||
      [...make.matchAll(/^([\w./-]+)\s*:(?!=)/gm)]
        .map((m) => m[1])
        .find(
          (t) =>
            !t.endsWith(".o") &&
            !/^(all|clean|test|install|run|\.PHONY)$/.test(t),
        );
    if (target) run = quote("./" + target);
  } else if (
    bazel ||
    files.includes("MODULE.bazel") ||
    files.includes("WORKSPACE")
  ) {
    method = "Bazel";
    const target = best(
      [
        ...bazel.matchAll(/cc_binary\s*\(\s*name\s*=\s*["']([\w.+-]+)["']/g),
      ].map((m) => m[1]),
    );
    build = "bazelisk build " + (target ? "//:" + target : "//...");
    if (target) run = "./bazel-bin/" + target;
  } else if (sources.length === 1) {
    method = "C++";
    build = "g++ -std=c++17 -O2 " + quote(source) + ' -o "{build}/router"';
    run = '"{build}/router"';
  } else if (files.includes("main.py") || files.includes("router.py")) {
    method = "Python";
    source = files.includes("router.py") ? "router.py" : "main.py";
    run = "python3 " + source;
  }
  const inputs = files
    .filter(
      (x) =>
        /\.(def|gr)$/i.test(x) &&
        !/(^|\/)(out|output|routed|result|final)\.def$/i.test(x),
    )
    .slice(0, 100);
  const evidence = [name, source, run, ...files.slice(0, 200)].join(" ");
  const matched = !!(
    inputs.length ||
    /\.guide\b|\.lef\b|ISPD|布线/i.test(evidence) ||
    ((sources.length || cmake || make || bazel || method === "Python") &&
      /rout(?:er|ing|e)|maze/i.test(evidence))
  );
  const hints = read(source);
  const result =
    hints
      .match(/["']([\w./-]+\.(?:def|guide|layout\.json))["']/gi)
      ?.map((x) => x.slice(1, -1))
      .find((x) => /routed|out|result|final/.test(x)) || "";
  const mode = win
    ? uri.scheme === "vscode-remote" ||
      folder.startsWith("\\\\") ||
      !files.some((f) => f.endsWith(".exe"))
      ? "wsl"
      : "native"
    : "native";
  const cfg = {
    mode,
    build,
    run,
    source,
    output: result,
    units: "1000",
    cases: inputs.length ? inputs.join("\n") : "",
    args: inputs.length && /argv\s*\[\s*1\s*\]/.test(hints) ? '"{input}"' : "",
  };
  return { ...project, method, matched, source, cfg };
}
module.exports = { linux, local, detect, setDistro };
