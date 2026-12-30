/**
 * Zero-asset Procedural WebAudio Engine:
 * - MagLev dual-transient mechanical click
 * - 4-Beat ascending pentatonic trigger chord ("上·勾·下·回" -> C5, E5, G5, C6)
 * - Safe-Zone shield lock harmonic chime
 * - Bullet-time amber deviation gentle cue
 * - Stage victory synth fanfare
 */
export class SynthAudio {
  public enabled = true;
  private ctx: AudioContext | null = null;

  private readonly beatScale = [523.25, 659.25, 783.99, 1046.5]; // C5, E5, G5, C6

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public suspend(): void {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  public resume(): void {
    if (this.enabled && this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public playMoveSnap(beatIndex = -1): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Crisp MagLev mechanical snap transient
    const snapOsc = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snapOsc.type = 'triangle';
    const jitter = 0.96 + Math.random() * 0.08;
    snapOsc.frequency.setValueAtTime(215 * jitter, now);
    snapOsc.frequency.exponentialRampToValueAtTime(58, now + 0.042);
    snapGain.gain.setValueAtTime(0.18, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.046);
    snapOsc.connect(snapGain);
    snapGain.connect(ctx.destination);
    snapOsc.start(now);
    snapOsc.stop(now + 0.05);

    // 2. Musical harmonic note when part of a rhythm combo or guided beat
    const freq = beatIndex >= 0 ? this.beatScale[beatIndex % 4] : 587.33;
    const noteOsc = ctx.createOscillator();
    const noteGain = ctx.createGain();
    noteOsc.type = 'sine';
    noteOsc.frequency.setValueAtTime(freq, now);
    noteGain.gain.setValueAtTime(beatIndex >= 0 ? 0.13 : 0.055, now);
    noteGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.23);
    noteOsc.connect(noteGain);
    noteGain.connect(ctx.destination);
    noteOsc.start(now);
    noteOsc.stop(now + 0.24);
  }

  public playDeviationCue(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.linearRampToValueAtTime(165, now + 0.18);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playShieldLock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [783.99, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.05);
      gain.gain.setValueAtTime(0.09, now + idx * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.05 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.05);
      osc.stop(now + idx * 0.05 + 0.3);
    });
  }

  public playVictoryFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    chord.forEach((freq, idx) => {
      const t = now + idx * 0.07;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.13, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  }
}
