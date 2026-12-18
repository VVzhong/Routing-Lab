# GCD · Nangate45

This folder contains visualization data from an OpenROAD run on the GCD example in the [OpenROAD source tree](https://github.com/The-OpenROAD-Project/OpenROAD/tree/6f1748db6e48598ccd7fd2e4c2ac26b43a59daa1). See the [upstream license](OpenROAD-LICENSE). Only generated signal geometry, guide rectangles and measurements are included, without input DEF, LEFs, cell models, ODB or executable. The extension code is MIT licensed.

- `layout.json`: die coordinates in 2,000 DBU/μm, 394 nets, 1,887 signal segments, 2,116 vias, 529 bends and 2,612 guide rectangles. The visualization covers signal centerlines, not all physical mask shapes.
- `run.json`: router-reported measurements for this run. Length and DRC come from OpenROAD. Time is specific to this run and machine. The source revision identifies the base checkout; locally edited C++ can change later results.
- Rebuild with a compatible checkout using the GCD preset in [cases.json](../../adapters/cases.json). The saved run used one thread, seed 42, and metal2–metal7 as routing limits. Terminal vias can start on metal1.

该示例是 OpenROAD 真实布线结果的可交互视图，展示普通网络、过孔和引导区域。运行指标来自原始记录；重新编译、改变算法或使用不同工艺输入时，结果可能会变化。
