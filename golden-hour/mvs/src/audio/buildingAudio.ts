import type { Stance } from '../sim/spatial/actor';

/**
 * 建筑页的程序化音效：没有音频素材，全部用 WebAudio 现场合成。
 * 只做氛围与反馈，不参与模拟；首次用户手势后才创建 AudioContext。
 */

export type BuildingCue = 'door' | 'stair' | 'lock' | 'use' | 'knock' | 'alarm';

export interface BuildingAudioInput {
  /** 答题、结算或黑场时静音，避免背景声继续。 */
  active: boolean;
  /** 当前房间燃烧强度 0..1。 */
  fire: number;
  /** 角色烟气暴露 0..1，越高呼吸与心跳越重。 */
  smoke: number;
  stance: Stance;
  moving: boolean;
}

export interface BuildingAudio {
  unlock(): void;
  setMuted(muted: boolean): void;
  setVolume(volume: number): void;
  update(input: BuildingAudioInput, dt: number): void;
  cue(kind: BuildingCue): void;
  dispose(): void;
}

type AudioContextCtor = new () => AudioContext;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const clamp01 = (value: number): number => clamp(value, 0, 1);

const rand = (min: number, max: number): number => min + Math.random() * (max - min);

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

/** 各姿态的脚步声间隔（秒）：越低越慢、越沉。 */
const STEP_INTERVAL: Record<Stance, number> = {
  upright: 0.52,
  low: 0.72,
  crawl: 0.95,
};

export function createBuildingAudio(
  initial: { muted?: boolean; volume?: number } = {}
): BuildingAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let fireGain: GainNode | null = null;
  let fireFilter: BiquadFilterNode | null = null;
  let muted = initial.muted ?? false;
  let volume = clamp01(initial.volume ?? 0.75);
  let ready = false;
  let disposed = false;

  let nextStep = 0;
  let nextBreath = 0;
  let nextBeat = 0;
  let nextCrackle = 0;

  function targetGain(): number {
    return muted ? 0 : volume * 0.6;
  }

  /** 生成一段带衰减包络的滤波噪声，用于脚步、呼吸、开裂与金属撞击。 */
  function burst(
    duration: number,
    gain: number,
    filter: BiquadFilterType,
    frequency: number,
    q = 1
  ): void {
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    const frames = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const node = ctx.createBiquadFilter();
    node.type = filter;
    node.frequency.value = frequency;
    node.Q.value = q;
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(gain, now);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(node).connect(envelope).connect(master);
    source.start(now);
    source.stop(now + duration + 0.02);
  }

  /** 短促音调，用于心跳、门轴与楼梯金属声。 */
  function tone(
    from: number,
    to: number,
    duration: number,
    gain: number,
    type: OscillatorType = 'sine'
  ): void {
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), now + duration);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(gain, now + 0.02);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(envelope).connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function ensure(): AudioContext | null {
    if (ready || disposed) return ctx;
    const Ctor = audioContextCtor();
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
    master = ctx.createGain();
    master.gain.value = targetGain();
    master.connect(ctx.destination);

    // 火场底噪：循环的棕噪声，经低通滤波后随燃烧强度起伏。
    const frames = Math.floor(ctx.sampleRate * 2.5);
    const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < frames; i++) {
      last = (last + Math.random() * 0.06 - 0.03) * 0.995;
      data[i] = last;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    fireFilter = ctx.createBiquadFilter();
    fireFilter.type = 'lowpass';
    fireFilter.frequency.value = 600;
    fireGain = ctx.createGain();
    fireGain.gain.value = 0;
    source.connect(fireFilter).connect(fireGain).connect(master);
    source.start();

    ready = true;
    return ctx;
  }

  return {
    unlock() {
      const context = ensure();
      if (!context) return;
      if (context.state === 'suspended') {
        void context.resume().catch(() => undefined);
      }
    },

    setMuted(next: boolean) {
      muted = next;
      if (master && ctx) master.gain.setTargetAtTime(targetGain(), ctx.currentTime, 0.05);
    },

    setVolume(next: number) {
      volume = clamp01(next);
      if (master && ctx) master.gain.setTargetAtTime(targetGain(), ctx.currentTime, 0.05);
    },

    update(input, dt) {
      const context = ctx;
      if (!ready || !context || !fireGain || !fireFilter) return;
      const seconds = clamp(dt, 0, 0.25);
      if (seconds <= 0) return;
      const now = context.currentTime;
      const fire = clamp01(input.fire);
      const smoke = clamp01(input.smoke);
      const active = input.active;
      const audible = !muted;

      // 底噪随燃烧增强；暂停时不骤停，留 0.3s 衰减。
      const bed = active && audible ? 0.04 + 0.2 * fire : 0;
      fireGain.gain.setTargetAtTime(bed, now, 0.3);
      fireFilter.frequency.setTargetAtTime(480 + 900 * fire, now, 0.4);

      if (active && audible && fire > 0.12 && now >= nextCrackle) {
        burst(rand(0.04, 0.09), 0.1 + 0.22 * fire, 'bandpass', rand(1100, 2600), 0.9);
        nextCrackle = now + rand(0.2, 1.5 - fire);
      }

      if (active && audible && input.moving && now >= nextStep) {
        burst(0.1, 0.15, 'lowpass', 320 + 140 * smoke, 0.7);
        nextStep = now + STEP_INTERVAL[input.stance] * rand(0.92, 1.08);
      }

      if (active && audible && smoke > 0.35 && now >= nextBreath) {
        burst(0.5, 0.03 + 0.1 * smoke, 'bandpass', 720, 0.6);
        nextBreath = now + 3.4 - 1.6 * smoke;
      }

      if (active && audible && smoke > 0.55 && now >= nextBeat) {
        tone(64, 42, 0.16, 0.1 + 0.16 * smoke, 'sine');
        nextBeat = now + 60 / (68 + 52 * smoke);
      }
    },

    cue(kind) {
      const context = ensure();
      if (!context || muted) return;
      if (context.state === 'suspended') void context.resume().catch(() => undefined);
      if (kind === 'door') {
        tone(170, 92, 0.5, 0.1, 'sawtooth');
        burst(0.14, 0.09, 'lowpass', 700);
      } else if (kind === 'stair') {
        tone(210, 120, 0.28, 0.16, 'triangle');
        burst(0.16, 0.12, 'bandpass', 900, 1.4);
      } else if (kind === 'use') {
        tone(420, 620, 0.16, 0.09, 'triangle');
        burst(0.1, 0.07, 'bandpass', 1400, 0.8);
      } else if (kind === 'knock') {
        burst(0.11, 0.16, 'lowpass', 420, 1.4);
        window.setTimeout(() => {
          if (!disposed && !muted) burst(0.09, 0.11, 'lowpass', 360, 1.2);
        }, 190);
      } else if (kind === 'alarm') {
        tone(880, 880, 0.11, 0.055, 'square');
        window.setTimeout(() => {
          if (!disposed && !muted) tone(660, 660, 0.16, 0.05, 'square');
        }, 150);
      } else {
        tone(96, 70, 0.14, 0.12, 'square');
      }
    },

    dispose() {
      disposed = true;
      ready = false;
      if (ctx) {
        void ctx.close().catch(() => undefined);
        ctx = null;
      }
      master = null;
      fireGain = null;
      fireFilter = null;
    },
  };
}
