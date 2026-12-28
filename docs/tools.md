# 模型校验工具

## 使用方法

```bash
node scripts/validate-sedan.ts assets/sedan1
# 或
npm run --silent validate:sedan -- assets/sedan1
```

模型目录须包含且只包含一个 `.gltf` 和一个 `.yaml/.yml`。默认容差为 5 mm，可调整：

```bash
node scripts/validate-sedan.ts assets/sedan1 --tolerance 0.01
```

## 检测内容

只检查 glTF 的 `body` 节点：

- `outline_x+/x-/y+/y-`：车身俯视投影是否超出 `body_outline + 后视镜矩形` 的并集，按四个方向统计。
- `left-mirror-x+/x-/y+`、`right-mirror-x+/x-/y-`：左右后视镜区域的分方向统计；车头为 `+X`，左侧为 `+Y`。
- `top`：车身是否超过 YAML 的 `height`，包含车顶装饰。
- `bottom`：车身是否低于 YAML 的 `ground_clearance`，仅供人工判断，不影响退出码。

输出为 Tab 分隔表格：`type total out max(mm)`，分别表示类型、总点数、越界点数和最大越界毫米数。

退出码：`0` 通过，`1` 轮廓或高度越界，`2` 文件或配置错误。

# 停车场配置工具

## 区域校验

```bash
npm run --silent validate:park -- assets/parks/example_lot.yaml
```

检查所有 `areas[].box` 是否存在正面积重叠；共边允许。同时检查车位带能否容纳整数个车位，以及停放车辆编号是否有效。退出码：`0` 通过，`1` 配置冲突，`2` 文件或格式错误。

## 生成 HTML 示意图

```bash
npm run --silent render:park -- assets/parks/example_lot.yaml
# 指定输出路径
npm run --silent render:park -- assets/parks/example_lot.yaml output/lot.html
```

默认在 YAML 同目录生成同名 `.html`。文件包含内嵌 SVG，可直接用浏览器打开，显示墙、路沿、车位编号、已停放车辆和 `player_start`；无需网络或 Three.js。
