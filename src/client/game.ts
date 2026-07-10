import { Boot } from './scenes/Boot';
import { Hub } from './scenes/Hub';
import { NatureWalkSession } from './scenes/NatureWalkSession';
import { PaintSession } from './scenes/PaintSession';
import { SessionReport } from './scenes/SessionReport';
import { ShellSession } from './scenes/ShellSession';
import * as Phaser from 'phaser';
import { AUTO, Game } from 'phaser';
import { Preloader } from './scenes/Preloader';

const config: Phaser.Types.Core.GameConfig = {
  type: AUTO,
  parent: 'game-container',
  backgroundColor: '#1a3a42',
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 1024,
    height: 768,
  },
  scene: [
    Boot,
    Preloader,
    Hub,
    PaintSession,
    ShellSession,
    NatureWalkSession,
    SessionReport,
  ],
};

const StartGame = (parent: string) => {
  return new Game({ ...config, parent });
};

document.addEventListener('DOMContentLoaded', () => {
  StartGame('game-container');
});
