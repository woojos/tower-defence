/** Generic object pool — no allocations inside the simulation tick. */
export class Pool<T> {
  readonly items: T[] = [];
  private readonly free: T[] = [];
  private readonly create: () => T;

  constructor(size: number, create: () => T) {
    this.create = create;
    for (let i = 0; i < size; i++) {
      const item = create();
      this.items.push(item);
      this.free.push(item);
    }
  }

  acquire(): T {
    const item = this.free.pop() ?? this.create();
    if (this.free.length === 0 && !this.items.includes(item)) this.items.push(item);
    return item;
  }

  release(item: T): void {
    if (!this.free.includes(item)) this.free.push(item);
  }

  get available(): number {
    return this.free.length;
  }
}

export function makeEnemy() {
  return {
    id: 0,
    type: 'swarm' as const,
    wave: 0,
    lane: 'upper' as const,
    dist: 0,
    x: 0,
    y: 0,
    angle: 0,
    hp: 1,
    maxHp: 1,
    shield: 0,
    maxShield: 0,
    armor: 0,
    baseSpeed: 1,
    slowUntil: 0,
    slowAmount: 0,
    overloadedUntil: 0,
    shatteredUntil: 0,
    hitFlashUntil: 0,
    reward: 0,
    coreDamage: 1,
    boss: false,
    kbVx: 0,
    kbVy: 0,
    alive: false,
  };
}

export function makeProjectile() {
  return {
    id: 0,
    alive: false,
    type: 'autocannon' as const,
    owner: 1 as const,
    x: 0,
    y: 0,
    startX: 0,
    startY: 0,
    targetX: 0,
    targetY: 0,
    targetId: 0,
    speed: 1,
    damage: 0,
    t: 0,
    flightTime: 0,
    aoe: 0,
    towerId: 0,
  };
}
