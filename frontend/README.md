# PotatoJam (frontend)

React + Vite app: MediaPipe hand tracking, gesture → chord mapping, Web Audio playback,
recorder + replay, and the mapping UI.

## Run it locally

```bash
npm install
npm run dev
```

Then open http://localhost:5173 in Chrome.

## Build for deployment

```bash
npm run build
```

Upload the contents of `dist/` to the S3 bucket (CI should run `npm ci && npm run build` first).
