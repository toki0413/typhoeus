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
    playerLocal?: { x: number; z: number }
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
    playerLocal?: { x: number; z: number }
  ): void {
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#0a0c0f';
    ctx.fillRect(0, 0, w, h);

    const floors = [3, 2, 1, 0];
    const rowH = h / floors.length;
    const pad = 10;
    rects = [];
    centers = {};
    const routeSet = new Set(routeLinks);

    floors.forEach((floor, row) => {
      const ids = Object.keys(graph.rooms)
        .filter((id) => graph.rooms[id].floor === floor)
        .sort((a, b) => graph.rooms[a].bounds.x - graph.rooms[b].bounds.x);
      const colW = w / Math.max(1, ids.length);

      ids.forEach((id, col) => {
        const x = col * colW + pad;
        const y = row * rowH + pad;
        const cw = colW - pad * 2;
        const ch = rowH - pad * 2;
        rects.push({ id, x, y, w: cw, h: ch });
        centers[id] = { x: x + cw / 2, y: y + ch / 2 };

        const s = snapshot.rooms[id];
        ctx.fillStyle = roomColor(s.fire, s.smoke, s.heat);
        ctx.fillRect(x, y, cw, ch);

        ctx.strokeStyle = id === currentRoom ? '#e5b567' : '#2a323c';
        ctx.lineWidth = (id === currentRoom ? 3 : 1) * dpr;
        ctx.strokeRect(x, y, cw, ch);

        ctx.fillStyle = '#f2efe9';
        ctx.font = `${Math.max(10, Math.min(14, cw * 0.12))}px system-ui, sans-serif`;
        ctx.fillText(id, x + 8, y + 18);
        ctx.fillStyle = '#9aa3ad';
        ctx.font = `${Math.max(9, Math.min(12, cw * 0.1))}px ui-monospace, monospace`;
        ctx.fillText(`火 ${Math.round(s.fire * 100)}% · 烟 ${Math.round(s.smoke * 100)}%`, x + 8, y + 34);
      });
    });

    for (const link of graph.links) {
      const a = centers[link.a];
      const b = centers[link.b];
      if (!a || !b) continue;
      const active = routeSet.has(link.id);
      ctx.strokeStyle = link.blocked ? '#5a2a2a' : active ? '#e5b567' : '#2a323c';
      ctx.lineWidth = (active ? 3 : 1.5) * dpr;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }

    const player = centers[currentRoom];
    if (player) {
      // 目标房间里玩家按局部坐标映射到房间矩形内；否则仍画在房间中心。
      const playerRect = rects.find((item) => item.id === currentRoom);
      const px =
        playerLocal && playerRect
          ? playerRect.x + markerOffset(playerLocal.x) * playerRect.w
          : player.x;
      const py =
        playerLocal && playerRect
          ? playerRect.y + markerOffset(playerLocal.z) * playerRect.h
          : player.y;
      ctx.beginPath();
      ctx.fillStyle = '#3f6f5c';
      ctx.arc(px, py, 8 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e5b567';
      ctx.lineWidth = 2 * dpr;
      ctx.stroke();
      // 直接标出“你”，避免玩家在娃娃屋里找不到自己的角色。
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
