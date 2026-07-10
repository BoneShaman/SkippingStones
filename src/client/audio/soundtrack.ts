import type { Scene, Sound } from 'phaser';

/**
 * Phaser Sound Manager soundtrack — hopeful cosy chillhop loop.
 * Load in Preloader; unlock on first gesture; persists across scenes.
 */

const KEY = 'cosy-chill-v2';
let music: Sound.BaseSound | null = null;
let wantedOn = true;

export function preloadSoundtrack(scene: Scene): void {
  if (!scene.cache.audio.exists(KEY)) {
    scene.load.audio(KEY, '/assets/audio/cosy-chill.mp3');
  }
}

export function ensureSoundtrack(scene: Scene): void {
  if (!scene.cache.audio.exists(KEY)) return;
  if (!music) {
    music = scene.sound.add(KEY, { loop: true, volume: 0 });
  }
}

export function playSoundtrack(scene: Scene): void {
  ensureSoundtrack(scene);
  if (!music || !wantedOn) return;

  const start = () => {
    if (!music) return;
    if (!music.isPlaying) music.play();
    scene.tweens.add({
      targets: music,
      volume: 0.4,
      duration: 1800,
      ease: 'Sine.easeOut',
    });
  };

  if (scene.sound.locked) {
    scene.sound.once('unlocked', start);
  } else {
    start();
  }
}

export async function setSoundtrackEnabled(
  scene: Scene,
  on: boolean
): Promise<boolean> {
  wantedOn = on;
  ensureSoundtrack(scene);

  if (!music) return false;

  if (on) {
    const start = () => {
      if (!music) return;
      if (music.isPaused) music.resume();
      else if (!music.isPlaying) music.play();
      scene.tweens.add({ targets: music, volume: 0.4, duration: 700 });
    };
    if (scene.sound.locked) {
      scene.sound.once('unlocked', start);
    } else {
      start();
    }
  } else {
    scene.tweens.add({
      targets: music,
      volume: 0,
      duration: 500,
      onComplete: () => music?.pause(),
    });
  }
  return on;
}

export function isSoundtrackOn(): boolean {
  return wantedOn;
}

export function softUiBlip(scene: Scene, freq = 420): void {
  try {
    const ctx = (
      scene.sound as unknown as { context?: AudioContext }
    ).context;
    if (!ctx || !wantedOn) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.value = freq;
    osc.type = 'sine';
    g.gain.value = 0.035;
    osc.connect(g);
    g.connect(ctx.destination);
    const t = ctx.currentTime;
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.start(t);
    osc.stop(t + 0.15);
  } catch {
    // ignore
  }
}
