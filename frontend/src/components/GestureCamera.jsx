// This component shows the camera with the hand drawn on top
// and tells its parent whenever the user makes a new gesture.

import { useEffect, useRef, useState } from "react";
import { startTracker } from "../lib/gestureTracker";

export default function GestureCamera({ onGesture, onStart, onStop }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  // We keep the latest onGesture in a ref so the camera doesn't restart
  // every time the parent re-renders and passes a new function
  const onGestureRef = useRef(onGesture);
  useEffect(() => {
    onGestureRef.current = onGesture;
  }, [onGesture]);

  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState("");

  // The camera starts when running becomes true. The cleanup function stops it,
  // which also stops React's development mode from leaving two cameras running
  useEffect(() => {
    if (!running) return;

    let stop = () => {};
    let cancelled = false;

    startTracker(videoRef.current, canvasRef.current, (name) => onGestureRef.current(name))
      .then((stopFn) => {
        if (cancelled) {
          stopFn();
          return;
        }
        stop = stopFn;
        setStatus("Tracking your hand");
      })
      .catch((err) => {
        console.error(err);
        setStatus("Couldn't start the camera: " + err.message);
        setRunning(false);
      });

    return () => {
      cancelled = true;
      stop();
    };
  }, [running]);

  // We set the status right when the button is clicked, then flip running
  const toggleCamera = () => {
    // The click also lets the parent do things that need a click first, like turning on sound
    if (!running && onStart) onStart();
    // Turning the camera off also lets the parent stop any chord that's still sounding
    if (running && onStop) onStop();
    setStatus(running ? "" : "Loading hand tracking...");
    setRunning(!running);
  };

  return (
    <div>
      <div className="stage">
        <video ref={videoRef} playsInline muted />
        <canvas ref={canvasRef} />

        {/* Before the camera is on, the stage shows a big start button instead */}
        {!running && (
          <div className="stage-start">
            <button onClick={toggleCamera}>Start camera</button>
            <p>{status || "Your video stays on your computer. Only the music you save is uploaded."}</p>
          </div>
        )}
      </div>

      {running && (
        <div className="camera-bar">
          <span>{status}</span>
          <button onClick={toggleCamera}>Stop camera</button>
        </div>
      )}
    </div>
  );
}
