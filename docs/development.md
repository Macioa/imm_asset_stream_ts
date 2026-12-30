# Development

```bash
npm install
npm test               # logic and downloads
npm run test:browser   # Cache Storage, in Chromium
npm run test:together  # both libraries, in Chromium
npm run types
npm run lint
npm run format:check
```

The browser tests need `npx playwright install chromium`, or `BROWSER_CHANNEL=chrome` to use the installed Chrome.

`test:together` starts the test servers of `imm_asset_stream_ex`, expected in the folder next to this one or in `IMM_ASSET_STREAM_EX`. The development page of that library lists what they need.

| Module | Holds |
|---|---|
| `schedule`, `transition`, `response`, `retry`, `edge`, `view` | Pure functions: who runs, what an answer means, the view |
| `grant`, `download` | Network calls |
| `state` | The one shared state, and the only ways to change it |
| `run` | One run of one download: progress, finish, retry, fail |
| `queue` | Starts and pauses runs as `schedule` ranks them |
| `controls` | What the app calls: `request`, `cancel`, `clear` and the others |
| `create_asset_stream` | Joins them |
| `stores` | Where finished files go |
