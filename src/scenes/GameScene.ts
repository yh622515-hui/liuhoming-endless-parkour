import Phaser from 'phaser';
import { GameRules } from '../game/GameRules';
import { VirtualJoystick } from '../input/VirtualJoystick';
import { Hud } from '../ui/Hud';

const BASE_PLAYER_SPEED = 285;
const MAX_SPEED_BONUS = 320;
const SPEED_BONUS_PER_100_METERS = 28;
const JUMP_SPEED = 690;
const AIR_JUMP_SPEED = 610;
const FAST_DROP_SPEED = 980;
const MAX_JUMPS = 3;
const GROUND_HEIGHT = 96;
const ENDLESS_WORLD_WIDTH = 2_000_000;
const MIN_HAZARD_GAP = 200;

export class GameScene extends Phaser.Scene {
  private rules = new GameRules();
  private hud?: Hud;
  private joystick?: VirtualJoystick;
  private player!: Phaser.Physics.Arcade.Sprite;
  private ground!: Phaser.GameObjects.Rectangle;
  private sky!: Phaser.GameObjects.TileSprite;
  private sun!: Phaser.GameObjects.Image;
  private clouds!: Phaser.GameObjects.TileSprite;
  private hills!: Phaser.GameObjects.TileSprite;
  private groundTiles!: Phaser.GameObjects.TileSprite;
  private foreground!: Phaser.GameObjects.TileSprite;
  private obstacles!: Phaser.Physics.Arcade.Group;
  private monsters!: Phaser.Physics.Arcade.Group;
  private coins!: Phaser.Physics.Arcade.Group;
  private hearts!: Phaser.Physics.Arcade.Group;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyDown?: Phaser.Input.Keyboard.Key;
  private keySpace?: Phaser.Input.Keyboard.Key;
  private paused = false;
  private awaitingDeathConfirm = false;
  private lastJumpRequestAt = -Infinity;
  private jumpsUsed = 0;
  private jumpPressedLastFrame = false;
  private touchJumpRequested = false;
  private touchDuckActive = false;
  private musicContext?: AudioContext;
  private musicGain?: GainNode;
  private musicTimer?: number;
  private musicStep = 0;

  constructor() {
    super('GameScene');
  }

  create(): void {
    this.rules = new GameRules({ maxHealth: 10, initialHealth: 1 });
    this.paused = false;
    this.awaitingDeathConfirm = false;
    this.jumpsUsed = 0;
    this.musicStep = 0;
    this.createTextures();
    this.createWorld();
    this.createPlayer();
    this.createHazards();
    this.createInput();
    this.createHud();
    void this.startTensionMusic();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.shutdown, this);

