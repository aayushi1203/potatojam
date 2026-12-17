// This component lists the recordings saved to the user's account,
// with a button to play each one and a button to delete it.

import { INSTRUMENTS } from "../lib/audio";
import { formatTime } from "../lib/recording";

// Turns the backend's createdAt timestamp into something short like "Dec 16, 2:05 PM"
function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function SavedRecordings({ items, status, busyId, onPlay, onDelete }) {
  return (
    <section className="panel">
      <h2>Saved recordings</h2>

      {status && <p className="hint">{status}</p>}

      {!status && items.length === 0 && (
        <p className="hint">Nothing saved yet. Record something, give it a title and press Save.</p>
      )}

      {items.length > 0 && (
        <ul className="saved-list">
          {items.map((item) => (
            <li key={item.compositionId}>
              <div className="saved-info">
                <span className="saved-title">{item.title || "Untitled"}</span>
                <span className="hint">
                  {formatTime(item.durationMs || 0)} on {(INSTRUMENTS[item.instrument]?.label || item.instrument || "piano").toLowerCase()}, {formatDate(item.createdAt)}
                </span>
              </div>
              <div className="saved-actions">
                <button onClick={() => onPlay(item)} disabled={busyId === item.compositionId}>
                  Play
                </button>
                <button
                  className="text-btn danger"
                  onClick={() => onDelete(item)}
                  disabled={busyId === item.compositionId}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
