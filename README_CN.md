# Routing Lab · 布线实验台

[English](README.md) · [下载 VSIX](https://github.com/VVzhong/Routing-Lab/releases/latest) · [输入输出格式](docs/FORMATS.md)

在 VS Code 左边改代码，右边看实际走线。支持编译运行、图层开关、搜索回放、同案例两次结果叠加、实验历史与 CSV 导出。

## 完整布线图 · GCD / Nangate45

[下载 VSIX 安装包](https://github.com/VVzhong/Routing-Lab/releases/latest/download/routing-lab.vsix)，安装后点击 VS Code 左侧电路图标，选择 **打开完整布线图 · GCD**。空白窗口就能打开，浏览这份结果不需要 Python、WSL、工艺库或编译器。

![左侧是 GCD 完整布线，右侧是 req_rdy 网络、引导区域与过孔](docs/gcd-nangate45.png)

**394 个布线网络，1,887 段走线，线长 5,595 μm，2,116 个过孔，529 个同层拐点，DRC 违规 0 个。** 左侧是完整布线图，右侧是 req_rdy 网络及其引导区域和过孔。内置示例读取同一次 OpenROAD 实验的几何和统计数据，11.5 秒是当时的详细布线耗时。

滚轮缩放，拖动平移，点击下方图层名可单独隐藏某层。输入 `req_rdy` 并回车，可以定位包含 108 段线的网络。点击 **Guide** 叠加全局布线引导区，点击 **过孔** 显示换层位置。按「清除 → 全图」回到总览。如需重新布线或打开原生 GUI，请按下方说明导入 OpenROAD 源码。[数据来源](examples/gcd-nangate45/README.md)

[原始编译界面截图](docs/gcd-workbench.png) · [单网细节图](docs/gcd-focus.png)

## 走线对比与搜索回放

![布线结果对比](docs/preview.png)

## 从空白窗口开始

1. 在 VS Code 1.95 及以上桌面版的扩展菜单选择「从 VSIX 安装」，选中下载的安装包。导入其他文件或编译时需要 Python 3.10 或更高版本。
2. 点击左侧电路图标的「浏览版图示例」。也可以按 Ctrl+Shift+P 搜索 Routing Lab。三个小型样例只需要 Python，分别是 ISPD 2008、ICCAD 2020 B 和 OpenROAD 风格 Guide。
3. 想自己改算法，选「打开 C++ 示例」，选择一个存放目录。插件会新建独立副本，不会覆盖同名项目。点击「检查运行环境」。Windows 默认用 WSL Ubuntu，请在该环境中安装 Python、CMake、C++17 编译器；若要用本机环境，请在项目设置里切换并保存。
4. 在你确认可信的工作区点击「编译并布线」，把 Router.cpp 里的 `turnCost = 6` 改为 `turnCost = 0`，保存后再运行一次。选择「走线对比」：青绿代表当前、橙色代表参考，两次线长都是 40 μm，拐点从 2 个变为 3 个。选择「搜索回放」可以单步查看程序实际记录的搜索节点。

## 导入自己的论文工程

点「导入布线项目」，选择含构建文件的根目录。未自动弹出时，在命令面板运行「Routing Lab: 打开布线实验台」。支持尝试识别 CMake、Make、Bazel、单文件 C++ 和 Python。项目设置保存在当前工作区的扩展状态中。第一次请核对作者的说明，尤其是多目标工程和特殊运行参数。

例如作者的程序用 `./router -i data/a.def -o routed.def` 运行，且构建方式为 Make，可以这样填写：

| 设置 | 内容 |
|---|---|
| 构建命令 | `make -j3` |
| 运行命令 | `./router` |
| 运行参数 | `-i "{input}" -o "{result}/routed.def"` |
| 测试案例 | `data/a.def`，每行一个 |
| 输出路径 | `{result}/routed.def` |

每行直接启动一个进程，不展开 shell 语法。带空格的路径用双引号，Windows 路径使用正斜线。{project} 是工程根目录，{build} 是构建目录，{result} 是本次结果目录，{stem} 是输入文件主名。使用 Ctrl+S 保存后点击运行或按 Ctrl+Shift+B。程序必须生成新结果；失败或旧文件不会当成新实验。

设置项：routingLab.language（auto、zh、en）、routingLab.python（目标环境的 Python 路径）、routingLab.wslDistro（发行版）。修改后重新加载窗口。程序及底层错误日志可能为英文。

## OpenROAD 与竞赛格式

选择含 MODULE.bazel、openroad/drt/src/dr/FlexGridGraph_maze.cpp 和 [案例输入](adapters/cases.json) 的 OpenROAD 源码根目录，插件会加载专用配置。Linux 或 WSL 需有可工作的 Bazelisk 工具链。可以在设置中更换构建命令及产物路径，已有二进制可清空构建命令。GCD 会重新生成 Guide，ISPD 2018 与 Sky130 使用原有 Guide。原生 GUI 需要图形环境和支持 GUI 的可执行文件。插件不分发 OpenROAD、PDK 或第三方基准数据。

「导入布线结果」支持常见 DEF、Guide、指定结构的 JSON，以及 ISPD 2008、ICCAD 2020 B 的布线输出。竞赛数据按坐标或网格计量，不是官方评分。图中是普通网络的中心线和过孔；只支持同一案例下的结果对比。回放需要搜索轨迹，并非所有算法都有。具体格式见 [格式说明](docs/FORMATS.md)。

3.x 使用 VS Code 扩展数据目录，旧版运行历史不会自动迁移。结果目录中有日志、输出和源码快照。插件不上传工程，导出 CSV 时自行选择保存位置。

开发与分发：见[发布说明](docs/RELEASE.md)。
