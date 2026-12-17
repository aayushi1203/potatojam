// This file lists the chords the app can play and which gesture plays which chord by default.

// Each chord is a list of note names, which is the format the backend uses.
// The letter is the note, # or b makes it sharp or flat, and the number is the octave (C4 is middle C)
export const CHORDS = {
  C: ["C4", "E4", "G4"],
  Dm: ["D4", "F4", "A4"],
  Em: ["E4", "G4", "B4"],
  F: ["F4", "A4", "C5"],
  G: ["G4", "B4", "D5"],
  Am: ["A4", "C5", "E5"],
  Bdim: ["B4", "D5", "F5"],
  D: ["D4", "F#4", "A4"],
  E: ["E4", "G#4", "B4"],
  A: ["A4", "C#5", "E5"],
  Cmaj7: ["C4", "E4", "G4", "B4"],
  G7: ["G4", "B4", "D5", "F5"],
};

// The notes each gesture plays until the user changes them in the mapping panel.
// This is the same shape the backend's /mappings route uses: gesture name to a list of notes.
// The first 7 are the chords of C major and G7 also fits in C major,
// so any order of gestures sounds good together
export const DEFAULT_MAPPING = {
  fist: CHORDS.C,
  open_palm: CHORDS.F,
  pointing_up: CHORDS.G,
  thumb_up: CHORDS.Am,
  thumb_down: CHORDS.Dm,
  victory: CHORDS.Em,
  ok: CHORDS.Bdim,
  three_fingers: CHORDS.G7,
};

// Finds the chord name for a list of notes, like ["C4","E4","G4"] → "C".
// If the notes aren't one of our chords, we just show the notes themselves
export function chordName(notes) {
  const match = Object.keys(CHORDS).find((name) => CHORDS[name].join() === notes.join());
  return match || notes.join(" ");
}

// A note name the backend accepts: a letter, an optional # or b, and an octave 0-8, like C4 or F#3
const NOTE_PATTERN = /^[A-G][#b]?[0-8]$/;

export function isValidNote(note) {
  return NOTE_PATTERN.test(note);
}

// The backend allows 1 to 10 notes per gesture
export const MAX_NOTES = 10;

// Turns what the user typed, like "c4 e4, g4", into ["C4","E4","G4"].
// It returns null if anything is wrong so the panel can show an error
export function parseNotes(text) {
  const notes = text
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((n) => n.charAt(0).toUpperCase() + n.slice(1));
  if (notes.length === 0 || notes.length > MAX_NOTES) return null;
  if (!notes.every(isValidNote)) return null;
  return notes;
}

// The single notes the dropdown offers, from C3 to B5 (the 3 octaves around middle C)
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const SINGLE_NOTES = [3, 4, 5].flatMap((octave) => NOTE_NAMES.map((n) => n + octave));
