/**
 * CombatMath — pure formulas. No PixiJS, no DOM.
 *
 * Shield first (EMP deals 3x to shields). Then HP reduced by armour:
 *   D = max(1, Dbase * Mstatus * 100 / (100 + Aeff))
 * Railgun ignores armour entirely, Shattered halves it.
 */

export const OVERLOADED_MULT = 1.3;
export const EMP_SHIELD_MULT = 3;
export const SHATTERED_ARMOR_MULT = 0.5;

export interface DamageFlags {
  ignoreArmor: boolean;
  shattered: boolean;
  overloaded: boolean;
  shieldMultiplier: number;
}

export interface DamageResult {
  shieldLost: number;
  hpLost: number;
  killed: boolean;
  shieldBroken: boolean;
}

export function effectiveArmor(armor: number, flags: DamageFlags): number {
  if (flags.ignoreArmor) return 0;
  return flags.shattered ? armor * SHATTERED_ARMOR_MULT : armor;
}

export function finalHpDamage(base: number, flags: DamageFlags): number {
  const status = flags.overloaded ? OVERLOADED_MULT : 1;
  const armor = effectiveArmor(99_999, { ...flags, ignoreArmor: false });
  return Math.max(1, base * status * (100 / (100 + armor)));
}

/** Resolve damage against shield then HP. Mutates nothing — caller applies. */
export function resolveDamage(
  base: number,
  shield: number,
  hp: number,
  armor: number,
  flags: DamageFlags,
): DamageResult {
  let remaining = base;
  let shieldLost = 0;
  let hpLost = 0;
  let shieldBroken = false;

  if (shield > 0) {
    const shieldDamage = remaining * flags.shieldMultiplier;
    shieldLost = Math.min(shield, shieldDamage);
    // Damage is consumed by the shield; excess is not carried into HP.
    remaining -= shieldLost / flags.shieldMultiplier;
    if (shieldLost >= shield) shieldBroken = true;
    if (remaining <= 0.0001) {
      return { shieldLost, hpLost: 0, killed: false, shieldBroken };
    }
  }

  const armorEff = effectiveArmor(armor, flags);
  const status = flags.overloaded ? OVERLOADED_MULT : 1;
  hpLost = Math.max(1, remaining * status * (100 / (100 + armorEff)));
  hpLost = Math.min(hp, hpLost);
  const killed = hpLost >= hp;
  if (killed) hpLost = hp;
  return { shieldLost, hpLost, killed, shieldBroken };
}
