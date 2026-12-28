# 运行停车仿真游戏

## 启动

```bash
npm install
npm run dev
```

打开 `http://127.0.0.1:5173`。生产构建：

```bash
npm run build
npm run preview
```

## 操作

- 按住 `W` / `↑` 才前进，按住 `S` / `↓` 才后退；松开按键立即停止。`Space` 可主动停止。
- `A` / `←`：方向盘左转 90°；`D` / `→`：右转 90°；`C`：回正。
- `R`：重新开始。
- 触屏需按住前进/后退按钮，松开即停；转向按钮和方向盘滑块可直接点按或拖动。
- 顶部可选择目标车位、全景/跟车/俯视，以及正交/透视投影。
- 拖动场景旋转视角，滚轮缩放。

绿色区域为目标车位。右侧显示车身与车位四边距离，负值表示越界，可关闭显示。墙体和车辆会阻挡运动，路沿接触会提示。车身完全进入目标车位即判定成功。

“回放”会重新应用本次操作序列；结束后可从当前状态继续。

## 代码入口

- 架构说明：`architecture.md`
- 车辆运动：`src/core/vehicle.ts`
- 几何与碰撞：`src/core/geometry.ts`、`src/core/collision.ts`
- 仿真 API：`src/core/simulator.ts`
- 场景与车位：`src/core/scene.ts`
- Three.js：`src/view/`
- 游戏循环与回放：`src/game.ts`

## 验证

```bash
npm run typecheck
npm test
npm run build
```
