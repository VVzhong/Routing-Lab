# Input formats / 文件格式

| Format | Reader | Unit |
|---|---|---|
| DEF | Rectangular DIEAREA, ordinary NETS paths, simple via suffixes and routing BLOCKAGES. No SPECIALNETS, fills or complete polygon support. | DBU / UNITS DISTANCE MICRONS |
| Guide | Net name, parentheses and x1 y1 x2 y2 layer rows | DBU / configured DBU per μm (1000 by default) |
| ISPD 2008 | Net name, numeric ID, optional count. Edges (x,y,z)-(x,y,z). End a net with ! | raw planar coordinates |
| ICCAD 2020 B | NumRoutes N followed by N rows: r1 c1 l1 r2 c2 l2 net. Skips the cell placement prefix. | grid steps, x = column, y = row |
| JSON | Schema below | database units divided by u |

Sources: [ISPD 2008 contest](https://www.ispd.cc/contests/08/ispd08rc.html) and [ICCAD 2020 B](https://www.iccad-contest.org/2020/problems.html). The bundled small examples are original. Import solutions with .route, .output, .out, .sol or .txt. Use an explicit output path for .txt. A .gr benchmark input is not a route solution.

```json
{"u":1000,"die":[0,0,20000,10000],"obs":[["M2",3000,5000,6000,7000]],"nets":{"N1":{"s":[["M2",1000,2000,8000,2000],["M2",8000,2000,8000,9000]],"v":[["M2",8000,9000,"V23"]],"g":[]}},"trace":[[1000,2000],[2000,2000]]}
```

- s: [layer, x1, y1, x2, y2]; v: [layer, x, y, viaName]; g and obs: rectangular boxes in the same form as s. A fresh trace.csv in the project root can supply x,y database coordinates, one expansion per line without a header.
- Generic length sums planar centerline segments as supplied, including duplicates; vertical steps count as vias, not length. Bends are two orthogonal endpoints on one layer, not crossings or branches. Missing DRC is unknown, not zero. For OpenROAD use the router-reported length, via count, violations and DR time. Timing for other routers excludes compilation.
- 普通 DEF 只解析常见正交路径，不包含电源特殊网络或完整掩膜图形。ISPD 使用原始平面坐标；ICCAD 将列映射为 x、行映射为 y，多层连接按相邻层拆分。结果按原线段累加，不去重，不替代竞赛评分器。Guide 只有区域时不推断详细线长。跨层转向和分叉不计作同层拐点。
- 回放数据可以使用 JSON 的 trace，或工程根目录下本次生成的 trace.csv。每行 x,y，无表头。插件显示算法记录的顺序。
