/**
 * main.ts — bootstrap, resolution scaling, fixed-timestep loop and input routing.
 */
import './ui/overlays.css';
import { AtlasBuilder } from './render/AtlasBuilder';
import { SceneRenderer } from './render/SceneRenderer';
import type { RadialOption, RadialState } from './render/RadialMenuView';
import { InputManager, type FrameInput } from './input/InputManager';
import { SoundEngine } from './audio/SoundEngine';
import { HudController } from './ui/HudController';
import { GameState } from './sim/GameState';
import { SimulationEngine, FIXED_DT } from './sim/SimulationEngine';
import { TOWERS, TOWER_ORDER, upgradeCost } from './data/towers';
import { CARDS } from './data/cards';
import { isBaseTile, isBuildable, isHighGround, isPath } from './data/map_sector01';
import type { AbilityId, EconomyMode, GameMode, Priority, Tower, TowerType } from './sim/types';

const STAGE_W = 1920;
const STAGE_H = 1080;

interface RadialRuntime {
  player: 1 | 2;
  tx: number;
  ty: number;
  options: RadialOption[];
  selected: number;
  openedAt: number;
  tower: Tower | null;
}

const PRIORITY_LABEL: Record<Priority, string> = {
  first: 'Pierwszy',
  strongest: 'Najsilniejszy',
  closest: 'Najbliższy',
  last: 'Ostatni',
};

