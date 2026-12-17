// This is the main page. It holds the state that the components share.

import { useCallback, useEffect, useRef, useState } from "react";
import GestureCamera from "./components/GestureCamera";
import RecorderControls from "./components/RecorderControls";
import MappingPanel from "./components/MappingPanel";
import LoginForm from "./components/LoginForm";
import SavedRecordings from "./components/SavedRecordings";
import { GESTURES } from "./lib/gestureTracker";
import { getSignedInEmail, signOut } from "./lib/auth";
import * as api from "./lib/api";
import { DEFAULT_MAPPING, chordName, isValidNote, MAX_NOTES } from "./lib/chords";
import { DEFAULT_INSTRUMENT, INSTRUMENTS, startChord, unlockAudio } from "./lib/audio";
import { MAX_DURATION_MS, MAX_EVENTS, newRecording, replayRecording } from "./lib/recording";

// The backend can store mappings for gestures we don't have (or old ones), so we only keep
// the ones for our 8 gestures that have valid notes, and use the defaults for the rest
function mappingFromServer(saved) {
  const mapping = { ...DEFAULT_MAPPING };
  for (const gesture of GESTURES) {
    const notes = saved?.[gesture];
    if (Array.isArray(notes) && notes.length >= 1 && notes.length <= MAX_NOTES && notes.every(isValidNote)) {
      mapping[gesture] = notes;
    }
  }
  return mapping;
}

