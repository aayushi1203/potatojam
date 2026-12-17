// This file plays chords with the Web Audio API.
// Every note is made by an oscillator, so there are no sound files to load.

let ctx = null;
let master = null;

// Browsers only allow sound after the user clicks something,
// so we create (or resume) the audio context from a click
export function unlockAudio() {
  if (!ctx) {
    ctx = new AudioContext();

    // Everything goes through one volume control and a compressor
    // so several notes at once don't get too loud or crackle
    const compressor = ctx.createDynamicsCompressor();
    master = ctx.createGain();
    master.gain.value = 0.6;
    master.connect(compressor);
    compressor.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
}

// How many semitones each note letter is above C
const SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// Turns a note name like "C4", "F#3" or "Bb2" into its frequency in Hz.
// We work out its MIDI number first (C4 is 60) and A4 is 440 Hz
export function noteToFreq(note) {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(note);
  if (!match) return null;
  const [, letter, accidental, octave] = match;
  const shift = accidental === "#" ? 1 : accidental === "b" ? -1 : 0;
  const midi = (Number(octave) + 1) * 12 + SEMITONES[letter] + shift;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// The instruments the user can pick. Each one is a recipe for how a note is made:
//   layers: the oscillators that make up one note. type is the wave shape and ratio multiplies
//           the note's frequency (2 is one octave up), with level as its volume
//   attack: seconds to fade in, decay: seconds to drop to the sustain level,
//   sustain: how loud the note stays while held (1 is full), release: seconds to fade out
//   filter: optional cutoff in Hz that softens bright waves like sawtooth
//   vibrato: optional wobble in pitch, rate is wobbles per second and depth is how far
//            the pitch moves (0.006 is 0.6% of the note's frequency)
export const INSTRUMENTS = {
  piano: {
    label: "Piano",
    layers: [
      { type: "triangle", ratio: 1, level: 1 },
      { type: "sine", ratio: 2, level: 0.3 },
    ],
    attack: 0.01, decay: 0.8, sustain: 0.35, release: 0.4,
  },
  organ: {
    label: "Organ",
    layers: [
      { type: "sine", ratio: 1, level: 1 },
      { type: "sine", ratio: 2, level: 0.5 },
      { type: "sine", ratio: 3, level: 0.25 },
    ],
    attack: 0.03, decay: 0.1, sustain: 1, release: 0.15,
  },
  synth: {
    label: "Synth",
    layers: [
      { type: "sawtooth", ratio: 1, level: 1 },
      { type: "sawtooth", ratio: 1.005, level: 0.7 },
    ],
    attack: 0.05, decay: 0.3, sustain: 0.7, release: 0.5,
    filter: 1800,
  },
  violin: {
    label: "Violin",
    layers: [
      { type: "sawtooth", ratio: 1, level: 1 },
      { type: "sawtooth", ratio: 2, level: 0.15 },
    ],
    attack: 0.18, decay: 0.4, sustain: 0.85, release: 0.35,
    filter: 2600,
    vibrato: { rate: 5.5, depth: 0.006 },
  },
  bell: {
    label: "Bell",
    layers: [
      { type: "sine", ratio: 1, level: 1 },
      { type: "sine", ratio: 2.76, level: 0.4 },
      { type: "sine", ratio: 5.4, level: 0.15 },
    ],
    attack: 0.005, decay: 1.5, sustain: 0.1, release: 1.2,
  },
};

export const DEFAULT_INSTRUMENT = "piano";

// Starts a chord and keeps it sounding until the stop function it returns is called.
// This is how a chord lasts as long as the user holds the gesture
export function startChord(notes, instrument = DEFAULT_INSTRUMENT) {
  if (!ctx) return () => {};

  // If the instrument name isn't one we know (like from an old recording), we use piano
  const sound = INSTRUMENTS[instrument] || INSTRUMENTS[DEFAULT_INSTRUMENT];
  const now = ctx.currentTime;
  const parts = [];

  // Every note's volume is split by the number of notes and layers so chords aren't too loud
  const layerTotal = sound.layers.reduce((sum, layer) => sum + layer.level, 0);

  for (const note of notes) {
    const freq = noteToFreq(note);
    if (!freq) continue;

    // One volume envelope per note, shared by all its layers
    const env = ctx.createGain();
    const peak = 0.3 / notes.length;
    env.gain.setValueAtTime(0, now);
    env.gain.linearRampToValueAtTime(peak, now + sound.attack);
    env.gain.setTargetAtTime(peak * sound.sustain, now + sound.attack, sound.decay / 3);

    // The filter goes between the note and the speakers if this instrument has one
    let output = env;
    if (sound.filter) {
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = sound.filter;
      env.connect(filter);
      output = filter;
    }
    output.connect(master);

    // For vibrato, a slow oscillator (the LFO) pushes the pitch up and down a little.
    // Its depth starts at 0 and grows, since a violinist adds vibrato after the note starts
    let vibratoDepth = null;
    if (sound.vibrato) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = sound.vibrato.rate;
      vibratoDepth = ctx.createGain();
      vibratoDepth.gain.setValueAtTime(0, now);
      vibratoDepth.gain.linearRampToValueAtTime(freq * sound.vibrato.depth, now + 0.4);
      lfo.connect(vibratoDepth);
      lfo.start(now);
      parts.push(lfo);
    }

    for (const layer of sound.layers) {
      const osc = ctx.createOscillator();
      const level = ctx.createGain();
      osc.type = layer.type;
      osc.frequency.value = freq * layer.ratio;
      if (vibratoDepth) vibratoDepth.connect(osc.frequency);
      level.gain.value = layer.level / layerTotal;
      osc.connect(level);
      level.connect(env);
      osc.start(now);
      parts.push(osc);
    }
    parts.push(env);
  }

  // Calling stop fades every note out over the instrument's release time so it doesn't click
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    const end = ctx.currentTime;
    for (const part of parts) {
      if (part instanceof GainNode) {
        part.gain.cancelScheduledValues(end);
        part.gain.setValueAtTime(part.gain.value, end);
        part.gain.setTargetAtTime(0, end, sound.release / 4);
      } else {
        part.stop(end + sound.release + 0.1);
      }
    }
  };
}
