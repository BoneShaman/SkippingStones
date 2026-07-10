import type { Scene, Sound } from 'phaser';

/**
 * Phaser Sound Manager soundtrack — standard approach for Phaser games.
 * Load audio in Preloader, unlock on first gesture, loop globally across scenes.
 */

const KEY = 'chill-loop';
let music: Sound.BaseSound | null = null;
let wantedOn = true;

export function preloadSoundtrack(scene: Scene): void {
  if (!scene.cache.audio.exists(KEY)) {
    scene.load.audio(KEY, '/assets/audio/chill-loop.mp3');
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
      volume: 0.42,
      duration: 1600,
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
      if (!music.isPlaying) music.play();
      scene.tweens.add({ targets: music, volume: 0.42, duration: 600 });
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
      duration: 400,
      onComplete: () => music?.pause(),
    });
  }
  return on;
}

export function isSoundtrackOn(): boolean {
  return wantedOn;
}

export function softUiBlip(scene: Scene, freq = 420): void {
  // Lightweight synth blip via WebAudio if available — optional polish
  try {
    const ctx = (
      scene.sound as unknown as { context?: AudioContext }
    ).context;
    if (!ctx || !wantedOn) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.value = freq;
    osc.type = 'sine';
    g.gain.value = 0.04;
    osc.connect(g);
    g.connect(ctx.destination);
    const t = ctx.currentTime;
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    osc.start(t);
    osc.stop(t + 0.16);
  } catch {
    // ignore
  }
}