    this.physics.add.collider(this.player, this.ground);
    this.physics.add.collider(this.monsters, this.ground);
    this.physics.add.overlap(this.player, this.obstacles, (_, obstacle) => this.handleObstacleCollision(obstacle as Phaser.Physics.Arcade.Sprite));
    this.physics.add.overlap(this.player, this.monsters, (_, monster) => this.handleMonsterCollision(monster as Phaser.Physics.Arcade.Sprite));
    this.physics.add.overlap(this.player, this.coins, (_, coin) => this.collectCoin(coin as Phaser.Physics.Arcade.Sprite));
    this.physics.add.overlap(this.player, this.hearts, (_, heart) => this.collectHeart(heart as Phaser.Physics.Arcade.Sprite));
  }

  update(time: number, delta: number): void {
    if (this.paused || this.awaitingDeathConfirm) {
      return;
    }

    const joystick = this.joystick?.getState() ?? { x: 0, y: 0, active: false };
    const onGround = Boolean(this.player.body?.blocked.down || this.player.body?.touching.down);
    if (onGround) {
      this.jumpsUsed = 0;
    }

    const jumpPressed = Boolean(this.cursors?.up.isDown || this.keySpace?.isDown || joystick.y < -0.45 || this.touchJumpRequested);
    const wantsJump = jumpPressed && !this.jumpPressedLastFrame;
    const wantsDuck = Boolean(this.cursors?.down.isDown || this.keyDown?.isDown || joystick.y > 0.5 || this.touchDuckActive);
    const speedAdjust = joystick.active ? joystick.x * 70 : 0;
    const duckPenalty = wantsDuck && onGround ? -80 : 0;
    const runSpeed = this.getCurrentRunSpeed();

    this.player.setVelocityX(runSpeed + speedAdjust + duckPenalty);
    this.updatePlayerPose(wantsDuck && onGround, time);

    if (wantsJump && this.jumpsUsed < MAX_JUMPS && time - this.lastJumpRequestAt > 140) {
      this.player.setVelocityY(onGround ? -JUMP_SPEED : -AIR_JUMP_SPEED);
      this.jumpsUsed = onGround ? 1 : this.jumpsUsed + 1;
      this.lastJumpRequestAt = time;
    }

    if (wantsDuck && !onGround) {
      const playerBody = this.player.body as Phaser.Physics.Arcade.Body;
      this.player.setVelocityY(Math.max(playerBody.velocity.y, FAST_DROP_SPEED));
    }
    this.jumpPressedLastFrame = jumpPressed;
    this.touchJumpRequested = false;

    this.updateMonsters();
    this.recycleHazards();
    this.rules.update(delta, this.player.x);
    this.hud?.update(this.rules);
    this.cameras.main.scrollX = Math.max(0, this.player.x - 180);
    this.updateWorldVisuals();

    if (this.rules.status !== 'running') {
      this.showDeathPrompt();
    }
  }

  shutdown(): void {
    this.joystick?.dispose();
    this.hud?.pauseButton?.removeEventListener('click', this.togglePause);
    this.hud?.jumpButton?.removeEventListener('pointerdown', this.requestTouchJump);
    this.hud?.duckButton?.removeEventListener('pointerdown', this.startTouchDuck);
    window.removeEventListener('pointerup', this.stopTouchDuck);
    window.removeEventListener('pointercancel', this.stopTouchDuck);
    this.hud?.deathButton?.removeEventListener('click', this.finishGame);
    this.stopTensionMusic();
  }

  private createWorld(): void {
    const groundY = this.scale.height - GROUND_HEIGHT;
    const viewWidth = Math.max(this.scale.width, 900);

    this.cameras.main.setBounds(0, 0, ENDLESS_WORLD_WIDTH, this.scale.height);
    this.physics.world.setBounds(0, 0, ENDLESS_WORLD_WIDTH, this.scale.height);

    this.sky = this.add.tileSprite(0, 0, viewWidth, this.scale.height, 'sky').setOrigin(0).setDepth(0);
    this.sun = this.add.image(viewWidth - 72, 42, 'sun').setOrigin(0.5).setDepth(1);
    this.clouds = this.add.tileSprite(0, 28, viewWidth, 110, 'clouds').setOrigin(0).setDepth(1);
    this.hills = this.add.tileSprite(0, groundY - 132, viewWidth, 132, 'hills').setOrigin(0).setDepth(2);
    this.groundTiles = this.add.tileSprite(0, groundY, viewWidth, GROUND_HEIGHT, 'ground').setOrigin(0).setDepth(4);
    this.foreground = this.add.tileSprite(0, groundY - 18, viewWidth, 34, 'foreground').setOrigin(0).setDepth(9);
    this.ground = this.add.rectangle(ENDLESS_WORLD_WIDTH / 2, groundY + GROUND_HEIGHT / 2, ENDLESS_WORLD_WIDTH, GROUND_HEIGHT);
    this.ground.setVisible(false);
    this.physics.add.existing(this.ground, true);
  }

  private createPlayer(): void {
    this.player = this.physics.add.sprite(120, this.scale.height - GROUND_HEIGHT - 20, 'playerRun1');
    this.player.setOrigin(0.5, 1);
    this.player.setDepth(8);
    this.player.setCollideWorldBounds(true);
    this.configurePlayerBody(false);
  }

  private createHazards(): void {
    this.obstacles = this.physics.add.group({ allowGravity: false, immovable: true });
    this.monsters = this.physics.add.group({ allowGravity: true });
    this.coins = this.physics.add.group({ allowGravity: false, immovable: true });
    this.hearts = this.physics.add.group({ allowGravity: false, immovable: true });

    [
      { x: 420, key: 'crate' },
      { x: 820, key: 'spikes' },
      { x: 1220, key: 'overheadFence' },
      { x: 1660, key: 'barrier' },
      { x: 2140, key: 'crate' },
      { x: 2620, key: 'overheadFence' },
      { x: 3140, key: 'spikes' },
      { x: 3660, key: 'barrier' },
    ].forEach(({ x, key }) => this.createObstacle(x, key));

    [1020, 2380].forEach((x) => {
      const monster = this.monsters.create(x, this.groundTop, 'monster') as Phaser.Physics.Arcade.Sprite;
      monster.setOrigin(0.5, 1);
      monster.setDepth(7);
      monster.setSize(36, 38);
      monster.setOffset(8, 14);
      monster.setData('homeX', x);
      monster.setData('direction', -1);
      monster.setVelocityX(-70);
    });

    [560, 880, 1280, 1880, 2340, 2920, 3480, 4120].forEach((x, index) => {
      const coin = this.coins.create(x, this.groundTop - 78 - (index % 2) * 28, 'coin') as Phaser.Physics.Arcade.Sprite;
      coin.setOrigin(0.5);
      coin.setDepth(6);
      coin.setSize(24, 24);
      (coin.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
    });

    const heart = this.hearts.create(2860, this.groundTop - 34, 'heart') as Phaser.Physics.Arcade.Sprite;
    heart.setOrigin(0.5, 1);
    heart.setDepth(8);
    heart.setSize(28, 28);
    (heart.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
  }

  private createInput(): void {
    this.cursors = this.input.keyboard?.createCursorKeys();
    this.keyDown = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.S);
    this.keySpace = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);

    const root = document.querySelector<HTMLElement>('#joystick');
    const knob = document.querySelector<HTMLElement>('#joystick-knob');
    if (root && knob) {
      this.joystick = new VirtualJoystick(root, knob);
    }
  }

  private createHud(): void {
    this.hud = new Hud();
    this.hud.showGame();
    this.hud.update(this.rules);
    this.hud.pauseButton?.addEventListener('click', this.togglePause);
    this.hud.jumpButton?.addEventListener('pointerdown', this.requestTouchJump);
    this.hud.duckButton?.addEventListener('pointerdown', this.startTouchDuck);
    window.addEventListener('pointerup', this.stopTouchDuck);
    window.addEventListener('pointercancel', this.stopTouchDuck);
  }

  private requestTouchJump = (): void => {
    this.touchJumpRequested = true;
  };

  private startTouchDuck = (): void => {
    this.touchDuckActive = true;
  };

  private stopTouchDuck = (): void => {
    this.touchDuckActive = false;
  };

  private createObstacle(x: number, key: string): Phaser.Physics.Arcade.Sprite {
    const y = this.groundTop;
    const obstacle = this.obstacles.create(x, y, key) as Phaser.Physics.Arcade.Sprite;
    obstacle.setOrigin(0.5, 1);
    obstacle.setDepth(7);
    obstacle.setImmovable(true);
    (obstacle.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
    this.configureObstacleBody(obstacle, key);
    return obstacle;
  }

  private updatePlayerPose(isDucking: boolean, time: number): void {
    if (isDucking) {
      this.player.setTexture('playerDuck');
      this.configurePlayerBody(true);
      return;
    }

    const frame = Math.floor(time / 130) % 2;
    this.player.setTexture(frame === 0 ? 'playerRun1' : 'playerRun2');
    this.configurePlayerBody(false);
  }

  private configurePlayerBody(isDucking: boolean): void {
    if (isDucking) {
      this.player.setSize(42, 32);
      this.player.setOffset(12, 46);
      return;
    }

    this.player.setSize(34, 56);
    this.player.setOffset(16, 20);
  }

  private updateMonsters(): void {
    this.monsters.getChildren().forEach((child) => {
      const monster = child as Phaser.Physics.Arcade.Sprite;
      const homeX = monster.getData('homeX') as number;
      let direction = monster.getData('direction') as number;

      if (monster.x < homeX - 110) {
        direction = 1;
      } else if (monster.x > homeX + 90) {
        direction = -1;
      }

      monster.setData('direction', direction);
      monster.setVelocityX(direction * 70);
      monster.setFlipX(direction > 0);
    });
  }

  private getCurrentRunSpeed(): number {
    const distanceMeters = Math.max(0, this.player.x / 10);
    const speedBonus = Math.min(MAX_SPEED_BONUS, (distanceMeters / 100) * SPEED_BONUS_PER_100_METERS);
    return BASE_PLAYER_SPEED + speedBonus;
  }

  private recycleHazards(): void {
    const playerLeft = this.player.x - 420;
    const playerRight = this.player.x + 1500;

    this.obstacles.getChildren().forEach((child) => {
      const obstacle = child as Phaser.Physics.Arcade.Sprite;
      if (obstacle.x < playerLeft) {
        const key = Phaser.Math.RND.pick(['crate', 'spikes', 'barrier', 'overheadFence']);
        obstacle.setTexture(key);
        obstacle.x = this.findSafeX(playerRight + 160, playerRight + 900, MIN_HAZARD_GAP, obstacle);
        obstacle.y = this.groundTop;
        this.configureObstacleBody(obstacle, key);
      }
    });

    this.monsters.getChildren().forEach((child) => {
      const monster = child as Phaser.Physics.Arcade.Sprite;
      if (monster.x < playerLeft || !monster.active) {
        const x = this.findSafeX(playerRight + 320, playerRight + 1100, MIN_HAZARD_GAP, monster);
        monster.setActive(true).setVisible(true);
        monster.x = x;
        monster.y = this.groundTop;
        monster.alpha = 1;
        monster.setData('homeX', x);
      }
    });

    this.coins.getChildren().forEach((child) => {
      const coin = child as Phaser.Physics.Arcade.Sprite;
      if (coin.x < playerLeft || !coin.active) {
        coin.setActive(true).setVisible(true);
        coin.x = playerRight + Phaser.Math.Between(140, 620);
        coin.y = this.groundTop - Phaser.Math.RND.pick([72, 100, 128]);
        coin.alpha = 1;
      }
    });

    this.hearts.getChildren().forEach((child) => {
      const heart = child as Phaser.Physics.Arcade.Sprite;
      if (heart.x < playerLeft) {
        this.respawnHeart(heart, this.findSafeX(playerRight + 700, playerRight + 1500, 320, heart));
      }
    });
  }

  private findSafeX(minX: number, maxX: number, minGap: number, ignored?: Phaser.GameObjects.GameObject): number {
    for (let attempt = 0; attempt < 18; attempt += 1) {
      const candidate = Phaser.Math.Between(Math.floor(minX), Math.floor(maxX));
      if (this.isSafeX(candidate, minGap, ignored)) {
        return candidate;
      }
    }
    return maxX + minGap;
  }

  private isSafeX(x: number, minGap: number, ignored?: Phaser.GameObjects.GameObject): boolean {
    const groups = [this.obstacles, this.monsters, this.hearts];
    return groups.every((group) =>
      group.getChildren().every((child) => child === ignored || !('x' in child) || Math.abs((child as Phaser.GameObjects.GameObject & { x: number }).x - x) >= minGap),
    );
  }

  private configureObstacleBody(obstacle: Phaser.Physics.Arcade.Sprite, key: string): void {
    if (key === 'spikes') {
      obstacle.setSize(58, 24);
      obstacle.setOffset(4, 34);
    } else if (key === 'overheadFence') {
      obstacle.setSize(78, 26);
      obstacle.setOffset(9, 14);
    } else if (key === 'barrier') {
      obstacle.setSize(42, 52);
      obstacle.setOffset(13, 10);
    } else {
      obstacle.setSize(42, 42);
      obstacle.setOffset(7, 10);
    }
  }

  private updateWorldVisuals(): void {
    const cameraX = this.cameras.main.scrollX;
    const viewWidth = Math.max(this.scale.width, 900);

    this.sky.setX(cameraX);
    this.sky.setSize(viewWidth, this.scale.height);
    this.sky.tilePositionX = cameraX * 0.12;

    this.sun.setPosition(cameraX + viewWidth - 72, 44);

    this.clouds.setX(cameraX);
    this.clouds.setSize(viewWidth, 110);
    this.clouds.tilePositionX = cameraX * 0.2;

    this.hills.setX(cameraX);
    this.hills.setSize(viewWidth, 132);
    this.hills.tilePositionX = cameraX * 0.35;

    this.groundTiles.setX(cameraX);
    this.groundTiles.setSize(viewWidth, GROUND_HEIGHT);
    this.groundTiles.tilePositionX = cameraX;

    this.foreground.setX(cameraX);
    this.foreground.setSize(viewWidth, 34);
    this.foreground.tilePositionX = cameraX * 1.15;
  }

  private get groundTop(): number {
    return this.scale.height - GROUND_HEIGHT + 2;
  }

  private applyDamage(source: 'obstacle' | 'monster'): void {
    const event = this.rules.damage(source);
    if (!event) {
      return;
    }

    this.cameras.main.shake(120, source === 'obstacle' ? 0.007 : 0.004);
    this.player.setTint(0xffffff);
    this.tweens.add({
      targets: this.player,
      alpha: 0.25,
      duration: 80,
      yoyo: true,
      repeat: 5,
      onComplete: () => {
        this.player.alpha = 1;
        this.player.clearTint();
      },
    });
  }

  private handleObstacleCollision(obstacle: Phaser.Physics.Arcade.Sprite): void {
    if (!obstacle.active) {
      return;
    }

    const key = String(obstacle.texture.key);
    if (key === 'spikes') {
      this.applyDamage('obstacle');
      return;
    }

    if (this.isSafeLandingObstacle(obstacle, key)) {
      this.landOnObstacle(obstacle);
      return;
    }

    this.applyDamage('obstacle');
  }

  private isSafeLandingObstacle(obstacle: Phaser.Physics.Arcade.Sprite, key: string): boolean {
    if (key !== 'crate' && key !== 'barrier') {
      return false;
    }

    const playerBody = this.player.body as Phaser.Physics.Arcade.Body;
    const obstacleBody = obstacle.body as Phaser.Physics.Arcade.Body;
    return playerBody.velocity.y > 80 && playerBody.bottom <= obstacleBody.top + 16;
  }

  private landOnObstacle(obstacle: Phaser.Physics.Arcade.Sprite): void {
    const playerBody = this.player.body as Phaser.Physics.Arcade.Body;
    const obstacleBody = obstacle.body as Phaser.Physics.Arcade.Body;
    this.player.y -= Math.max(0, playerBody.bottom - obstacleBody.top);
    this.player.setVelocityY(0);
    this.jumpsUsed = 0;
  }

  private handleMonsterCollision(monster: Phaser.Physics.Arcade.Sprite): void {
    if (!monster.active) {
      return;
    }

    const playerBody = this.player.body as Phaser.Physics.Arcade.Body;
    const monsterBody = monster.body as Phaser.Physics.Arcade.Body;
    const fallingOntoMonster = playerBody.velocity.y > 120 && playerBody.bottom <= monsterBody.top + 18;

    if (fallingOntoMonster) {
      this.defeatMonster(monster);
      return;
    }

    this.applyDamage('monster');
  }

  private defeatMonster(monster: Phaser.Physics.Arcade.Sprite): void {
    monster.setActive(false);
    this.rules.addDiamonds(5);
    this.rules.score += 50;
    this.hud?.update(this.rules);
    this.player.setVelocityY(-430);
    this.jumpsUsed = MAX_JUMPS;
    this.tweens.add({
      targets: monster,
      alpha: 0,
      y: monster.y + 18,
      duration: 220,
      ease: 'Quad.easeOut',
      onComplete: () => {
        monster.setVisible(false);
        monster.alpha = 1;
      },
    });
  }

  private collectCoin(coin: Phaser.Physics.Arcade.Sprite): void {
    if (!coin.active) {
      return;
    }

    coin.setActive(false);
    this.rules.addCoin(1);
    if (this.rules.coins % 10 === 0) {
      this.rules.heal(1);
    }
    this.rules.score += 25;
    this.hud?.update(this.rules);
    this.tweens.add({
      targets: coin,
      alpha: 0,
      y: coin.y - 24,
      duration: 220,
      ease: 'Quad.easeOut',
      onComplete: () => {
        coin.setVisible(false);
      },
    });
  }

  private collectHeart(heart: Phaser.Physics.Arcade.Sprite): void {
    if (!heart.active) {
      return;
    }

    const healed = this.rules.heal(1);
    if (!healed) {
      return;
    }

    this.hud?.update(this.rules);
    heart.setActive(false);
    this.tweens.add({
      targets: heart,
      alpha: 0,
      y: heart.y - 20,
      scale: 1.25,
      duration: 220,
      ease: 'Quad.easeOut',
      onComplete: () => {
        heart.setVisible(false);
        heart.setScale(1);
        this.respawnHeart(heart, this.findSafeX(this.player.x + 900, this.player.x + 1800, 320, heart));
      },
    });
  }

  private respawnHeart(heart: Phaser.Physics.Arcade.Sprite, x: number): void {
    heart.setActive(true).setVisible(true);
    heart.x = x;
    heart.y = this.groundTop - Phaser.Math.Between(14, 34);
    heart.alpha = 1;
    heart.setScale(1);
  }

  private showDeathPrompt(): void {
    this.awaitingDeathConfirm = true;
    this.player.setVelocity(0, 0);
    this.physics.world.isPaused = true;
    this.hud?.showDeathPrompt();
    this.hud?.deathButton?.addEventListener('click', this.finishGame, { once: true });
  }

  private finishGame = (): void => {
    this.physics.world.isPaused = false;
    this.scene.start('ResultScene', {
      score: this.rules.score,
    });
  };

  private togglePause = (): void => {
    this.paused = !this.paused;
    this.physics.world.isPaused = this.paused;
    if (this.musicContext) {
      if (this.paused) {
        void this.musicContext.suspend();
      } else {
        void this.musicContext.resume();
      }
    }
    this.hud?.pauseButton?.classList.toggle('is-paused', this.paused);
  };

  private async startTensionMusic(): Promise<void> {
    const AudioContextClass =
      window.AudioContext ?? (window as Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass || this.musicContext) {
      return;
    }

    const context = new AudioContextClass();
    const gain = context.createGain();
    gain.gain.value = 0.045;
    gain.connect(context.destination);
    this.musicContext = context;
    this.musicGain = gain;

    try {
      await context.resume();
    } catch {
      // Some browsers only allow audio after the first touch; the timer will retry quietly.
    }

    this.musicTimer = window.setInterval(() => this.playTensionBeat(), 280);
  }

  private stopTensionMusic(): void {
    if (this.musicTimer !== undefined) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = undefined;
    }

    this.musicGain?.disconnect();
    void this.musicContext?.close();
    this.musicContext = undefined;
    this.musicGain = undefined;
  }

  private playTensionBeat(): void {
    const context = this.musicContext;
    const gain = this.musicGain;
    if (!context || !gain || context.state !== 'running') {
      return;
    }

    const now = context.currentTime;
    const notes = [110, 147, 165, 196, 220, 196, 165, 147];
    const frequency = notes[this.musicStep % notes.length] * (this.musicStep % 4 === 3 ? 1.5 : 1);
    this.musicStep += 1;

    const tone = context.createOscillator();
    const toneGain = context.createGain();
    tone.type = this.musicStep % 2 === 0 ? 'square' : 'sawtooth';
    tone.frequency.setValueAtTime(frequency, now);
    toneGain.gain.setValueAtTime(0.0001, now);
    toneGain.gain.exponentialRampToValueAtTime(0.9, now + 0.012);
    toneGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    tone.connect(toneGain);
    toneGain.connect(gain);
    tone.start(now);
    tone.stop(now + 0.18);

    if (this.musicStep % 4 === 0) {
      const bass = context.createOscillator();
      const bassGain = context.createGain();
      bass.type = 'triangle';
      bass.frequency.setValueAtTime(55, now);
      bassGain.gain.setValueAtTime(0.7, now);
      bassGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      bass.connect(bassGain);
      bassGain.connect(gain);
      bass.start(now);
      bass.stop(now + 0.24);
    }
  }

  private createTextures(): void {
    this.createPlayerTexture();
    this.createMonsterTexture();
    this.createCoinTexture();
    this.createHeartTexture();
    this.createCrateTexture();
    this.createBarrierTexture();
    this.createOverheadFenceTexture();
    this.createSpikesTexture();
    this.createGroundTexture();
    this.createForegroundTexture();
    this.createSunTexture();
    this.createBackdropTextures();
  }

  private createPlayerTexture(): void {
    this.drawPlayerRunTexture('playerRun1', false);
    this.drawPlayerRunTexture('playerRun2', true);
    this.drawPlayerDuckTexture();
  }

  private drawPlayerRunTexture(key: string, alternateLegs: boolean): void {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.16).fillEllipse(32, 76, 44, 8);

    g.fillStyle(0x9b6b3e).fillRect(20, 8, 30, 30);
    g.fillStyle(0x6f4527).fillRect(20, 8, 30, 8).fillRect(20, 16, 8, 10).fillRect(42, 16, 8, 7);
    g.fillStyle(0xd79b66).fillRect(27, 18, 22, 20);
    g.fillStyle(0xffffff).fillRect(42, 23, 5, 5);
    g.fillStyle(0x203b62).fillRect(44, 25, 2, 2);
    g.fillStyle(0x6f4527).fillRect(38, 32, 7, 3);

    g.fillStyle(0x2f9fc6).fillRect(18, 38, 30, 24);
    g.fillStyle(0x65cfe3).fillRect(22, 40, 24, 5);

    g.fillStyle(0xd79b66);
    if (alternateLegs) {
      g.fillRect(8, 40, 10, 22).fillRect(48, 42, 10, 16);
    } else {
      g.fillRect(10, 44, 10, 16).fillRect(48, 38, 10, 22);
    }

    g.fillStyle(0x2f66b1);
    if (alternateLegs) {
      g.fillRect(20, 60, 12, 18).fillRect(39, 62, 12, 13);
      g.fillStyle(0x2f241b).fillRect(18, 76, 17, 5).fillRect(38, 73, 17, 5);
    } else {
      g.fillRect(20, 62, 12, 13).fillRect(39, 60, 12, 18);
      g.fillStyle(0x2f241b).fillRect(18, 73, 17, 5).fillRect(38, 76, 17, 5);
    }
    g.lineStyle(2, 0x1b5c76).strokeRect(18, 44, 34, 18);
    g.generateTexture(key, 64, 80);
    g.destroy();
  }

  private drawPlayerDuckTexture(): void {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.16).fillEllipse(32, 76, 46, 8);
    g.fillStyle(0x6f4527).fillRect(16, 30, 36, 10).fillRect(16, 40, 8, 8).fillRect(44, 40, 8, 8);
    g.fillStyle(0xd79b66).fillRect(24, 38, 20, 16);
    g.fillStyle(0xffffff).fillRect(31, 42, 5, 4).fillRect(42, 42, 5, 4);
    g.fillStyle(0x203b62).fillRect(33, 44, 2, 2).fillRect(44, 44, 2, 2);
    g.fillStyle(0x2f9fc6).fillRect(14, 54, 42, 14);
    g.fillStyle(0x65cfe3).fillRect(20, 56, 30, 4);
    g.fillStyle(0xd79b66).fillRect(6, 56, 10, 12).fillRect(56, 56, 7, 12);
    g.fillStyle(0x2f66b1).fillRect(18, 66, 32, 10);
    g.fillStyle(0x2f241b).fillRect(13, 74, 18, 5).fillRect(39, 74, 17, 5);
    g.generateTexture('playerDuck', 64, 80);
    g.destroy();
  }

  private createMonsterTexture(): void {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.18).fillEllipse(26, 53, 42, 8);
    g.fillStyle(0x3f2a83).fillRect(8, 12, 36, 34);
    g.fillStyle(0x7f55df).fillRect(4, 20, 44, 22);
    g.fillStyle(0x5b3bb0).fillRect(10, 32, 32, 12);
    g.fillStyle(0xffffff).fillRect(14, 21, 8, 8).fillRect(30, 21, 8, 8);
    g.fillStyle(0x1b2936).fillRect(17, 24, 4, 4).fillRect(33, 24, 4, 4);
    g.fillStyle(0xffd45a).fillRect(14, 44, 6, 8).fillRect(30, 44, 6, 8);
    g.generateTexture('monster', 52, 56);
    g.destroy();
  }

  private createCoinTexture(): void {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.14).fillEllipse(18, 31, 24, 6);
    g.fillStyle(0xf3a712).fillCircle(18, 18, 14);
    g.fillStyle(0xffdf6e).fillCircle(18, 16, 10);
    g.fillStyle(0xb66b00).fillRect(16, 8, 4, 18);
    g.fillStyle(0xffffff, 0.65).fillRect(10, 10, 5, 4);
    g.generateTexture('coin', 36, 36);
    g.destroy();
  }

  private createHeartTexture(): void {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.16).fillEllipse(18, 35, 24, 6);
    g.fillStyle(0xe84d5b).fillCircle(12, 13, 8).fillCircle(24, 13, 8);
    g.fillStyle(0xe84d5b).fillTriangle(5, 16, 31, 16, 18, 34);
    g.fillStyle(0xff8aa0).fillCircle(11, 11, 3);
    g.fillStyle(0xffffff, 0.72).fillRect(15, 18, 6, 2).fillRect(17, 16, 2, 6);
    g.generateTexture('heart', 36, 40);
    g.destroy();
  }

  private createCrateTexture(): void {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.18).fillEllipse(32, 58, 54, 8);
    g.fillStyle(0x8b5a2b).fillRect(6, 10, 50, 46);
    g.fillStyle(0xd19045).fillRect(10, 14, 42, 38);
    g.fillStyle(0xf0b86b).fillRect(12, 16, 38, 8);
    g.lineStyle(4, 0x67401d).strokeRect(8, 12, 46, 42);
    g.lineStyle(3, 0x67401d).lineBetween(11, 14, 52, 52).lineBetween(52, 14, 11, 52);
    g.generateTexture('crate', 64, 64);
    g.destroy();
  }

  private createBarrierTexture(): void {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.18).fillEllipse(34, 64, 56, 8);
    g.fillStyle(0x39495e).fillRect(16, 14, 8, 50).fillRect(46, 14, 8, 50);
    g.fillStyle(0xf4d35e).fillRect(9, 18, 54, 14).fillRect(9, 42, 54, 14);
    g.fillStyle(0x1d2a36).fillRect(9, 32, 54, 6).fillRect(9, 56, 54, 6);
    g.fillStyle(0xe85d75).fillRect(14, 20, 10, 10).fillRect(36, 44, 10, 10);
    g.generateTexture('barrier', 72, 72);
    g.destroy();
  }

  private createOverheadFenceTexture(): void {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.16).fillEllipse(48, 92, 82, 8);
    g.fillStyle(0x6f4427).fillRect(6, 10, 84, 12).fillRect(6, 30, 84, 12);
    g.fillStyle(0xb5783f).fillRect(8, 12, 80, 6).fillRect(8, 32, 80, 6);
    g.fillStyle(0x4a2c1a).fillRect(14, 6, 8, 54).fillRect(72, 6, 8, 54);
    g.fillStyle(0x8b5a2b).fillRect(16, 8, 4, 50).fillRect(74, 8, 4, 50);
    g.fillStyle(0xffd45a).fillRect(28, 18, 8, 4).fillRect(54, 36, 8, 4);
    g.generateTexture('overheadFence', 96, 96);
    g.destroy();
  }

  private createSpikesTexture(): void {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.16).fillEllipse(35, 58, 62, 8);
    g.fillStyle(0x2d3b4d).fillRect(5, 50, 62, 8);
    g.fillStyle(0xbfc8d6);
    for (let x = 7; x < 62; x += 13) {
      g.fillTriangle(x, 50, x + 7, 14, x + 14, 50);
    }
    g.fillStyle(0xffffff, 0.55);
    for (let x = 13; x < 62; x += 13) {
      g.fillTriangle(x, 24, x + 2, 42, x - 5, 48);
    }
    g.generateTexture('spikes', 72, 64);
    g.destroy();
  }

  private createGroundTexture(): void {
    const g = this.add.graphics();
    g.fillStyle(0x3f9b3b).fillRect(0, 0, 128, 16);
    g.fillStyle(0x62c84f).fillRect(0, 0, 128, 6);
    g.fillStyle(0x2f7f32);
    for (let x = 0; x < 128; x += 16) {
      g.fillRect(x + 2, 6, 8, 4);
      g.fillRect(x + 11, 11, 5, 5);
    }

    g.fillStyle(0x8a5a34).fillRect(0, 16, 128, 80);
    for (let y = 20; y < 92; y += 16) {
      for (let x = 0; x < 128; x += 16) {
        const shade = (x / 16 + y / 16) % 3;
        g.fillStyle(shade === 0 ? 0x6d4428 : shade === 1 ? 0x9b6a40 : 0x7d4f2f).fillRect(x, y, 16, 16);
        g.fillStyle(0x4f321f, 0.28).fillRect(x, y + 14, 16, 2);
      }
    }
    g.generateTexture('ground', 128, 96);
    g.destroy();
  }

  private createForegroundTexture(): void {
    const g = this.add.graphics();
    g.fillStyle(0x246f2d).fillRect(0, 24, 128, 10);
    g.fillStyle(0x4fbf4d);
    for (let x = 0; x < 128; x += 12) {
      g.fillRect(x + 2, 10, 4, 14);
      g.fillRect(x + 7, 16, 5, 8);
    }
    g.fillStyle(0x6f6f70).fillRect(58, 20, 18, 8).fillRect(102, 22, 14, 6);
    g.fillStyle(0xffd45a).fillRect(30, 12, 5, 5).fillRect(92, 10, 5, 5);
    g.generateTexture('foreground', 128, 34);
    g.destroy();
  }

  private createSunTexture(): void {
    const g = this.add.graphics();
    g.fillStyle(0xffd94f).fillCircle(32, 32, 24);
    g.fillStyle(0xffef8a).fillCircle(32, 32, 17);
    g.fillStyle(0xffbd2e).fillRect(30, 0, 4, 12).fillRect(30, 52, 4, 12);
    g.fillRect(0, 30, 12, 4).fillRect(52, 30, 12, 4);
    g.fillRect(8, 8, 8, 8).fillRect(48, 8, 8, 8).fillRect(8, 48, 8, 8).fillRect(48, 48, 8, 8);
    g.fillStyle(0xffffff, 0.5).fillRect(24, 18, 12, 6);
    g.generateTexture('sun', 64, 64);
    g.destroy();
  }

  private createBackdropTextures(): void {
    const sky = this.add.graphics();
    sky.fillStyle(0x7cc9ff).fillRect(0, 0, 256, 256);
    sky.fillStyle(0x9edbff).fillRect(0, 112, 256, 144);
    sky.generateTexture('sky', 256, 256);
    sky.destroy();

    const clouds = this.add.graphics();
    clouds.fillStyle(0xffffff, 0.92).fillRect(20, 24, 30, 12).fillRect(50, 14, 46, 18).fillRect(96, 26, 34, 10);
    clouds.fillStyle(0xdff5ff, 0.86).fillRect(40, 36, 78, 7);
    clouds.fillStyle(0xffffff, 0.86).fillRect(178, 58, 34, 13).fillRect(212, 48, 54, 18).fillRect(266, 62, 30, 9);
    clouds.fillStyle(0xdff5ff, 0.8).fillRect(198, 70, 70, 7);
    clouds.fillStyle(0xffffff, 0.78).fillRect(362, 84, 42, 12).fillRect(404, 74, 46, 16).fillRect(450, 88, 36, 8);
    clouds.generateTexture('clouds', 520, 110);
    clouds.destroy();

    const hills = this.add.graphics();
    hills.fillStyle(0x6fc15d).fillRect(0, 96, 360, 36);
    hills.fillStyle(0x4a9b4d).fillRect(0, 82, 64, 14).fillRect(64, 68, 64, 28).fillRect(128, 84, 58, 12);
    hills.fillStyle(0x58ad52).fillRect(188, 76, 76, 20).fillRect(264, 58, 64, 38).fillRect(328, 86, 32, 10);
    hills.fillStyle(0x7b4b2b).fillRect(38, 74, 14, 58).fillRect(278, 58, 16, 74);
    hills.fillStyle(0x245f2e).fillRect(18, 52, 54, 24).fillRect(30, 34, 34, 18);
    hills.fillStyle(0x2f7f35).fillRect(256, 34, 58, 28).fillRect(270, 18, 36, 18);
    hills.fillStyle(0xb88a4a).fillRect(104, 106, 16, 12).fillRect(222, 100, 18, 16);
    hills.generateTexture('hills', 360, 132);
    hills.destroy();
  }
}
