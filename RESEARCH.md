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

- One desktop web interface connects the demo library, radar, and event timeline. Select a player to inspect their equipment and highlight their path alongside the other players' paths. Select a grenade to inspect its throw and landing, or reopen a comment at its pinned map position and time.
- Multi-view overlays rounds from demos on the same map. Round filters combine team, side, own buy, opponent buy, result, player, and starting weapon.
- Drawings and notes can be saved as local stratbook entries with JSON import and export. The viewer can align attached audio or WAVs recorded by the optional TeamSpeak 3 plugin. Open in CS2 hands the current demo and tick to the game.
- Local demo folders are scanned automatically. FACEIT/ESEA account sync uses recent FACEIT match history and requires approved Downloads API access to get signed demo URLs. [FACEIT Downloads API guide](https://docs.faceit.com/getting-started/Guides/download-api/)

- Round search, pattern finder, and statistics share the same filtered matches. Search for events, compare similar movement, or select grenade origins and landings over a time window. Jump to the matching moment, queue results for replay, or overlay rounds on the radar.

- Search for a sequence of events or user-defined radar zones completed by one player. Isolate that player across overlays, or save a review queue with coaching notes. Playlist sharing uses JSON and requires access to the same demos.

## Credits

- Radar PNGs in `public/radars/` come from `images.zip`. The coordinate transform in `src/Radar.tsx` uses `pos_x`, `pos_y`, and `scale` from `map_data.json`, stored in `src/maps.json`. [pnxenopoulos/awpy-data release 2000952](https://github.com/pnxenopoulos/awpy-data/releases/tag/2000952)
- Equipment SVGs in `public/icons/` and map thumbnails in `public/thumb/` come from akiver/cs-demo-manager on `main`. [Equipment icons](https://github.com/akiver/cs-demo-manager/tree/main/src/ui/icons/weapons) · [CS2 map thumbnails](https://github.com/akiver/cs-demo-manager/tree/main/static/images/maps/cs2/thumbnails)
- Team logos in `public/teams/` come from Wikimedia file pages. [Team_Spirit_new_em.svg](https://commons.wikimedia.org/wiki/File:Team_Spirit_new_em.svg) · [FURIA_Esports_logo.svg](https://en.wikipedia.org/wiki/File:FURIA_Esports_logo.svg) · [Team_Vitality_logo.svg](https://en.wikipedia.org/wiki/File:Team_Vitality_logo.svg) · [Esports_organization_G2_Esports_logo.svg](https://en.wikipedia.org/wiki/File:Esports_organization_G2_Esports_logo.svg)
- The bundled Mirage fixture in `server/example.json.gz` is a simplified derivative of the upstream test demo with pseudonyms for teams and players. [LaihoE/demoparser test_demo.dem](https://github.com/LaihoE/demoparser/blob/main/src/parser/test_demo.dem)
- Go demo parsing uses demoinfocs-golang v5. The interface uses Inter and Barlow Condensed via Fontsource and Lucide icons via `lucide-react`. [demoinfocs-golang](https://github.com/markus-wa/demoinfocs-golang) · [Inter](https://fontsource.org/fonts/inter) · [Barlow Condensed](https://fontsource.org/fonts/barlow-condensed) · [Lucide](https://lucide.dev/)
