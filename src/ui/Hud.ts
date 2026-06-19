import type { GameRules } from '../game/GameRules';
import { Leaderboard, type LeaderboardEntry } from '../game/Leaderboard';

export class Hud {
  private readonly hud = document.querySelector<HTMLElement>('#hud');
  private readonly hearts = document.querySelector<HTMLElement>('#health-hearts');
  private readonly time = document.querySelector<HTMLElement>('#time-value');
  private readonly score = document.querySelector<HTMLElement>('#score-value');
  private readonly coins = document.querySelector<HTMLElement>('#coin-value');
  private readonly diamonds = document.querySelector<HTMLElement>('#diamond-value');
  private readonly menuPanel = document.querySelector<HTMLElement>('#menu-panel');
  private readonly resultPanel = document.querySelector<HTMLElement>('#result-panel');
  private readonly deathPanel = document.querySelector<HTMLButtonElement>('#death-panel');
  private readonly resultTitle = document.querySelector<HTMLElement>('#result-title');
  private readonly resultMessage = document.querySelector<HTMLElement>('#result-message');
  private readonly menuLeaderboard = document.querySelector<HTMLElement>('#menu-leaderboard');
  private readonly resultLeaderboard = document.querySelector<HTMLElement>('#result-leaderboard');
  readonly startButton = document.querySelector<HTMLButtonElement>('#start-button');
  readonly restartButton = document.querySelector<HTMLButtonElement>('#restart-button');
  readonly pauseButton = document.querySelector<HTMLButtonElement>('#pause-button');
  readonly jumpButton = document.querySelector<HTMLButtonElement>('#jump-button');
  readonly duckButton = document.querySelector<HTMLButtonElement>('#duck-button');
  readonly deathButton = this.deathPanel;

  showMenu(): void {
    this.hud?.setAttribute('data-state', 'menu');
    this.menuPanel?.classList.remove('panel--hidden');
    this.resultPanel?.classList.add('panel--hidden');
    this.deathPanel?.classList.add('panel--hidden');
    this.pauseButton?.classList.add('hidden');
    this.renderHearts(10, 10);
    this.setText(this.time, '0:00');
    this.setText(this.score, '0');
    this.setText(this.coins, '0');
    this.setText(this.diamonds, '0');
    this.renderLeaderboard(this.menuLeaderboard, Leaderboard.list());
  }

  showGame(): void {
    this.hud?.setAttribute('data-state', 'game');
    this.menuPanel?.classList.add('panel--hidden');
    this.resultPanel?.classList.add('panel--hidden');
    this.deathPanel?.classList.add('panel--hidden');
    this.pauseButton?.classList.remove('hidden');
  }

  showDeathPrompt(): void {
    this.hud?.setAttribute('data-state', 'death');
    this.menuPanel?.classList.add('panel--hidden');
    this.resultPanel?.classList.add('panel--hidden');
    this.deathPanel?.classList.remove('panel--hidden');
    this.pauseButton?.classList.add('hidden');
  }

  showResult(score: number): void {
    const entries = Leaderboard.add(score);
    this.hud?.setAttribute('data-state', 'result');
    this.menuPanel?.classList.add('panel--hidden');
    this.resultPanel?.classList.remove('panel--hidden');
    this.deathPanel?.classList.add('panel--hidden');
    this.pauseButton?.classList.add('hidden');
    this.setText(this.resultTitle, '游戏结束');
    this.setText(this.resultMessage, `最终距离 ${score} 米。`);
    this.renderLeaderboard(this.resultLeaderboard, entries);
  }

  update(rules: GameRules): void {
    this.renderHearts(rules.health, rules.maxHealth);
    this.setText(this.time, this.formatTime(rules.elapsedMs));
    this.setText(this.score, `${rules.score}`);
    this.setText(this.coins, `${rules.coins}`);
    this.setText(this.diamonds, `${rules.diamonds}`);
  }

  private formatTime(ms: number): string {
    const totalSeconds = Math.floor(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  }

  private renderHearts(health: number, maxHealth: number): void {
    if (!this.hearts) {
      return;
    }

    this.hearts.innerHTML = '';
    for (let i = 0; i < maxHealth; i += 1) {
      const heart = document.createElement('span');
      heart.className = i < health ? 'heart heart--full' : 'heart';
      this.hearts.append(heart);
    }
  }

  private renderLeaderboard(element: HTMLElement | null, entries: LeaderboardEntry[]): void {
    if (!element) {
      return;
    }

    if (entries.length === 0) {
      element.innerHTML = '<strong>排行榜</strong><span>还没有记录</span>';
      return;
    }

    element.innerHTML = [
      '<strong>排行榜</strong>',
      ...entries.map((entry, index) => `<span>${this.formatRank(index + 1)} ${entry.score} 米 <small>${entry.date}</small></span>`),
    ].join('');
  }

  private formatRank(rank: number): string {
    const labels = ['第一名', '第二名', '第三名', '第四名', '第五名'];
    return labels[rank - 1] ?? `第${rank}名`;
  }

  private setText(element: HTMLElement | null, value: string): void {
    if (element) {
      element.textContent = value;
    }
  }
}
