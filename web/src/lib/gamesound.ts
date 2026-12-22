// Typing-game sounds made with the Web Audio API, so there are no sound files.
import type { GameEvent } from './typegame';

export type SoundName = 'hit' | 'kill' | 'combo5' | 'combo10' | 'typo' | 'crash' | 'over';
export interface GameSound { play(name: SoundName): void; on(): boolean; setOn(on: boolean): void }

const KEY = 'game.sound';
// Notes play one after another; `to` slides the pitch over the length of the note.
interface Note { wave: OscillatorType; from: number; to?: number; length: number; gain: number }
const notes = (wave: OscillatorType, length: number, gain: number, ...pitches: number[]): Note[] => pitches.map((from) => ({ wave, from, length, gain }));
const SOUNDS: Record<SoundName, Note[]> = {
  hit: notes('square', 0.04, 0.03, 880),
  kill: [{ wave: 'sawtooth', from: 220, to: 55, length: 0.25, gain: 0.08 }],
  combo5: notes('triangle', 0.09, 0.08, 660, 880),
  combo10: notes('triangle', 0.09, 0.08, 880, 1175),
  typo: notes('square', 0.1, 0.04, 110),
  crash: [{ wave: 'sawtooth', from: 90, to: 40, length: 0.35, gain: 0.1 }],
  over: notes('triangle', 0.18, 0.08, 440, 330, 220),
};

export function soundsFor(e: GameEvent): SoundName[] {
  if (e.type === 'kill') return e.combo === 5 ? ['kill', 'combo5'] : e.combo === 10 ? ['kill', 'combo10'] : ['kill'];
  if (e.type === 'crash') return e.last ? ['crash', 'over'] : ['crash'];
  return [e.type];
}

export function createSound(makeContext: () => AudioContext = () => new AudioContext()): GameSound {
  let context: AudioContext | null | undefined; // null: this browser has none, do not try again
  const on = () => localStorage.getItem(KEY) !== 'off';
  return {
    on,
    setOn(value) { if (value) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'off'); },
    play(name) {
      if (!on() || context === null) return;
      try {
        context ??= makeContext();
        if (context.state === 'suspended') context.resume().catch(() => {});
        let start = context.currentTime;
        for (const note of SOUNDS[name]) {
          const oscillator = context.createOscillator();
          const volume = context.createGain();
          const end = start + note.length;
          oscillator.type = note.wave;
          oscillator.frequency.setValueAtTime(note.from, start);
          if (note.to) oscillator.frequency.exponentialRampToValueAtTime(note.to, end);
          volume.gain.setValueAtTime(note.gain, start);
          volume.gain.exponentialRampToValueAtTime(0.0001, end);
          oscillator.connect(volume).connect(context.destination);
          oscillator.start(start);
          oscillator.stop(end);
          start = end;
        }
      } catch {
        context = null;
      }
    },
  };
}