export default function App() {
  // The signed-in user's email, or null. undefined means we're still checking
  const [userEmail, setUserEmail] = useState(undefined);
  const [showLogin, setShowLogin] = useState(false);

  // The recordings saved to the account, and a message while they load or if loading fails
  const [saved, setSaved] = useState([]);
  const [savedStatus, setSavedStatus] = useState("Loading your recordings...");
  const [busyId, setBusyId] = useState(null);

  // Short messages for the two save buttons, like "Saved"
  const [recordingSaveStatus, setRecordingSaveStatus] = useState("");
  const [mappingSaveStatus, setMappingSaveStatus] = useState("");

  const [gesture, setGesture] = useState("-");
  const [chord, setChord] = useState("-");

  // Which notes each gesture plays. The mapping panel changes this
  const [mapping, setMapping] = useState(DEFAULT_MAPPING);

  // Which instrument live gestures play with
  const [instrument, setInstrument] = useState(DEFAULT_INSTRUMENT);

  // The recording that's shown on the page and that replay plays
  const [recording, setRecording] = useState(newRecording);
  const [isRecording, setIsRecording] = useState(false);
  const [isReplaying, setIsReplaying] = useState(false);

  // The chord that's sounding right now: its stop function, when it started,
  // and its event in the recording (if we're recording) so we can fill in durMs when it ends
  const held = useRef(null);

  // While recording we add events to a ref instead of state, since a ref updates right away
  // and doesn't re-render the page on every chord
  const recordStart = useRef(0);
  const recordEvents = useRef([]);
  const isRecordingRef = useRef(false);
  const recordInstrument = useRef(DEFAULT_INSTRUMENT);
  const cancelReplay = useRef(null);

  // The replay event being shown right now, so a chord ending doesn't clear the next one
  const replayShowing = useRef(null);

  // Stops the chord that's sounding and, if it's in the recording, saves how long it was held
  const releaseHeldChord = () => {
    if (!held.current) return;
    held.current.stop();
    if (held.current.event) {
      held.current.event.durMs = Math.max(1, Math.round(performance.now() - held.current.startedAt));
    }
    held.current = null;
  };

  // This runs every time the user makes a new gesture
  const handleGesture = (name) => {
    setGesture(name);

    // Changing gestures ends the chord that was being held
    releaseHeldChord();

    // "None" means the hand went away or isn't making a gesture, so we don't play anything
    const notes = mapping[name];
    if (!notes) {
      setChord("-");
      return;
    }

    setChord(chordName(notes));
    const startedAt = performance.now();
    held.current = { stop: startChord(notes, instrument), startedAt, event: null };

    if (isRecordingRef.current) {
      const t = Math.round(startedAt - recordStart.current);

      // We save the notes, not just the gesture, so the recording still sounds
      // the same if the user changes their mapping later. durMs gets filled in when the chord ends
      const event = { t, gesture: name, notes, durMs: 0 };
      recordEvents.current.push(event);
      held.current.event = event;

      // We stop automatically if the recording reaches the limits
      if (recordEvents.current.length >= MAX_EVENTS || t >= MAX_DURATION_MS) {
        stopRecording();
      }
    }
  };

  const startRecording = () => {
    unlockAudio();
    releaseHeldChord();
    recordStart.current = performance.now();
    recordInstrument.current = instrument;
    recordEvents.current = [];
    isRecordingRef.current = true;
    setIsRecording(true);
    setRecording(newRecording());
    setRecordingSaveStatus("");
  };

  const stopRecording = () => {
    if (!isRecordingRef.current) return;

    // If a chord is still being held, it ends when the recording ends
    releaseHeldChord();
    isRecordingRef.current = false;
    setIsRecording(false);

    const durationMs = Math.min(MAX_DURATION_MS, Math.round(performance.now() - recordStart.current));
    // The recording saves the instrument it was made with so replays sound the same
    setRecording({
      ...newRecording(),
      instrument: recordInstrument.current,
      durationMs,
      events: recordEvents.current,
    });
  };

  const startReplay = (toPlay = recording) => {
    unlockAudio();
    releaseHeldChord();
    if (cancelReplay.current) cancelReplay.current();
    setIsReplaying(true);
    cancelReplay.current = replayRecording(
      toPlay,
      (event) => {
        replayShowing.current = event;
        setGesture(event.gesture || "-");
        setChord(chordName(event.notes));
      },
      () => {
        setChord("-");
        setIsReplaying(false);
      },
      // When a chord in the replay ends, the readout and pad go back to idle,
      // unless the next chord has already started
      (event) => {
        if (replayShowing.current === event) setChord("-");
      },
    );
  };

  const stopReplay = () => {
    if (cancelReplay.current) cancelReplay.current();
    setChord("-");
    setIsReplaying(false);
  };

  // When the page loads we check if the user is still signed in from last time
  useEffect(() => {
    getSignedInEmail().then(setUserEmail);
  }, []);

  // Reloads the saved recordings list from the backend (newest first), like after saving
  const loadSaved = useCallback(async () => {
    try {
      setSaved(await api.listCompositions());
      setSavedStatus("");
    } catch (err) {
      setSavedStatus("Couldn't load your recordings: " + err.message);
    }
  }, []);

  // Whenever someone signs in, we load their recordings and their saved gesture sounds
  useEffect(() => {
    if (!userEmail) return;
    api
      .listCompositions()
      .then((list) => {
        setSaved(list);
        setSavedStatus("");
      })
      .catch((err) => setSavedStatus("Couldn't load your recordings: " + err.message));
    api
      .getMappings()
      .then((savedMapping) => {
        // {} means they haven't saved sounds yet, so they keep whatever's on the page
        if (savedMapping && Object.keys(savedMapping).length > 0) {
          setMapping(mappingFromServer(savedMapping));
        }
      })
      .catch((err) => setMappingSaveStatus("Couldn't load your saved sounds: " + err.message));
  }, [userEmail]);

  const handleSignedIn = (email) => {
    setUserEmail(email);
    setShowLogin(false);
  };

  const handleSignOut = async () => {
    await signOut();
    setUserEmail(null);
    setSaved([]);
    setSavedStatus("Loading your recordings...");
    setRecordingSaveStatus("");
    setMappingSaveStatus("");
    setMapping(DEFAULT_MAPPING);
  };

  // Saves the current recording, then refreshes the list so it shows up
  const saveRecording = async () => {
    setRecordingSaveStatus("Saving...");
    try {
      const title = recording.title.trim() || "Untitled";
      await api.saveComposition({ ...recording, title });
      setRecordingSaveStatus(`Saved "${title}".`);
      loadSaved();
    } catch (err) {
      setRecordingSaveStatus("Couldn't save: " + err.message);
    }
  };

  // Saves the gesture sounds to the account. PUT replaces whatever was saved before
  const saveMapping = async () => {
    setMappingSaveStatus("Saving...");
    try {
      await api.saveMappings(mapping);
      setMappingSaveStatus("Sounds saved");
    } catch (err) {
      setMappingSaveStatus("Couldn't save: " + err.message);
    }
  };

  // The list doesn't include the chords, so we fetch the full recording before playing it.
  // It also becomes the current recording, so its chords show in the recorder
  const playSaved = async (item) => {
    setBusyId(item.compositionId);
    try {
      const full = await api.getComposition(item.compositionId);
      setRecordingSaveStatus("");
      setRecording(full);
      startReplay(full);
    } catch (err) {
      setSavedStatus("Couldn't open that recording: " + err.message);
    } finally {
      setBusyId(null);
    }
  };

  const deleteSaved = async (item) => {
    if (!window.confirm(`Delete "${item.title || "Untitled"}"? This can't be undone.`)) return;
    setBusyId(item.compositionId);
    try {
      await api.deleteComposition(item.compositionId);
      setSaved((list) => list.filter((x) => x.compositionId !== item.compositionId));
    } catch (err) {
      setSavedStatus("Couldn't delete: " + err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="app">
      <header className="topbar">
        <h1 className="logo">
          <img src="/potatojam-icon.png" alt="" className="logo-icon" />
          PotatoJam
        </h1>
        <div className="topbar-right">
          <label>
            Instrument
            <select
              value={instrument}
              onChange={(e) => setInstrument(e.target.value)}
              disabled={isRecording}
            >
              {Object.entries(INSTRUMENTS).map(([id, sound]) => (
                <option key={id} value={id}>
                  {sound.label}
                </option>
              ))}
            </select>
          </label>

          {/* Who's signed in, or a button to sign in */}
          {userEmail && (
            <span className="account">
              <span className="hint">{userEmail}</span>
              <button onClick={handleSignOut}>Sign out</button>
            </span>
          )}
          {userEmail === null && !showLogin && (
            <button className="primary" onClick={() => setShowLogin(true)}>
              Sign in
            </button>
          )}
        </div>
      </header>

      {/* The sign-in form opens on top of the page, and clicking outside it or pressing Escape closes it */}
      {userEmail === null && showLogin && (
        <div
          className="overlay"
          onClick={(e) => e.target === e.currentTarget && setShowLogin(false)}
          onKeyDown={(e) => e.key === "Escape" && setShowLogin(false)}
        >
          <LoginForm onSignedIn={handleSignedIn} onClose={() => setShowLogin(false)} />
        </div>
      )}

      <div className="jam-area">
        <GestureCamera
          onGesture={handleGesture}
          onStart={unlockAudio}
          onStop={() => {
            releaseHeldChord();
            setChord("-");
          }}
        />

        <div className="side">
          <section className="panel now-playing" aria-live="polite">
            <div className={`chord ${chord === "-" ? "idle" : ""}`}>{chord === "-" ? "—" : chord}</div>
            <div className="gesture-name">
              {chord === "-" ? "Make a gesture to play a chord" : gesture.replace(/_/g, " ")}
            </div>
          </section>

          <RecorderControls
            isRecording={isRecording}
            isReplaying={isReplaying}
            recording={recording}
            onStartRecording={startRecording}
            onStopRecording={stopRecording}
            onReplay={() => startReplay()}
            onStopReplay={stopReplay}
            signedIn={Boolean(userEmail)}
            onSave={saveRecording}
            saveStatus={recordingSaveStatus}
            onTitleChange={(title) => setRecording((r) => ({ ...r, title }))}
          />

          {userEmail && (
            <SavedRecordings
              items={saved}
              status={savedStatus}
              busyId={busyId}
              onPlay={playSaved}
              onDelete={deleteSaved}
            />
          )}
        </div>
      </div>

      <MappingPanel
        mapping={mapping}
        instrument={instrument}
        onChange={setMapping}
        signedIn={Boolean(userEmail)}
        onSave={saveMapping}
        saveStatus={mappingSaveStatus}
      />
    </main>
  );
}
