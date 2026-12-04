/**
 * HudController — throttled HTML/CSS HUD (max 4 Hz) + start/end/pause screens.
 * No backdrop-filter, no layout thrash in the battle loop.
 */
import type { GameState } from '../sim/GameState';
import type { EconomyMode, GameMode } from '../sim/types';
import { WAVES } from '../data/waves';
import { CARDS } from '../data/cards';

export interface HudCallbacks {
  onStart(mode: GameMode, economy: EconomyMode): void;
  onRestart(): void;
  onSpeed(): void;
  onPause(): void;
  onMute(): boolean;
  onEarlyCall(): void;
  onQuality(): boolean;
  onShake(): boolean;
}

interface BestRecord {
  waves: number;
  time: number;
  mode: GameMode;
}

const BEST_KEY = 'ttd.best.v1';

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing HUD element #${id}`);
  return node as T;
}

function fmtTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export class HudController {
  private readonly cb: HudCallbacks;
  private mode: GameMode = 'solo';
  private economy: EconomyMode = 'split';
  private acc = 1;
  private endShown = false;
  private lastContext = '';
  private muted = false;

  private readonly startScreen = el('start-screen');
  private readonly endScreen = el('end-screen');
  private readonly pauseScreen = el('pause-screen');
  private readonly cardBanner = el('card-banner');
  private readonly earlyCall = el('early-call');
  private readonly context = el('context');
  private readonly toasts = el('toasts');
  private readonly waveNum = el('wave-num');
  private readonly waveHint = el('wave-hint');
  private readonly coreHp = el('core-hp');
  private readonly coreFill = el('core-fill');
  private readonly p2Panel = el('p2-panel');
  private readonly p1Scrap = el('p1-scrap');
  private readonly p2Scrap = el('p2-scrap');
  private readonly p1Energy = el('p1-energy');
  private readonly p2Energy = el('p2-energy');
  private readonly p1Ability = el('p1-ability');
  private readonly p2Ability = el('p2-ability');
  private readonly earlyBonus = el('early-bonus');
  private readonly best = el('best');
  private readonly endTitle = el('end-title');
  private readonly endKicker = el('end-kicker');
  private readonly endSub = el('end-sub');
  private readonly endStats = el('end-stats');
  private readonly endBest = el('end-best');
  private readonly speedBtn = el('speed-btn');
  private readonly muteBtn = el('mute-btn');
  private readonly pauseBtn = el('pause-btn');
  private readonly perfBtn = el('perf-btn');
  private readonly shakeBtn = el('shake-btn');
  private readonly cardBannerMain = document.querySelector<HTMLElement>('.card-banner-main');

  private last = {
    wave: -1,
    hint: '',
    hp: -1,
    scrap1: -1,
    scrap2: -1,
    energy1: -1,
    energy2: -1,
    speed: 0,
    players: 0,
    ability1: '',
    ability2: '',
  };

  constructor(callbacks: HudCallbacks) {
    this.cb = callbacks;

    document.querySelectorAll<HTMLButtonElement>('.opt[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.mode = (btn.dataset.mode as GameMode) ?? 'solo';
        this.syncModeButtons();
      });
    });
    document.querySelectorAll<HTMLButtonElement>('.opt[data-econ]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.economy = (btn.dataset.econ as EconomyMode) ?? 'split';
        this.syncModeButtons();
      });
    });
    el('start-btn').addEventListener('click', () => this.startSelected());
    el('restart-btn').addEventListener('click', () => this.cb.onRestart());
    this.speedBtn.addEventListener('click', () => this.cb.onSpeed());
    this.pauseBtn.addEventListener('click', () => this.cb.onPause());
    this.muteBtn.addEventListener('click', () => this.toggleMute());
    this.perfBtn.addEventListener('click', () => {
      const on = this.cb.onQuality();
      this.perfBtn.textContent = on ? '720p' : 'HD';
      this.perfBtn.classList.toggle('selected', on);
    });
    this.shakeBtn.classList.add('selected');
    this.shakeBtn.addEventListener('click', () => {
      const on = this.cb.onShake();
      this.shakeBtn.classList.toggle('selected', on);
    });
    this.earlyCall.addEventListener('click', () => this.cb.onEarlyCall());
    this.renderBest();
  }

  private syncModeButtons(): void {
    document.querySelectorAll<HTMLButtonElement>('.opt[data-mode]').forEach((b) => {
      b.classList.toggle('selected', b.dataset.mode === this.mode);
    });
    document.querySelectorAll<HTMLButtonElement>('.opt[data-econ]').forEach((b) => {
      b.classList.toggle('selected', b.dataset.econ === this.economy);
    });
    document.getElementById('econ-row')?.classList.toggle('dim', this.mode === 'solo');
  }

  toggleMode(): void {
    this.mode = this.mode === 'solo' ? 'coop' : 'solo';
    this.syncModeButtons();
  }

  startSelected(): void {
    if (this.startScreen.classList.contains('hidden')) return;
    this.cb.onStart(this.mode, this.economy);
  }

  hideStart(): void {
    this.startScreen.classList.add('hidden');
  }

  toggleMute(): void {
    this.muted = this.cb.onMute();
    this.muteBtn.textContent = this.muted ? 'CISZA' : 'DŹWIĘK';
    this.muteBtn.classList.toggle('selected', this.muted);
  }

  setContext(html: string | null): void {
    if (!html) {
      if (this.lastContext !== '') {
        this.context.classList.add('hidden');
        this.lastContext = '';
      }
      return;
    }
    if (html === this.lastContext) return;
    this.lastContext = html;
    this.context.innerHTML = html;
    this.context.classList.remove('hidden');
  }

  toast(text: string, kind: 'info' | 'bad' | 'good' | 'warn' = 'info', ttl = 2600): void {
    const node = document.createElement('div');
    node.className = `toast ${kind === 'info' ? '' : kind}`;
    node.textContent = text;
    this.toasts.appendChild(node);
    while (this.toasts.children.length > 4) this.toasts.firstElementChild?.remove();
    window.setTimeout(() => {
      node.classList.add('fade');
      window.setTimeout(() => node.remove(), 320);
    }, ttl);
  }

  update(state: GameState, dt = 1 / 60): void {
    this.syncScreens(state);
    this.acc += dt;
    if (this.acc < 0.25) return;
    this.acc = 0;

    const coop = state.mode === 'coop';
    const playerCount = coop ? 2 : 1;
    if (this.last.players !== playerCount) {
      this.last.players = playerCount;
      this.p2Panel.classList.toggle('hidden', !coop);
    }

    if (this.last.wave !== state.wave) {
      this.last.wave = state.wave;
      this.waveNum.textContent = state.wave > 0 ? String(state.wave).padStart(2, '0') : '—';
    }
    const hint =
      state.phase === 'card'
        ? 'Draft kart — wybierz 1 z 3.'
        : state.phase === 'planning'
          ? state.wave === 0
            ? 'Rozstaw wieże, potem wzyj falę [Enter].'
            : 'Fala oczyszczona. Przebuduj build i wzyj kolejną.'
          : state.phase === 'combat'
            ? (WAVES[state.wave - 1]?.hint ?? '')
            : '—';
    if (hint !== this.last.hint) {
      this.last.hint = hint;
      this.waveHint.textContent = hint;
    }

    if (this.last.hp !== state.baseHp) {
      this.last.hp = state.baseHp;
      this.coreHp.textContent = `${state.baseHp} / ${state.maxBaseHp}`;
      const pct = (state.baseHp / state.maxBaseHp) * 100;
      this.coreFill.style.width = `${pct}%`;
      this.coreFill.classList.toggle('low', pct <= 35);
    }

    const s1 = state.scrapOf(1);
    const s2 = state.scrapOf(2);
    if (this.last.scrap1 !== s1) {
      this.last.scrap1 = s1;
      this.p1Scrap.textContent = String(s1);
    }
    if (this.last.scrap2 !== s2) {
      this.last.scrap2 = s2;
      this.p2Scrap.textContent = String(s2);
    }

    const e1 = Math.round(state.players[0].energy);
    const e2 = Math.round(state.players[1].energy);
    if (this.last.energy1 !== e1) {
      this.last.energy1 = e1;
      this.p1Energy.style.width = `${e1}%`;
      this.p1Energy.classList.toggle('full', e1 >= 100);
    }
    if (this.last.energy2 !== e2) {
      this.last.energy2 = e2;
      this.p2Energy.style.width = `${e2}%`;
      this.p2Energy.classList.toggle('full', e2 >= 100);
    }

    const ability1 =
      state.mode === 'solo'
        ? 'SPACE · ORBITAL<span>SHIFT · OVERCLOCK</span>'
        : 'RT · ORBITAL';
    if (ability1 !== this.last.ability1) {
      this.last.ability1 = ability1;
      this.p1Ability.innerHTML = ability1;
    }
    const ability2 = 'U · OVERCLOCK';
    if (ability2 !== this.last.ability2) {
      this.last.ability2 = ability2;
      this.p2Ability.textContent = ability2;
    }

    if (this.last.speed !== state.speed) {
      this.last.speed = state.speed;
      this.speedBtn.textContent = `${state.speed}×`;
    }

    const canCall = state.canEarlyCall();
    this.earlyCall.classList.toggle('hidden', !canCall);
    if (canCall) this.earlyBonus.textContent = `+${state.earlyCallBonus()}`;
  }

  private syncScreens(state: GameState): void {
    const menu = state.phase === 'menu';
    const hudRoot = document.getElementById('hud');
    hudRoot?.classList.toggle('in-menu', menu);
    hudRoot?.classList.toggle('drafting', state.phase === 'card');
    this.startScreen.classList.toggle('hidden', !menu);
    this.pauseScreen.classList.toggle('hidden', !state.paused);
    this.cardBanner.classList.toggle('hidden', state.phase !== 'card');
    if (this.cardBannerMain) {
      this.cardBannerMain.textContent =
        state.mode === 'coop'
          ? `Wybierz 1 z 3 — głos P1 i P2. Dowódca: P${state.commander}`
          : 'Wybierz 1 z 3 — kursorem lub klawiszem 1–3';
    }
    if (state.phase === 'victory' || state.phase === 'defeat') {
      this.showEnd(state);
    } else {
      this.endShown = false;
      this.endScreen.classList.add('hidden');
    }
    if (state.phase !== 'planning' && state.phase !== 'combat') {
      this.earlyCall.classList.add('hidden');
    }
  }

  private showEnd(state: GameState): void {
    if (this.endShown) return;
    this.endShown = true;
    const victory = state.phase === 'victory';
    this.endTitle.textContent = victory ? 'ZWYCIĘSTWO' : 'PORAŻKA';
    this.endTitle.classList.toggle('loss', !victory);
    this.endKicker.textContent = victory ? 'OPERACJA ZAKOŃCZONA' : 'RDZEŃ BAZY PRZECHWYCONY';
    this.endSub.textContent = `Fale ${state.stats.wavesCleared}/10 · Czas ${fmtTime(state.stats.duration)} · ${
      state.mode === 'coop' ? `Co-op (${state.economy === 'split' ? 'Split Budget' : 'Shared Pool'})` : 'Solo'
    }`;

    const d = state.stats.damageByTower;
    const total = d.autocannon + d.railgun + d.mortar + d.emp;
    const pct = (v: number) => (total > 0 ? `${Math.round((v / total) * 100)}%` : '0%');
    const rows: string[] = [];
    rows.push('<div class="h">Źródło</div><div class="h">Obrażenia</div><div class="h">Udział</div>');
    const names: Array<[string, number]> = [
      ['Autocannon', d.autocannon],
      ['Railgun', d.railgun],
      ['Mortar', d.mortar],
      ['EMP Pylon', d.emp],
    ];
    for (const [name, value] of names) {
      rows.push(`<div class="v">${name}</div><div class="v">${Math.round(value)}</div><div class="v">${pct(value)}</div>`);
    }
    rows.push(`<div class="v">SUMA</div><div class="v">${Math.round(total)}</div><div class="v">100%</div>`);
    rows.push(
      `<div class="v p1">P1</div><div class="v">${Math.round(state.stats.playerDamage[1])}</div><div class="v">${state.stats.playerKills[1]} kill</div>`,
    );
    if (state.mode === 'coop') {
      rows.push(
        `<div class="v p2">P2</div><div class="v">${Math.round(state.stats.playerDamage[2])}</div><div class="v">${state.stats.playerKills[2]} kill</div>`,
      );
    }
    this.endStats.innerHTML = rows.join('');

    const waves = state.stats.wavesCleared;
    const time = state.stats.duration;
    const best = this.loadBest();
    let newRecord = false;
    if (!best || waves > best.waves || (waves === best.waves && time < best.time)) {
      this.saveBest({ waves, time, mode: state.mode });
      newRecord = true;
    }
    this.endBest.textContent = newRecord
      ? 'NOWY REKORD OPERACYJNY'
      : best
        ? `REKORD: ${best.waves}/10 fal · ${fmtTime(best.time)}`
        : '';
    this.renderBest();
    this.endScreen.classList.remove('hidden');
  }

  private loadBest(): BestRecord | null {
    try {
      const raw = localStorage.getItem(BEST_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as BestRecord;
      if (typeof parsed.waves !== 'number' || typeof parsed.time !== 'number') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  private saveBest(record: BestRecord): void {
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify(record));
    } catch {
      // Storage can be disabled on TV browsers — the run still works.
    }
  }

  private renderBest(): void {
    const best = this.loadBest();
    this.best.textContent = best
      ? `REKORD: ${best.waves}/10 fal · ${fmtTime(best.time)} · ${best.mode === 'coop' ? 'CO-OP' : 'SOLO'}`
      : 'REKORD: brak';
  }

  /** Force a HUD refresh on the next update (e.g. after restart). */
  refresh(): void {
    this.acc = 1;
    this.last.wave = -1;
    this.last.hp = -1;
    this.last.scrap1 = -1;
    this.last.scrap2 = -1;
    this.last.energy1 = -1;
    this.last.energy2 = -1;
    this.last.players = 0;
    this.endShown = false;
    this.setContext(null);
  }

  cardName(index: number, state: GameState): string {
    const id = state.cardOffer[index];
    return id ? CARDS[id].name : '';
  }
}
