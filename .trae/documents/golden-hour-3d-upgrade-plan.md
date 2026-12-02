# 黄金时间 · 2.5D 娃娃屋 + 混合操作 + 专业训练升级计划

## Context

当前主线入口 `building.html`（`src/buildingMain.ts`，5 区 10 人）仍是 **Canvas2D 平面图**：房间只是色块，跨房间靠点击路线后瞬移，室内只有目标房间可移动，操作以右侧按钮/工具面板为主。真正可用的 3D 只在单房间原型 `room.html`（`src/render/roomView.ts`）和旧教学关 `index.html` 中。

用户希望**先**把模拟画面升级为更精细的 3D（接受伪 3D），同时让交互更自由、操作更顺手，并把游戏做成**专业训练向**的教育产品。已确认的选择：

- 呈现：**2.5D 剖视娃娃屋**（楼层/墙体有厚度、体积烟、火光、可旋转/缩放/切层，保留战术视野）
- 操作：**混合操作**（跨房间点击路线，室内 WASD + 鼠标指向 + 快捷键，动作需靠近并对准）
- 定位：**专业训练向**（消防术语、规程、火场判断、严格评分、可解释复盘）
- 范围：**全量替换**现有 5 区 10 人主线；旧 2D 视图只作为降级与无障碍镜像保留

目标不是一次性推倒重写，而是用 6 个里程碑把主线逐步迁到新 3D 与新交互，每个里程碑都可玩、可测、可回退。

---

## 现状与差距

| 维度 | 现状 | 目标 |
| --- | --- | --- |
| 建筑呈现 | Canvas2D 房间色块，固定 4 层 | 3D 楼栋剖视，楼层/墙厚/门窗/楼梯/屋顶，动态层数 |
| 场表现 | 每房聚合值着色 | 地板格 + 分层体积烟 + 火光 + 水膜/蒸汽/结构裂纹 |
| 跨房间 | 点路线后瞬移，时间瞬间推进 | 路线预演 + 镜头跟随 + 检查点可中断 |
| 室内操作 | 仅目标房间可 WASD，工具是面板按钮 | 任意进入房间自由移动，指向目标 + 上下文动词 |
| 教育 | 3 个独立演练 + 结算原因列表 | 课程化演练、教练模式、知识卡、rubric 评分 |
| 内容 | 4 户型、5 区 10 人、固定事件 | 任务/修饰符/每日挑战/完整回放 |

**必须保持的不变量**：`src/sim/**` 不引入 three/DOM/`Math.random`；固定步长 10Hz、种子可回放；渲染层不修改 `Cell`；每个动词产生可测变化并返回 `lesson`；每个里程碑 `npm run check` 通过。

---

## 总体架构

### 模拟层新增（纯 TS）
- `src/sim/spatial/anchors.ts`：`deriveLinkAnchors(graph)` / `ensureAnchors(graph)`，补上 `rooms.ts`、`layouts.ts` 里 `aAnchor/bAnchor = {0,0}` 的 TODO。相邻房间取共享边中点，非相邻取中心连线与房间矩形交点，楼梯/梯子取垂直锚点。
- `src/sim/spatial/worldFrame.ts`：房间局部坐标 ↔ 建筑世界坐标（`bounds` 最小角 + 半房宽；`worldY = floor * FLOOR_HEIGHT_M`）。`FLOOR_HEIGHT_M` 下沉到 sim，`render/constants.ts` 改为 re-export。
- `src/sim/interaction/contextual.ts`：`availableVerbsFor(targetKind, distance, facing, room, loadout)`，只判定可用性与失败原因，不执行。
- `src/sim/nav/travelPlan.ts`：把跨房间行程拆成“连接 + 锚点 + 累计时间 + 检查点”，复用现有 `takeLink`/`canTraverse`，供镜头跟随和中途中断。

