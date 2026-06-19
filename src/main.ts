import Phaser from 'phaser';
import { GameScene } from './scenes/GameScene';
import { MenuScene } from './scenes/MenuScene';
import { ResultScene } from './scenes/ResultScene';
import './styles.css';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  backgroundColor: '#86d7ff',
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { y: 1650, x: 0 },
      debug: false,
    },
  },
  scene: [MenuScene, GameScene, ResultScene],
};

const game = new Phaser.Game(config);

function resizeGameToContainer(): void {
  const container = document.querySelector<HTMLElement>('#game-container');
  if (!container) {
    return;
  }

  window.setTimeout(() => {
    game.scale.resize(container.clientWidth, container.clientHeight);
  }, 60);
}

function updateViewportVars(): void {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const isPortraitMobile = width < height && Math.min(width, height) <= 900;

  document.documentElement.style.setProperty('--viewport-width', `${width}px`);
  document.documentElement.style.setProperty('--viewport-height', `${height}px`);
  document.documentElement.style.setProperty('--game-width', `${isPortraitMobile ? height : width}px`);
  document.documentElement.style.setProperty('--game-height', `${isPortraitMobile ? width : height}px`);
}

function syncLayout(): void {
  updateViewportVars();
  resizeGameToContainer();
}

window.addEventListener('resize', syncLayout);
window.addEventListener('orientationchange', syncLayout);
syncLayout();
