# 停车场场景配置规则

场景文件为 YAML，每份自包含，可直接分享。示例见 `assets/parks/example_lot.yaml`。

## 1. 坐标与画面约定

- 单位：米（m）、度（deg）。
- 世界坐标：`x` 向右、`y` 向上、`z` 向上；与车辆配置一致（`x` 前、`y` 左、`z` 上）。
- `heading` 表示车头指向，绕 `+z` 逆时针为正：`0` = `+x`，`90` = `+y`，`180` = `-x`，`270` = `-y`。
- 俯视画面统一 `+x` 向右、`+y` 向上。
- `box` 为世界坐标下的轴对齐矩形 `[xmin, ymin, xmax, ymax]`。

## 2. 顶层字段

| 字段 | 含义 |
|---|---|
| `vehicle_asset` | 默认车辆资产目录，须同时包含 3D 模型与碰撞 YAML |
| `slot_sizes` | 两类车位尺寸，键名与 `kind` 对应；倒车入库与侧方各一组 |
| `player_start` | 玩家车初始位姿 `[x, y, heading]` |
| `areas` | 区域列表，每个 item 是一个矩形或一块实体 |

`slot_sizes` 的值为 `[沿车头方向长度, 侧向宽度]`：

- `slot_perpendicular: [5.30, 2.60]` —— 倒车入库，第一项为入库深度。
- `slot_parallel: [5.70, 2.40]` —— 侧方停车，第一项为车位长度。

除 `areas` 中显式声明的实体与车位带外，其余地面全部是路面，不设 `road` 类 item。

## 3. areas item

每个 item 必填 `name`、`kind`、`box`。

| `kind` | 含义 | 额外字段 | 默认高度 |
|---|---|---|---|
| `wall` | 墙 | `height` 可选 | 2.00 m |
| `curb` | 路沿 | `height` 可选 | 0.15 m |
| `slot_perpendicular` | 倒车入库车位带 | `heading`、`cars` 可选 | — |
| `slot_parallel` | 侧方车位带 | `heading`、`cars` 可选 | — |

- `name`：区域名称，用于回放与调试。
- `box`：该 item 的矩形范围；`wall` / `curb` 即实体占地，车位带即可摆车位的范围。
- `heading`：车头朝向，仅车位带需要。
- `cars`：可选列表，表示该车位带中哪些车位停了车。每项含 `index`（0 起始的车位序号），可选 `model`（车辆资产目录，缺省取顶层 `vehicle_asset`）。

## 4. 车位生成与编号

后台按 `box` 与 `slot_sizes` 自动计算车位，居中排列，能完整放下几个就放几个，不写具体坐标：

- `slot_perpendicular`：车位长边沿 `heading`，排列轴垂直于 `heading`。
- `slot_parallel`：车位长边沿 `heading`，排列轴与 `heading` 同向。

编号规则固定：**沿排列轴从 `x` 或 `y` 坐标小的一端起，从 0 连续编号**。编号不看车头正负方向，例如 `heading: 180` 的 `slot_parallel` 仍从 `x` 小的一端为 0 号。

## 5. 布局约束

1. `areas` 中所有 `box` 之间禁止重叠；共边允许。
2. 车位带 `box` 须能容纳整数个车位，收缩 `box` 或修改 `slot_sizes` 即可构造困难场景。
3. 车辆资产目录内 3D 模型与碰撞 YAML 必须成对，以保证渲染与碰撞判定一致。
