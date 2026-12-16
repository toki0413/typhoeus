import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LAYOUTS } from '../src/content/layouts';
import { accessAnchor } from '../src/sim/nav/accessPath';
import { buildFloorPlan, doorPort, entryPoint, toLocal } from '../src/sim/spatial/floorLayout';

describe('202 救援实验入口', () => {
  it('建筑开始/演练 HUD 保留明显入口并指向独立场景', () => {
    const html = readFileSync(
      fileURLToPath(new URL('../building.html', import.meta.url)),
      'utf8'
    );
    expect(html).toContain('id="rescue-lab-entry"');
    expect(html).toContain('href="./building.html?scenario=202-rescue"');
    expect(html).toContain('202 救援实验');
    // 旧课程与普通模式入口没有被替换。
    expect(html).toContain('id="mission-select"');
    expect(html).toContain('id="single-link"');
  });

  it('出生点来自 202 门走廊侧真实锚点，而非猜测的房间坐标', () => {
    const layout = LAYOUTS.find((item) => item.id === 'classic')!;
    const building = layout.build();
    const link = building.links.find((item) =>
      item.kind === 'door' &&
      ((item.a === 'corridor-F1' && item.b === 'room-202-F1') ||
        (item.b === 'corridor-F1' && item.a === 'room-202-F1'))
    )!;
    const anchor = accessAnchor(building, link, 'corridor-F1');
    const plan = buildFloorPlan(building, 1)!;
    const corridor = plan.byId['corridor-F1']!;
    expect(anchor).not.toBeNull();
    const spawn = toLocal(corridor, anchor!.approach);
    const ports = doorPort(building, link)!;
    const port = link.a === 'corridor-F1' ? ports.a : ports.b;
    const doorLocal = entryPoint(corridor, port, 0.7);
    expect(Math.hypot(spawn.x - doorLocal.x, spawn.z - doorLocal.z)).toBeLessThanOrEqual(0.5);
    expect(spawn.x).toBeGreaterThan(-3);
    expect(spawn.x).toBeLessThan(3);
  });
});
