import { MaterialType, WeaponKind } from './types';

/**
 * 100% Procedural Web Audio API Sound Engine (zero external MP3/WAV dependencies).
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private volume = 0.7;
  private muted = false;
  private lastFootstepTime = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setVolume(vol: number, muted: boolean): void {
    this.volume = vol;
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : vol, this.ctx.currentTime, 0.02);
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 1.5;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private ready(): boolean {
    if (this.muted || !this.ctx || !this.masterGain) return false;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx.state === 'running';
  }

  private pitchJitter(base: number, pct = 0.07): number {
    return base * (1 + (Math.random() * 2 - 1) * pct);
  }

  /** Iconic Battle Bus horn blast */
  public playBusHorn(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = [174.61, 220.0, 261.63]; // F3-A3-C4 brassy chord
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.96, now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.14);
      osc.frequency.setValueAtTime(f, now + 0.72);
      osc.frequency.exponentialRampToValueAtTime(f * 0.92, now + 1.1);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(950, now);
      filter.Q.value = 2.4;

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.08);
      gain.gain.setValueAtTime(0.14, now + 0.75);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);

      osc.connect(filter).connect(gain).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 1.18);
    }
  }

  /** Glider canopy deploy whoosh */
  public playGliderDeploy(): void {
    if (!this.ready() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 0.18);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.55);
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.6);

    // Mechanical snap click
    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.11);
    og.gain.setValueAtTime(0.18, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(og).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /** Pickaxe swing swoosh */
  public playPickaxeSwing(): void {
    if (!this.ready() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(this.pitchJitter(520), now);
    filter.frequency.exponentialRampToValueAtTime(150, now + 0.14);
    filter.Q.value = 2.0;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.18);
  }

  /** Weak-point blue-ring crit chime with rising harmonic streak */
  public playWeakPointCrit(streak: number): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const semitones = Math.min(streak, 8) * 1.5;
    const baseFreq = 587.33 * Math.pow(2, semitones / 12);
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.06, now + 0.09);
    osc2.frequency.setValueAtTime(baseFreq * 1.5, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.25);
    osc2.stop(now + 0.25);
  }

  /** Distinct Wood / Brick / Metal build placement & harvest thuds */
  public playBuildPlace(mat: MaterialType, distanceAtten = 1.0): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.02, Math.min(1, distanceAtten));

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    if (mat === 'wood') {
      // Hollow resonant plank knock
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(this.pitchJitter(210), now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.11);
      gain.gain.setValueAtTime(0.28 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    } else if (mat === 'brick') {
      // Gritty masonry thud
      osc.type = 'sawtooth';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 440;
      osc.frequency.setValueAtTime(this.pitchJitter(145), now);
      osc.frequency.exponentialRampToValueAtTime(58, now + 0.14);
      gain.gain.setValueAtTime(0.25 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(filter).connect(gain).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.17);
      return;
    } else {
      // Metallic steel clang
      osc.type = 'square';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = this.pitchJitter(1150);
      filter.Q.value = 6.0;
      osc.frequency.setValueAtTime(this.pitchJitter(420), now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.2);
      gain.gain.setValueAtTime(0.18 * vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(filter).connect(gain).connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.23);
      return;
    }

    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /** Blueprint edit tile click & confirm */
  public playEditClick(confirm = false): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(confirm ? 720 : 520, now);
    osc.frequency.exponentialRampToValueAtTime(confirm ? 1120 : 660, now + 0.06);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /** Distinct weapon gunshot synthesis */
  public playGunshot(kind: WeaponKind, distanceAtten = 1.0): void {
    if (!this.ready() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.03, Math.min(1, distanceAtten));

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    const nGain = this.ctx.createGain();

    const bodyOsc = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();

    if (kind === 'shotgun') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1750, now);
      filter.frequency.exponentialRampToValueAtTime(190, now + 0.28);
      nGain.gain.setValueAtTime(0.45 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

      bodyOsc.type = 'triangle';
      bodyOsc.frequency.setValueAtTime(this.pitchJitter(145), now);
      bodyOsc.frequency.exponentialRampToValueAtTime(38, now + 0.22);
      bGain.gain.setValueAtTime(0.48 * vol, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    } else if (kind === 'sniper') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(260, now + 0.42);
      filter.Q.value = 0.9;
      nGain.gain.setValueAtTime(0.5 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

      bodyOsc.type = 'sawtooth';
      bodyOsc.frequency.setValueAtTime(this.pitchJitter(240), now);
      bodyOsc.frequency.exponentialRampToValueAtTime(42, now + 0.3);
      bGain.gain.setValueAtTime(0.42 * vol, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    } else if (kind === 'smg') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(this.pitchJitter(1800), now);
      filter.Q.value = 1.4;
      nGain.gain.setValueAtTime(0.2 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

      bodyOsc.type = 'square';
      bodyOsc.frequency.setValueAtTime(this.pitchJitter(280), now);
      bodyOsc.frequency.exponentialRampToValueAtTime(95, now + 0.06);
      bGain.gain.setValueAtTime(0.14 * vol, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    } else {
      // Assault Rifle crisp punch + tail
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2200, now);
      filter.frequency.exponentialRampToValueAtTime(320, now + 0.16);
      nGain.gain.setValueAtTime(0.3 * vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      bodyOsc.type = 'sawtooth';
      bodyOsc.frequency.setValueAtTime(this.pitchJitter(190), now);
      bodyOsc.frequency.exponentialRampToValueAtTime(62, now + 0.11);
      bGain.gain.setValueAtTime(0.24 * vol, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    }

    noise.connect(filter).connect(nGain).connect(this.masterGain);
    bodyOsc.connect(bGain).connect(this.masterGain);
    noise.start(now);
    bodyOsc.start(now);
    noise.stop(now + 0.48);
    bodyOsc.stop(now + 0.36);
  }

  /** Hitmarker tick or crisp Headshot ding */
  public playHitmarker(headshot: boolean): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = headshot ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(headshot ? 1480 : 940, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 2150 : 620, now + 0.07);
    gain.gain.setValueAtTime(headshot ? 0.28 : 0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (headshot ? 0.14 : 0.07));
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  /** Distinct crystalline Shield-Crack glass shatter burst */
  public playShieldCrack(): void {
    if (!this.ready() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Highpass noise burst + crystalline metallic shards
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2800;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.32, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(hp).connect(ng).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.3);

    const shardFreqs = [1860, 2480, 3120, 4180];
    shardFreqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      const t0 = now + idx * 0.018;
      o.frequency.setValueAtTime(this.pitchJitter(f, 0.05), t0);
      o.frequency.exponentialRampToValueAtTime(f * 0.62, t0 + 0.18);
      g.gain.setValueAtTime(0.14, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.2);
      o.connect(g).connect(this.masterGain);
      o.start(t0);
      o.stop(t0 + 0.22);
    });
  }

  /** Loot chest harmonic open shimmer */
  public playChestOpen(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      const t = now + i * 0.055;
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      o.connect(g).connect(this.masterGain);
      o.start(t);
      o.stop(t + 0.38);
    });
  }

  /** Healing / Shield gulp / Slurp splash */
  public playHealPop(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(340, now);
    o.frequency.exponentialRampToValueAtTime(980, now + 0.22);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    o.connect(g).connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.3);
  }

  /** Shockwave impulse detonation / Launch pad boing */
  public playImpulseLaunch(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, now);
    o.frequency.exponentialRampToValueAtTime(640, now + 0.18);
    o.frequency.exponentialRampToValueAtTime(180, now + 0.42);
    g.gain.setValueAtTime(0.38, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    o.connect(g).connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.48);
  }

  /** Subtle footstep thump */
  public playFootstep(sprinting: boolean): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastFootstepTime < (sprinting ? 0.24 : 0.36)) return;
    this.lastFootstepTime = now;

    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(this.pitchJitter(95), now);
    o.frequency.exponentialRampToValueAtTime(42, now + 0.05);
    g.gain.setValueAtTime(sprinting ? 0.09 : 0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    o.connect(g).connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.07);
  }

  /** Triumphant Victory Royale fanfare */
  public playVictoryFanfare(): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const chord = [
      { f: 261.63, t: 0.0, d: 0.35 },
      { f: 329.63, t: 0.12, d: 0.35 },
      { f: 392.0, t: 0.24, d: 0.35 },
      { f: 523.25, t: 0.38, d: 1.2 },
      { f: 659.25, t: 0.38, d: 1.2 },
      { f: 783.99, t: 0.38, d: 1.2 },
    ];
    for (const n of chord) {
      const o = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      filter.type = 'lowpass';
      filter.frequency.value = 1800;
      o.frequency.setValueAtTime(n.f, now + n.t);
      g.gain.setValueAtTime(0.001, now + n.t);
      g.gain.linearRampToValueAtTime(0.14, now + n.t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      o.connect(filter).connect(g).connect(this.masterGain);
      o.start(now + n.t);
      o.stop(now + n.t + n.d + 0.05);
    }
  }

  /** Explosive gas pump fireball detonation */
  public playGasExplosion(distanceAtten = 1.0): void {
    if (!this.ready() || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const vol = Math.max(0.08, Math.min(1, distanceAtten));

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1100, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.85);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.62 * vol, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    noise.connect(filter).connect(ng).connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.95);

    const boom = this.ctx.createOscillator();
    const bg = this.ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(98, now);
    boom.frequency.exponentialRampToValueAtTime(24, now + 0.55);
    bg.gain.setValueAtTime(0.68 * vol, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    boom.connect(bg).connect(this.masterGain);
    boom.start(now);
    boom.stop(now + 0.65);
  }

  /** Mechanical magazine detach / insert / bolt rack click */
  public playReloadClick(stage: 'mag_out' | 'mag_in' | 'bolt_rack'): void {
    if (!this.ready() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = stage === 'bolt_rack' ? 'sawtooth' : 'triangle';
    const startF = stage === 'mag_out' ? 420 : stage === 'mag_in' ? 680 : 960;
    const endF = stage === 'mag_out' ? 210 : stage === 'mag_in' ? 480 : 540;
    o.frequency.setValueAtTime(this.pitchJitter(startF, 0.04), now);
    o.frequency.exponentialRampToValueAtTime(endF, now + 0.065);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    o.connect(g).connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.09);
  }

  /** Weapon equip / pull-out rack */
  public playEquipRack(): void {
    this.playReloadClick('bolt_rack');
  }
}
