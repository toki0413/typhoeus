# 整层户型横向连通 · 实施计划

## Context

当前建筑页的 3D 只渲染一个 6×6 房间，换房间靠 200ms 黑场；楼层数据（`src/content/layouts.ts`）是“以楼梯为枢纽的星型逻辑连接”，很多门连接的两端房间在地理上并不相邻。用户要求把同层房间做成真实平面、可以连续走门，而不是逐间切换。

已确认的范围：
- 每层加一个 6×6 公共走廊，楼梯口接走廊，各住户开一扇门通向走廊；住宅之间可再串联。
- 同层房间按全局平面坐标同屏：当前房间完整渲染，其他房间只渲染精简外壳。
- 楼梯间保留现有“三层连续楼梯井”；进入/离开楼梯间用很短的半透明过渡，不黑屏。
- 任务、区域、前后测、评分、复盘、存档、2D 回退全部保留。

## 非目标

- 不做真实比例的多层建筑外观、不做电梯/更多楼层。
- 不改火灾场模型（仍 6×6m / 8×8 格），因此走廊也是 6×6 门厅式空间。
- 不重做 2D 娃娃屋；仅在 3D 下启用连续横向移动。

## 1. 楼层数据重排（纯数据）

规则：**每个 door link 的两端必须共边**；一道 6m 墙最多开 1 扇 1.2m 门；每层加一个 `corridor-F{n}`。

classic 示例（x,z 为左下角）：

| 房间 | 坐标 | 说明 |
|-|-|-|
| entrance | (-8,8) F0 | 不变 |
| lobby-F0 | (-2,8) F0 | 不变 |
| stair-F0 | (4,8) F0 | 不变 |
| stair-F1 | (-6,0) F1 | 新位置 |
| corridor-F1 | (0,0) F1 | 新：公共走廊 |
| room-202-F1 | (6,0) F1 | 目标房 |
| room-201-F1 | (0,6) F1 | 走廊北侧 |
| room-203-F1 | (0,-6) F1 | 走廊南侧 |
| room-204-F1 | (6,6) F1 | 202 北侧 |
| room-205-F1 | (6,-6) F1 | 202 南侧 |
| escape-F1 | (12,0) F1 | 202 东侧（窗） |
| roof | (12,6) F2 | escape 上方（梯） |

link：stair↔corridor、corridor↔{201,202,203}、202↔{204,205} 均为 door；202↔escape 为 window；escape↔roof 为 ladder。
其余三个户型按同一规则重排（narrow 11 间、courtyard 14 间、duplex 11 间）。`tests/layouts.test.ts` 的房间上限从 13 放宽到 15，并新增“所有 door link 必须共边”的断言。

## 2. 新纯函数模块

`src/sim/spatial/floorLayout.ts`
```ts
type Side = 'north' | 'south' | 'east' | 'west';
interface DoorPort { linkId: string; kind: LinkKind; side: Side; offset: number; width: number }
interface RoomPlan { id: string; floor: number; bounds: RoomBounds; center: {x:number;z:number};
  kind: 'room'|'corridor'|'stair'; ports: DoorPort[]; ownedWalls: Side[] }
interface FloorPlan { floor: number; rooms: RoomPlan[]; byId: Record<string, RoomPlan>; links: RoomLink[] }

export function buildFloorPlan(g: BuildingGraph, floor: number): FloorPlan | null;
export function adjacentSide(a: RoomBounds, b: RoomBounds): Side | null;
export function doorPort(g: BuildingGraph, link: RoomLink): { a: DoorPort; b: DoorPort } | null;
export function roomAt(plan: FloorPlan, wx: number, wz: number): RoomPlan | null;
export function toGlobal(room: RoomPlan, local: Point2): Point2;
export function toLocal(room: RoomPlan, world: Point2): Point2;
export function validateFloorPlan(g: BuildingGraph, plan: FloorPlan): string[];
```
共享墙归西/南房间所有（`ownedWalls`），避免两间房重复建墙。

`src/render/floorCollision.ts`（或 `sim/spatial`，纯函数）
```ts
export function constrainOnFloor(
  fromRoomId: string, world: Point2, plan: FloorPlan,
  isOpen: (linkId: string) => boolean,
  opts?: { radius?: number; thresholdDepth?: number }
): { point: Point2; roomId: string };
```
逐边 clamp；只有门洞横向 ±0.34m 且该 link 已开时允许越墙，越过后用 `roomAt` 判定新房间；无门时停在 `WALL_INNER - radius`。住宅保留沙发/油桶碰撞，走廊不摆家具。

`src/sim/spatial/actor.ts` 增加 `actorSpeed(actor, speedBase)`；`moveActor` 支持传入外部约束（有则跳过 `clampToRoom`）。

