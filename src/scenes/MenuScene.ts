import Phaser from 'phaser';
import { requestLandscapeMode } from '../input/lockLandscape';
import { Hud } from '../ui/Hud';

export class MenuScene extends Phaser.Scene {
  private hud?: Hud;

  constructor() {
    super('MenuScene');
  }

  create(): void {
    this.hud = new Hud();
    this.hud.showMenu();
    this.hud.startButton?.addEventListener('click', this.startGame);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);
    this.drawBackdrop();
  }

  shutdown(): void {
    this.hud?.startButton?.removeEventListener('click', this.startGame);
  }

  private startGame = async (): Promise<void> => {
    await requestLandscapeMode();
    this.scene.start('GameScene');
  };

  private drawBackdrop(): void {
    this.add.graphics()
      .fillStyle(0x86d7ff)
      .fillRect(0, 0, this.scale.width, this.scale.height)
      .fillStyle(0x5cc779)
      .fillRect(0, this.scale.height - 110, this.scale.width, 110);

    this.add.text(this.scale.width / 2, this.scale.height / 2 + 140, 'PRESS START', {
      color: '#1b2936',
      fontFamily: 'monospace',
      fontSize: '22px',
    }).setOrigin(0.5);
  }
}
