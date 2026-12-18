const vscode = require("vscode"),
  fs = require("fs"),
  path = require("path"),
  cp = require("child_process"),
  crypto = require("crypto");
const { detect, linux, local, setDistro } = require("./projects");
let root, zh, distro, python;
const t = (cn, en) => (zh ? cn : en);
const asset = (...f) => path.join(__dirname, "..", ...f);
const read = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const enc = (s) => fs.readFileSync(asset("webview", s), "utf8");
let panel,
  context,
  channel,
  busy = false,
  active = "",
  output = "",
  bar,
  project,
  projects = [],
  cfg,
  cases;
const send = (msg) => panel?.webview.postMessage(msg);
const setting = () => "routingLab.config." + project.id;
const hash = (s) =>
  crypto.createHash("sha256").update(s).digest("hex").slice(0, 12);
function recs() {
  const dir = project.dir;
  if (project.snapshot) return [read(path.join(project.folder, "run.json"))];
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .sort()
    .reverse()
    .filter(
      (n) => /^[\w-]+$/.test(n) && fs.existsSync(path.join(dir, n, "run.json")),
    )
    .flatMap((n) => {
      try {
        const v = read(path.join(dir, n, "run.json"));
        return v.id === n ? [v] : [];
      } catch {
        return [];
      }
    });
}
function select(p) {
  project = p;
  cfg = p.viewer ? p.cfg : context.workspaceState.get(setting(), p.cfg);
  if (p.legacy) cases = read(asset("adapters", "cases.json"));
  else {
    const inputs = cfg.cases
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
    cases = inputs.length
      ? Object.fromEntries(inputs.map((x) => [hash(x), { name: x, input: x }]))
      : { default: { name: t("默认案例", "Default case"), input: "" } };
  }
  active = context.workspaceState.get(
    "active." + p.id,
    p.legacy ? context.workspaceState.get("case", "gcd") : "default",
  );
  if (!Object.hasOwn(cases, active)) active = Object.keys(cases)[0];
  output = "";
}
function catalog(reason = "ready") {
  send({
    type: "catalog",
    cases,
    runs: recs(),
    active,
    busy,
    output,
    reason,
    zh,
    distro,
    project: {
      viewer: !!project.viewer,
      snapshot: !!project.snapshot,
      name: project.name,
      method: project.method,
      legacy: project.legacy,
      id: project.id,
      folder: project.folder,
    },
    cfg,
    defaults: project.cfg,
    projects: projects.map((p) => [p.id, p.name]),
  });
}
function getRun(id) {
  if (!recs().some((x) => x.id === id && x.case === active))
    throw Error(t("当前项目没有这条记录", "Run not found in this project"));
  return path.join(project.dir, id);
}
function result(id) {
  return read(path.join(getRun(id), "layout.json"));
}
async function code() {
  const source = cfg ? cfg.source : project.source;
  if (!source) return;
  if (source.split(/[\\/]/).includes("..") || path.isAbsolute(source))
    throw Error(
      t("源码位置请填写项目中的相对路径", "Use a project-relative source path"),
    );
  const file = vscode.Uri.joinPath(project.uri, ...source.split(/[\\/]/));
  const doc = await vscode.workspace.openTextDocument(file);
  const at = doc
    .getText()
    .split("\n")
    .findIndex(
      (x) =>
        x.includes("++nextPathCost") || x.includes("constexpr int turnCost"),
    );
  const ed = await vscode.window.showTextDocument(doc, {
    viewColumn: vscode.ViewColumn.One,
    preview: false,
    preserveFocus: true,
  });
  if (at > 0) {
    const p = new vscode.Position(at, 4);
    ed.selection = new vscode.Selection(p, p);
    ed.revealRange(
      new vscode.Range(p, p),
      vscode.TextEditorRevealType.InCenter,
    );
  }
}
function log(s) {
  channel.append(s);
  output = (output + s).slice(-5000);
  send({ type: "log", busy, output });
}
function trusted() {
  if (!vscode.workspace.isTrusted)
    throw Error(
      t(
        "此工作区处于受限模式，只能浏览历史结果。",
        "This workspace is restricted. Only saved results can be viewed.",
      ),
    );
}
function track() {
  bar.text = busy
    ? t("$(sync~spin) 布线中", "$(sync~spin) Routing")
    : t("$(circuit-board) 布线实验台", "$(circuit-board) Routing Lab");
  bar.tooltip = project?.name || "Routing Lab";
}
function command(importPath) {
  const wsl = cfg.mode === "wsl" && process.platform === "win32";
  const convert = wsl ? linux : (x) => x;
  const runtime =
    python || (process.platform === "win32" && !wsl ? "python.exe" : "python3");
  const bin = wsl ? "wsl.exe" : runtime;
  const prefix = wsl
    ? ["-d", distro, "--cd", linux(project.folder), "--", runtime]
    : [];
  const adapter = asset(
    "adapters",
    project.legacy && !importPath ? "openroad.py" : "runner.py",
  );
  const args = [...prefix, "-I", "-X", "utf8", "-u", convert(adapter)];
  const options = { ...cfg };
  if (options.run.startsWith("python3 ") && runtime !== "python3")
    options.run =
      '"' + runtime.replaceAll("\\", "/") + '" ' + options.run.slice(8);
  return {
    bin,
    args,
    request: JSON.stringify({
      cfg: options,
      key: active,
      folder: convert(project.folder),
      base: convert(project.base),
      input: cases[active].input || "",
      importPath: importPath ? convert(importPath) : undefined,
    }),
  };
}
async function build(importPath) {
  if (busy) return;
  if (project.snapshot) return loadResult(true);
  if (project.viewer && !importPath) return loadResult(false);
  trusted();
  if (
    !importPath &&
    vscode.workspace.textDocuments.some(
      (d) =>
        d.isDirty &&
        d.uri.scheme === project.uri.scheme &&
        d.uri.path
          .toLowerCase()
          .startsWith(project.uri.path.toLowerCase() + "/"),
    )
  )
    throw Error(
      t(
        "请先保存项目里的代码（Ctrl+S）。",
        "Save edited files first (Ctrl+S).",
      ),
    );
  if (!Object.hasOwn(cases, active) || !/^\w+$/.test(active))
    throw Error(t("请选择有效的案例", "Select a valid case"));
  if (
    !importPath &&
    cfg?.cases.includes("\n") &&
    !(cfg.run + " " + cfg.args).includes("{input}")
  ) {
    send({ type: "setup" });
    throw Error(
      t(
        "请在运行参数中用 {input} 引用所选案例，或清空用不到的输入列表。",
        "Use {input} in the command arguments or clear unused inputs.",
      ),
    );
  }
  if (!importPath && cfg && !cfg.run.trim()) {
    send({ type: "setup" });
    throw Error(
      t(
        "有多个入口或未找到可执行程序，请先在项目设置中填写运行命令。",
        "Set the executable in Project settings.",
      ),
    );
  }
  const { bin, args, request } = command(importPath);
  const last = recs().find((r) => r.case === active)?.id;
  const lock = path.join(project.base, "building.lock");
  fs.mkdirSync(project.base, { recursive: true });
  if (fs.existsSync(lock)) {
    let running = true;
    try {
      process.kill(Number(fs.readFileSync(lock, "utf8")), 0);
    } catch (e) {
      running = e.code !== "ESRCH";
    }
    if (running)
      throw Error(
        t(
          "另一个窗口正在运行该项目。",
          "Another window is building this project.",
        ),
      );
    fs.unlinkSync(lock);
  }
  fs.writeFileSync(lock, String(process.pid), { flag: "wx" });
  busy = true;
  output = "";
  track();
  channel.clear();
  log(
    t("准备运行 ", "Running ") +
      project.name +
      " / " +
      cases[active].name +
      "\n",
  );
  try {
    await new Promise((resolve, reject) => {
      const proc = cp.spawn(bin, args, { windowsHide: true, cwd: root });
      for (const stream of [proc.stdout, proc.stderr]) {
        stream.setEncoding("utf8");
        stream.on("data", (s) => log(s));
      }
      proc.stdin.on("error", (e) => {
        if (e.code !== "EPIPE") log(e.message);
      });
      proc.stdin.end(request);
      proc.on("error", reject);
      proc.on("close", (rc) =>
        rc === 0
          ? resolve()
          : reject(
              Error(
                output.trim().split("\n").at(-1)?.slice(-240) ||
                  t("请检查运行日志", "Check the log"),
              ),
            ),
      );
    });
    if (recs().find((r) => r.case === active)?.id === last)
      throw Error(t("未生成新的实验记录", "No new record was created"));
  } catch (e) {
    log(t("\n运行失败：", "\nFailed: ") + e.message + "\n");
    throw Error(
      t(
        "运行失败，保留上一次结果。",
        "Run failed, previous result retained. ",
      ) + e.message,
    );
  } finally {
    busy = false;
    track();
    fs.rmSync(lock, { force: true });
    send({ type: "log", busy, output });
  }
  log(t("运行完成，已刷新走线。\n", "Layout updated.\n"));
  catalog("build");
}
async function exportCSV() {
  const rows = recs().reverse();
  if (!rows.length)
    throw Error(t("还没有可导出的实验", "No experiments to export."));
  const chosen = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file(
      path.join(require("os").homedir(), project.name + "_metrics.csv"),
    ),
    filters: { CSV: ["csv"] },
  });
  if (!chosen) return;
  const dest = chosen.fsPath;
  {
    const keys = [
      "case",
      "id",
      "created",
      "input",
      "layers",
      "unit",
      "length",
      "vias",
      "bends",
      "violations",
      "seconds",
      "nets",
      "segments",
      "source",
      "binary",
      "inputHash",
      "guide",
    ];
    const cell = (v) => {
      let s = String(v ?? "");
      if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return '"' + s.replaceAll('"', '""') + '"';
    };
    await vscode.workspace.fs.writeFile(
      chosen,
      Buffer.from(
        "\ufeff" +
          [
            keys.join(","),
            ...rows.map((r) => keys.map((k) => cell(r[k])).join(",")),
          ].join("\r\n") +
          "\r\n",
      ),
    );
  }
  send({ type: "csv", file: dest });
  vscode.window
    .showInformationMessage(
      t("已导出 ", "Exported ") + path.basename(dest),
      t("显示文件", "Show file"),
    )
    .then((a) => {
      if (a) vscode.commands.executeCommand("revealFileInOS", chosen);
    });
}
async function importFolder() {
  const chosen = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: t("打开布线项目", "Open routing project"),
  });
  if (!chosen?.length) return;
  if (!local(chosen[0]))
    throw Error(
      t("请选择本机或 WSL Ubuntu 文件夹", "Choose a local or WSL folder."),
    );
  await context.globalState.update("orlab.openFolder", local(chosen[0]));
  await vscode.commands.executeCommand("vscode.openFolder", chosen[0], {
    forceNewWindow: true,
  });
}
async function handle(m) {
  switch (m.type) {
    case "ready":
      catalog();
      break;
    case "import":
      await importFolder();
      break;
    case "doctor":
      await doctor();
      break;
    case "project": {
      if (busy) return;
      const p = projects.find((t) => t.id === m.key);
      if (p && !p.viewer) {
        select(p);
        projects = projects.filter((x) => !x.viewer);
        track();
        catalog("project");
        await code();
      }
      break;
    }
    case "save": {
      if (!cfg || busy || project.viewer) return;
      trusted();
      const next = Object.fromEntries(
        Object.keys(project.cfg).map((k) => [k, String(m.cfg[k] ?? "").trim()]),
      );
      if (
        !["native", "wsl"].includes(next.mode) ||
        !next.run ||
        !(+next.units > 0) ||
        !/^\d+$/.test(next.units)
      )
        throw Error(
          t(
            "请检查运行环境、运行命令与坐标单位。",
            "Check the environment, command and coordinate units.",
          ),
        );
      if (
        next.cases &&
        !(next.run + " " + next.args).includes("{input}") &&
        next.cases.includes("\n")
      )
        throw Error(
          t(
            "多个案例需要在运行命令或参数中使用 {input}。",
            "Use {input} for multiple inputs.",
          ),
        );
      await context.workspaceState.update(setting(), next);
      select(project);
      catalog("saved");
      break;
    }
    case "case":
      if (!busy && Object.hasOwn(cases, m.key)) {
        active = m.key;
        context.workspaceState.update("active." + project.id, active);
        output = "";
        catalog("case");
      }
      break;
    case "data":
      send({
        type: "data",
        id: m.id,
        ref: m.ref,
        geo: result(m.id),
        old: m.ref ? result(m.ref) : null,
      });
      break;
    case "code":
      await code();
      break;
    case "build":
      await build();
      break;
    case "log":
      channel.show(true);
      break;
    case "folder": {
      const pathToRun = getRun(m.id);
      const file = project.legacy ? "routed.def" : "layout.json";
      await vscode.commands.executeCommand(
        "revealFileInOS",
        vscode.Uri.file(path.join(pathToRun, file)),
      );
      break;
    }
    case "gui": {
      if (!project.legacy) return;
      trusted();
      const wsl = cfg.mode === "wsl" && process.platform === "win32";
      const exe =
        path.isAbsolute(cfg.run) || cfg.run.startsWith("/")
          ? cfg.run
          : path.join(project.folder, cfg.run);
      const view = getRun(m.id);
      const opts = ["-no_init", "-gui", "view.tcl"];
      const gui = wsl
        ? cp.spawn(
            "wsl.exe",
            [
              "-d",
              distro,
              "--cd",
              linux(view),
              "--",
              exe.startsWith("/") ? exe : linux(exe),
              ...opts,
            ],
            { windowsHide: true },
          )
        : cp.spawn(exe, opts, { cwd: view, windowsHide: true });
      gui.stdout.on("data", (s) => channel.append(s.toString()));
      gui.stderr.on("data", (s) => channel.append(s.toString()));
      gui.on("error", error);
      gui.on("close", (n) => {
        if (n)
          error(
            Error(
              t(
                "原生视图启动失败，请查看日志。",
                "Could not open the native GUI. See log.",
              ),
            ),
          );
      });
      break;
    }
    case "csv":
      await exportCSV();
      break;
  }
}
function error(e) {
  vscode.window.showErrorMessage("Routing Lab · " + e.message);
  send({ type: "error", text: e.message });
}
async function show(init = false) {
  if (!project) return importFolder();
  bar.show();
  await vscode.commands.executeCommand("setContext", "orlab.active", true);
  if (panel) {
    panel.reveal(vscode.ViewColumn.Two, init);
    return;
  }
  if (
    init &&
    !project.viewer &&
    (!vscode.window.activeTextEditor ||
      project.legacy ||
      project.name === "MazeRouter")
  )
    await code().catch((e) => channel.append(e.message));
  panel = vscode.window.createWebviewPanel(
    "orlab.view",
    t("布线实验台", "Routing Lab"),
    { viewColumn: vscode.ViewColumn.Two, preserveFocus: init },
    {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [],
    },
  );
  panel.onDidDispose(() => {
    panel = undefined;
    vscode.commands.executeCommand("setContext", "orlab.active", false);
  });
  panel.webview.onDidReceiveMessage((m) => handle(m).catch(error));
  const nonce = crypto.randomBytes(18).toString("hex");
  panel.webview.html = enc(zh ? "index.zh.html" : "index.html")
    .replaceAll("__NONCE__", nonce)
    .replace("/*STYLES*/", () => enc("style.css"))
    .replace("/*CODE*/", () => enc("wire-diff.js") + "\n" + enc("ui.js"));
}
exports.activate = async (ctx) => {
  context = ctx;
  root = ctx.globalStorageUri.fsPath;
  fs.mkdirSync(root, { recursive: true });
  const prefs = vscode.workspace.getConfiguration("routingLab");
  const lang = prefs.get("language", "auto");
  zh =
    lang === "zh" || (lang === "auto" && vscode.env.language.startsWith("zh"));
  distro = prefs.get("wslDistro", "Ubuntu");
  setDistro(distro);
  python = prefs.get("python", "");
  channel = vscode.window.createOutputChannel(
    t("Routing Lab · 运行日志", "Routing Lab · Log"),
  );
  bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 180);
  bar.command = "orlab.open";
  const reg = (k, f) =>
    vscode.commands.registerCommand(k, async () => {
      try {
        return await f();
      } catch (e) {
        error(e);
      }
    });
  ctx.subscriptions.push(
    channel,
    bar,
    reg("orlab.open", () => show(true)),
    reg("orlab.import", importFolder),
    reg("orlab.run", async () => {
      if (!project) return importFolder();
      await show();
      await build();
    }),
  );
  ctx.subscriptions.push(
    reg("orlab.gcd", showGcd),
    reg("orlab.example", demo),
    reg("orlab.doctor", doctor),
    reg("orlab.load", () => loadResult(false)),
    reg("orlab.samples", () => loadResult(true)),
    reg("orlab.guide", () =>
      vscode.commands.executeCommand(
        "markdown.showPreview",
        vscode.Uri.file(
          asset(
            zh
              ? "README_CN.md"
              : fs.existsSync(asset("readme.md"))
                ? "readme.md"
                : "README.md",
          ),
        ),
      ),
    ),
  );
  const labels = read(
    asset(zh ? "package.nls.zh-cn.json" : "package.nls.json"),
  );
  const tree = {
    getTreeItem: (x) => x,
    getChildren: () =>
      [
        "gcd",
        "import",
        "example",
        "samples",
        "load",
        "open",
        "run",
        "doctor",
        "guide",
      ].map((id, i) => {
        const item = new vscode.TreeItem(labels[id]);
        item.command = { title: labels[id], command: "orlab." + id };
        item.iconPath = new vscode.ThemeIcon(
          [
            "circuit-board",
            "folder-opened",
            "code",
            "layers",
            "file",
            "circuit-board",
            "play",
            "tools",
            "book",
          ][i],
        );
        return item;
      }),
  };
  ctx.subscriptions.push(
    vscode.window.registerTreeDataProvider("orlab.start", tree),
  );
  const folders = vscode.workspace.workspaceFolders || [];
  projects = folders.map((f) => detect(f.uri, root)).filter(Boolean);
  if (!projects.length) return;
  const wanted = ctx.globalState.get("orlab.openFolder");
  const p =
    projects.find((x) => x.folder === wanted) ||
    projects.find(
      (x) =>
        x.legacy ||
        x.matched ||
        ctx.workspaceState.get("routingLab.config." + x.id),
    ) ||
    projects[0];
  select(p);
  track();
  if (
    !p.legacy &&
    !p.matched &&
    !ctx.workspaceState.get(setting()) &&
    p.folder !== wanted
  )
    return;
  if (wanted === p.folder)
    await ctx.globalState.update("orlab.openFolder", undefined);
  bar.show();
  await vscode.commands.executeCommand("setContext", "orlab.active", true);
  await show(true);
};

