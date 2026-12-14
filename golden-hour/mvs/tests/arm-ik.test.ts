import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { boneDirectionQuaternion, leadGripTarget, leadReachPoint, leadRopeSag, leadSideForLateral, ropeCurvePoints, solveTwoBoneIK } from '../src/render/armIK';

describe('two-bone arm IK', () => {
  it('肘部向极向 hints 弯曲，并保持上下臂长度', () => {
    const shoulder = new Vector3(0, 1.5, 0);
    const target = new Vector3(0, 1.45, 0.45);
    const result = solveTwoBoneIK(shoulder, target, new Vector3(1, 0, 0), 0.3, 0.3);

    expect(result.elbow.x).toBeGreaterThan(0.1);
    expect(result.elbow.distanceTo(shoulder)).toBeCloseTo(0.3, 5);
    expect(result.wrist.distanceTo(result.elbow)).toBeCloseTo(0.3, 5);
    expect(result.upperDirection.length()).toBeCloseTo(1, 5);
    expect(result.lowerDirection.length()).toBeCloseTo(1, 5);
  });

  it('目标超过可达距离时伸直手臂且不产生 NaN', () => {
    const shoulder = new Vector3(0, 1.5, 0);
    const target = new Vector3(0, 1.5, 10);
    const result = solveTwoBoneIK(shoulder, target, new Vector3(1, 0, 0), 0.3, 0.3);

    expect(Number.isFinite(result.elbow.x)).toBe(true);
    expect(result.wrist.distanceTo(shoulder)).toBeCloseTo(0.6, 4);
    expect(result.elbow.distanceTo(result.wrist)).toBeCloseTo(0.3, 4);
  });

  it('骨骼朝向四元数把局部 Y 轴转到目标方向', () => {
    const q = boneDirectionQuaternion(new Vector3(0, 0, 1));
    const y = new Vector3(0, 1, 0).applyQuaternion(q);
    expect(y.x).toBeCloseTo(0, 6);
    expect(y.y).toBeCloseTo(0, 6);
    expect(y.z).toBeCloseTo(1, 6);
  });

  it('可让局部 -Y 的简模手臂指向目标', () => {
    const q = boneDirectionQuaternion(new Vector3(1, 0, 0), -1);
    const minusY = new Vector3(0, -1, 0).applyQuaternion(q);
    expect(minusY.x).toBeCloseTo(1, 6);
    expect(minusY.y).toBeCloseTo(0, 6);
    expect(minusY.z).toBeCloseTo(0, 6);
  });
});

describe('lead grip target', () => {
  it('握持点留在居民手靠近肩膀一侧，且不修改肩膀入参', () => {
    const shoulder = new Vector3(0, 1.4, 0);
    const shoulderBefore = shoulder.clone();
    const residentHand = new Vector3(0.8, 1.1, -0.4);
    const grip = leadGripTarget(shoulder, residentHand, 0.22);
    expect(grip.distanceTo(residentHand)).toBeCloseTo(0.22, 6);
    expect(grip.distanceTo(shoulder)).toBeCloseTo(residentHand.distanceTo(shoulder) - 0.22, 6);
    expect(shoulder.distanceTo(shoulderBefore)).toBeLessThan(1e-8);
  });

  it('双方过近时夹在肩膀，不越过肩膀指向反方向', () => {
    const shoulder = new Vector3(0, 1.4, 0);
    const residentHand = new Vector3(0.1, 1.3, 0);
    const grip = leadGripTarget(shoulder, residentHand, 0.28);
    expect(Number.isFinite(grip.x + grip.y + grip.z)).toBe(true);
    expect(grip.distanceTo(shoulder)).toBeLessThanOrEqual(residentHand.distanceTo(shoulder));
  });
});

describe('resident reach point', () => {
  it('居民手停在自己肩与消防员之间，而不是穿到消防员肩膀', () => {
    const ownShoulder = new Vector3(-1.2, 1.06, 0);
    const firefighterShoulder = new Vector3(0, 1.35, 0);
    const handTarget = leadReachPoint(ownShoulder, firefighterShoulder, 0.5);
    expect(handTarget.distanceTo(ownShoulder)).toBeCloseTo(0.5, 6);
    expect(handTarget.distanceTo(firefighterShoulder)).toBeCloseTo(0.7347, 3);
  });
});

describe('lead hand assignment', () => {
  it('按居民相对消防员的横向位置选择同侧手', () => {
    expect(leadSideForLateral(-0.4)).toBe('left');
    expect(leadSideForLateral(0.4)).toBe('right');
    expect(leadSideForLateral(0)).toBe('left');
  });
});

describe('lead rope sag', () => {
  it('近距离保留松弛，远距离增加下垂但不超过上限', () => {
    const near = leadRopeSag(0.3);
    const far = leadRopeSag(1.8);
    expect(near).toBeGreaterThanOrEqual(0.1);
    expect(far).toBeGreaterThan(near);
    expect(leadRopeSag(100)).toBe(0.28);
  });
});

describe('lead rope curve', () => {
  it('端点落在双方手部，中点随 sag 下垂', () => {
    const start = new Vector3(0, 1, 0);
    const end = new Vector3(0.4, 0.9, -1.4);
    const points = ropeCurvePoints(start, end, 0.22, 8);
    expect(points).toHaveLength(9);
    expect(points[0].distanceTo(start)).toBeLessThan(1e-8);
    expect(points[8].distanceTo(end)).toBeLessThan(1e-8);
    const mid = points[4];
    expect(mid.y).toBeCloseTo(0.73, 6);
  });
});
