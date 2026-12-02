import type { BuildingGraph } from '../sim/spatial/rooms';
import type { ScenarioSnapshot } from '../sim/spatial/scene';
import type { ResidentMarker, ResidentVisualState } from './residents';

export interface BuildingView {
  sync(
    graph: BuildingGraph,
    snapshot: ScenarioSnapshot,
    currentRoom: string,
    targetRoom: string,
    routeLinks: string[],
    markers?: ResidentMarker[],
    playerLocal?: { x: number; z: number },
    roomLabels?: Record<string, string>
  ): void;
  render(): void;
  resize(): void;
  roomAt(px: number, py: number): string | null;
}

const BASE = [23, 28, 34] as const;

/** 居民标记配色；是否显示由数据层决定。 */
const MARKER_COLORS: Record<ResidentVisualState, string> = {
  calm: '#6fbf9a',
  panic: '#e5b567',
  hidden: '#c39a7f',
  unconscious: '#e06a4a',
  dead: '#5a2a2a',
  rescued: '#6fbf9a',
};

/** 居民局部坐标 x/z ∈ [-3,3] 归一化到 0..1。 */
function markerOffset(value: number): number {
  return Math.min(1, Math.max(0, (value + 3) / 6));
}

function roomColor(fire: number, smoke: number, heat: number): string {
  const f = Math.min(1, fire * 6);
  const s = Math.min(1, smoke);
  const h = Math.min(1, heat);
  const r = Math.min(255, BASE[0] + 232 * f + 90 * h + 40 * s);
  const g = Math.min(255, BASE[1] + 94 * f + 20 * h + 40 * s);
  const b = Math.min(255, BASE[2] + 4 * f + 10 * h + 50 * s);
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}

/** 圆角矩形路径；Canvas 的 roundRect 兼容性不齐，这里手动构造。 */
function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** 房间名太长时截断并加省略号，避免压到别的房间。 */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

/** 窄屏去掉房间号前缀，保留“客厅/厨房”这类可读短名。 */
function shortRoomName(label: string): string {
  const stripped = label.replace(/^\d+[A-Za-z0-9-]*\s*/, '').trim();
  return stripped || label;
}

