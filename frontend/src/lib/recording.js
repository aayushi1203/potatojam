// This file has the rules for recordings and the code that plays one back.
//
// A recording uses the same format as the backend's POST /compositions route:
//   {
//     v: 1, title: "My jam", instrument: "piano", durationMs: 15230,
//     events: [{ t: 0, gesture: "fist", notes: ["C4","E4","G4"], durMs: 500 }, ...]
//   }
// t is milliseconds since the recording started and durMs is how long the chord was held

import { startChord } from "./audio";

// The backend allows up to 5 minutes and 5000 events per recording.
// DynamoDB items can be at most 400 KB though, and each event is around 80 bytes of JSON,
// so we stop at 2000 events (about 160 KB) to stay safely under that
export const MAX_DURATION_MS = 300000;
export const MAX_EVENTS = 2000;

// A new, empty recording with the backend's default title and instrument
export function newRecording() {
  return { v: 1, title: "Untitled", instrument: "piano", durationMs: 0, events: [] };
}

// Plays a recording back: each chord starts at its t and is held for its durMs.
// onEvent(event) is called as each chord starts, onEventEnd() as each one ends,
// and onDone() when it finishes. It returns a cancel function that stops the playback early
export function replayRecording(recording, onEvent, onDone, onEventEnd = () => {}) {
  const timers = [];
  const stopFns = [];

  for (const event of recording.events) {
    timers.push(
      setTimeout(() => {
        // Each recording plays with the instrument it was recorded with
        const stop = startChord(event.notes, recording.instrument);
        stopFns.push(stop);
        onEvent(event);
        timers.push(
          setTimeout(() => {
            stop();
            onEventEnd(event);
          }, event.durMs),
        );
      }, event.t),
    );
  }

  // We finish a little after the end so the last chord has time to fade out
  timers.push(setTimeout(onDone, recording.durationMs + 400));

  return () => {
    timers.forEach(clearTimeout);
    stopFns.forEach((stop) => stop());
  };
}

// Turns milliseconds into m:ss so it's easy to read, like 1:05
export function formatTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}
