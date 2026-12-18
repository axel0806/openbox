<img src="public/mark.svg" width="64" height="64" alt="">

# Openbox

Openbox is a local Counter-Strike 2 demo viewer for reviewing rounds, player positions, utility, and team communications.

## Setup

Install Node.js 24 or newer and Go 1.26.7 or newer. Run these commands from the repository root.

```powershell
npm ci
npm run dev
```

Open [http://127.0.0.1:5274](http://127.0.0.1:5274). The bundled Mirage example works without a CS2 installation or a FACEIT account. For a production build, run `npm run build` followed by `npm start`. The server builds the Go parser into `.data` when the binary is missing or its source has changed.

## Demo library

Openbox scans the CS2 `game\csgo` directory, its `replays` subdirectory, and `.data/demos`. Set `CS2_DIR` if Steam uses a different library, or set `DEMO_DIR` to add another demo folder. The scan reads `.dem` files directly inside those folders.

```powershell
$env:CS2_DIR = 'D:\SteamLibrary\steamapps\common\Counter-Strike Global Offensive\game\csgo'
$env:DEMO_DIR = 'D:\CS2 Demos'
npm run dev
```

Drop `.dem`, `.dem.gz`, `.rar`, `.zst`, `.dem.zst` or `.tar.zst` files into **Import demo**. A Zstandard file may contain a demo directly or a TAR with multiple demos. Single-volume, unencrypted RAR files can contain nested folders. Openbox imports regular `.dem` entries, ignoring other files and flattening folder paths. Each archive supports up to 64 demos and 4 GiB expanded. After a batch import, select a demo to parse it. Openbox checks the CS2 file header and stores an uncompressed copy in `.data/demos`, with a 2 GiB limit after decompression. Opening a recording parses it on demand and caches the result in `.data/cache`. The parser requires a complete CS2 recording with finished rounds. The viewer uses sampled match data. To see the in-game replay, copy the generated `playdemo` command into the CS2 console. For that command, Openbox may place a hard link or copy in the game's `replays` directory.

## Review a team across matches

Open a demo, then use **Multi-view → Add match** to load another match on the same map. Use **Filters** to narrow the rounds for all three analysis tools.

- **Search rounds** recognizes combinations of player names, equipment, events and timing. Check the interpreted criteria before reviewing results. Similar rounds uses recorded movement and utility.
- **Pattern finder** groups throws and maps position, kill and death density. Select a throw on the viewer first to start from that example.
- **Statistics** summarizes the loaded rounds. Select a player on the radar and open their statistics to investigate individual events.

Select a player and click **Isolate player** to show only that name across the current round and overlays. Their paths appear together while selected or when **Full round paths** is enabled. Click the name beside the round strip to show everyone again.

Use the review queue to step through matches with **J** and **K**. Timed results play from three seconds before the first event until five seconds after the last, bounded by the round. A result at zero without an end time plays the whole round. Click the diamond to seek to an exact hit or exit review to restore the full filtered round list. **Q** opens search, **Shift+Q** opens filters, and **Shift+Left/Right** seeks one second.

### Find routes and event sequences

Try `flash then death` or `T smoke then kill` in **Search rounds**. Use **Sequence** to combine events with up to eight total steps. Click the radar to add a zone, name it, and choose a player, side or time limit. Every step must match the same player at a later time than the previous step. Zones use sampled horizontal positions on both floors. Each round returns its first completed sequence. **Review all** plays the matching intervals.

### Share a review

Open **Playlists** beside the timeline and create a playlist for the current map. Add a moment, a round or the active review queue. Reorder clips and enter coaching notes to display during playback. Edits save in this browser.

Export a playlist as JSON and send it separately to your teammates. It contains team names, round timings, clip references and notes. Demos, drawings and voice recordings stay local. Teammates should open the same recordings in **Multi-view**, then import the file and click **Review**. The viewer matches recordings by map, opening teams and round start times. Opening a playlist can reset filters to include its rounds.

Analysis runs locally on the current match selection. Match samples are about 125 ms apart. Heatmaps and similarity scores are estimates. Changing the parser format triggers a fresh parse of the original demo on first use.

## Local API

The server binds to `127.0.0.1` and uses port `5274` by default. Set `PORT` to change it. Requests must use the `127.0.0.1` or `localhost` host with that port. If you send an `Origin` header, it must match the request origin exactly. Include `X-Openbox: 1` for POST requests.

| Request | Result |
| --- | --- |
| `GET /api/library` | Demo entries and their cache status, FACEIT sync status, WAV filenames, and plugin availability |
| `GET /api/demo?id=example` | Gzip-encoded match JSON. Use a library demo ID for a local recording. |
| `POST /api/upload?name=match.dem` | Store the raw request body as a demo and return its library entry. Use the actual filename, URL-encoded, including any compression suffix. |
| `POST /api/launch?id=<id>&tick=<tick>` | Prepare a demo for CS2 and return its `playdemo` command. Use a nonnegative integer for `tick`. |
| `GET /api/audio?id=<filename>` | Stream a WAV from the Openbox recordings folder. Use a URL-encoded filename from the library. |
| `GET /api/plugin` | Download the Windows TeamSpeak DLL when the build is present. |

## FACEIT auto-import

The process that starts Openbox reads three environment variables.

- `FACEIT_API_KEY` authenticates requests to the FACEIT Data API.
- `FACEIT_DOWNLOAD_TOKEN` authenticates requests to the FACEIT demo download API. It needs access to the demo resources in the player's history.
- `FACEIT_PLAYER_ID` selects the player whose CS2 match history to check.

Openbox starts checking when all three are set. It requests up to 10 recent CS2 matches and checks again 15 minutes after each run. It imports demos only when the match details expose a demo URL and the download succeeds. Files already present in `.data/demos` are skipped. Imports from competitions with ESEA in the name are labeled ESEA. Check the `sync` field in `/api/library` for the latest status or download error. Upload recordings manually when they fall outside that history window or FACEIT cannot supply a download.

## TeamSpeak 3 voice recordings

The plugin targets 64-bit TeamSpeak 3 on Windows with plugin API 26. With Git and a 64-bit MinGW `g++.exe` on your `PATH`, run the build script.

```powershell
.\teamspeak\build.ps1
```

The script fetches the pinned TeamSpeak SDK on its first run and writes `.data/openbox_win64.dll`. To install the plugin manually, close TeamSpeak 3, copy the DLL into `%APPDATA%\TS3Client\plugins`, reopen TeamSpeak, and enable **Openbox Comms** in the client’s plugin settings. With consent from everyone on the channel, enter `/openbox start` to begin recording and `/openbox stop` to finish.

Openbox lists the local WAV files in `%LOCALAPPDATA%\Openbox\Recordings`. The plugin uses TeamSpeak’s built-in recorder and needs permission to record on the connected server. In the viewer, choose a TeamSpeak recording or attach an existing audio file. Pause on a recognizable moment in the demo, enter the corresponding time in the recording, and click **Sync here** to align them.

## Tests

Run `npm test` for the local API integration suite. To include an upload and parse of a complete CS2 demo, set `OPENBOX_TEST_DEMO` to the path of a local `.dem`, `.dem.gz`, or `.dem.zst` before running the suite. Tests import a copy into a temporary library and read the supplied file in place.

With the local server running, use `npm run test:viewer` to smoke-test the desktop viewer in Playwright. Set `PLAYWRIGHT_EXECUTABLE_PATH` to a local Chromium executable if needed.

[Research notes and asset sources](RESEARCH.md)