async function demo() {
  const dest = await vscode.window.showOpenDialog({
    canSelectFolders: true,
    canSelectFiles: false,
    canSelectMany: false,
    openLabel: t("选择示例的存放目录", "Choose a parent folder"),
  });
  if (!dest?.length) return;
  const folder = local(dest[0]);
  if (!folder) throw Error("Local or WSL folder required");
  let dir = path.join(folder, "MazeRouter");
  for (let i = 2; fs.existsSync(dir); i++)
    dir = path.join(folder, "MazeRouter-" + i);
  fs.mkdirSync(dir);
  for (const f of ["Router.cpp", "CMakeLists.txt"])
    fs.copyFileSync(asset("examples", "MazeRouter", f), path.join(dir, f));
  await vscode.commands.executeCommand(
    "vscode.openFolder",
    vscode.Uri.joinPath(dest[0], path.basename(dir)),
    { forceNewWindow: true },
  );
}
// Read the shipped geometry directly, even in a blank or restricted window.
async function showGcd() {
  if (busy) return;
  const dir = asset("examples");
  const viewer = {
    id: "bundled-gcd",
    name: "OpenROAD",
    method: t("内置版图", "Snapshot"),
    viewer: true,
    snapshot: true,
    folder: path.join(dir, "gcd-nangate45"),
    dir,
    cfg: {
      mode: "native",
      source: "",
      build: "",
      run: "",
      args: "",
      units: "2000",
      cases: "",
      output: "",
    },
  };
  projects = projects.filter((p) => !p.viewer).concat(viewer);
  select(viewer);
  active = "gcd";
  cases = { gcd: { name: "GCD · Nangate45", input: "" } };
  track();
  await show();
  catalog("project");
}
async function loadResult(sample) {
  if (busy) return;
  let file;
  if (sample) {
    const full = t(
      "GCD · Nangate45 — 完整布线图",
      "GCD · Nangate45 — Full routing layout",
    );
    const pick = await vscode.window.showQuickPick([
      full,
      "ISPD 2008 · channels.route",
      "ICCAD 2020 B · floorplan.output",
      "OpenROAD · clock.guide",
    ]);
    if (!pick) return;
    if (pick === full) return showGcd();
    trusted();
    file = asset("examples", "contest", pick.split(" · ")[1]);
  } else {
    trusted();
    const pick = await vscode.window.showOpenDialog({
      canSelectMany: false,
      canSelectFiles: true,
      canSelectFolders: false,
      filters: {
        Routes: [
          "def",
          "guide",
          "json",
          "route",
          "sol",
          "out",
          "output",
          "txt",
        ],
        All: ["*"],
      },
    });
    if (!pick?.length) return;
    file = local(pick[0]);
    if (!file) throw Error("Local or WSL file required");
  }
  const uid = hash(path.dirname(file)),
    dir = path.join(root, "imports", uid);
  const viewer = {
    id: "view-" + uid,
    name: t("结果浏览", "Results"),
    method: "File",
    viewer: true,
    folder: path.dirname(file),
    uri: vscode.Uri.file(path.dirname(file)),
    base: dir,
    dir: path.join(dir, "runs"),
    cfg: {
      mode: file.startsWith("\\\\") ? "wsl" : "native",
      source: "",
      build: "",
      run: "",
      args: "",
      units: "1000",
      cases: "",
      output: "",
    },
  };
  projects = projects.filter((p) => !p.viewer).concat(viewer);
  select(viewer);
  active = hash(path.basename(file));
  cases = { [active]: { name: path.basename(file), input: "" } };
  track();
  await show();
  catalog("project");
  await build(file);
}
async function doctor() {
  trusted();
  const isWin = process.platform === "win32";
  const wsl = isWin && cfg?.mode === "wsl";
  const exe = python || (isWin && !wsl ? "python.exe" : "python3");
  const args = [
    "-I",
    "-c",
    'import sys,shutil;print(sys.version.split()[0]);print(*[k+": "+(shutil.which(k) or "-") for k in ("cmake","g++","make","bazelisk","openroad")],sep="\\n")',
  ];
  await new Promise((resolve) =>
    cp.execFile(
      wsl ? "wsl.exe" : exe,
      wsl ? ["-d", distro, "--", exe, ...args] : args,
      { cwd: root, windowsHide: true, timeout: 15000 },
      (err, out) => {
        channel.appendLine(
          (wsl ? "WSL · " + distro : process.platform) +
            "\nPython " +
            (err ? err.message : out),
        );
        if (project?.legacy) channel.appendLine("OpenROAD: " + cfg.run);
        channel.show(true);
        resolve();
      },
    ),
  );
}
