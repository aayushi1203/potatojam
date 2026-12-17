// This component shows one pad for each gesture with the chord it plays.
// In edit mode each pad lets you pick a preset chord, a single note, or your own list of notes.
// Changes take effect right away.

import { memo, useState } from "react";
import ThreeFingersIcon from "./ThreeFingersIcon";
import { GESTURES } from "../lib/gestureTracker";
import { CHORDS, DEFAULT_MAPPING, SINGLE_NOTES, chordName, parseNotes, MAX_NOTES } from "../lib/chords";
import { startChord, unlockAudio } from "../lib/audio";

// The emoji and a friendlier name for each gesture
const GESTURE_INFO = {
  fist: { emoji: "✊", label: "Fist" },
  open_palm: { emoji: "✋", label: "Open palm" },
  pointing_up: { emoji: "☝️", label: "Pointing up" },
  thumb_up: { emoji: "👍", label: "Thumbs up" },
  thumb_down: { emoji: "👎", label: "Thumbs down" },
  victory: { emoji: "✌️", label: "Victory" },
  ok: { emoji: "👌", label: "OK" },
  three_fingers: { emoji: <ThreeFingersIcon />, label: "Three fingers" },
};

// Works out which kind of choice a list of notes is, so the dropdown shows the right option
function modeFor(notes) {
  if (CHORDS[chordName(notes)]) return chordName(notes);
  if (notes.length === 1) return "single";
  return "custom";
}

// Plays the notes for a moment with the chosen instrument so the user can hear their choice
function preview(notes, instrument) {
  unlockAudio();
  const stop = startChord(notes, instrument);
  setTimeout(stop, 800);
}

// The controls inside a pad in edit mode
function PadEditor({ notes, instrument, onChange }) {
  const [mode, setMode] = useState(modeFor(notes));

  // What's in the custom notes box. We keep it separate from the mapping so the user can type
  // freely, and we only update the mapping once what they typed is valid
  const [text, setText] = useState(notes.join(" "));
  const [error, setError] = useState("");

  const handleModeChange = (value) => {
    setMode(value);
    setError("");
    if (value === "single") {
      onChange([notes[0]]);
    } else if (value === "custom") {
      setText(notes.join(" "));
    } else {
      onChange(CHORDS[value]);
    }
  };

  const handleTextChange = (value) => {
    setText(value);
    const parsed = parseNotes(value);
    if (parsed) {
      setError("");
      onChange(parsed);
    } else {
      setError(`Use 1-${MAX_NOTES} notes like C4 E4 G4. Sharps are F#3, flats are Bb2.`);
    }
  };

  return (
    <div className="pad-edit">
      <select value={mode} onChange={(e) => handleModeChange(e.target.value)} aria-label="Sound">
        <optgroup label="Chords">
          {Object.keys(CHORDS).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </optgroup>
        <option value="single">Single note</option>
        <option value="custom">Custom notes</option>
      </select>

      {mode === "single" && (
        <select value={notes[0]} onChange={(e) => onChange([e.target.value])} aria-label="Note">
          {/* If the note isn't in our list (like a saved C2), we still show it */}
          {!SINGLE_NOTES.includes(notes[0]) && <option value={notes[0]}>{notes[0]}</option>}
          {SINGLE_NOTES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      )}

      {mode === "custom" && (
        <>
          <input
            value={text}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="C4 E4 G4"
            aria-label="Notes"
          />
          {error && <div className="error">{error}</div>}
        </>
      )}

      <button onClick={() => preview(notes, instrument)}>Listen</button>
    </div>
  );
}

// memo means the pads only re-render when the mapping or instrument changes,
// not every time a chord plays, which keeps the page smooth while you're playing
function MappingPanel({ mapping, instrument, onChange, signedIn, onSave, saveStatus }) {
  const [editing, setEditing] = useState(false);

  // Changing the key makes React rebuild the pads, which we need after a reset
  // so each pad's dropdown and text box start over from the new mapping
  const [resetCount, setResetCount] = useState(0);

  const reset = () => {
    onChange(DEFAULT_MAPPING);
    setResetCount(resetCount + 1);
  };

  return (
    <section>
      <div className="pads-header">
        <h2>Your gestures</h2>
        <div className="actions">
          {saveStatus && <span className="hint">{saveStatus}</span>}
          {editing && <button onClick={reset}>Reset to defaults</button>}
          {editing && signedIn && (
            <button className="primary" onClick={onSave} disabled={saveStatus === "Saving..."}>
              Save sounds
            </button>
          )}
          <button onClick={() => setEditing(!editing)}>{editing ? "Done" : "Change sounds"}</button>
        </div>
      </div>

      <div className="pads" key={resetCount}>
        {GESTURES.map((gesture) => {
          const notes = mapping[gesture] || DEFAULT_MAPPING[gesture];
          const info = GESTURE_INFO[gesture] || { emoji: "✋", label: gesture };
          return (
            <div key={gesture} className="pad">
              <div className="emoji" aria-hidden="true">{info.emoji}</div>
              <div className="label">{info.label}</div>
              <div className="pad-chord">{chordName(notes)}</div>
              {editing && (
                <PadEditor
                  notes={notes}
                  instrument={instrument}
                  onChange={(newNotes) => onChange({ ...mapping, [gesture]: newNotes })}
                />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default memo(MappingPanel);
