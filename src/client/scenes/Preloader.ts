import { Scene } from 'phaser';

export class Preloader extends Scene {
  constructor() {
    super('Preloader');
  }

  create() {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor(0x1a3a42);
    this.add
      .text(width / 2, height / 2, 'Opening the centre…', {
        fontFamily: 'Fraunces, Georgia, serif',
        fontSize: '28px',
        color: '#e8f4f2',
      })
      .setOrigin(0.5);

    this.time.delayedCall(280, () => {
      this.scene.start('Hub');
    });
  }
}
