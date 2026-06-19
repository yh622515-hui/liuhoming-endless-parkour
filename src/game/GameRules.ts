export type DamageSource = 'obstacle' | 'monster';

export type GameStatus = 'running' | 'lost';

export interface DamageEvent {
  amount: number;
  source: DamageSource;
  health: number;
}

export interface HealEvent {
  amount: number;
  health: number;
}

export interface GameRulesConfig {
  maxHealth?: number;
  initialHealth?: number;
  invulnerableMs?: number;
  deathThreshold?: number;
}

export class GameRules {
  readonly maxHealth: number;
  readonly invulnerableMs: number;
  readonly deathThreshold: number;

  health: number;
  elapsedMs = 0;
  score = 0;
  coins = 0;
  diamonds = 0;
  status: GameStatus = 'running';
  lastDamageAt = -Infinity;
  lastDamageEvent: DamageEvent | null = null;

  constructor(config: GameRulesConfig = {}) {
    this.maxHealth = config.maxHealth ?? 10;
    this.invulnerableMs = config.invulnerableMs ?? 900;
    this.deathThreshold = config.deathThreshold ?? 0;
    this.health = Math.min(config.initialHealth ?? this.maxHealth, this.maxHealth);
  }

  get isInvulnerable(): boolean {
    return this.elapsedMs - this.lastDamageAt < this.invulnerableMs;
  }

  update(deltaMs: number, distancePx: number): void {
    if (this.status !== 'running') {
      return;
    }

    this.elapsedMs += deltaMs;
    this.score = Math.max(this.score, Math.floor(distancePx / 10));
  }

  damage(source: DamageSource): DamageEvent | null {
    if (this.status !== 'running' || this.isInvulnerable) {
      return null;
    }

    const amount = 1;
    this.health = Math.max(0, this.health - amount);
    this.lastDamageAt = this.elapsedMs;
    this.lastDamageEvent = { amount, source, health: this.health };

    if (this.health <= this.deathThreshold) {
      this.status = 'lost';
    }

    return this.lastDamageEvent;
  }

  heal(amount = 1): HealEvent | null {
    if (this.status !== 'running' || this.health >= this.maxHealth) {
      return null;
    }

    this.health = Math.min(this.maxHealth, this.health + amount);
    return { amount, health: this.health };
  }

  addCoin(amount = 1): number {
    this.coins += amount;
    const healsEarned = Math.floor(this.coins / 10);
    this.coins %= 10;
    return healsEarned;
  }

  addDiamonds(amount: number): void {
    this.diamonds += amount;
  }
}
