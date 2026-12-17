// This file handles the camera and MediaPipe hand tracking.
// It has no React in it, so the component just calls start() and stop().

import { FilesetResolver, GestureRecognizer, DrawingUtils } from "@mediapipe/tasks-vision";

const WASM_PATH = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm";
const MODEL_PATH =
  "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";

// These are the 8 gestures the app uses ("None" means no gesture).
// The names match what the backend uses in recordings and mappings, like "fist" and "open_palm".
// The first 6 come from the MediaPipe model and "ok" and "three_fingers" are our own rules, checked below
export const GESTURES = [
  "fist",
  "open_palm",
  "pointing_up",
  "thumb_down",
  "thumb_up",
  "victory",
  "ok",
  "three_fingers",
];

// The model has its own names for gestures, so we turn them into ours.
// The model's "ILoveYou" isn't in here because we replaced it with the OK sign, so it counts as no gesture
const MODEL_NAMES = {
  Closed_Fist: "fist",
  Open_Palm: "open_palm",
  Pointing_Up: "pointing_up",
  Thumb_Down: "thumb_down",
  Thumb_Up: "thumb_up",
  Victory: "victory",
};

// A gesture has to stay the same for this many frames before we count it,
// so a hand moving between two gestures doesn't trigger a bunch of random chords
const STABLE_FRAMES = 6;

// We also ignore gestures the model isn't confident about
const MIN_SCORE = 0.6;

// How close the thumb tip and index tip have to be for an OK sign,
// as a fraction of the hand's size so it works close to or far from the camera
const OK_PINCH_RATIO = 0.3;

// The landmark numbers MediaPipe uses for each point on the hand
const WRIST = 0;
const THUMB_TIP = 4;
const INDEX_TIP = 8;
const MIDDLE_KNUCKLE = 9;
// [tip, middle joint] for the middle, ring and pinky fingers
const OTHER_FINGERS = [
  [12, 10],
  [16, 14],
  [20, 18],
];
// [tip, middle joint] for each finger by name, used by the three fingers check
const FINGER_POINTS = {
  index: [8, 6],
  middle: [12, 10],
  ring: [16, 14],
  pinky: [20, 18],
};

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// A finger is straight when its tip is farther from the wrist than its middle joint.
// When it's folded the tip curls back toward the palm so it's closer
function isFingerUp(hand, finger) {
  const [tip, joint] = FINGER_POINTS[finger];
  return distance(hand[WRIST], hand[tip]) > distance(hand[WRIST], hand[joint]);
}

// Three fingers up means index, middle and ring are up and the pinky is down.
// We don't check the thumb, so it works whether the thumb is tucked in or not
export function isThreeFingers(hand) {
  return (
    isFingerUp(hand, "index") &&
    isFingerUp(hand, "middle") &&
    isFingerUp(hand, "ring") &&
    !isFingerUp(hand, "pinky")
  );
}

// The OK sign isn't in the MediaPipe model, so we check it ourselves from the hand's points:
// the thumb tip and index tip touch, and the other three fingers are straight
export function isOkSign(hand) {
  const handSize = distance(hand[WRIST], hand[MIDDLE_KNUCKLE]);
  const pinched = distance(hand[THUMB_TIP], hand[INDEX_TIP]) < handSize * OK_PINCH_RATIO;

  // A finger is straight when its tip is farther from the wrist than its middle joint
  const othersStraight = OTHER_FINGERS.every(
    ([tip, joint]) => distance(hand[WRIST], hand[tip]) > distance(hand[WRIST], hand[joint]),
  );

  return pinched && othersStraight;
}

// We only load the model once and share it, since loading it is slow
let recognizerPromise = null;

function loadRecognizer() {
  if (!recognizerPromise) {
    recognizerPromise = FilesetResolver.forVisionTasks(WASM_PATH).then((vision) =>
      GestureRecognizer.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_PATH, delegate: "GPU" },
        runningMode: "VIDEO",
        numHands: 1,
      }),
    );
  }
  return recognizerPromise;
}

// Starts the camera and calls onGesture(name) every time a new stable gesture shows up.
// It returns a stop() function that turns the camera off and ends the loop.
export async function startTracker(video, canvas, onGesture) {
  let stopped = false;
  let frameId = null;
  let stream = null;

  const stop = () => {
    stopped = true;
    if (frameId) cancelAnimationFrame(frameId);
    if (stream) stream.getTracks().forEach((track) => track.stop());
  };

  const recognizer = await loadRecognizer();

  // We ask the browser for the camera, this is what shows the permission popup
  stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });

  // If stop() was called while we were waiting, we turn the camera right back off
  if (stopped) {
    stop();
    return stop;
  }

  video.srcObject = stream;
  await video.play();

  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d");
  const drawer = new DrawingUtils(ctx);

  let lastVideoTime = -1;
  let candidate = "None";   // the gesture we're currently seeing
  let candidateCount = 0;   // how many frames in a row we've seen it
  let current = "None";     // the gesture we last reported

  const loop = () => {
    if (stopped) return;

    // We only run the model when there's a new frame
    if (video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const result = recognizer.recognizeForVideo(video, performance.now());

      // We clear the canvas and draw the hand skeleton so the user can see it's tracking
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const hand of result.landmarks) {
        drawer.drawConnectors(hand, GestureRecognizer.HAND_CONNECTIONS, { color: "#00FF88", lineWidth: 4 });
        drawer.drawLandmarks(hand, { color: "#FF3366", radius: 3 });
      }

      // The top gesture for the first hand, or "None" if there's no hand or it isn't confident
      let seen = "None";
      if (result.gestures.length > 0) {
        const top = result.gestures[0][0];
        if (top.score >= MIN_SCORE && MODEL_NAMES[top.categoryName]) {
          seen = MODEL_NAMES[top.categoryName];
        }
      }

      // Our own checks go after, since the model would call these something else.
      // Three fingers would look like "Victory" or "Open_Palm" to the model
      if (result.landmarks.length > 0 && isThreeFingers(result.landmarks[0])) {
        seen = "three_fingers";
      }

      // The OK sign would look like "None" or "Open_Palm" to the model
      if (result.landmarks.length > 0 && isOkSign(result.landmarks[0])) {
        seen = "ok";
      }

      // We count how many frames in a row we've seen the same gesture
      if (seen === candidate) {
        candidateCount++;
      } else {
        candidate = seen;
        candidateCount = 1;
      }

      // Once it's stable and different from the last one we reported, we report it
      if (candidateCount === STABLE_FRAMES && candidate !== current) {
        current = candidate;
        onGesture(current);
      }
    }

    frameId = requestAnimationFrame(loop);
  };
  loop();

  return stop;
}
