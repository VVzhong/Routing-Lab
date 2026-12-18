const tr = (cn, en) => (document.documentElement.lang === "en" ? en : cn);
const unitName = () => g?.unit || "μm";
const api = acquireVsCodeApi(),
  $ = (id) => document.getElementById(id),
  send = (type, opts = {}) => api.postMessage({ type, ...opts });
const canvas = $("canvas"),
  ctx = canvas.getContext("2d");
let turnNets = [],
  tab = "current",
  runs = [],
  cur,
  ref,
  g,
  old,
  sel = "",
  active = "",
  changes = [],
  layers = [],
  off = new Set(),
  drag,
  guide = false,
  vias = true,
  scale = 1,
  x0 = 0,
  y0 = 0,
  W = 0,
  H = 0,
  noticeTimer;
const color = (l) =>
  l === "li1"
    ? "#a4bacf"
    : [
        "#c0d1df",
        "#a8a0ff",
        "#36cbe1",
        "#f6a553",
        "#e885b1",
        "#75df99",
        "#dcca74",
        "#bcabff",
        "#eff1aa",
        "#d0eaf1",
      ][parseInt(l.replace(/\D/g, "")) % 10] || "#e1e0e0";
function note(msg) {
  clearTimeout(noticeTimer);
  $("note").hidden = !msg;
  $("note").textContent = msg;
  noticeTimer = setTimeout(() => ($("note").hidden = true), 6000);
}
function options(el, vals, choice) {
  el.replaceChildren(...vals.map(([v, n]) => new Option(n, v)));
  if (choice) el.value = choice;
}
const wireCache = new Map();
function name(a) {
  return (
    a.created.slice(5, 10) +
    " " +
    a.created.slice(11) +
    " · " +
    (a.label === "Run" ? tr("运行", "Run") : a.label)
  );
}
let info,
  defaults,
  profile,
  viewport = false,
  timer,
  step = 0;
const fields = {
  mode: "mode",
  source: "sourceFile",
  build: "compile",
  run: "executable",
  args: "args",
  cases: "inputs",
  output: "outFile",
  units: "units",
};
function edit(c) {
  if (!c) return;
  for (const [key, id] of Object.entries(fields)) $(id).value = c[key] || "";
  $("setup").hidden = false;
}
$("config").onclick = () => {
  if ($("setup").hidden) edit(profile);
  else $("setup").hidden = true;
};
$("cancel").onclick = () => ($("setup").hidden = true);
$("reset").onclick = () => edit(defaults);
$("save").onclick = () =>
  send("save", {
    cfg: Object.fromEntries(
      Object.entries(fields).map(([key, id]) => [key, $(id).value]),
    ),
  });
