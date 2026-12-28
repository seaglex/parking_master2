## why 背景描述
- 新手司机停车往往比较困难，所以想做一个仿真游戏，让新手熟悉如何停车（轨迹、观察），包括困难场景
- 不做教程，就是让大家可以低代价尝试

## what 目标
- 做一个停车仿真游戏，自己玩儿，分享给朋友
- 支持场景
    - 侧方和倒车入库
    - 障碍物包括wall、curb、其他车辆
    - 车辆采用固定轿车，改变车辆参数是远期迭代的事情
- 自定义停车场
    - 车位大小，道路宽度
    - 可以定义一些偏困难场景（比如缩小车位，设定靠墙的倒车位）
    - 编辑复杂可以二期再说，一期可以用固定配置
- 视角
    - 外部视角，俯视，近距离观察距离，这是上帝视角了
        - 支持正交和透视两种模式
    - 内部视角 + 反光镜视角，注意反光镜是凸镜，可以放到二期
- 操控
    - 方向盘控制转向，速度控制简单一点儿，就是低速场景
- 精准碰撞检测
    - 轮胎和 curb 碰撞，车身和 wall 碰撞等
    - 不中断不回弹，朝墙速度分量归 0、可贴墙滑动
- 入库判断与边界距离计算
    - 是否进入库位
    - 计算离边界最近距离（3个边或者4个边）
    - 边界距离计算，是否显示可选
- 其他
    - 支持回放，与渲染分离，记录场景和动作即可
- 支持仿真api
    - 作为增强学习训练环境，和经典的 carpole 能力一致
- 支持环境
    - 浏览器
## How
- simulator 和 viewer 分开
- 车的 3D 模型和碰撞检测的 yaml 文件要一致
- 碰撞检测
    - 车身用 12 边形
    - 4 个轮子用放倒的圆柱
    - 后视镜，用矩形
- 画风
    - 轻拟真汽车可视化 + 简洁停车场

## Coding guideline
- 与某个模块相关的少量参数（不经常改），直接在 code 中设为常数即可，避免大量不修改的配置
- 角度：配置统一用°，内部统一用弧度

## 运行游戏

```bash
npm install
npm run dev
```

浏览器打开 `http://127.0.0.1:5173`。操作说明见 `docs/game.md`，模块设计见 `architecture.md`。

```bash
npm run typecheck
npm test
npm run build
```

## 模型与碰撞配置校验

```bash
npm run validate:sedan
npm test
npm run typecheck
```

校验脚本为 `scripts/validate-sedan.ts`，默认检查：

- `assets/sedan1/sedan_wheels.gltf`
- `assets/sedan1/vehicle_sedan.yaml`

直接解析 glTF 顶点和节点变换。模型 `(x,y,z)` 映射为配置 `(x,z,y)`。判定规则：

1. 只检查 `body` 节点的全部顶点，其 XY 投影必须位于 `body_outline + 两个 mirror 矩形` 的并集内，不忽略门把手等细节。
2. 以车身轮廓包围盒中心划分四个 ±45° 扇区，分别统计 `outline_x+`、`outline_y+`、`outline_x-`、`outline_y-`；左右后视镜另输出 `left-mirror-x+/x-/y+`、`right-mirror-x+/x-/y-` 统计。
3. `top` 统计最高点超过 `height` 的点数和最大毫米数；`bottom` 统计低于 `ground_clearance` 容差范围的点数和最大下超毫米数，仅供人工判断，不影响退出码。
4. 默认容差为 5 mm。输出为 TSV 表格，列为 `type total out max(mm)`；各轮廓行的 `total` 为该扇区总点数。

```bash
node scripts/validate-sedan.ts [model-dir] [--tolerance 0.005]
# 例如
node scripts/validate-sedan.ts assets/sedan1
```

模型目录必须包含且只包含一个 `.gltf` 和一个 `.yaml/.yml` 文件。

配置或模型不一致时退出码为 1，文件或字段错误时退出码为 2。脚本不修改模型和配置。后视镜只校验 XY 投影，不校验高度。
