# Routing Lab

[简体中文](README_CN.md) · [Formats and metrics](docs/FORMATS.md) · [Download a VSIX](https://github.com/VVzhong/Routing-Lab/releases/latest)

Inspect the route produced by a C++ change without leaving VS Code. Build a router, follow the same net through successive runs, replay recorded search nodes and export measurements. OpenROAD is optional.

## Full routing layout · GCD / Nangate45

Install the [VSIX](https://github.com/VVzhong/Routing-Lab/releases/latest/download/routing-lab.vsix) and select **Routing Lab → Open full routing layout · GCD**. This interactive OpenROAD result works in an empty desktop window without Python, WSL, a PDK or a compiler.

![Complete GCD routing on the left and req_rdy with guide regions and vias on the right](docs/gcd-nangate45.png)

**394 routed nets · 1,887 wire segments · 5,595 μm · 2,116 vias · 529 same-layer bends · 0 reported DRC violations.** The left panel shows the full layout. The right panel highlights the req_rdy net with global routing guides and vias. The bundled viewer uses the same geometry and recorded metrics. It does not rerun the router.

Scroll to zoom, drag to pan, and select a layer to toggle it. Enter `req_rdy` and press Enter to inspect a net with 108 segments. **Guide** overlays global routing regions. **Vias** toggles contact markers. **Clear → Fit** restores the full layout. To rebuild or open the native GUI, use an OpenROAD checkout as described below. [Data provenance](examples/gcd-nangate45/README.md)

[Original workbench screenshot](docs/gcd-workbench.png) · [Single-net detail](docs/gcd-focus.png)

## Compare algorithms and replay a search

![Routing Lab: the same net using two different turn costs](docs/preview.png)

## First run

1. In VS Code **Extensions → … → Install from VSIX**, select the release package. Use VS Code 1.95+ on desktop. File imports and builds need Python 3.10+; a prebuilt router is not bundled.
2. Pick the circuit icon in the Activity Bar or use **Routing Lab: Explore sample layouts** from the Command Palette. Pick a contest route or guide. The three small contest/guide files require Python but no compiler. Local file imports use the local Python interpreter.
3. For a real build, use **Open C++ demo** and choose a parent folder. A new copy of MazeRouter opens. Use **Check environment** to inspect tools. On Windows the sample uses WSL Ubuntu by default, with Python, CMake and a C++17 compiler inside the distribution. For native builds select **Local** in Settings and save. On Linux use the native tools.
4. In a trusted workspace, choose **Build and route** or press **Ctrl+Shift+B**. Change `turnCost` in `Router.cpp` from 6 to 0, save and repeat. The example produces a 40 μm path with 2 versus 3 same-layer bends. **Compare** overlays the two results. **Replay** plays back recorded expansions, not a running debugger.

## Use a different router

**Import routing project** opens the root folder in a new window. Detection suggests root-level CMake, Make, Bazel, single-source C++ and Python entry points. Review the build and run commands, especially for multiple targets. For an unrecognized folder, choose **Open Routing Lab**. The settings are per workspace; they are not written into the source tree.

For a program invoked as `./router -i data/a.def -o routed.def`:

| Setting | Example |
|---|---|
| Build | `make -j3` |
| Run | `./router` |
| Arguments | `-i "{input}" -o "{result}/routed.def"` |
| Test cases | `data/a.def` (one file per line) |
| Output | `{result}/routed.def` |

Each build line is an executable and arguments, without shell expansion. Use forward slashes, double quotes for spaces, and `{project}`, `{build}`, `{result}`, `{input}` or `{stem}`. Only fresh results are recorded. The project may itself write files into its working directory. For custom formats convert the output to the JSON schema. In VS Code settings use `routingLab.language` (auto/en/zh), `routingLab.python` and `routingLab.wslDistro`. Reload the window after changing these settings.

## OpenROAD

Open a compatible OpenROAD **source checkout** containing `MODULE.bazel`, `openroad/drt/src/dr/FlexGridGraph_maze.cpp` and the test inputs listed in [cases.json](adapters/cases.json). The preset uses Bazelisk and the GUI target on Linux/WSL. Adjust the build command and executable path under **Settings**; leave the build command empty to reuse an existing compatible binary. The GCD preset runs GR → guides → DR. ISPD 2018 and Sky130 use fixture guides. **Native GUI** opens the selected ODB if the executable and display support it. For other trees configure a generic command or import the final DEF. No PDK or third-party fixture is distributed here.

## Boundaries

The viewer draws signal centerlines, vias and rectangular geometry; it is not a signoff layout editor. ISPD 2008 and ICCAD 2020 B support covers the routing **solution** formats described in the format guide, not placement, official scoring or all benchmark editions. Compare runs of one case; changing guides can also change DR results. Tool output and diagnostics can be in English regardless of UI language.

Local run files, settings snapshots, logs and results live under the extension's global storage. No analytics or cloud account is required. Builds and external programs require a trusted workspace. Review projects before running them. The 3.x storage location is separate from earlier local-only builds; existing results are not migrated automatically.

## Development

Use Node.js 22+ and Python 3.10+. Run `npm ci`, `npm test` and `npm run package`. The C++ integration test also needs g++. The GitHub Actions workflow tests and builds an installable artifact. See [publishing](docs/RELEASE.md).

MIT · Independent project, not affiliated with the competition organizers or OpenROAD.
