// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBuildingAudio, type BuildingAudio } from '../src/audio/buildingAudio';

class Param {
  value = 0;
  setValueAtTime(): this { return this; }
  exponentialRampToValueAtTime(): this { return this; }
  setTargetAtTime(): this { return this; }
}
class Node { connect<T>(target: T): T { return target; } }
class Gain extends Node { gain = new Param(); }
class Filter extends Node { frequency = new Param(); Q = new Param(); type = 'lowpass'; }
class Oscillator extends Node {
  frequency = new Param();
  type = 'sine';
  start(): void {}
  stop(): void {}
}
class Source extends Node {
  buffer = null;
  loop = false;
  start(): void {}
  stop(): void {}
}
class Context {
  static instances: Context[] = [];
  currentTime = 0;
  sampleRate = 8000;
  state = 'running';
  destination = new Node();
  oscillators = 0;
  sources = 0;
  constructor() { Context.instances.push(this); }
  createGain(): Gain { return new Gain(); }
  createBiquadFilter(): Filter { return new Filter(); }
  createOscillator(): Oscillator { this.oscillators += 1; return new Oscillator(); }
  createBufferSource(): Source { this.sources += 1; return new Source(); }
  createBuffer(_channels: number, length: number, _sampleRate: number) {
    return { getChannelData: () => new Float32Array(length) };
  }
  resume(): Promise<void> { return Promise.resolve(); }
  close(): Promise<void> { return Promise.resolve(); }
}

let audio: BuildingAudio | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  Context.instances = [];
  Object.defineProperty(window, 'AudioContext', { value: Context, configurable: true });
});

afterEach(() => {
  audio?.dispose();
  audio = null;
  vi.useRealTimers();
  Reflect.deleteProperty(window, 'AudioContext');
});

describe('202 实验提示音', () => {
  it('警报有两声，敲击有两段；静音后不创建新声音', () => {
    audio = createBuildingAudio();
    audio.unlock();
    const ctx = Context.instances[0];
    const sourcesAfterUnlock = ctx.sources;

    audio.cue('alarm');
    expect(ctx.oscillators).toBe(1);
    vi.advanceTimersByTime(180);
    expect(ctx.oscillators).toBe(2);

    audio.cue('knock');
    expect(ctx.sources).toBe(sourcesAfterUnlock + 1);
    vi.advanceTimersByTime(220);
    expect(ctx.sources).toBe(sourcesAfterUnlock + 2);

    audio.setMuted(true);
    audio.cue('alarm');
    audio.cue('knock');
    vi.advanceTimersByTime(500);
    expect(ctx.oscillators).toBe(2);
    expect(ctx.sources).toBe(sourcesAfterUnlock + 2);
  });

  it('销毁后延迟的第二段不会继续播放', () => {
    audio = createBuildingAudio();
    audio.unlock();
    const ctx = Context.instances[0];
    const sourcesAfterUnlock = ctx.sources;
    audio.cue('knock');
    expect(ctx.sources).toBe(sourcesAfterUnlock + 1);
    audio.dispose();
    audio = null;
    vi.advanceTimersByTime(300);
    expect(ctx.sources).toBe(sourcesAfterUnlock + 1);
  });
});
