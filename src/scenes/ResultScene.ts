import Phaser from 'phaser';
import { requestLandscapeMode } from '../input/lockLandscape';
import { Hud } from '../ui/Hud';

export interface ResultSceneData {
  score: number;
}

export class ResultScene extends Phaser.Scene {
  private hud?: Hud;

  constructor() {
    super('ResultScene');
  }

  create(data: ResultSceneData): void {
    this.hud = new Hud();
    this.hud.showResult(data.score);
    this.hud.restartButton?.addEventListener('click', this.restart);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
  }

  shutdown(): void {
    this.hud?.restartButton?.removeEventListener('click', this.restart);
  }

  private restart = async (): Promise<void> => {
    await requestLandscapeMode();
    this.scene.start('GameScene');
  };
}
