export interface LeaderboardEntry {
  score: number;
  date: string;
}

const STORAGE_KEY = 'endless-runner-leaderboard';
const MAX_ENTRIES = 5;

export class Leaderboard {
  static list(): LeaderboardEntry[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return [];
      }
      const entries = JSON.parse(raw) as LeaderboardEntry[];
      return entries
        .filter((entry) => Number.isFinite(entry.score) && typeof entry.date === 'string')
        .sort((a, b) => b.score - a.score)
        .slice(0, MAX_ENTRIES);
    } catch {
      return [];
    }
  }

  static add(score: number): LeaderboardEntry[] {
    const entry: LeaderboardEntry = {
      score,
      date: new Date().toLocaleDateString('zh-CN'),
    };
    const entries = [...Leaderboard.list(), entry]
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_ENTRIES);

    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
    return entries;
  }
}
