import { describe, it, expect } from 'vitest';
import { nearestProp, roomProps } from '../src/app/roomProps';

describe('房间补给点', () => {
  it('入口房间至少有一个灭火器', () => {
    const props = roomProps('entrance');
    expect(props.map((prop) => prop.kind)).toContain('extinguisher');
    expect(props.every((prop) => prop.id.startsWith('entrance:'))).toBe(true);
  });

  it('目标住宅房间同时有毛巾与消火栓', () => {
    const kinds = roomProps('room-202-F1').map((prop) => prop.kind);
    expect(kinds).toContain('extinguisher');
    expect(kinds).toContain('towel');
    expect(kinds).toContain('hydrant');
  });

  it('楼梯间提供消火栓', () => {
    expect(roomProps('stair-F1').map((prop) => prop.kind)).toContain('hydrant');
  });

  it('同一房间的补给点 id 稳定且唯一', () => {
    const first = roomProps('lobby-F0');
    const second = roomProps('lobby-F0');
    expect(first.map((prop) => prop.id)).toEqual(second.map((prop) => prop.id));
    expect(new Set(first.map((prop) => prop.id)).size).toBe(first.length);
  });

  it('只返回半径内最近的补给点', () => {
    const props = roomProps('room-202-F1');
    const extinguisher = props.find((prop) => prop.kind === 'extinguisher')!;
    expect(nearestProp(props, extinguisher.x + 0.2, extinguisher.z, 0.8)?.kind).toBe(
      'extinguisher'
    );
    expect(nearestProp(props, 0, 0, 0.8)).toBeNull();
  });
});
