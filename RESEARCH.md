# Openbox research and credits

## Walkthrough references

Times are approximate and come from the local automatic transcripts. Each link opens the relevant moment.

### SCL 2D Demo Viewer

- Filtered rounds can be replayed individually or overlaid on one radar to spot repeated setups. The match set can be expanded from the viewer. [0:32](https://www.youtube.com/watch?v=IbHjjfMP-ZM&t=32s) · [0:56](https://www.youtube.com/watch?v=IbHjjfMP-ZM&t=56s)
- Searching for a player's opening kills jumps to the incident in each result. A separate similarity tool searches for rounds that resemble a selected segment, such as an execute through the post-plant. [1:06](https://www.youtube.com/watch?v=IbHjjfMP-ZM&t=66s) · [1:50](https://www.youtube.com/watch?v=IbHjjfMP-ZM&t=110s)
- The search also accepts ordered location and event sequences, such as a route through several callouts or a flash followed by a death. [2:41](https://www.youtube.com/watch?v=IbHjjfMP-ZM&t=161s) · [3:10](https://www.youtube.com/watch?v=IbHjjfMP-ZM&t=190s)

[SCL 2D Demo Viewer documentation](https://help.scl.gg/article/33-2d-demo-viewer-documentation)

### Skybox EDGE

- The coach describes pairing practice demos with TeamSpeak audio and demonstrates collecting annotated rounds in playlists for opponent prep. [2:09](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=129s) · [2:55](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=175s)
- The coach combines both teams' buys and a side filter to review comparable rounds. Later, the coach overlays rounds and hides other players and utility to isolate an AWPer's opening positions. [18:30](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=1110s) · [39:41](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=2381s)
- Pattern Finder groups throws by their trajectories on the map, then exposes their timings across rounds. [23:54](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=1434s)

[Skybox EDGE product page](https://www.skybox.gg/edge/)

## Openbox today

- The [SCL playback, search and round bar documentation](https://help.scl.gg/article/33-2d-demo-viewer-documentation) informed local replay links, speed and match shortcuts, multi-kill windows, timeline matches and special kill indicators. Openbox reads wallbang, smoke, no-scope, blind and flash assist flags from demoinfocs. Replay links require the same library. They do not grant access to a demo.

- The [SCL viewer guide](https://help.scl.gg/article/33-2d-demo-viewer-documentation) describes selecting overlay rounds by area and reusing grenade lineups. Openbox now supports both locally. Synchronized utility markers use recorded positions, while smoke and fire expiry are estimated. Replay and player report filters have separate scopes.

- One desktop web interface connects the demo library, radar, and event timeline. Select a player to inspect their equipment and highlight their path alongside the other players' paths. Select a grenade to inspect its throw and landing, or reopen a comment at its pinned map position and time.
- Multi-view overlays rounds from demos on the same map. Round filters combine team, side, own buy, opponent buy, result, player, and starting weapon.
- Drawings and notes can be saved as local stratbook entries with JSON import and export. The viewer can align attached audio or WAVs recorded by the optional TeamSpeak 3 plugin. Open in CS2 hands the current demo and tick to the game.
- Local demo folders are scanned automatically. FACEIT/ESEA account sync uses recent FACEIT match history and requires approved Downloads API access to get signed demo URLs. [FACEIT Downloads API guide](https://docs.faceit.com/getting-started/Guides/download-api/)

- Round search, pattern finder, and statistics share the same filtered matches. Search for events, compare similar movement, or select grenade origins and landings over a time window. Jump to the matching moment, queue results for replay, or overlay rounds on the radar.

- Search for a sequence of events or user-defined radar zones completed by one player. Isolate that player across overlays, or save a review queue with coaching notes. Playlist sharing uses JSON and requires access to the same demos.

## Review workflow follow-up

- [CS Demo Manager audio guide](https://cs-demo-manager.com/docs/guides/2d-viewer) and [voice controls](https://cs-demo-manager.com/changelog) highlight two separate needs. Identify what was actually recorded and let a reviewer isolate specific speakers. Openbox now groups calls into playable conversations and keeps a separate attached recording available. When no voice is present, the viewer explains the fallback.
- [CS2 voice extractor](https://github.com/akiver/csgo-voice-extractor/tree/main/cs2), [CS2VoiceData](https://github.com/DandrewsDev/CS2VoiceData) and the [WebCodecs Opus registration](https://www.w3.org/TR/webcodecs-opus-codec-registration/) informed the packet format and local decoding path. A synthetic tone inserted into a copy of the test demo covers current Opus end to end. Older Steam envelopes have parser tests. A real team recording remains a separate validation target.
- [SCL viewer guide](https://help.scl.gg/article/33-2d-demo-viewer-documentation) describes taking positions from review into practice. The local viewer offers manual position and angle copying from player and grenade snapshots. [Practice command reference](https://dknades.com/en/guides/setpos-cs2-lineups). Verify placement in a live practice session before treating these snapshots as lineup instructions.
- Two workflow hypotheses for pilot testing are reducing time spent hunting for tools with Quick jump, and reducing outcome bias by hiding future timeline markers. Ask coaches to find a specific round and time, then predict the decision before revealing later events. Measure time, wrong turns and accidental spoilers.

## Skybox EDGE comparison

The [EDGE feature matrix](https://skybox.gg/edge/) groups the product into replay, analytics, reports, leaderboards, match prep, pattern finding, filtering and demo access. It does not publish an exhaustive task list or weighting. This comparison uses published workflows and the timestamped walkthrough above. There was no private Skybox account comparison.

| Workflow | Openbox coverage | Remaining gap |
|---|---|---|
| Replay and overlays | Round timeline, multiple matches, event alignment, players, paths, utility, practice commands | Smoke disruption, full POV coverage and live CS2 accuracy need validation |
| Match and buy filters | Both buys, weapons, side, event and location searches, shared report filters | Filters are scoped separately in replay and prep |
| Pattern finder | Throw clusters, heatmaps and timing evidence | No comparison against a hosted pro corpus |
| Team and player analysis | Personal reports, round history, weapon and buy splits, opponent duels, observable role situations and local rankings | No population benchmarks, proprietary role model or global player history |
| Reports and prep | Saved cross-map samples, baseline comparisons, player table, coaching notes and text export | No scheduled ingestion of opponent results or shared workspace |
| Review and playbook | Playlists, in-game and attached audio, drawing, strat assignments, presentation mode | No synchronized online room or shared revisions |
| Public and POV demo catalog | User-supplied local demos, conditional FACEIT downloads | No licensed public archive or verified broad POV support |

## Credits

- Radar PNGs in `public/radars/` come from `images.zip`. The coordinate transform in `src/Radar.tsx` uses `pos_x`, `pos_y`, and `scale` from `map_data.json`, stored in `src/maps.json`. [pnxenopoulos/awpy-data release 2000952](https://github.com/pnxenopoulos/awpy-data/releases/tag/2000952)
- Equipment SVGs in `public/icons/` and map thumbnails in `public/thumb/` come from akiver/cs-demo-manager on `main`. [Equipment icons](https://github.com/akiver/cs-demo-manager/tree/main/src/ui/icons/weapons) · [CS2 map thumbnails](https://github.com/akiver/cs-demo-manager/tree/main/static/images/maps/cs2/thumbnails)
- Team logos in `public/teams/` come from Wikimedia file pages. [Team_Spirit_new_em.svg](https://commons.wikimedia.org/wiki/File:Team_Spirit_new_em.svg) · [FURIA_Esports_logo.svg](https://en.wikipedia.org/wiki/File:FURIA_Esports_logo.svg) · [Team_Vitality_logo.svg](https://en.wikipedia.org/wiki/File:Team_Vitality_logo.svg) · [Esports_organization_G2_Esports_logo.svg](https://en.wikipedia.org/wiki/File:Esports_organization_G2_Esports_logo.svg)
- The bundled Mirage fixture in `server/example.json.gz` is a simplified derivative of the upstream test demo with pseudonyms for teams and players. [LaihoE/demoparser test_demo.dem](https://github.com/LaihoE/demoparser/blob/main/src/parser/test_demo.dem)
- Go demo parsing uses demoinfocs-golang v5. The interface uses Inter and Barlow Condensed via Fontsource and Lucide icons via `lucide-react`. [demoinfocs-golang](https://github.com/markus-wa/demoinfocs-golang) · [Inter](https://fontsource.org/fonts/inter) · [Barlow Condensed](https://fontsource.org/fonts/barlow-condensed) · [Lucide](https://lucide.dev/)

## Walkthrough follow-up

The second review used captions across the full 66 minutes and sampled video frames every 25 seconds, with closer checks of the filters, trajectory search, roster and economy examples.

| Skybox Edge session | Workflow and Openbox coverage |
| --- | --- |
| [00:00–06:00](https://www.youtube.com/watch?v=G5zvoET9Rsk) | Collect team demos and comms, then annotate opponent playlists. Openbox uses local imports, synced audio and shareable playlists. It has no automatic global pro demo catalog. |
| [06:00–18:30](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=360s) | Compare map results, site holds, roles and player progression. Local player reports now include OpenRating by round, side and match. Pro benchmarks need a representative dataset. |
| [18:30–23:54](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=1110s) | Match both buys and sides before comparing players. Check sample size. The local leaderboard cannot infer the strength of opponents outside the library. |
| [23:54–29:00](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=1434s) | Narrow a Molotov to a short opening time window, then inspect exceptions. Use Pattern finder to compare throws and replay the underlying rounds. |
| [29:00–39:41](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=1740s) | Name recurring plays, inspect site arrivals by economy and compare timed positions. Stratbook and Match prep cover these tasks. A reliable veto simulator needs pick and ban history. |
| [39:41–44:00](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=2381s) | Isolate one AWPer across rounds and check where an early position leads. The [roster example](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=2452s) inspired double-click isolation. Use Player paths for overlays and confirmed plants for destinations. |
| [46:00–66:04](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=2760s) | Vitality on Inferno and closing questions. To reproduce the review locally, separate pistols, half vs full, full vs half and full vs full. Check early three-player B setups against rounds where the defense changed. |

Used yt-dlp to read the English captions of [the Skybox Edge session](https://www.youtube.com/watch?v=G5zvoET9Rsk). Openbox now groups site arrivals and plants by both buys ([33:00](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=1980s)), supports player location windows ([34:30](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=2070s)), and splits rounds after a location visit by confirmed A or B plant ([42:35](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=2555s)). The sample comes from the user's recordings. An unplanted round has no verified destination. Veto history and global comparisons need external data.

### Grenade timing

The [trajectory selection at 24:00](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=1440s) and [late Molotov check at 27:00](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=1620s) inspired the flight-path crossing filter, countdown search and first-throw chart. A short search window can identify a lineup. Testing whether that lineup ever occurs later requires checking the rest of each round, including rounds without the throw.

### Opening setups and vetoes

- [50:00–52:59](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=3000s) reviews Vitality's Inferno pistols, lineup changes, repeated B stacks and the speed of attacking openings. The Pistols tab ranks observed five-player formations, supports a required player, and separates early damage, kills and team utility. These observations cannot predict whether the next round will repeat a stack.
- [53:00–54:59](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=3180s) compares asymmetric buys and looks for teams taking space before throwing grenades. Playbook now lets you replay the rounds in which damage preceded a team throw and compare them with utility-first rounds.

- [36:00](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=2160s) mentions the veto simulation. Openbox now supports manual series simulation and explicitly recorded veto history. Played maps alone cannot establish which team picked or banned a map.
- [57:00–59:59](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=3420s) discusses how a recurring three-player B defense changes an attacking plan. Setups measures simultaneous occupancy across selected callouts, shows the alternate rounds and links both groups to plant outcomes. Check multiple timings and both economy filters before relying on a tendency.
- [15:00](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=900s) compares individual players. [20:00–23:59](https://www.youtube.com/watch?v=G5zvoET9Rsk&t=1200s) uses role leaderboards and round thresholds to pick players to study. The local leaderboard supports direct comparisons, pooled benchmarks, sortable metrics and replay lists. Recorded positions around 12 seconds are a proxy with survival bias. Pro rankings, opponent tiers and verified role assignments are unavailable.
