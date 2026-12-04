/**
 * SoundEngine — every SFX is synthesised once at startup through
 * OfflineAudioContext and stored as AudioBuffer. Playback has a global
 * 60 ms per-type cooldown and an 8-voice polyphony limiter.
 */
export type SfxName =
  | 'shoot_ac'
  | 'shoot_rail'
  | 'shoot_mortar'
  | 'shoot_emp'
  | 'impact'
  | 'hit'
  | 'kill'
  | 'shield_break'
  | 'build'
  | 'upgrade'
  | 'sell'
  | 'ui'
  | 'wave'
  | 'base_hit'
  | 'card'
  | 'victory'
  | 'defeat';

const RATE = 44100;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private buffers = new Map<SfxName, AudioBuffer>();
  private lastPlayed = new Map<SfxName, number>();
  private voices = 0;
  private ready = false;
  private killStep = 0;
  private lastKillAt = 0;
  muted = false;

  /** Must be called from a user gesture (first click / key press). */
  async init(): Promise<void> {
    try {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') await this.ctx.resume();
        return;
      }
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      await this.bakeAll();
      this.ready = true;
    } catch {
      // Some TV browsers refuse AudioContext; the game must stay playable silent.
      this.ready = false;
      this.ctx = null;
    }
  }

  private async bakeAll(): Promise<void> {
    const jobs: Array<Promise<void>> = [];
    const bake = (name: SfxName, dur: number, build: (c: OfflineAudioContext) => void) => {
      jobs.push(
        (async () => {
          const c = new OfflineAudioContext(1, Math.ceil(dur * RATE), RATE);
          build(c);
          const buf = await c.startRendering();
          this.buffers.set(name, buf);
        })(),
      );
    };

    bake('shoot_ac', 0.12, (c) => {
      noise(c, 0.06, 0.5, 1600);
      tone(c, 'square', 220, 90, 0.09, 0.16);
    });
    bake('shoot_rail', 0.42, (c) => {
      tone(c, 'sawtooth', 1400, 90, 0.36, 0.22);
      tone(c, 'sine', 800, 60, 0.3, 0.18);
      noise(c, 0.25, 0.2, 3800);
    });
    bake('shoot_mortar', 0.24, (c) => {
      tone(c, 'sine', 150, 55, 0.22, 0.4);
      noise(c, 0.12, 0.25, 500);
    });
    bake('shoot_emp', 0.3, (c) => {
      tone(c, 'sine', 500, 1400, 0.26, 0.15);
      tone(c, 'triangle', 700, 1800, 0.2, 0.1);
    });
    bake('impact', 0.5, (c) => {
      noise(c, 0.45, 0.55, 900);
      tone(c, 'sine', 110, 32, 0.45, 0.5);
    });
    bake('hit', 0.06, (c) => {
      noise(c, 0.04, 0.18, 2600);
    });
    bake('kill', 0.2, (c) => {
      tone(c, 'sine', 720, 980, 0.16, 0.2);
      tone(c, 'triangle', 1080, 1320, 0.12, 0.09);
    });
    bake('shield_break', 0.35, (c) => {
      noise(c, 0.3, 0.16, 5200);
      tone(c, 'sine', 1900, 700, 0.25, 0.14);
    });
    bake('build', 0.16, (c) => {
      tone(c, 'square', 120, 80, 0.08, 0.18);
      noise(c, 0.1, 0.2, 700);
    });
    bake('upgrade', 0.35, (c) => {
      tone(c, 'triangle', 300, 900, 0.3, 0.16);
      tone(c, 'sine', 450, 1350, 0.28, 0.1);
    });
    bake('sell', 0.16, (c) => {
      tone(c, 'sine', 1400, 900, 0.12, 0.12);
      tone(c, 'sine', 1900, 1200, 0.1, 0.06);
    });
    bake('ui', 0.06, (c) => {
      tone(c, 'sine', 900, 900, 0.04, 0.1);
    });
    bake('wave', 0.5, (c) => {
      tone(c, 'sawtooth', 120, 170, 0.45, 0.14);
      tone(c, 'sine', 60, 90, 0.45, 0.3);
    });
    bake('base_hit', 0.5, (c) => {
      tone(c, 'sine', 90, 30, 0.45, 0.5);
      noise(c, 0.3, 0.3, 400);
    });
    bake('card', 0.5, (c) => {
      tone(c, 'sine', 523, 523, 0.4, 0.1);
      tone(c, 'sine', 659, 659, 0.4, 0.08);
      tone(c, 'sine', 784, 784, 0.45, 0.08);
    });
    bake('victory', 1.2, (c) => {
      [523, 659, 784, 1046].forEach((f, i) => tone(c, 'triangle', f, f, 0.35, 0.12, i * 0.16));
    });
    bake('defeat', 1.0, (c) => {
      [330, 262, 196, 147].forEach((f, i) => tone(c, 'sawtooth', f, f * 0.99, 0.3, 0.1, i * 0.18));
    });

    await Promise.all(jobs);
  }

  play(name: SfxName, pitch = 1, volume = 1): void {
    const ctx = this.ctx;
    if (!ctx || this.muted || !this.ready) return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const now = performance.now();
    if (now - (this.lastPlayed.get(name) ?? -1000) < 60) return;
    if (this.voices >= 8) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = Math.max(0.5, Math.min(2, pitch));
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, volume));
    src.connect(gain).connect(ctx.destination);
    src.onended = () => {
      this.voices = Math.max(0, this.voices - 1);
    };
    this.voices++;
    this.lastPlayed.set(name, now);
    src.start();
  }

  /** Kill confirmation with pitch escalation (+4% per quick kill, max 6 steps). */
  kill(volume = 1): void {
    const now = performance.now();
    if (now - this.lastKillAt < 400) this.killStep = Math.min(6, this.killStep + 1);
    else this.killStep = 0;
    this.lastKillAt = now;
    this.play('kill', 1 + this.killStep * 0.04, volume);
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }
}

function tone(
  c: OfflineAudioContext,
  type: OscillatorType,
  f0: number,
  f1: number,
  dur: number,
  volume: number,
  delay = 0,
): void {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, f0), c.currentTime + delay);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), c.currentTime + delay + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime + delay);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), c.currentTime + delay + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + delay + dur);
  osc.connect(g).connect(c.destination);
  osc.start(c.currentTime + delay);
  osc.stop(c.currentTime + delay + dur + 0.02);
}

function noise(c: OfflineAudioContext, dur: number, volume: number, cutoff: number): void {
  const len = Math.ceil(dur * c.sampleRate);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  const g = c.createGain();
  g.gain.value = volume;
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
  src.connect(filter).connect(g).connect(c.destination);
  src.start();
}
