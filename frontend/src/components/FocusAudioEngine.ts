"use client";

export type SoundscapeMode = "silent" | "brown" | "rain" | "gamma40";

/**
 * 100% offline Web Audio API engine for:
 * - Multi-track focus soundscapes (Warm Brown Noise, Soft Rain, 40 Hz Gamma Binaural Beat)
 * - Gentle harmonic singing-bowl chime at focus sprint completion
 */
export class FocusAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private mode: SoundscapeMode = "silent";
  private volume = 0.14;

  private getAudioContext(): AudioContext {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    return new AudioCtx();
  }

  public start(mode: SoundscapeMode, volume = this.volume): void {
    this.stop();
    this.mode = mode;
    this.volume = volume;
    if (mode === "silent" || typeof window === "undefined") return;

    try {
      const ctx = this.getAudioContext();
      const master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);

      if (mode === "brown") {
        const bufferSize = ctx.sampleRate * 4;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let lastOut = 0.0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          data[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = data[i];
          data[i] *= 2.8;
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buffer;
        noise.loop = true;

        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = 340;

        noise.connect(filter);
        filter.connect(master);
        noise.start(0);
      } else if (mode === "rain") {
        // Soft rain = pink-filtered steady patter + gentle airy high-shelf
        const bufferSize = ctx.sampleRate * 5;
        const buffer = ctx.createBuffer(2, bufferSize, ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const out = buffer.getChannelData(ch);
          let b0 = 0,
            b1 = 0,
            b2 = 0,
            b3 = 0,
            b4 = 0,
            b5 = 0,
            b6 = 0;
          for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.969 * b2 + white * 0.153852;
            b3 = 0.8665 * b3 + white * 0.3104856;
            b4 = 0.55 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.016898;
            const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
            b6 = white * 0.115926;
            // Subtle stochastic raindrop modulation
            const drop = Math.random() > 0.9992 ? (Math.random() - 0.5) * 0.35 : 0;
            out[i] = pink + drop;
          }
        }
        const rainSrc = ctx.createBufferSource();
        rainSrc.buffer = buffer;
        rainSrc.loop = true;

        const bandpass = ctx.createBiquadFilter();
        bandpass.type = "bandpass";
        bandpass.frequency.value = 1100;
        bandpass.Q.value = 0.55;

        rainSrc.connect(bandpass);
        bandpass.connect(master);
        rainSrc.start(0);
      } else if (mode === "gamma40") {
        // 40 Hz Gamma Binaural Beat: 200 Hz Left ear + 240 Hz Right ear + warm subtle drone
        const merger = ctx.createChannelMerger(2);

        const oscL = ctx.createOscillator();
        oscL.type = "sine";
        oscL.frequency.value = 200;

        const oscR = ctx.createOscillator();
        oscR.type = "sine";
        oscR.frequency.value = 240;

        const subGain = ctx.createGain();
        subGain.gain.value = 0.35;

        oscL.connect(merger, 0, 0);
        oscR.connect(merger, 0, 1);
        merger.connect(subGain);
        subGain.connect(master);

        oscL.start(0);
        oscR.start(0);
      }

      this.ctx = ctx;
      this.masterGain = master;
    } catch {
      this.mode = "silent";
    }
  }

  public setVolume(vol: number): void {
    this.volume = vol;
    if (this.masterGain) {
      this.masterGain.gain.value = vol;
    }
  }

  public stop(): void {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
    this.mode = "silent";
  }

  public getMode(): SoundscapeMode {
    return this.mode;
  }
}

/** Plays a warm harmonic singing-bowl chime when a focus sprint completes */
export function playFocusChime(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const partials = [
      { freq: 432, amp: 0.22, dur: 3.0 },
      { freq: 864, amp: 0.08, dur: 2.2 },
      { freq: 1298, amp: 0.04, dur: 1.6 },
    ];

    partials.forEach(({ freq, amp, dur }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(amp, now + 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.1);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 3400);
  } catch {
    // AudioContext blocked or unavailable
  }
}
