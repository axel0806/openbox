<img src="public/mark.svg" width="64" height="64" alt="">

# Openbox

[Open the browser viewer](https://openbox-cs2.vercel.app/viewer/) · [Windows build](https://github.com/axel0806/openbox/releases/latest/download/Openbox-Monochrome-Windows-x64.zip) · [Project website](https://openbox-cs2.vercel.app/) · [GitHub Pages mirror](https://axel0806.github.io/openbox/)

## Find players to study

Open **Statistics → Player report → Leaderboard** and use **Analyze library** to include other demos. Pick a side and opening position, then raise **Min rounds** to exclude small samples. Sort by clicking a stat, select a second player for comparison, or use **Review** to watch the matching rounds by map. The local field pools player-rounds from all other qualifying players. The position filter only affects the leaderboard and its replay list.

Positions use recorded callouts for players alive around 12 seconds. This excludes early deaths and can bias results. A player seen at B might be rotating through it. The ranking reflects the demos you analyzed and has no external pro or opponent rankings.

## Local browser version

Use **Import demo** to choose a CS2 DEM or a single recording compressed with BZ2, GZ or ZST (2 GiB maximum after extraction). Use desktop for ZIP, RAR or TAR archives. A Web Worker runs the Go parser from this repository via WebAssembly. Parsed rounds and embedded voice stay in IndexedDB. Notes, settings and playbooks stay in browser storage. Keep the original demo and export notes before clearing site data. Each site address has separate browser storage, so keep using the same address for your library. After the first complete load, the viewer caches its own files for offline use. Browser limits depend on RAM and available storage.

To run from a clone, install Node 26, run **npm ci** and **npm run local**, then open the printed loopback URL. To rebuild the bundled parser after Go changes run **npm run build:parser-web** using the version in go.mod. The desktop app adds archive support, linked audio, CS2 launching and an optional hub.

**Match prep → Positions** filters named location visits by player and time. Click a plant count to open only the matching rounds at first entry. **Playbook** groups recorded plants and early three-player site groupings by map, side and both buys. These are observations from imported recordings. They cannot establish intent.

**Match prep → Setups** checks who is together on one recorded frame. Choose a map and side, then combine callouts such as B Site and Banana. Select a five-second bar or scrub the first 45 seconds. The chart shows the share of eligible rounds with at least three players in the area. Hover a bar for its sample size. Use **Matchups** to compare pistols, full buys and asymmetric buys. Review the stacks, their exceptions, specific player groups or subsequent A and B plants. Save selected rounds to a playlist from the results.

Each time uses the first complete frame within half a second after the selected second. Rounds need a five-player lineup, a known location for every living teammate and a pre-plant frame. **All five alive** also excludes rounds after a teammate dies. The sample can shrink as the round progresses. Unconfirmed includes rounds without a known plant site.

**Match prep → Pistols** ranks five-player openings separately by map and side. Select the same team across several demos and drag the time slider. Detailed positions are the default. Sort by position, frequency, losses or win rate. Player swaps preserve a formation when the position counts are identical. Use the lineup filter to require a particular player. A comparison group shows the same setup's count in a second sample.

Expand **vs** beneath a setup for win rates against each opponent and each complete opposing formation at the same time. Unnamed teams use their player names. Loss situations show losses divided by all matching rounds for that setup, including wins. Select a situation to replay its losses. Opening deaths, trades, first damage and bomb plants can overlap and do not establish why a round was lost.

Detailed positions combine recorded callouts with approximate landmarks on all 17 supported maps, including the night variants. Inspect a player during playback or open **Round history** for a numbered radar. The grid runs A–T from left to right and 1–20 from top to bottom. On Nuke, Train, Vertigo and Baggage, both teams' formations distinguish upper and lower floors even when the callouts or custom names match. Crossing a grid line alone does not split a formation.

Landmarks are estimated from the bundled radar images. A boundary, a wall or a map revision can affect the label. When no compatible landmark matches, the recorded callout remains. In **Round history**, save a more specific name beside a player to apply it to nearby spots on the same map and floor, within 96 horizontal and 42 vertical game units. Names stay in this browser profile and can be removed under **Saved position names**. A **Boosted** label requires a teammate as the player's recorded ground entity at that frame. It does not identify a player who has already stepped onto a ledge. Reimport older browser demos for boost detection.

The pistol view uses the score before the round to identify regulation rounds 1 and 13. It temporarily ignores both buy filters. Only complete pre-plant frames with five living teammates enter the setup percentages. Click a formation, timing or equipment row to review its evidence. Round history uses file modification order, which can differ from match order. A repeat means the next older file in the sample has the same setup. Starting equipment reflects what players held after freeze time, including drops.

**Match prep → Playbook** also compares first enemy damage with the selected team's first throw by map, side and buy matchup. A round with damage and no team throw counts as damage first. Rounds without a recorded damage time are omitted. Damage includes grenade damage and cannot establish the first sighting or a team's intent.

**Match prep → Veto** simulates alternating turns on an editable seven-map pool. BO1 bans six maps. BO3 starts with two bans, then two picks and two bans. The BO5 format uses two bans and four picks. The last map is the decider. Swap the team order before starting or undo individual actions. The practice draft resumes in the same browser. Only **Record actual veto** adds a completed series to local history. First-ban and pick counts use matching team names, format and map availability. This history stays in the current browser profile and is independent of demo imports, prep reports and team sync.

## Scout a team

Open **Pattern finder** and choose a team, side, player and time range. Add more matches from Multi-view for a larger sample. **Rotations** highlights possible site switches and arrivals at the planted site. **Routes** compares three-callout paths, **Holds** finds sustained positions, and **Utility pairs** finds throws on the same side close together in time and space. Choose a minimum number of rounds to hide isolated plays. Hover evidence to isolate each path, click to jump, or review the recorded windows together. Frequencies use distinct rounds. The preview draws at most 100 paths plus the highlighted example.

In **Grenades**, enable **All paths** and select **Passes through**. Click for a circle or drag a box across a flight path. Combine it with Origin and Landing to narrow the results. The crossing test uses the recorded path projected onto the radar, so paths on different floors can intersect. Time fields accept elapsed seconds or a 1:55 countdown. For example, 1:43 to 1:41 covers 12 to 14 seconds after freeze. Use elapsed seconds for post-plant play.

Expand **First throw timing** to check whether a throw still happens after a cutoff. The chart scans full rounds for paths similar to the highlighted throw, keeping the team, player, side, grenade and spatial filters. It counts only the first match per round. Select a team to avoid combining opponents. Select a bar or **Late** to replay throws, or **No match** to review alternatives at the cutoff. The late percentage uses only rounds still running at the cutoff with no observed match yet and enough data to classify the round. Missing trajectories can make a round uncertain. This describes the loaded sample, not the probability of the next play.

**Analyst** runs locally without sign-in. Teams are analyzed separately. **Utility follow-up** checks whether the same player repeatedly throws into the same area and their side enters a nearby callout in the next ten seconds. Compare with rounds lacking the cue using **Without cue**. This is exploratory and can reflect chance or an opening setup. Choose **Site response** for role-based observations about fast entries and executes. Roles are recent callouts, not assigned team roles. Site entry requires two attackers within six seconds. The analyst treats two nearby attacking utility landings as an execute setup. First nearby damage includes grenade damage. The bundled demo uses the first recorded kill instead. A flash landing nearby does not prove a successful flash assist. See the definitions under the report and compare hits with exceptions. Small samples and incomplete callouts can mislead.

**Generate brief** optionally uses the official [Codex CLI with ChatGPT sign-in](https://developers.openai.com/codex/auth/). Use a recent native Codex executable on PATH or set `OPENBOX_CODEX_PATH` to its absolute path before starting Openbox. Use **Sign in with ChatGPT** or run `codex login` locally. Openbox checks the login method with `codex login status` and never reads the sign-in token itself. The portable build does not bundle Codex. Generating a brief uses your Codex allowance and sends up to 60 aggregate observations (callouts, pattern types, sides, anonymous team and player numbers, timings, comparison counts and scenario labels). Player and team names, audio, demos, notes and filenames are excluded. Openbox uses an ephemeral read-only [Codex execution](https://developers.openai.com/codex/noninteractive/) with shell and app tools disabled. The model ranks observations and proposes coaching ideas. Openbox calculates the displayed counts locally. The 20 most recent briefs are kept in local browser storage for the same sample and filters. **Export evidence** downloads JSON with the current sample, advice and numbered round references.

Use the link icon to copy the current moment, or right-click a round number for its local replay link. The recipient needs the same local server and demo ID. No recording is uploaded. Z and X change speed, R resets the map, and Shift+J or Shift+K moves between loaded matches.

The kill feed shows the last six seconds. Select a kill to rewind three seconds. Search for **wallbangs**, **kills through smoke**, **blind kills**, **no-scope with AWP** or **flash assists** when the demo records those flags. The example demo has limited metadata. Previously cached files are parsed again on first open. For a single event search, **Review all** opens one result per round and **Review moments** visits each matching timestamp. Try **2 kills 5s apart** to find one player's rapid kills against opponents.

In **Multi-view**, choose a sync point and open **Overlay details** to compare specific players and grenade types. Ctrl-drag on the radar to find rounds with a visible overlay dot or grenade in the box at that instant. Hold Shift as well to add rounds. The percentage uses overlays active at that time and excludes the reference round. Invert or replay the selection before moving the timeline.

Select a throw and use **Save lineup to Stratbook** to capture an arrow, release time and available practice command. Supported grenades also become reusable animation cues. Smoke and fire timers are estimates. Recent HP loss compares snapshots 0.8 seconds apart. Toggle these in **Map layers**. Middle-drag pans while drawing. Leaving the browser tab pauses playback.

Use **Shift+Q** for round filters. Focus an option list to see counts. Ctrl+Z and Ctrl+Shift+Z undo and redo changes inside the panel. Player reports also support team buy, enemy buy and starting weapon filters.

The **Monochrome** desktop interface uses charcoal controls, white icons and blue and amber team colors. Radar images retain their original colors.

Open **Statistics → Player report** or search for **Player report** with Ctrl+K. Star your player to remember them on this device. Choose **Analyze library** to include more local matches for this browser session. Filter by map, side or demo, then open **History** to replay individual rounds. The leaderboard compares players in the filtered sample. Roles describe observed actions and can overlap. Export saves a text summary. Player matching uses recorded IDs when available and falls back to names, so aliases can split a player's history or combine namesakes.

Openbox is a local Counter-Strike 2 demo viewer for reviewing rounds, player positions, utility, and team communications.

## Windows preview

Extract the entire Windows x64 ZIP to a writable folder and double-click **Openbox.cmd**. Keep the console open during review. The portable build includes Node and the parser. Use one copy at a time on port 5274. This is an unsigned local test build.

To upgrade, stop Openbox and back up your existing `.data` folder before replacing application files. A separate extraction starts with a separate database. Carry over the entire `.data` folder if moving an existing installation. Keep your original demos and external recordings separately.

## Setup from source

Install Node.js 24 or newer and Go 1.26.7 or newer. Run these commands from the repository root.

```powershell
npm ci
npm run dev
```

Open [http://127.0.0.1:5274](http://127.0.0.1:5274). The bundled Mirage example works without a CS2 installation or a FACEIT account. For a production build, run `npm run build` followed by `npm start`. The server builds the Go parser into `.data` when the binary is missing or its source has changed.

## Demo library

Star favorites, use the sliders on a demo to assign a folder and comma-separated tags, and filter by source or recently opened matches. Folders are virtual. Browser imports are searchable by team and map immediately. For desktop or older imports, filter the library and choose **Index** to read the visible demos one at a time without changing your recently opened list. You can stop after the current match. Scores reflect the last complete round in the recording, which may end before the match does. Hiding future events also hides these scores.

The first library scan fingerprints recording contents and can take longer on large folders. Matching copies share one entry. Renames retain the same associations after indexing. Keep previously reviewed files in place for the first scan so old cached IDs can be recognized.

ZIP archives with nested demos and single `.bz2` or `.dem.bz2` recordings are supported alongside the formats below. Encrypted archives are unsupported.

### Backup and recovery

On the first launch with an empty database, use your original browser profile and URL. Openbox copies valid existing notes, drawings, playlists and strats into `.data/workspace.sqlite` without deleting browser originals. If needed, choose **Demo library → Backup & restore → Recover legacy browser data** from that profile. Browser preferences and resume positions remain local to the profile.

**Backup & restore** exports review data and catalog organization as JSON. Preview the counts before restoring. Selected categories replace the current records. Openbox retains up to 25 prior workspace revisions on this PC. This history is separate from media. If another tab saves newer changes, export your pending edits before reloading. The database is shared by browsers using this local server.

New audio attachments and their alignment are saved locally in `.data/voice` and the database. For older tracks, open **Voice comms** and select **Save browser recording to this PC**. JSON exports exclude audio and demos. To make a full offline backup, stop the server, copy the complete `.data` directory and include any referenced files from watched folders. Anyone with access to the local workspace can read its review material.

### Watched folders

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

Right-click a point on the radar to pause and add a comment there. Saving keeps the round, playback time, map coordinates and radar floor. Reopen it from the radar, timeline or Comments.

Right-drag to draw a route arrow for the current round. It is a visual annotation and does not change player movement. Use Ctrl+Z to undo it. Tap Space to play or pause. Hold Space for 300 ms to play at 2× and release to return to your prior speed and play state.

Press **?** to search and change keyboard shortcuts. Select a binding, press the new keys or use Backspace to clear it. Escape cancels. **I** and **O** mark the beginning and end of a clip, **Shift+O** draws circles and **B** toggles the sidebar. New profiles start with the sidebar collapsed.

Drag a team header to move it. Each roster has its own width, collapse state and Gear, Compact or Scoreboard view. Double-click a player to isolate them on the radar.

Open **Player report → OpenRating** for the current round, a specific round, the whole match or either side. Use **Replay** on a round to review it. [OpenRating](https://github.com/axel0806/openrating) runs locally on newly parsed 5v5 demos with stable player IDs. Reimport older browser demos to calculate ratings. Swing estimates the change in win probability in percentage points per round. Single-round ratings are experimental and can vary sharply. Missing data can prevent match totals even if individual rounds are available.

**Overlay rounds** in Player paths stacks all matching paths on a single radar. Click a player name, drag the elapsed-time slider to compare openings, or filter by side and outcome. Hover a round to preview it, click to lock, then replay it. The route icon on a selected player opens that player's overlay directly.

**Teams** is optional. Connect to a self-hosted hub with its URL and a private invitation, or choose **Host here** on desktop. See [Teams setup](TEAMS.md).

Open **Player paths** in Analysis to compare every round in the active demo, including rounds outside the viewer filters. Hover a path or name to highlight that player across rounds. Click names to isolate one or more players across the grid. Click a selected name to remove it or **All players** to clear the selection. Filter by side or compare the first 15, 30 or 60 seconds. Hollow circles mark starts and filled dots mark the last recorded living position in that interval. Lower radar changes the background only. Click a map to replay from round start with trails enabled. A single selected player stays isolated in playback. Group selections stay in the grid. Opening an excluded round clears viewer filters and returns to the active demo.

Select a player and click **Isolate player** to show only that name across the current round and overlays. Their paths appear together while selected or when **Full round paths** is enabled. Click the name beside the round strip to show everyone again.

Use the review queue to step through matches with **J** and **K**. Timed results play from three seconds before the first event until five seconds after the last, bounded by the round. A result at zero without an end time plays the whole round. Click the diamond to seek to an exact hit or exit review to restore the full filtered round list. **Q** opens search, **Shift+Q** opens filters, and **Shift+Left/Right** seeks one second.

### Find routes and event sequences

Enable **Map layers → Map callouts** to see names from the match. The parser reads CS2's last reported place for each living player. Labels are positioned from observed player locations, so unvisited areas may be missing. Search for `Mid then Connector`, `Window then kill` or choose **Sequence → + Callout**. Available callouts depend on the filtered demos. Reopen older demos once to rebuild their local cache.

Try `flash then death` or `T smoke then kill` in **Search rounds**. Use **Sequence** to combine events with up to eight total steps. Click the radar to add a zone, name it, and choose a player, side or time limit. Every step must match the same player at a later time than the previous step. Zones use sampled horizontal positions on both floors. Each round returns its first completed sequence. **Review all** plays the matching intervals.

### Share a review

**Demo library → Commented** lists local comments under each recording. Search by team, map, note text, exact round or elapsed time, for example `Mirage R6 flash` or `0:15`. Click a result to jump to the pin. In **Comments**, edit a note without moving it, undo a deletion while the panel stays open, or review the filtered comments in time order. Review plays five seconds on either side of each pin, clipped to round boundaries. Use **Playlists → Add queue** to save those clips and their notes.

New demos open at the first playable round. Reopening from the library resumes the last paused position saved in this browser. Press **Ctrl + K** or click the command icon near the playback controls to jump to a tool, player, comment or round. Try `R2 0:15`. **Viewer settings → Hide timeline spoilers** hides round winner colors, future event and comment markers, and the voice activity strip. It leaves the score, analysis panels and map layers unchanged.

Select a living player or a recorded grenade, then click **Practice position** to copy a console command for a local practice server on the same map. It uses recorded coordinates and, where available, view angles. A sampled position or release point is approximate. It cannot reproduce movement, jumping, crouching or release timing.

Open **Playlists** beside the timeline and create a playlist for the current map. Add a moment, a round or the active review queue. Reorder clips and enter coaching notes to display during playback. Edits save in the local workspace.

In **Match prep**, open the rounds behind a finding. Select individual rounds, wins or losses within a map. Choose the key moment, ten seconds on either side, or full rounds. **Review** previews the selection. **Save to playlist** creates a local playlist or appends to one on the same map. Repeating the same save skips duplicate clips and preserves assignments and completion status. Change the note or timing to keep a different cut.

For precise cuts, click **Clip** or press `[`, seek forward within the round and click **Set end** or press `]`. Preview the selection, then choose **Save → Add selection** in a playlist. These clips play between the marked times. Search results and moments keep their lead-in and follow-through. Press `\` to clear the selection.

Assign clips to a player or role, check off completed work and filter by assignment, note, team or round. **Open only** hides completed items. **Review** and **Copy brief** use the visible clips. JSON export always includes the full playlist, including assignments and completion status. Filtering temporarily disables reordering.

Press **F** for presentation mode. The sides of the radar show the assignment, alive counts and recent kills and bomb events. Click an event to rewind. Enable **Pause after each clip** for discussion, then use **J** and **K** to navigate. Press **?** for shortcuts, including event jumps and drawing undo and redo. Escape exits presentation mode.

Export a playlist as JSON and send it separately to your teammates. It contains team names, round timings, clip references and notes. Demos, drawings and voice recordings stay local. Teammates should open the same recordings in **Multi-view**, then import the file and click **Review**. The viewer matches recordings by map, opening teams and round start times. Opening a playlist can reset filters to include its rounds.

### Listen to in-game comms

Open **Voice comms → Enable voice** on a demo with recorded player audio. Choose a team or individual speakers, adjust volume or click a call to play from just before it. **Review conversations** builds a queue from that match's filtered rounds, with a lead-in and follow-through. You can save the queue in Playlists. A white dot indicates recorded voice in this round and a blue strip marks activity when enabled. The speaker selection follows the selected Steam IDs across side changes. An attached track is paused while in-game voice is enabled. Re-enable in-game voice after switching matches or reloading.

The local parser stores compressed voice packets and roster IDs in the v5 demo cache. Existing demos reparse once. Treat the cache as private. JSON workspace and playlist exports omit the audio, though notes can include player names. Use a current desktop Chromium browser with WebCodecs Opus support. Only playable rounds after freeze time are captured. The parser accepts raw Opus and supported Steam Voice Opus frames associated with roster players. It skips casters, unknown speakers and unsupported packets. Limits are 20,000 packets per round, 300,000 packets or 64 MiB per demo. Packet timestamps are approximate. Matchmaking demos often lack voice, and external TeamSpeak or Discord audio needs a separate recording.

### Scout an opponent

Open **Match prep** and select the team to study in the current demo. Add other library demos across maps. Openbox suggests a team when the initial lineups share at least three players or there is a matching team name. Check each selection before using the report. The side is identified by its starting roster and can change at halftime. Rounds without a clear match or known winner are excluded. Steam IDs are preferred, with names for older recordings.

Use **Find roster** to scan the other demos in a library folder or modification date range. The first selected team anchors the search. Each result must share at least three distinct opening players on one side. A team name alone cannot qualify a match. Review the shared player counts and uncheck unwanted matches before adding the selection to the report. Results based on player names can be less reliable than Steam IDs.

Mark earlier demos **Comparison group** to compare them with the main group. Map, side and both buy filters apply to both groups. The report shows the eligible sample for each measure. Click **Yes**, **No** or a comparison rate for round evidence. **Review** opens a queue for one map at a time. Map pool, Players and Positions describe the main sample. Positions use the first frame at or after 12 seconds and require a living player with a named location.

Use **Save report** once to keep the selection, filters and game plan. Further edits to that report save automatically. Workspace backups include saved reports. **Export brief** writes a text report with player names, demo filenames, notes and round references. Review private information before sharing. The brief does not include recordings.

In **Multi-view**, align overlays to round start, first enemy kill, bomb plant or first grenade throw. Use **All eligible** to select filtered rounds with that event, select CT or T to isolate one side in the overlay, and choose **Jump to −3s** for a lead-in. Overlays disappear outside their time range. The primary round keeps its original clock.

In **Filters**, combine starting AWP counts, plant site, opening duel and numbers alive. Counts are checked together at the first sample on or after the selected time, opening duel or plant. Leave the time at **Any** to look throughout the round. All conditions apply from the same side's perspective.

In **Statistics → Tendencies**, select the opponent and side. The report counts opening positions at 12 seconds, site choices by buy and early Mid visits, responses to the first death, and throws before plants. Each observation shows its denominator and links to the matching rounds. Turn off **Repeated findings only** to see single occurrences. These summaries describe the selected demos and can be unreliable with small samples.

### Animate a strat

Open **Stratbook → New strat → Build animation**. The first positions come from the current frame. Select a player, set a time and click the radar to add a waypoint or a throw. Movement advances the clock five seconds. Scrub back to coordinate multiple players. Reusing a saved throw copies its origin and destination to the selected player at the current time. Use **Apply animation**, then **Save strat**. Open **View animation** to replay it. Stratbook exports include animations.

The board interpolates between waypoints and illustrates utility with a one-second flight. Add waypoints around walls. Validate grenade physics and movement timings in CS2.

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

Scrub the recording, nudge by 100 ms and use **Listen** to audition up to four seconds before saving. Listening plays the recording even if synced playback is muted. Standard 16-bit PCM WAV files show a waveform. Other playable formats use a plain seek bar. For gradual clock drift, sync near the start, move at least 30 demo seconds ahead, find a second matching sound and choose **Correct drift**. This adjusts the whole recording linearly by up to 5%. **Sync here** resets the correction. A cut or pause affecting only one recording requires realignment.

## Tests

On Windows x64, `npm run package:windows` builds `release/Openbox-Monochrome-Windows-x64.zip` from an explicit list of application files. With Playwright Chromium installed, `node tests/portable.mjs` verifies the extracted package in a temporary directory, including browser migration and voice recovery. Set `OPENBOX_TEST_DEMO` to a complete demo to exercise the packaged parser.

Set `OPENBOX_TEST_ZIP` to the verified GitHub release ZIP to run the same checks against a downloaded build. Set `OPENBOX_TEST_TEAMS=1` to include a two-browser collaboration test against a temporary in-memory hub and `OPENBOX_TEST_VIEWER=1` to run the viewer smoke test.

Run `npm test` for the local API integration suite. To include an upload and parse of a complete CS2 demo, set `OPENBOX_TEST_DEMO` to the path of a local `.dem`, `.dem.gz`, or `.dem.zst` before running the suite. Tests import a copy into a temporary library and read the supplied file in place.

With the local server running, use `npm run test:viewer` to smoke-test the desktop viewer in Playwright. Set `PLAYWRIGHT_EXECUTABLE_PATH` to a local Chromium executable if needed.

[Research notes and asset sources](RESEARCH.md)
