export type ChessSoundType =
  | "move"
  | "capture"
  | "castle"
  | "check"
  | "promote"
  | "gameEnd"
  | "illegal";

class ChessSoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.75;

  public configure(enabled: boolean, volumePercent: number) {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volumePercent / 100));
  }

  private getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    gainPeak: number,
    delaySec = 0
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, freqEnd),
      now + durationSec
    );

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1600, now);

    const effectiveGain = Math.max(0.0001, gainPeak * this.volume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(effectiveGain, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  private playWoodTap(pitchHz: number, durationSec: number, delaySec = 0) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    // Short filtered noise transient + warm wooden body resonance
    const sampleCount = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      const env = Math.exp(-i / (ctx.sampleRate * 0.015));
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(pitchHz * 2.2, now);
    bp.Q.setValueAtTime(2.5, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.32 * this.volume, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);

    this.playTone(pitchHz, pitchHz * 0.55, durationSec, "triangle", 0.35, delaySec);
  }

  public play(sound: ChessSoundType) {
    if (!this.enabled || this.volume <= 0) return;

    switch (sound) {
      case "move":
        this.playWoodTap(260, 0.075);
        break;
      case "capture":
        this.playWoodTap(340, 0.095);
        this.playTone(170, 95, 0.09, "sine", 0.25);
        break;
      case "castle":
        this.playWoodTap(250, 0.065, 0);
        this.playWoodTap(290, 0.07, 0.09);
        break;
      case "promote":
        this.playTone(440, 660, 0.12, "triangle", 0.22, 0);
        this.playTone(660, 880, 0.16, "sine", 0.2, 0.08);
        break;
      case "check":
        this.playWoodTap(310, 0.075, 0);
        this.playTone(620, 480, 0.16, "triangle", 0.24, 0.02);
        break;
      case "gameEnd":
        this.playTone(392, 392, 0.18, "triangle", 0.22, 0);
        this.playTone(493.88, 493.88, 0.18, "triangle", 0.22, 0.11);
        this.playTone(587.33, 587.33, 0.28, "sine", 0.24, 0.22);
        break;
      case "illegal":
        this.playTone(150, 120, 0.1, "sawtooth", 0.12);
        break;
    }
  }
}

export const soundEngine = new ChessSoundEngine();