export function createBuildingView(canvas: HTMLCanvasElement): BuildingView {
  const ctx = canvas.getContext('2d');
  let dpr = 1;
  let rects: { id: string; x: number; y: number; w: number; h: number }[] = [];
  let centers: Record<string, { x: number; y: number }> = {};

  function resize(): void {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
  }

  resize();
  window.addEventListener('resize', resize);

  function sync(
    graph: BuildingGraph,
    snapshot: ScenarioSnapshot,
    currentRoom: string,
    targetRoom: string,
    routeLinks: string[],
    markers: ResidentMarker[] = [],
    playerLocal?: { x: number; z: number },
    roomLabels?: Record<string, string>
  ): void {
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const narrow = w / dpr < 560;
    ctx.fillStyle = '#0a0c0f';
    ctx.fillRect(0, 0, w, h);

    // 只给有房间的楼层分配行高；入口与主要楼层更高，屋顶压缩。
    const floors = [3, 2, 1, 0].filter((floor) =>
      Object.values(graph.rooms).some((node) => node.floor === floor)
    );
    const weights = floors.map((floor) =>
      floor === 0 ? 1.25 : floor === 1 ? 1.1 : 0.65
    );
    const totalWeight = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    const rowTop: Record<number, number> = {};
    const rowHeight: Record<number, number> = {};
    let cursor = 0;
    floors.forEach((floor, index) => {
      const height = (h * weights[index]) / totalWeight;
      rowTop[floor] = cursor;
      rowHeight[floor] = height;
      cursor += height;
    });
    const pad = (narrow ? 4 : 10) * dpr;
    const railW = 44 * dpr;
    rects = [];
    centers = {};
    const routeSet = new Set(routeLinks);

    // 先把房间矩形算出来，再画连线，最后画房间，避免路线压住房间名。
    floors.forEach((floor) => {
      const ids = Object.keys(graph.rooms)
        .filter((id) => graph.rooms[id].floor === floor)
        .sort((a, b) => graph.rooms[a].bounds.x - graph.rooms[b].bounds.x);
      const colW = (w - railW) / Math.max(1, ids.length);

      ids.forEach((id, col) => {
        const x = railW + col * colW + pad;
        const y = rowTop[floor] + pad;
        const cw = Math.max(1, colW - pad * 2);
        const ch = Math.max(1, rowHeight[floor] - pad * 2);
        rects.push({ id, x, y, w: cw, h: ch });
        centers[id] = { x: x + cw / 2, y: y + ch / 2 };
      });
    });

    // 房间连接线：非路线更淡、虚线，只做空间提示。
    for (const link of graph.links) {
      const a = centers[link.a];
      const b = centers[link.b];
      if (!a || !b) continue;
      const active = routeSet.has(link.id);
      ctx.save();
      ctx.strokeStyle = link.blocked
        ? 'rgba(90, 42, 42, 0.85)'
        : active
          ? 'rgba(229, 181, 103, 0.8)'
          : 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = (active ? 2.5 : 1) * dpr;
      if (!active) ctx.setLineDash([4 * dpr, 5 * dpr]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    }

    // 左侧楼层标签栏
    floors.forEach((floor, index) => {
      const top = rowTop[floor];
      const height = rowHeight[floor];
      ctx.fillStyle =
        index % 2 === 0 ? 'rgba(255, 255, 255, 0.025)' : 'rgba(255, 255, 255, 0.012)';
      ctx.fillRect(0, top, railW, height);
      ctx.fillStyle = 'rgba(154, 163, 173, 0.75)';
      ctx.font = `600 ${10 * dpr}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(floor === 0 ? '入口' : `${floor}F`, railW / 2, top + height / 2);
    });

    // 房间卡片
    for (const rect of rects) {
      const s = snapshot.rooms[rect.id];
      if (!s) continue;
      const isCurrent = rect.id === currentRoom;
      const isTarget = rect.id === targetRoom;

      ctx.fillStyle = roomColor(s.fire, s.smoke, s.heat);
      roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 9 * dpr);
      ctx.fill();

      ctx.strokeStyle = isCurrent
        ? '#e5b567'
        : isTarget
          ? 'rgba(229, 181, 103, 0.55)'
          : 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = (isCurrent ? 2.5 : isTarget ? 1.5 : 1) * dpr;
      ctx.stroke();

      const rawLabel = roomLabels?.[rect.id] ?? rect.id;
      const label = narrow ? shortRoomName(rawLabel) : rawLabel;
      ctx.fillStyle = isCurrent || isTarget ? '#f2efe9' : 'rgba(242, 239, 233, 0.68)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      const labelSize = Math.max(9 * dpr, Math.min(13 * dpr, rect.w * (narrow ? 0.12 : 0.09)));
      ctx.font = `600 ${labelSize}px system-ui, sans-serif`;
      ctx.fillText(
        fitText(ctx, label, rect.w - 12 * dpr),
        rect.x + 6 * dpr,
        rect.y + 16 * dpr
      );

      // 当前/目标房间显示烟火数值；其他房间只提示“起火/有烟”，减少调试感。
      if (isCurrent || isTarget) {
        ctx.fillStyle = 'rgba(154, 163, 173, 0.9)';
        ctx.font = `${Math.max(9 * dpr, Math.min(11 * dpr, rect.w * 0.07))}px ui-monospace, monospace`;
        ctx.fillText(
          narrow
            ? `火${Math.round(s.fire * 100)}% 烟${Math.round(s.smoke * 100)}%`
            : `火 ${Math.round(s.fire * 100)}% · 烟 ${Math.round(s.smoke * 100)}%`,
          rect.x + 6 * dpr,
          rect.y + 30 * dpr
        );
      } else if (s.fire > 0.05) {
        ctx.fillStyle = '#e06a4a';
        ctx.font = `600 ${9 * dpr}px system-ui, sans-serif`;
        ctx.fillText('起火', rect.x + 6 * dpr, rect.y + 30 * dpr);
      } else if (s.smoke > 0.1) {
        ctx.fillStyle = 'rgba(154, 163, 173, 0.8)';
        ctx.font = `${9 * dpr}px system-ui, sans-serif`;
        ctx.fillText('有烟', rect.x + 6 * dpr, rect.y + 30 * dpr);
      }
    }

    const player = centers[currentRoom];
    if (player) {
      const playerRect = rects.find((item) => item.id === currentRoom);
      const px =
        playerLocal && playerRect
          ? playerRect.x + markerOffset(playerLocal.x) * playerRect.w
          : player.x;
      const py =
        playerLocal && playerRect
          ? playerRect.y + markerOffset(playerLocal.z) * playerRect.h
          : player.y;
      // 外圈柔光 + 实心点 + “你”标签，确保角色一眼可见。
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(229, 181, 103, 0.35)';
      ctx.lineWidth = 2 * dpr;
      ctx.arc(px, py, 13 * dpr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.fillStyle = '#3f6f5c';
      ctx.arc(px, py, 8 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e5b567';
      ctx.lineWidth = 2 * dpr;
      ctx.stroke();
      ctx.fillStyle = '#e5b567';
      ctx.font = `600 ${11 * dpr}px "Noto Sans SC", sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText('你', px + 10 * dpr, py - 6 * dpr);
    }

    // 居民标记：按房间矩形归一化局部坐标；未被发现的躲藏者已在数据层过滤。
    for (const marker of markers) {
      const rect = rects.find((item) => item.id === marker.roomId);
      if (!rect) continue;
      const px = rect.x + markerOffset(marker.x) * rect.w;
      const py = rect.y + markerOffset(marker.z) * rect.h;
      ctx.beginPath();
      ctx.fillStyle = MARKER_COLORS[marker.state];
      ctx.arc(px, py, 4 * dpr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function render(): void {}

  function roomAt(px: number, py: number): string | null {
    const dpr = canvas.width / (canvas.clientWidth || window.innerWidth);
    const x = px * dpr;
    const y = py * dpr;
    for (let i = rects.length - 1; i >= 0; i--) {
      const r = rects[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r.id;
    }
    return null;
  }

  return { sync, render, resize, roomAt };
}