$("importProject").onclick = () => send("import");
$("projects").onchange = () => send("project", { key: $("projects").value });
$("emptyLog").onclick = () => send("log");
function stop() {
  clearInterval(timer);
  timer = undefined;
  $("play").textContent = tr("▶ 搜索回放", "▶ Replay");
}
function seek(value) {
  step = Math.min(g.trace.length, Math.max(0, value));
  $("step").value = step;
  $("count").textContent = step + " / " + g.trace.length;
  if (step === g.trace.length) stop();
  draw();
}
$("step").oninput = () => {
  stop();
  seek(+$("step").value);
};
$("next").onclick = () => {
  stop();
  seek(step === g.trace.length ? 1 : step + 1);
};
$("play").onclick = () => {
  if (timer) {
    stop();
    return;
  }
  if (step === g.trace.length) seek(0);
  $("play").textContent = tr("Ⅱ 暂停", "Ⅱ Pause");
  timer = setInterval(
    () => seek(step + Math.max(1, Math.ceil(g.trace.length / 200))),
    40,
  );
};
function receive(m) {
  const same = info?.id === m.project.id && active === m.active;
  info = m.project;
  defaults = m.defaults;
  profile = m.cfg;
  if (!same) {
    sel = "";
    off.clear();
    viewport = false;
    tab = "current";
    guide = false;
    vias = !info.snapshot;
    $("via").classList.toggle("active", vias);
    $("guide").classList.remove("active");
    $("setup").hidden = true;
  }
  options($("projects"), m.projects, info.id);
  $("projects").title = info.folder;
  $("environment").textContent =
    info.method +
    " · " +
    (profile?.mode === "native" ? tr("本机", "Local") : "WSL");
  $("location").textContent = info.folder;
  $("config").hidden = info.viewer;
  $("mode").options[0].textContent = "WSL · " + m.distro;
  for (const id of ["args", "inputs", "outFile", "units"])
    $(id).closest("label").hidden = info.legacy;
  $("case").disabled = !!info.viewer;
  $("run").title = info.viewer
    ? tr("导入布线结果", "Import result")
    : "Ctrl+Shift+B";
  $("gui").hidden = !info.legacy;
  $("log").hidden = !!info.snapshot;
  $("folder").hidden = !!info.snapshot;
  document.querySelector("[data-view=compare]").hidden = !!info.snapshot;
  if (info.snapshot)
    $("run").title = tr("浏览版图示例", "Explore sample layouts");
  $("timeLabel").textContent =
    info.legacy || info.snapshot ? tr("DR 秒", "DR s") : tr("运行秒", "Run s");
  $("source").hidden = !info.legacy && !profile?.source;
  if (
    !info.viewer &&
    !info.legacy &&
    profile &&
    (!profile.run ||
      (profile.cases.trim() &&
        !(profile.run + " " + profile.args).includes("{input}") &&
        profile.cases.includes("\n")))
  )
    edit(profile);
  if (m.reason === "saved") {
    $("setup").hidden = true;
    note(tr("设置已保存到当前工作区。", "Project settings saved."));
  }
  if (m.reason === "build" && tab === "history") tab = "current";
}
function refresh() {
  stop();
  cur = runs.find((r) => r.id === $("current").value) || runs[0];
  $("main").hidden = !cur;
  $("empty").hidden = !!cur;
  if (!cur) {
    g = null;
    old = null;
    ref = null;
    $("first").textContent = info.viewer
      ? tr("请选择布线结果文件。", "Select a routing result file.")
      : profile?.run
        ? tr("已识别 ", "Detected ") +
          info.method +
          tr(
            "，点击上方「编译并布线」。如需输入参数，可在项目设置中填写。",
            ". Click Build and route or configure arguments in Settings.",
          )
        : tr(
            "请在项目设置中指定运行入口和结果文件。",
            "Set the executable and output in Settings.",
          );
    return;
  }
  const rest = runs.filter(
    (r) => r !== cur && (r.unit || "μm") === (cur.unit || "μm"),
  );
  options(
    $("ref"),
    rest.map((r) => [r.id, name(r)]),
    rest.find((r) => r.id === $("ref").value)?.id,
  );
  ref = rest.find((r) => r.id === $("ref").value);
  if (!ref && tab === "compare") tab = "current";
  $("refRow").hidden = tab !== "compare";
  $("badge").textContent =
    cur.nets + tr(" 个布线网络", cur.nets === 1 ? " net" : " nets");
  $("details").textContent =
    info.legacy || info.snapshot
      ? cur.layers + "  ·  seed " + cur.seed
      : cur.layers;
  $("meta").textContent = info.snapshot
    ? tr(
        "内置 OpenROAD 运行结果。指标来自该次布线，运行时间不代表本机性能。",
        "Bundled OpenROAD run. Reported timing is from the original machine.",
      )
    : !info.legacy
      ? tr("源码  ", "Source  ") +
        (cur.source.slice(0, 14) || "—") +
        tr("    程序  ", "   Program  ") +
        (cur.binary.slice(0, 14) || "—") +
        tr(
          "\n线长统计普通网络的中心线。运行秒不含编译，未报告数据记为 —。",
          "\nCenterline length. Runtime excludes compilation. Missing measurements are shown as —.",
        )
      : tr("已保存 ", "Saved: ") +
        runs.length +
        tr(
          " 次实验　·　点击一条记录查看版图\n当前版本　",
          " runs · Select a row to open a layout\nCommit  ",
        ) +
        cur.commit.slice(0, 9) +
        tr("　　线程 ", "    Threads ") +
        cur.threads +
        tr("　　种子 ", "    Seed ") +
        cur.seed +
        tr("\n可执行程序　", "\nExecutable  ") +
        cur.binary.slice(0, 14) +
        "　　Guide　" +
        cur.guide.slice(0, 14) +
        tr(
          "\n拐点统计同层两条垂直相交于端点的线段，不含分叉及换层。DR 秒仅计详细布线时间。",
          "\nBends count orthogonal endpoints on the same layer. DR s only includes detailed routing.",
        );
  $("rows").replaceChildren();
  for (const a of runs) {
    const tr = $("rows").insertRow();
    if (a === cur) tr.className = "sel";
    const btn = document.createElement("button");
    btn.textContent = name(a);
    btn.onclick = () => {
      $("current").value = a.id;
      tab = "current";
      refresh();
    };
    tr.insertCell().append(btn);
    for (const k of ["length", "vias", "bends", "violations", "seconds"])
      tr.insertCell().textContent = a[k] ?? "—";
  }
  send("data", { id: cur.id, ref: ref?.id });
}
function page() {
  const cmp = tab === "compare";
  $("lenlabel").textContent = tr("线长 ", "Length ") + unitName();
  stop();
  $("replay").hidden = cmp || !g.trace?.length;
  if (!$("replay").hidden) {
    $("step").max = g.trace.length;
    $("step").value = step;
    $("count").textContent = step + " / " + g.trace.length;
  }
  for (const b of document.querySelectorAll("[data-view]"))
    b.classList.toggle("on", b.dataset.view === tab);
  $("refRow").hidden = $("compare").hidden = !cmp;
  $("history").hidden = tab !== "history";
  $("map").hidden = !$("history").hidden;
  $("notice").textContent =
    cmp && ref && !cur.gr && ref.guide !== cur.guide
      ? tr("当前 ", "Current ") +
        cur.layers +
        tr(" · 参考 ", " · Reference ") +
        ref.layers +
        tr(
          "　两次 Guide 不同，差异可能来自全局布线。",
          " · Guides differ; changes may come from global routing.",
        )
      : "";
  if (cmp && ref && cur.inputHash !== ref.inputHash)
    $("notice").textContent = tr(
      "两次输入文件不同，请检查比较条件。",
      "Different inputs. Check the comparison conditions.",
    );
  if (cmp && ref && old?.u !== g.u)
    $("notice").textContent = tr(
      "两个结果坐标单位不同，已按微米对齐。",
      "Aligned using physical units.",
    );
  $("changeInfo").textContent =
    changes.length +
    tr(
      " 条网络有变化",
      changes.length === 1 ? " net changed" : " nets changed",
    );
  turnNets = changes
    .filter((k) => (g.nets[k]?.b.length || 0) !== (old?.nets[k]?.b.length || 0))
    .sort((a, b) => {
      const delta = (k) =>
        Math.abs((g.nets[k]?.b.length || 0) - (old?.nets[k]?.b.length || 0));
      const size = (k) =>
        (g.nets[k]?.s.length || 0) + (old?.nets[k]?.s.length || 0);
      return delta(b) - delta(a) || size(a) - size(b) || a.localeCompare(b);
    });
  $("turn").disabled = !changes.length;
  $("turn").textContent = turnNets.length
    ? tr("拐点变化 · ", "Bends · ") +
      turnNets.length +
      tr(" 网  ›", turnNets.length === 1 ? " net ›" : " nets ›")
    : tr("定位下一条变化  ›", "Next change ›");
  $("stats").replaceChildren();
  for (const [k, label] of Object.entries({
    length: $("lenlabel").textContent,
    vias: tr("过孔", "Vias"),
    bends: tr("同层拐点", "Bends"),
    violations: "DRC",
    seconds:
      info.legacy || info.snapshot
        ? tr("DR 秒", "DR s")
        : tr("运行秒", "Run s"),
  })) {
    const d = document.createElement("div"),
      l = document.createElement("small"),
      val = document.createElement("b");
    l.textContent = label;
    val.textContent = cur[k] ?? "—";
    if (k === "violations") val.className = cur[k] === 0 ? "good" : "bad";
    d.append(l, val);
    if (cmp && ref && cur[k] != null && ref[k] != null) {
      const e = document.createElement("em"),
        v = +(cur[k] - ref[k]).toFixed(
          k === "seconds" || k === "length" ? 4 : 0,
        );
      e.textContent = (v > 0 ? "+" : "") + v;
      d.append(e);
    }
    $("stats").append(d);
  }
  legend();
  options(
    $("suggest"),
    (cmp && changes.length && $("diff").checked
      ? changes
      : Object.keys(g.nets)
    ).map((k) => [k, k]),
  );
  resize();
}
function legend() {
  $("legend").replaceChildren();
  const cmp = tab === "compare";
  for (const [l, c] of cmp
    ? [
        [tr("当前", "Current"), "#48e8c4"],
        [tr("参考", "Reference"), "#ff8f73"],
        [tr("相同", "Shared"), "#6a7d94"],
      ]
    : layers.map((l) => [l, color(l)])) {
    const b = document.createElement("button"),
      mark = document.createElement("i");
    mark.style.background = c;
    b.append(mark, document.createTextNode(l));
    b.className = off.has(l) ? "off" : "";
    if (!cmp)
      b.onclick = () => {
        if (off.has(l)) off.delete(l);
        else off.add(l);
        legend();
        draw();
      };
    else b.style.cursor = "default";
    $("legend").append(b);
  }
}
function updateBusy(m) {
  $("busy").hidden = !m.busy;
  $("config").disabled =
    $("projects").disabled =
    $("save").disabled =
    $("case").disabled =
    $("run").disabled =
      m.busy;
  if (info?.viewer) $("case").disabled = true;
  $("run").textContent = m.busy
    ? tr("运行中…", "Running…")
    : tr("▶　编译并布线", "▶ Build and route");
  if (info?.viewer && !m.busy)
    $("run").textContent = tr("＋ 载入结果", "＋ Load result");
  if (info?.snapshot && !m.busy)
    $("run").textContent = tr("浏览其他示例", "Explore samples");
  const text = m.output.trim().split("\n").filter(Boolean).pop();
  $("phase").textContent = text || tr("正在编译", "Building");
  if (!m.busy && text) note(text);
}
window.addEventListener("message", (e) => {
  const m = e.data;
  if (m.type === "catalog") {
    receive(m);
    active = m.active;
    runs = m.runs.filter((r) => r.case === active);
    options(
      $("case"),
      Object.entries(m.cases).map(([k, c]) => [k, c.name]),
      active,
    );
    options(
      $("current"),
      runs.map((r) => [r.id, name(r)]),
    );
    $("ref").replaceChildren();
    updateBusy(m);
    refresh();
  } else if (m.type === "data" && cur && cur.id === m.id && m.ref === ref?.id) {
    const keep =
      viewport &&
      g &&
      g.unit === m.geo.unit &&
      g.u === m.geo.u &&
      String(g.die) === String(m.geo.die);
    g = m.geo;
    old = m.old;
    step = g.trace?.length || 0;
    if (!keep) {
      sel = "";
      off.clear();
      viewport = false;
    }
    if (sel && !g.nets[sel] && !old?.nets[sel]) sel = "";
    $("search").value = sel;
    if (old && old.u !== g.u) {
      const ratio = g.u / old.u;
      for (const n of Object.values(old.nets))
        for (const key of ["s", "g", "v", "b"])
          for (const a of n[key])
            for (let i = 1; i <= (key === "s" || key === "g" ? 4 : 2); i++)
              a[i] *= ratio;
    }
    if (cur.gr) guide = true;
    $("guide").classList.toggle("active", guide);
    const keys = Array.from(
      new Set([...Object.keys(g.nets), ...Object.keys(old?.nets || {})]),
    );
    const sig = (n) =>
      JSON.stringify([n?.s, n?.v, ...(cur.gr || ref?.gr ? [n?.g] : [])]);
    wireCache.clear();
    changes = old
      ? keys.filter((k) => {
          const a = g.nets[k],
            b = old.nets[k];
          if (sig(a) === sig(b)) return false;
          const spans = wireDiff(a?.s || [], b?.s || []);
          wireCache.set(k, spans);
          return (
            spans.current.length ||
            spans.reference.length ||
            JSON.stringify([a?.v, a?.b, cur.gr || ref?.gr ? a?.g : null]) !==
              JSON.stringify([b?.v, b?.b, cur.gr || ref?.gr ? b?.g : null])
          );
        })
      : [];
    layers = [
      ...new Set(
        Object.values(g.nets).flatMap((n) =>
          [...n.s, ...n.v, ...(cur.gr ? n.g : [])].map((a) => a[0]),
        ),
      ),
    ].sort();
    page();
  } else if (m.type === "log") updateBusy(m);
  else if (m.type === "setup") edit(profile);
  else if (m.type === "error") note(m.text);
  else if (m.type === "csv") note(tr("已导出 · ", "Exported · ") + m.file);
});
const xy = (x, y) => [x0 + x * scale, y0 - y * scale];
function fit(n) {
  if (!g || !W || !H) return;
  const signals = [g.nets[n], tab === "compare" && old?.nets[n]].filter(
    Boolean,
  );
  let [l, b, r, t] = g.die;
  if (signals.length) {
    l = b = Infinity;
    r = t = -Infinity;
    for (const v of signals)
      for (const a of v.s.length ? v.s : v.g.length ? v.g : v.v) {
        const X = a.length === 5 ? a[3] : a[1],
          Y = a.length === 5 ? a[4] : a[2];
        l = Math.min(l, a[1], X);
        r = Math.max(r, a[1], X);
        b = Math.min(b, a[2], Y);
        t = Math.max(t, a[2], Y);
      }
    if (!isFinite(l)) [l, b, r, t] = g.die;
  }
  viewport = true;
  scale =
    Math.min(W / Math.max(r - l, g.u), H / Math.max(t - b, g.u)) *
    (n ? 0.72 : 0.9);
  x0 = W / 2 - ((l + r) / 2) * scale;
  y0 = H / 2 + ((t + b) / 2) * scale;
  draw();
}
function resize() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  if (viewport && W && H && (w < W * 0.85 || h < H * 0.75)) viewport = false;
  if (viewport) {
    x0 += (w - W) / 2;
    y0 += (h - H) / 2;
  }
  W = w;
  H = h;
  const d = window.devicePixelRatio || 1;
  canvas.width = W * d;
  canvas.height = H * d;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  if (viewport) draw();
  else fit(sel);
}
new ResizeObserver(resize).observe(canvas);
function line(a, c, w) {
  const [l, x, y, X, Y] = a;
  ctx.strokeStyle = c;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(...xy(x, y));
  ctx.lineTo(...xy(X, Y));
  ctx.stroke();
}
function rect(a, fill, stroke) {
  const [l, x, y, X, Y] = a,
    [u, v] = xy(x, Y);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 0.7;
  ctx.fillRect(u, v, (X - x) * scale, (Y - y) * scale);
  ctx.strokeRect(u, v, (X - x) * scale, (Y - y) * scale);
}
function draw() {
  if (!g || !W || !H || !Number.isFinite(scale) || scale <= 0 || !(g.u > 0))
    return;
  ctx.clearRect(0, 0, W, H);
  ctx.globalAlpha = 1;
  ctx.lineCap = "round";
  const cmp = tab === "compare",
    only = cmp && $("diff").checked;
  let gridStep = 10 ** Math.floor(Math.log10(78 / (scale * g.u)));
  if (gridStep * g.u * scale < 26) gridStep *= 5;
  const grid = gridStep * g.u * scale;
  ctx.fillStyle = "#1f3346";
  for (let x = x0 % grid; x < W; x += grid)
    for (let y = y0 % grid; y < H; y += grid) ctx.fillRect(x, y, 1.3, 1.3);
  $("scale").style.width = grid + "px";
  $("scale").textContent = +gridStep.toPrecision(3) + unitName();
  rect(["", ...g.die], "#0d1d2a44", "#425a6f");
  for (const a of g.obs) rect(a, "#f977602d", "#fb816e");
  if (!cmp && g.trace?.length && step < g.trace.length) {
    const side = Math.min(36, scale * g.u * 0.84);
    ctx.fillStyle = "#20b4cc44";
    for (let i = 0; i < step; i++) {
      const [u, v] = xy(...g.trace[i]);
      if (i === step - 1) ctx.fillStyle = "#ffdf79";
      ctx.fillRect(u - side / 2, v - side / 2, side, side);
    }
    $("netInfo").textContent = tr(
      "搜索展开顺序 · 黄色为当前节点 · 红色为障碍物",
      "Search order · yellow: current node · red: obstacles",
    );
    return;
  }
  if (guide && !cmp) {
    const list = sel ? [g.nets[sel] || old?.nets[sel]] : Object.values(g.nets);
    for (const net of list)
      for (const a of net?.g || [])
        if (!off.has(a[0]))
          rect(
            a,
            sel || cur.gr ? "#8aa9ff30" : "#7997ef08",
            sel || cur.gr ? color(a[0]) : "#7997ef08",
          );
  }
  function paint(net, tag, focus, dim) {
    if (!net) return;
    const width =
      focus || cur.nets === 1
        ? 3.2
        : Math.max(0.88, Math.min(3, scale * g.u * 0.075));
    ctx.globalAlpha = dim ? 0.12 : focus ? 1 : tag === "#6a7d94" ? 0.42 : 0.88;
    if (cmp && (cur.gr || ref?.gr))
      for (const a of net.g) rect(a, tag + "33", tag);
    for (const a of net.s)
      if (cmp || !off.has(a[0])) line(a, tag || color(a[0]), width);
    if (vias)
      for (const [l, x, y] of net.v)
        if (cmp || !off.has(l)) {
          const [u, v] = xy(x, y),
            z = focus ? 5 : Math.max(1.5, Math.min(6, width * 1.8));
          ctx.fillStyle = tag || "#e5edff";
          ctx.fillRect(u - z / 2, v - z / 2, z, z);
        }
    if (focus || cur.nets === 1)
      for (const [l, x, y] of net.b)
        if (cmp || !off.has(l)) {
          ctx.beginPath();
          ctx.arc(...xy(x, y), 4.5, 0, Math.PI * 2);
          ctx.fillStyle = tag || "#feef97";
          ctx.fill();
          ctx.strokeStyle = "#101924";
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
  }
  const diff = new Set(changes);
  if (!cmp) {
    for (const [k, a] of Object.entries(g.nets))
      if (k !== sel) paint(a, "", false, !!sel);
    if (sel) paint(g.nets[sel], "", true, false);
  } else {
    if (!only || !changes.length)
      for (const [k, a] of Object.entries(g.nets))
        if (!diff.has(k) && k !== sel) paint(a, "#6a7d94", false, !!sel);
    for (const k of changes) if (k !== sel) pair(k, false);
    if (sel) pair(sel, true);
  }
  function pair(k, focus) {
    const a = g.nets[k],
      b = old?.nets[k],
      spans = wireCache.get(k) || wireDiff(a?.s || [], b?.s || []),
      parts = (u, v, same) => {
        const z = {
          s: spans[same ? "shared" : u === a ? "current" : "reference"],
        };
        for (const key of ["v", "b", "g"]) {
          const p = new Set((v?.[key] || []).map((x) => x.join(",")));
          z[key] = (u?.[key] || []).filter((x) => p.has(x.join(",")) === same);
        }
        return z;
      },
      dim = !!sel && !focus;
    if (!only || focus) paint(parts(a, b, true), "#6a7d94", focus, dim);
    paint(parts(b, a, false), "#ff8f73", focus, dim);
    paint(parts(a, b, false), "#48e8c4", focus, dim);
  }
  ctx.globalAlpha = 1;
  const summary = (n) =>
    n
      ? cur.gr
        ? n.g.length + tr(" 个引导区域", " guides")
        : n.s.length +
          tr(" 段 · ", " segments · ") +
          n.v.length +
          tr(" 过孔 · ", " vias · ") +
          n.b.length +
          tr(" 拐点", " bends")
      : tr("无", "None");
  $("netInfo").textContent = sel
    ? sel +
      "　" +
      (cmp ? tr("当前 ", "Current ") : "") +
      summary(g.nets[sel]) +
      (cmp ? tr("　参考 ", "  Reference ") + summary(old?.nets[sel]) : "")
    : only && changes.length === 0
      ? tr(
          "两次走线和过孔相同，已显示完整路径。",
          "Same wires and vias. Showing the full layout.",
        )
      : tr(
          "滚轮缩放 · 拖动平移 · 单击高亮网络 · 双击查看局部",
          "Wheel to zoom · drag to pan · select a net · double-click to fit",
        );
}
function zoom(f, x = W / 2, y = H / 2) {
  if (!g || scale * f * g.u > 5000 || scale * f * g.u < 0.03) return;
  scale *= f;
  x0 = x + (x0 - x) * f;
  y0 = y + (y0 - y) * f;
  draw();
}
function pick(x, y) {
  const u = (x - x0) / scale,
    v = (y0 - y) / scale,
    cmp = tab === "compare";
  let best = 8 / scale,
    k = "";
  for (const item of cmp ? [g, old] : [g])
    if (item)
      for (const [n, net] of Object.entries(item.nets)) {
        if (cmp && changes.length && $("diff").checked && !changes.includes(n))
          continue;
        for (const [l, a, b, c, d] of cur.gr ? net.g : net.s)
          if (cmp || !off.has(l)) {
            const dist = Math.hypot(
              Math.max(a - u, 0, u - c),
              Math.max(b - v, 0, v - d),
            );
            if (dist < best) {
              k = n;
              best = dist;
            }
          }
      }
  sel = k;
  $("search").value = k;
  draw();
}
canvas.onpointerdown = (e) => {
  drag = [e.offsetX, e.offsetY, x0, y0];
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = (e) => {
  if (!g) return;
  $("coord").textContent =
    ((e.offsetX - x0) / scale / g.u).toFixed(2) +
    ", " +
    ((y0 - e.offsetY) / scale / g.u).toFixed(2) +
    " " +
    unitName();
  if (drag) {
    x0 = drag[2] + e.offsetX - drag[0];
    y0 = drag[3] + e.offsetY - drag[1];
    draw();
  }
};
canvas.onpointerup = (e) => {
  if (g && drag && Math.hypot(e.offsetX - drag[0], e.offsetY - drag[1]) < 3)
    pick(e.offsetX, e.offsetY);
  drag = null;
};
canvas.onpointercancel = () => (drag = null);
canvas.ondblclick = () => fit(sel);
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom(e.deltaY < 0 ? 1.28 : 1 / 1.28, e.offsetX, e.offsetY);
};
$("turn").onclick = () => {
  const keys = turnNets.length ? turnNets : changes;
  if (!keys.length) return;
  sel = keys[(keys.indexOf(sel) + 1) % keys.length];
  $("search").value = sel;
  fit(sel);
};
$("plus").onclick = () => zoom(1.5);
$("minus").onclick = () => zoom(1 / 1.5);
$("fit").onclick = () => fit("");
$("clear").onclick = () => {
  sel = "";
  $("search").value = "";
  fit("");
};
$("guide").onclick = () => {
  guide = !guide;
  $("guide").classList.toggle("active", guide);
  draw();
};
$("via").onclick = () => {
  vias = !vias;
  $("via").classList.toggle("active", vias);
  draw();
};
$("locate").onclick = () => {
  const s = $("search").value.trim().toLowerCase(),
    ks =
      tab === "compare" && changes.length && $("diff").checked
        ? changes
        : Object.keys(g.nets);
  const k =
    ks.find((x) => x.toLowerCase() === s) ||
    ks.find((x) => s && x.toLowerCase().includes(s));
  if (!k)
    return note(
      tr(
        "当前视图未找到该网络，请检查名称或取消“仅显示变化”。",
        "Net not found. Check its name or disable Changes only.",
      ),
    );
  sel = k;
  $("search").value = k;
  fit(sel);
};
$("search").onkeydown = (e) => {
  if (e.key === "Enter") $("locate").click();
};
$("case").onchange = () => {
  tab = "current";
  send("case", { key: $("case").value });
};
$("current").onchange = $("ref").onchange = refresh;
$("diff").onchange = () => {
  sel = "";
  $("search").value = "";
  page();
};
for (const b of document.querySelectorAll("[data-view]"))
  b.onclick = () => {
    if (!g) return;
    if (b.dataset.view === "compare" && !ref)
      return note(
        tr(
          "该案例目前只有一条记录。再运行一次就能对比。",
          "Run this case again to compare results.",
        ),
      );
    tab = b.dataset.view;
    step = g.trace?.length || 0;
    page();
  };
for (const [id, type] of Object.entries({
  source: "code",
  csv: "csv",
  logs: "log",
  log: "log",
  run: "build",
  folder: "folder",
  gui: "gui",
}))
  $(id).onclick = () => send(type, { id: cur?.id });
$("doctor").onclick = () => send("doctor");
send("ready");