### 渲染层
- 保留 `src/render/buildingView.ts` 作为 Canvas2D fallback，接口不变。
- 新增 `src/render/viewTypes.ts`：统一 `BuildingViewModel` 与 `ViewHandle`（`sync/render/resize/pick/focusRoom/setFloorMask/setOverlay/dispose`）。
- 新增 `src/render/dollhouse/`：
  - `model.ts` 纯函数：从 `BuildingGraph` 推导墙段、楼板、开口、门扇、楼梯、梯子、房间框，不创建 three 对象。
  - `geometry.ts` / `walls.ts` / `openings.ts`：合批建网格，开洞不用 CSG。
  - `fields.ts`：地板格 InstancedMesh 颜色、结构裂纹、水膜。
  - `smokeVolume.ts` / `fireFx.ts`：每房 1–3 层烟盒、火苗 billboard、点光上限 2–3、蒸汽 sprite 上限 24–48。
  - `actors.ts`：消防员/居民/背负/站立低姿爬行；GLB 延迟加载，低配用程序化低模。
  - `cameraRig.ts`：自写受限轨道相机（俯仰 15°–75°、阻尼、无 roll），不引入 OrbitControls。
  - `picking.ts`：大代理体 raycast + 屏幕半径吸附 + `Tab` 循环目标。
  - `quality.ts`：高/中/低/2D 四档，按 WebGL、硬件并发、`?quality=`、`prefers-reduced-motion` 选择。
  - `view.ts`：实现 `ViewHandle`，唯一接触 three 的 building 视图。
- 2D 保留条件：无 WebGL、软件渲染、动态加载失败、`?render=2d`、低端设备。

### 入口层拆分
- `src/app/buildingRun.ts`：从 `buildingMain.ts` 抽出场景/actor/household/director/routes/actions/currentRoom/ended 与 `advanceWorld/travel/rescue/useVerb`，不碰 DOM/three；先做行为等价重构。
- `src/app/buildingInteraction.ts`：拾取结果 → 目标/动词上下文 → 调用 `buildingRun`。
- `src/app/buildingCamera.ts`：楼层切换、聚焦、过渡、手势。
- `src/app/buildingActionRing.ts` / `buildingLabels.ts`：DOM 覆盖层（上下文动词、投影标签）。
- `buildingMain.ts` 最终只做 bootstrap、URL 参数、视图选择、HUD 刷新与事件绑定。
- 现有 `#routes/#residents/#tools/#zones` 全部保留，作为键盘/读屏/测试的可操作镜像。

---

## 里程碑

### M1 — 3D 娃娃屋骨架 + 基础救援（先做）
**目标**：浏览器里看到真实厚度的多层楼栋，能点路线到 202、WASD 移动、完成一次牵/背+确认，HUD 到 1/10。

- 新增 anchors/worldFrame 与 `dollhouse/model|geometry|walls|openings|view`。
- `buildingMain` 默认动态 `import('./render/dollhouse/view')`；失败或 `?render=2d` 走旧 `buildingView`。
- 楼层动态按 `floor` 建，墙按共享边去重，门/窗/楼梯从 `RoomLink` 与 `RoomOpenings` 生成。
- 完成旧 `buildingMain` 到 `buildingRun` 的等价抽取。
- **验收**：`building.html?layout=classic&seed=1&render=3d` 可看楼栋、切层、聚焦；走路线到 202；完成 1 人救援并确认；保存/刷新恢复；`?render=2d` 同一局可玩；`npm run check` 绿。

### M2 — 场与剖视表现
**目标**：火/烟/热/氧/水/蒸汽/结构全部可见，且不污染模拟。

- 地板格实例颜色、烟体积层、火光、水膜、蒸汽、结构裂纹。
- 近侧外墙动态剖切、楼层遮罩（当前层/当前层+下层/全楼）、屋顶开关。
- 质量档与粒子上限；`?perf=1` 显示 FPS/draw call。
- **验收**：同一 seed 下 3D 与 2D 的 `RoomState` 哈希一致；视觉检查新增 building 3D 截图；桌面 60fps。

### M3 — 混合交互
**目标**：跨房间点击预演+中断，室内自由移动+指向+快捷键，动作有距离/朝向判定与空间反馈。

