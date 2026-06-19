import { describe, expect, it } from 'vitest';
import { GameRules } from './GameRules';

describe('GameRules', () => {
  it('can start with one health while keeping a ten health maximum', () => {
    const rules = new GameRules({ maxHealth: 10, initialHealth: 1 });

    expect(rules.health).toBe(1);
    expect(rules.maxHealth).toBe(10);

    expect(rules.heal()).toEqual({ amount: 1, health: 2 });
  });

  it('starts with ten health and only loses once health is empty', () => {
    const rules = new GameRules({ invulnerableMs: 0 });

    rules.damage('obstacle');
    expect(rules.health).toBe(9);

    rules.update(1, 0);
    rules.damage('monster');

    expect(rules.health).toBe(8);
    expect(rules.status).toBe('running');

    for (let i = 0; i < 8; i += 1) {
      rules.update(1, 0);
      rules.damage('obstacle');
    }

    expect(rules.health).toBe(0);
    expect(rules.status).toBe('lost');
  });

  it('uses one damage for obstacles and monsters', () => {
    const rules = new GameRules({ invulnerableMs: 0 });

    rules.damage('monster');
    expect(rules.health).toBe(9);
    rules.update(1, 0);
    rules.damage('obstacle');

    expect(rules.health).toBe(8);
    expect(rules.status).toBe('running');
  });

  it('prevents repeated damage during invulnerability', () => {
    const rules = new GameRules({ invulnerableMs: 900 });

    expect(rules.damage('monster')).not.toBeNull();
    expect(rules.damage('monster')).toBeNull();
    expect(rules.health).toBe(9);

    rules.update(901, 0);
    expect(rules.damage('monster')).not.toBeNull();
    expect(rules.health).toBe(8);
  });

  it('keeps running forever while health stays above the death threshold', () => {
    const rules = new GameRules();

    rules.update(300_000, 500);
    rules.update(900_000, 1500);

    expect(rules.status).toBe('running');
    expect(rules.elapsedMs).toBe(1_200_000);
    expect(rules.score).toBe(150);
  });

  it('tracks elapsed survival time instead of a fixed game length', () => {
    const rules = new GameRules();

    rules.update(1234, 0);

    expect(rules.elapsedMs).toBe(1234);
  });

  it('stays lost after reaching the death threshold', () => {
    const rules = new GameRules({ invulnerableMs: 0 });

    for (let i = 0; i < 10; i += 1) {
      rules.damage('monster');
      rules.update(1, 0);
    }

    expect(rules.health).toBe(0);
    expect(rules.status).toBe('lost');
  });

  it('heals one health without exceeding max health', () => {
    const rules = new GameRules({ invulnerableMs: 0 });

    expect(rules.heal()).toBeNull();

    rules.damage('monster');
    expect(rules.health).toBe(9);

    expect(rules.heal()).toEqual({ amount: 1, health: 10 });
    expect(rules.health).toBe(10);
  });

  it('tracks coins toward the next heal and resets every ten coins', () => {
    const rules = new GameRules();

    expect(rules.addCoin()).toBe(0);
    expect(rules.addCoin(8)).toBe(0);
    expect(rules.coins).toBe(9);

    expect(rules.addCoin()).toBe(1);
    expect(rules.coins).toBe(0);

    expect(rules.addCoin(21)).toBe(2);
    expect(rules.coins).toBe(1);
  });

  it('tracks diamonds', () => {
    const rules = new GameRules();

    rules.addDiamonds(5);

    expect(rules.diamonds).toBe(5);
  });
});
