import { Scene } from 'phaser';

export class Boot extends Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    // Procedural game — no boot assets required
  }

  create() {
    this.scene.start('Preloader');
  }
}