- `travelPlan` 路线预演折线与风险/耗时提示；行进镜头跟随；检查点 `Esc` 中断。
- 键位：`WASD` 移动、`Shift` 低姿、`C` 爬行、`E` 主行动、`F` 动词轮盘、`1–6` 快捷动词、`Q` 热像、`Tab` 循环目标、`[` `]` 切层、`Esc` 取消。
- 上下文动词只调 `executeVerb`/`measureOpening`/`escortResident`；失败显示距离、朝向、阻挡原因。
- 移动端点目标弹出底部大按钮，等价于轮盘。
- **验收**：拾取/中断/e2e 新增用例；axe 无严重问题；触控可完成一区。

### M4 — 专业教育层
**目标**：专业术语与判断进入玩法，知识通过动作后果与复盘呈现。

- 扩展 `content/drills.ts`：新增 `vent`、`agent-choice`、`search-order`，每个有可测成功条件。
- `eval/rubric.ts`：结果 40%、安全 25%（峰值暴露/空呼/倒地）、战术 25%（测温后开门、灭火剂匹配、通风顺序）、效率 10%；保留 0–100 分与 1–3 星。
- 复盘三页签：时间线（现有 `buildDebrief`）、场演化（`curves` + 2D 小地图）、知识卡（动作触发解锁）。
- 教练模式：暂停、自由镜头、热/烟/氧叠加、动作讲解，不进入成绩；`content/glossary.ts` 术语表；只使用通行 A–F 火类与 SCBA/PPE 概念，不编造标准编号。
- **验收**：rubric/drill 单测；复盘页视觉检查；知识卡能引用本局证据（时刻、房间、前后场差）。

### M5 — 内容与循环全量迁移
**目标**：5 区 10 人主线完全跑在新 3D 与新交互上。

- `content/missions.ts` 任务/修饰符；难度曲线：经典 A → 窄楼梯 F → 内院双梯 B → 跃层 E。
- 每日挑战叠加修饰符；完整回放命令（travel/verb/rescue/confirm）；存档 v3 迁移。
- 家具/道具 schema：`RoomPropSpec { id, kind, cells, materialId, blocksMovement }`。
- **验收**：同 seed 完整 run 回放哈希一致；5 区 10 人可 3D 通关；旧存档可恢复。

### M6 — 性能、包体与发布
**目标**：桌面 60fps、移动端低配可玩、2D fallback 可用，全部门禁绿。

- 质量档调优、实例化/合批、烟/粒子上限、GLB 延迟。
- 包体重定标：building 外壳/2D 保留 90KB，新增 `dollhouse` 120KB、`gltf` 25KB；`three.module` 保持 170KB；`TOTAL_JS_BUDGET` 340→470KB；CSS 24→32KB、HTML 16→22KB；3D 资产保持 2.6MB。
- `scripts/budget.mjs`、`check-bundle.mjs` 增加 `dollhouse`/`gltf` 已知入口与分组断言；Vite `manualChunks` 固定 chunk 前缀。
- **验收**：`npm run ci`（check + verify + e2e + a11y）全绿；`?render=2d`、低配、移动端三路径实测。

---

## 关键设计细节

### 3D 娃娃屋
- 尺度：房间 6×6m、墙厚 0.16m、楼板 0.12m、门洞 0.9×2.05m、窗洞 1.2×1.2m（窗台 0.95m）、楼梯宽 1.0m。
- 墙体按共享边去重；开口两侧/上方用墙段补齐；门扇绕铰链旋转，窗为可破碎半透明玻璃；破拆后留门框。
- 非相邻房间的 `door/window/breach` 生成短连接廊桥，并在内容校验中标记；后续用显式走廊房间替换。
- 场映射：火→地板发光+火苗+点光；烟→分层体积盒（高度随浓度）；热→地板橙红；水→湿反光；蒸汽→低空 sprite；结构→裂纹/碎块。
- 相机：左键旋转、右键/中键平移、滚轮缩放；触屏单指旋转、双指平移/缩放；`F`/双击聚焦房间，0.5s 平滑推近；`Esc` 回战术视角。
- 拾取：房间地板、墙段、门/窗、火点、居民胶囊、楼梯口各有不可见大代理；命中后 0.35m 屏幕半径吸附。