async function boot(): Promise<void> {
  const stage = document.getElementById('stage');
  if (!stage) throw new Error('Missing #stage');

  const frames = new AtlasBuilder().build();
  const renderer = new SceneRenderer(frames);
  const canvas = await renderer.init();
  canvas.id = 'game';
  stage.insertBefore(canvas, stage.firstChild);

  const fit = () => {
    const scale = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
    stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
  };
  fit();
  window.addEventListener('resize', fit);

  const state = new GameState();
  const engine = new SimulationEngine(state);
  const input = new InputManager();
  input.attach(canvas);
  const audio = new SoundEngine();

  const unlockAudio = () => {
    void audio.init();
  };
  window.addEventListener('pointerdown', unlockAudio, { once: true });
  window.addEventListener('keydown', unlockAudio, { once: true });

  let radials: [RadialRuntime | null, RadialRuntime | null] = [null, null];

  const hud = new HudController({
    onStart: (mode, economy) => startGame(mode, economy),
    onRestart: () => startGame(state.mode, state.economy),
    onSpeed: () => cycleSpeed(),
    onPause: () => togglePause(),
    onMute: () => audio.toggleMute(),
    onEarlyCall: () => earlyCall(),
    onQuality: () => renderer.setPerformanceMode(!renderer.performanceMode),
    onShake: () => {
      renderer.shakeEnabled = !renderer.shakeEnabled;
      return renderer.shakeEnabled;
    },
  });

  function startGame(mode: GameMode, economy: EconomyMode): void {
    state.startRun(mode, economy);
    engine.reset();
    radials = [null, null];
    hud.hideStart();
    hud.refresh();
    void audio.init().then(() => audio.play('wave'));
  }

  function cycleSpeed(): void {
    state.speed = state.speed === 1 ? 2 : state.speed === 2 ? 3 : 1;
    audio.play('ui');
  }

  function togglePause(): void {
    if (state.phase === 'menu' || state.phase === 'victory' || state.phase === 'defeat') return;
    state.paused = !state.paused;
    if (state.paused) {
      radials = [null, null];
      hud.setContext(null);
    }
    audio.play('ui');
  }

  function earlyCall(): void {
    if (state.canEarlyCall()) {
      state.startWave(true);
      audio.play('upgrade');
    }
  }

  document.getElementById('pause-screen')?.addEventListener('click', () => togglePause());

  // ------------------------------------------------------------------ gameplay

  function openRadial(player: 1 | 2): void {
    const { tx, ty } = state.cursorTile(player);
    const other = radials[player === 1 ? 1 : 0];
    if (other && other.tx === tx && other.ty === ty) {
      hud.toast(`Kafelek zablokowany przez P${other.player}`, 'warn');
      return;
    }
    const tower = state.towerAt(tx, ty) ?? null;
    if (tower) {
      if (state.mode === 'coop' && tower.owner !== player) {
        hud.toast(`To wieża gracza P${tower.owner}`, 'bad');
        return;
      }
      radials[player - 1] = {
        player,
        tx,
        ty,
        options: towerOptions(player, tower),
        selected: 0,
        openedAt: performance.now(),
        tower,
      };
      audio.play('ui');
      return;
    }
    if (isPath(tx, ty) || isBaseTile(tx, ty) || !isBuildable(tx, ty)) {
      hud.toast(isPath(tx, ty) ? 'Ścieżka wroga — nie można budować' : 'Ten kafelek jest zablokowany', 'bad');
      return;
    }
    radials[player - 1] = {
      player,
      tx,
      ty,
      options: buildOptions(player, tx, ty),
      selected: 0,
      openedAt: performance.now(),
      tower: null,
    };
    audio.play('ui');
  }

  function buildOptions(player: 1 | 2, tx: number, ty: number): RadialOption[] {
    const scrap = state.scrapOf(player);
    return TOWER_ORDER.map((type) => {
      const def = TOWERS[type];
      const cost = def.tiers[0].cost;
      return {
        icon: `icon_${type}`,
        label: def.name,
        detail: def.role,
        cost,
        accent: def.color,
        enabled: scrap >= cost,
        action: 'build',
        tower: type,
        highGround: isHighGround(tx, ty),
      };
    });
  }

  function towerOptions(player: 1 | 2, tower: Tower): RadialOption[] {
    const scrap = state.scrapOf(player);
    const nextCost = upgradeCost(tower.type, tower.tier);
    const canUpgrade = tower.tier < 3 && scrap >= nextCost;
    const refund = Math.round(tower.invested * (state.phase === 'planning' ? 1 : 0.75));
    const def = TOWERS[tower.type];
    return [
      {
        icon: 'icon_upgrade',
        label: tower.tier >= 3 ? 'Maksymalny tier' : `Ulepsz do T${tower.tier + 1}`,
        detail:
          tower.tier >= 3
            ? 'Ta wieża osiągnęła T3.'
            : `Koszt ${nextCost} złomu. Więcej obrażeń i szybkostrzelności.`,
        cost: tower.tier >= 3 ? -1 : nextCost,
        accent: 0x34d399,
        enabled: canUpgrade,
        action: 'upgrade',
      },
      {
        icon: 'icon_sell',
        label: 'Sprzedaj',
        detail: `Zwrot ${refund} złomu (${state.phase === 'planning' ? '100% w planowaniu' : '75% w walce'}).`,
        cost: refund,
        accent: 0xfbbf24,
        enabled: true,
        action: 'sell',
      },
      {
        icon: 'icon_target',
        label: `Cel: ${PRIORITY_LABEL[tower.priority]}`,
        detail: 'Przełącz priorytet: Pierwszy → Najsilniejszy → Najbliższy → Ostatni.',
        cost: -1,
        accent: def.color,
        enabled: true,
        action: 'priority',
      },
      {
        icon: 'icon_close',
        label: 'Zamknij',
        detail: 'Wróć do widoku taktycznego.',
        cost: -1,
        accent: 0x94a3b8,
        enabled: true,
        action: 'close',
      },
    ];
  }

  function refreshRadial(player: 1 | 2): void {
    const r = radials[player - 1];
    if (!r) return;
    if (r.tower && state.towerById(r.tower.id)) {
      const tower = state.towerById(r.tower.id)!;
      r.tower = tower;
      r.options = towerOptions(player, tower);
    } else {
      r.tower = null;
      r.options = buildOptions(player, r.tx, r.ty);
    }
  }

  function selectRadial(player: 1 | 2): void {
    const r = radials[player - 1];
    if (!r) return;
    const opt = r.options[r.selected];
    if (!opt) return;
    if (!opt.enabled) {
      hud.toast(opt.action === 'upgrade' ? 'Maksymalny tier lub za mało złomu' : 'Za mało złomu', 'bad');
      audio.play('ui');
      return;
    }
    if (opt.action === 'build' && opt.tower) {
      const tower = state.buildTower(player, r.tx, r.ty, opt.tower as TowerType);
      if (tower) {
        radials[player - 1] = null;
        audio.play('build');
      } else {
        refreshRadial(player);
      }
      return;
    }
    if (!r.tower) return;
    if (opt.action === 'upgrade') {
      if (state.upgradeTower(player, r.tower)) {
        audio.play('upgrade');
        refreshRadial(player);
      }
      return;
    }
    if (opt.action === 'sell') {
      state.sellTower(player, r.tower);
      radials[player - 1] = null;
      audio.play('sell');
      return;
    }
    if (opt.action === 'priority') {
      state.cyclePriority(r.tower);
      audio.play('ui');
      refreshRadial(player);
      return;
    }
    radials[player - 1] = null;
    audio.play('ui');
  }

  function quickUpgrade(player: 1 | 2): void {
    const { tx, ty } = state.cursorTile(player);
    const tower = state.towerAt(tx, ty);
    if (!tower) {
      hud.toast('Najedź kursorem na wieżę', 'warn');
      return;
    }
    if (state.mode === 'coop' && tower.owner !== player) {
      hud.toast(`To wieża gracza P${tower.owner}`, 'bad');
      return;
    }
    if (tower.tier >= 3) {
      hud.toast('Maksymalny tier', 'warn');
      return;
    }
    if (state.upgradeTower(player, tower)) audio.play('upgrade');
    if (radials[player - 1]) refreshRadial(player);
  }

  function quickPriority(player: 1 | 2): void {
    const { tx, ty } = state.cursorTile(player);
    const tower = state.towerAt(tx, ty);
    if (!tower) return;
    state.cyclePriority(tower);
    hud.toast(`Priorytet: ${PRIORITY_LABEL[tower.priority]}`, 'info', 1200);
    audio.play('ui');
    if (radials[player - 1]) refreshRadial(player);
  }

  function transferScrap(player: 1 | 2): void {
    if (state.mode !== 'coop') return;
    if (state.economy === 'shared') {
      hud.toast('Shared Pool — wspólna kasa', 'warn');
      return;
    }
    if (state.transferScrap(player, 50)) {
      hud.toast(`P${player} → P${player === 1 ? 2 : 1}: 50 złomu`, 'good', 1400);
      audio.play('sell');
    } else {
      hud.toast('Za mało złomu na transfer', 'bad');
    }
  }

  function useAbility(player: 1 | 2, wanted: AbilityId): void {
    const ability: AbilityId = state.mode === 'solo' ? wanted : player === 1 ? 'orbital' : 'overclock';
    if (state.phase !== 'combat') {
      hud.toast('Zdolności dostępne w fazie walki', 'warn');
      return;
    }
    if (!state.canUseAbility(player, ability)) {
      hud.toast('Brak energii — ładuj zabójstwami', 'warn');
      return;
    }
    if (state.useAbility(player, ability)) audio.play('ui');
  }

  function quickBuild(index: number): void {
    const type = TOWER_ORDER[index];
    if (!type) return;
    const { tx, ty } = state.cursorTile(1);
    if (state.buildTower(1, tx, ty, type)) audio.play('build');
  }

  // -------------------------------------------------------------------- input

  function handlePlayer(index: 0 | 1, frame: FrameInput): void {
    const player = (index + 1) as 1 | 2;
    const pin = frame.players[index];
    const r = radials[index];

    if (r) {
      if (pin.navigate) {
        const map: Record<string, number> = { up: 0, right: 1, down: 2, left: 3 };
        r.selected = map[pin.navigate];
        audio.play('ui');
      }
      if (index === 0 && frame.mouse.moved) {
        const dx = frame.mouse.x - (r.tx + 0.5);
        const dy = frame.mouse.y - (r.ty + 0.5);
        if (Math.hypot(dx, dy) > 0.18) {
          if (Math.abs(dx) > Math.abs(dy)) r.selected = dx > 0 ? 1 : 3;
          else r.selected = dy > 0 ? 2 : 0;
        }
      }
      if (pin.cancel) {
        radials[index] = null;
        audio.play('ui');
        return;
      }
      if (pin.confirm && performance.now() - r.openedAt > 150) {
        selectRadial(player);
        return;
      }
      const digit = index === 0 ? input.digitPressed() : 0;
      if (digit > 0 && r.options[digit - 1]) {
        r.selected = digit - 1;
        selectRadial(player);
      }
      return;
    }

    if (pin.cancel) {
      if (index === 0) togglePause();
      return;
    }
    if (pin.confirm) {
      openRadial(player);
      return;
    }
    if (pin.upgrade) quickUpgrade(player);
    if (pin.priority) quickPriority(player);
    if (pin.transfer) transferScrap(player);
    if (pin.ability) useAbility(player, player === 1 ? 'orbital' : 'overclock');
    if (index === 0 && pin.ability2) useAbility(1, 'overclock');
    if (index === 0) {
      const digit = input.digitPressed();
      if (digit > 0) quickBuild(digit - 1);
    }
  }

  function handleCardPhase(frame: FrameInput): void {
    const count = state.mode === 'coop' ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const px = state.players[i].cursorX * 120;
      const idx = renderer.cardIndexAtX(px);
      if (idx >= 0) state.cardHighlight[i] = idx;
      const pin = frame.players[i];
      if (pin.confirm) {
        const target = state.cardHighlight[i];
        if (target >= 0) {
          state.voteCard((i + 1) as 1 | 2, target);
          audio.play('card');
        }
      }
    }
    if (frame.startWave) {
      if (state.cardConflict) state.resolveCardConflict();
      else {
        const target = state.cardHighlight[0];
        if (target >= 0) state.voteCard(1, target);
      }
    }
    if (input.digitPressed() > 0) {
      const d = input.digitPressed() - 1;
      if (state.cardOffer[d]) {
        state.voteCard(1, d);
        audio.play('card');
      }
    }
  }

  function handleFrame(frame: FrameInput): void {
    if (state.phase === 'menu') {
      if (frame.players[0].navigate === 'left' || frame.players[0].navigate === 'right') hud.toggleMode();
      if (frame.players[0].confirm || frame.startWave) hud.startSelected();
      return;
    }
    if (state.phase === 'victory' || state.phase === 'defeat') {
      if (frame.restart || frame.startWave || frame.players[0].confirm) {
        startGame(state.mode, state.economy);
      }
      return;
    }
    if (frame.pause) {
      togglePause();
      return;
    }
    if (frame.speed && !state.paused) cycleSpeed();
    if (state.paused) {
      if (frame.players[0].cancel) togglePause();
      return;
    }
    if (state.phase === 'card') {
      handleCardPhase(frame);
      return;
    }
    if (frame.startWave) {
      if (state.phase === 'planning') {
        state.startWave(false);
        audio.play('wave');
      } else if (state.canEarlyCall()) {
        earlyCall();
      }
    }
    const count = state.mode === 'coop' ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const r = radials[i];
      if (r) {
        state.players[i].cursorX = r.tx + 0.5;
        state.players[i].cursorY = r.ty + 0.5;
      }
    }
    for (let i = 0; i < count; i++) handlePlayer(i as 0 | 1, frame);
  }

  // -------------------------------------------------------------------- context

  function updateContext(): void {
    if (state.paused || (state.phase !== 'planning' && state.phase !== 'combat')) {
      hud.setContext(null);
      return;
    }
    const r = radials[0] ?? radials[1];
    if (r) {
      const opt = r.options[r.selected];
      if (!opt) return hud.setContext(null);
      const cost = opt.cost >= 0 ? ` · <span class="cost">${opt.cost} złomu</span>` : '';
      const hg = (opt as RadialOption & { highGround?: boolean }).highGround
        ? ' · <span class="good">▲ High Ground +20% zasięgu</span>'
        : '';
      const afford = opt.enabled ? '' : ' · <span class="bad">niewystarczające zasoby</span>';
      hud.setContext(`<b>${opt.label}</b>${cost}${hg}${afford}<br>${opt.detail}`);
      return;
    }

    const { tx, ty } = state.cursorTile(1);
    const tower = state.towerAt(tx, ty);
    if (tower) {
      const def = TOWERS[tower.type];
      hud.setContext(
        `<b>${def.name} · T${tower.tier}</b> · P${tower.owner}<br>` +
          `Zasięg ${state.towerRange(tower).toFixed(1)} kafla · priorytet <b>${PRIORITY_LABEL[tower.priority]}</b>` +
          (state.isOnHighGround(tower) ? ' · <span class="good">▲ +20% RNG</span>' : '') +
          `<br>E / X ulepsz · Q / RB priorytet · LPM menu`,
      );
      return;
    }
    if (isPath(tx, ty) || isBaseTile(tx, ty)) {
      hud.setContext('<span class="bad">Ścieżka wroga / rdzeń bazy — budowa niemożliwa</span>');
      return;
    }
    if (isHighGround(tx, ty)) {
      hud.setContext('<b>High Ground</b> · <span class="good">▲ +20% zasięgu</span> · LPM buduje menu wieży');
    } else {
      hud.setContext('LPM: menu budowy · 1–4: szybka budowa · Enter: fala · Tab: tempo');
    }
  }

  // -------------------------------------------------------------------- events

  function drainEvents(): void {
    const events = state.clearEvents();
    for (const ev of events) {
      renderer.handleEvent(ev);
      switch (ev.t) {
        case 'shot':
          audio.play(
            ev.tower === 'autocannon'
              ? 'shoot_ac'
              : ev.tower === 'railgun'
                ? 'shoot_rail'
                : ev.tower === 'mortar'
                  ? 'shoot_mortar'
                  : 'shoot_emp',
            1,
            0.8,
          );
          break;
        case 'impact':
          audio.play('impact', ev.kind === 'orbital' ? 0.8 : 1, ev.kind === 'orbital' ? 1 : 0.7);
          break;
        case 'kill':
          audio.kill(ev.enemy === 'dreadnought' ? 1 : 0.75);
          if (ev.enemy === 'dreadnought') hud.toast('DREADNOUGHT ZNISZCZONY', 'good', 3200);
          break;
        case 'shieldBreak':
          audio.play('shield_break', 1, 0.6);
          break;
        case 'build':
          audio.play('build');
          break;
        case 'upgrade':
          audio.play('upgrade');
          break;
        case 'sell':
          audio.play('sell');
          break;
        case 'waveStart':
          hud.toast(`FALA ${String(ev.wave).padStart(2, '0')}`, 'info', 1800);
          break;
        case 'waveClear':
          hud.toast(`Fala ${ev.wave} oczyszczona`, 'good', 1800);
          break;
        case 'earlyCall':
          hud.toast(`Wczesne wezwanie! +${20 + 5 * ev.wave} złomu`, 'good', 2400);
          break;
        case 'cardPick': {
          const def = CARDS[ev.card];
          hud.toast(`Karta: ${def?.name ?? ev.card}`, 'good', 2800);
          break;
        }
        case 'baseHit':
          if (ev.damage >= 3) hud.toast(`Rdzeń trafiony −${ev.damage} HP`, 'warn', 1500);
          break;
        case 'gameOver':
          audio.play(ev.victory ? 'victory' : 'defeat', 1, 1);
          break;
        case 'denied':
          hud.toast(ev.reason, 'bad', 1600);
          break;
        default:
          break;
      }
    }
  }

  // ---------------------------------------------------------------------- loop

  let accumulator = 0;
  let last = performance.now();

  function simulate(dt: number): void {
    if (state.paused) return;
    const speed = state.speed;
    accumulator += dt * speed;
    let steps = 0;
    const maxSteps = 4 * speed;
    while (accumulator >= FIXED_DT && steps < maxSteps) {
      engine.step(FIXED_DT);
      accumulator -= FIXED_DT;
      steps++;
    }
    if (steps >= maxSteps) accumulator = 0;
  }

  function loop(now: number): void {
    const dtMs = Math.min(100, now - last);
    last = now;
    const dt = dtMs / 1000;

    const frame = input.update(state, dt);
    handleFrame(frame);
    simulate(dt);
    drainEvents();

    renderer.render(state, dt, {
      radials: [toRadialState(radials[0]), toRadialState(radials[1])],
    });
    hud.update(state, dt);
    updateContext();
    input.endFrame();
    requestAnimationFrame(loop);
  }

  function toRadialState(r: RadialRuntime | null): RadialState | null {
    if (!r) return null;
    return { player: r.player, tx: r.tx, ty: r.ty, options: r.options, selected: r.selected };
  }

  // Debug/automation hook (read-only inspection during development).
  (window as unknown as { __ttd: unknown }).__ttd = { state, engine, renderer, input };

  requestAnimationFrame(loop);
}

void boot().catch((error: unknown) => {
  console.error(error);
  const stage = document.getElementById('stage');
  if (!stage) return;
  const screen = document.createElement('div');
  screen.className = 'screen';
  screen.innerHTML = `
    <div class="end-inner">
      <div class="end-kicker">BŁĄD STARTOWY</div>
      <h2 id="end-title" class="loss">BRAK WEBGL 2</h2>
      <div class="end-sub">Ta przeglądarka nie udostępniła kontekstu WebGL 2.</div>
      <div class="end-best">Włącz akcelerację sprzętową lub zaktualizuj przeglądarkę / system TV.</div>
    </div>`;
  stage.appendChild(screen);
});
