import { Scene } from 'phaser';
import { preloadSoundtrack } from '../audio/soundtrack';

export class Preloader extends Scene {
  constructor() {
    super('Preloader');
  }

  preload() {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(0x1a3a42);
    const label = this.add
      .text(width / 2, height / 2, 'Opening the centre…', {
        fontFamily: 'Fraunces, Georgia, serif',
        fontSize: '28px',
        color: '#e8f4f2',
      })
      .setOrigin(0.5);

    preloadSoundtrack(this);

    this.load.on('complete', () => {
      label.setText('Ready');
    });
  }

  create() {
    this.scene.start('Hub');
  }
}