## 3. 渲染层（`thirdPersonView.ts`）

- `setFloor(plan: FloorPlan | null)`：为同层每个房间建**精简外壳**（地板 + 按 `ownedWalls` 建墙段，门洞处留缺口；深色无光照材质），只缓存当前楼层；当前房间的外壳隐藏。
- `setRoom(roomId)`：当前房间的完整 detail 组移动到 `center`；住宅/走廊/楼梯使用不同 detail；楼梯间显示既有 `shaft` 并移到该楼梯间中心。
- 墙从固定“西门口/东窗”改为按 `RoomPlan.ports` 生成四边墙段 + 门板；`setDoors(openLinkIds)` 驱动开合；窗按 window port 留洞并显隐玻璃。
- `sync` 的地砖、烟层、火焰、居民、补给点全部基于当前房间；外壳不参与动态场，只提供空间轮廓。
- 相机/角色改用全局坐标（`center + local`）；墙体遮挡隐藏只看当前房间。
- `setShaft` 保留；低端机（coarse / deviceMemory≤4）降 pixelRatio、关阴影。

## 4. 主逻辑（`buildingMain.ts`）

- `actor` 仍存当前房间局部坐标；移动时先转全局，调用 `constrainOnFloor`，再按返回的 `roomId` 决定是否换房，最后转回局部。
- 换房（仅 roomId 变化时）：更新 `currentRoom`、`visitedTarget`、面板/路线/居民/工具/HUD/结算检查；写一条 travel 因果记录；**不黑场**。
- `openedLinks: Set<string>`：E 在门边只负责开门；门开后可继续按 E 进入，也可直接走过门洞。
- window / ladder / breach 与路线卡片快进仍走既有 `takeLink`（短淡入）。
- 楼梯：保留 `beginStairClimb/finishClimb`；进入/离开楼梯间切换 detail↔shaft，用 150ms 半透明过渡（非全黑）。
- 旧存档：`buildFloorPlan` 校验失败时 `plan=null`，回退现有单房间 + 黑场路径，不报错、不升存档版本。
- 2D 回退：仍按房间渲染，玩家归一化改用 `bounds.w/d`；补充 `corridor` → “走廊”标签。

## 5. 分阶段实施

1. **平面数据**：重排 `layouts.ts`；新增 `floorLayout.ts`、`tests/floor-layout.test.ts`；更新 `layouts.test.ts` 上限与相邻断言。验证：`npx vitest run tests/layouts.test.ts tests/floor-layout.test.ts`。
2. **碰撞与移动**：新增 `floorCollision.ts`、`tests/floor-collision.test.ts`；扩展 `actor.ts`。验证：`npx vitest run tests/floor-collision.test.ts tests/room-actor.test.ts tests/nav-travel.test.ts tests/determinism.test.ts`。
3. **渲染多房间**：`thirdPersonView.ts` 支持 `plan`（`plan=null` 保持旧行为）；四面墙按 port 开洞。验证：`npm run build`，浏览器看 classic 户型：同层房间同屏、门洞可见、当前房间细节正常。
4. **主逻辑接入**：全局移动、换房、开门、楼梯过渡、存档回退、2D 归一化。验证：`npm run e2e && npm run verify:a11y && npm run verify:devices`。
5. **收尾**：扩展 `scripts/device-check.mjs`——从门厅开门后**直接走过门洞**进入下一房间，断言 `hud-room` 变化且黑场计数不增加；跑 `npm run check` 全量；部署。

## 6. 验证清单

- `npm run check`（tsc / vitest / build / 边界 / 包体：building JS ≤90KB gzip、HTML ≤18KB）。
- `npm run e2e`、`npm run verify:a11y`、`npm run verify:devices`。
- 手工：入口→门厅→楼梯口→上楼；同层走廊→201/202/203/204/205 连续走门；窗/梯/破拆仍可按 E 触发；旧存档可继续。
- 设备检查新增“连续走门无黑场”与“角色仍在画面中央”。

## 7. 风险与缓解

- **性能**：外壳用少量合并几何、只缓存当前楼层、当前房间才开阴影；低端机降 DPR。
- **包体**：新增约 3–5KB gzip；优先用循环生成坐标/墙段，避免大段字面量。
- **测试**：`route-search` 用 `createBuilding()`，不受布局重排影响；`layouts` 上限放宽需说明。
- **相机/遮挡**：只隐藏当前房间墙；相机退出当前房间过远时把 distance 收敛到 2.2–3.0。
- **楼梯接缝**：允许短半透明过渡；若体验不佳，后续再把楼梯井接入全局坐标。
- **确定性**：平面推导与碰撞均为纯函数，无随机/时间依赖；换房只由固定步长位置触发。