### 混合操作
- 跨房间：点击楼层/房间/路线 → 3D 折线预演（类型、耗时、风险、blocked）→ 确认出发 → 镜头跟随；每个连接结束是检查点，可中断；中断后按已完成连接结算时间，保持确定性。
- 室内：AABB + 墙厚 + 门洞碰撞；走到开启门洞 0.5m 内并向前，触发相邻房间切换，与点击路线共用同一套 `takeRoomLink`。
- 负重/体力/空呼沿用 `ActorState`；背人时限制梯子/窗口路线，复用 `canTraverse`。

### 专业教育
- 课程：火行为（烟层、中性面、轰燃、回燃）、通风、灭火剂×火类、PPE/空呼、结构坍塌、搜救优先级、撤离。
- 教学关：测温、低姿、回燃判断、灭火剂选择；挑战关：多区搜救、风向变化、楼梯坍塌、空呼耗尽、隐蔽居民。
- 环境即提示：门温发光、烟层高度、回燃吸风箭头、结构声、热像叠加；开局不堆文字教程。
- 复盘必须引用本局证据；教练模式只讲解不计分。

---

## 测试与验证

每个里程碑：
```bash
cd /workspace/.worktrees/golden-hour/golden-hour/mvs
npm run check        # tsc + vitest + build + 包体
npm run e2e          # 涉及交互/入口时
npm run verify       # 涉及渲染/音频时
npm run verify:a11y  # 涉及 UI 时
```

新增测试：
- `tests/anchors.test.ts`：锚点在房间边界内、相邻链接共享边、两次构建稳定、旧存档补锚点。
- `tests/world-frame.test.ts`：局部↔世界坐标可逆、楼层高度正确。
- `tests/dollhouse-geometry.test.ts`：墙段去重、开洞不重叠、层数动态、链接廊桥。
- `tests/contextual-verbs.test.ts`：距离/朝向/资源判定与失败原因。
- `tests/building-view-model.test.ts`：`sync` 前后 `RoomState` 哈希不变（渲染不写模拟）。
- `tests/rubric.test.ts`：分项权重、边界值、旧 `RunResult` 兼容。
- 扩展 `tests/building-graph.test.ts`、`tests/budget.test.ts`、e2e 覆盖 3D 拾取/中断/2D fallback。

浏览器验收路径：
`building.html?layout=classic&seed=1&render=3d&perf=1` → 看楼栋/切层/聚焦 → 点路线到 202 → 门测温→冷却→开门 → 烟层升高/火光增强 → 救 1 人并确认 → 保存/刷新恢复 → 结算看 rubric/曲线/时间线/知识卡 → `?render=2d` 完成同一局 → 移动端触控完成一区。

## 风险与对策

| 风险 | 对策 |
| --- | --- |
| 包体超限 | 3D 动态 import、three 单 vendor、GLB 延迟、预算重定标并加测试 |
| 性能 | 实例化/合批、每房烟体、点光上限、质量档、`?perf=1` 实测 |
| 拾取不准 | 大代理体 + 屏幕吸附 + `Tab` 循环 + 目标高亮 + 纯数学单测 |
| 镜头眩晕 | 限制俯仰、阻尼、无 roll、低动态、平滑推近 |
| 移动端 | 触控手势 + 底部动词表 + 低配 3D + 无 WebGL 自动 2D |
| 测试脆弱 | 保留所有 DOM id 与面板命令；3D 只加 `data-testid`；e2e 查状态不查像素 |
| 模拟被污染 | `check-boundaries` 继续守 sim；新增 view-no-mutation 测试 |
| 存档兼容 | 恢复时 `ensureAnchors` 补 0,0；save 版本升级并迁移 |

## 本轮执行起点

先完成 **M1**：前置重构（anchors/worldFrame/buildingRun）+ 3D 娃娃屋骨架 + 2D fallback，确保 `building.html` 在浏览器里第一次以 3D 出现且能完成一次基础救援。M1 通过后再进入 M2 场表现。
