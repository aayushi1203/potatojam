// This component has the record and replay buttons and shows what's been recorded.
// The recording itself lives in App, this just shows it and calls the functions it's given.

import { chordName } from "../lib/chords";
import { INSTRUMENTS } from "../lib/audio";
import { formatTime } from "../lib/recording";

export default function RecorderControls({
  isRecording,
  isReplaying,
  recording,
  onStartRecording,
  onStopRecording,
  onReplay,
  onStopReplay,
  signedIn,
  onSave,
  saveStatus,
  onTitleChange,
}) {
  const hasRecording = recording.events.length > 0;
  const instrumentLabel = INSTRUMENTS[recording.instrument]?.label || recording.instrument;

  // One line that says what's going on right now
  let summary = "Press Record, then play some gestures.";
  if (isRecording) summary = "Recording. Play some gestures, then press Stop.";
  else if (isReplaying) summary = "Replaying your recording.";
  else if (hasRecording) {
    summary = `${recording.events.length} chords, ${formatTime(recording.durationMs)} long, on ${instrumentLabel.toLowerCase()}`;
  }

  return (
    <section className="panel">
      <h2>Recorder</h2>

      <div className="recorder-buttons">
        {isRecording ? (
          <button className="record-btn on" onClick={onStopRecording}>
            <span className="rec-dot" aria-hidden="true" />
            Stop recording
          </button>
        ) : (
          <button className="record-btn" onClick={onStartRecording} disabled={isReplaying}>
            Record
          </button>
        )}

        {isReplaying ? (
          <button className="replay-btn on" onClick={onStopReplay}>
            Stop replay
          </button>
        ) : (
          <button className="replay-btn" onClick={onReplay} disabled={!hasRecording || isRecording}>
            Replay
          </button>
        )}
      </div>

      <p className="recorder-summary">{summary}</p>

      {/* Saving needs an account, so signed-out users get a hint instead */}
      {hasRecording && !isRecording && (
        <div className="save-row">
          {signedIn ? (
            <>
              <input
                value={recording.title}
                onChange={(e) => onTitleChange(e.target.value)}
                maxLength={100}
                aria-label="Recording title"
                placeholder="Untitled"
              />
              <button className="primary" onClick={onSave} disabled={saveStatus === "Saving..."}>
                Save
              </button>
            </>
          ) : (
            <span className="hint">Sign in to save this recording.</span>
          )}
        </div>
      )}
      {saveStatus && <p className="hint">{saveStatus}</p>}

      {/* The chords in the recording, in order, with when each started and how long it was held */}
      {hasRecording && (
        <ol className="event-list">
          {recording.events.map((event, i) => (
            <li key={i}>
              <span className="time">{formatTime(event.t)}</span>
              <span>{chordName(event.notes)}</span>
              <span className="held">{(event.durMs / 1000).toFixed(1)}s</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
