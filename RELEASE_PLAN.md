# Openbox release plan

Planning baseline · b4f9b25 · 22 December 2026

## What counts as finished

A coach can bring in a series, find a repeated tactic, verify it in the source rounds, attach comms, turn it into a practice plan and review it with five players. A player can open the same moment, understand their assignment and return to it after an update. A private scrim stays private throughout.

Keep one desktop web interface. Start with a Windows local companion for files, parsing, TeamSpeak and CS2. Keep offline review usable without an account. Add a hosted team workspace only for teams that opt in. Mobile is out of scope.

## Baseline and risks

- Working features include local import, archive extraction, round playback, overlays, searches, filters, callouts, statistics, tendencies, voice alignment, pinned comments, playlists and animated strats.
- The library derives IDs from path, modification time and size. A moved or reimported file can lose its association with saved work. Cross-machine playlist matching uses a different heuristic. Player analysis also relies on display names.
- Browser storage holds notes, drawings, strategies, playlists and audio. There is no complete backup and restore workflow. The Node service listens on loopback. It is not a shared team backend.
- The existing tests include a nine-round Mirage example, archive and local API tests, an optional real parse and a desktop smoke test. These do not establish precision on all maps, live plugin behavior or performance across many matches.
- FACEIT downloads depend on approved access. Current ESEA coverage comes through FACEIT history. CS2 launch hands off a command. Continuous control, live voice capture and resilient account sync need separate validation.

## 1. Protect work and establish a baseline

**First deliverable** — Import a demo, add a note, drawing, voice offset, playlist and strat, move the demo, reopen it and recover all five. Repeat on a clean browser profile from a backup.

- Establish a regression fixture with pre-upgrade data before changing IDs. Separate recording identity, logical match, local file location and parser cache version. Fingerprint recordings once during import. Preserve legacy aliases and provide manual relinking for ambiguous matches.
- Store durable workspace records in a local database with transactional migrations. Keep large files on disk. Import existing browser data with a preview, verification, rollback and no automatic deletion of originals. Support older playlist and stratbook formats.
- Add versioned backups, selective restore, missing-file diagnostics, conflict handling and a storage dashboard. Audio and raw demos are explicit export options. Distinguish clearing a cache, unlinking a file and deleting a managed copy. Never remove originals from a watched folder.
- Automate clean builds, type checks, Go checks, parser fixtures and browser smoke tests in CI. Capture parse time, peak memory, seek latency and disk growth on named reference hardware. Establish a reproducible Windows test install.

**Gate** — Reimport, duplicate, rename, reinstall, interrupted migration, quota failure and rollback tests preserve user work. A damaged backup cannot overwrite a working library.

## 2. Make the local viewer dependable

- Ship a one-click install and launch path with bundled runtimes, Steam library detection, selectable demo folders, diagnostics, update rollback and uninstall choices. Test a machine without developer tools.
- Build a searchable library with series grouping, opponents, dates, scores, maps, tags, folders, favorites, watch folders, duplicate handling, bulk actions and recent sessions. Show per-file progress, cancel, retry and actionable failures. Add ZIP, 7z and BZ2 under the existing extraction limits.
- Bound concurrent parsing and disk usage. Stream or page round data, index events, lazily load frames and keep heavy analysis off the playback thread. Recover interrupted jobs and invalidate stale caches safely.
- Preserve Steam IDs where available, round ticks, pause boundaries, side changes and useful event metadata. Test overtime, restarts, substitutions, disconnects, duplicate names, missing frames, damaged demos and parser updates. Audit damage, kill attribution, assists, trades, purchases and plant sites against source footage.
- Polish the radar and timeline with kill feed, bomb and defuse states, flash effects, floor-aware labels, utility duration, time ranges, event navigation, saved views, keyboard help, undo and consistent empty/error states. Make map and player colors readable without relying on color alone.

**Gate** — A fresh user can review a complete best-of-three without a terminal. Test small and large files, multiple maps, 1280×720 through ultrawide, Windows scaling, keyboard-only navigation and a long session. Publish measured limits.

## 3. Complete the coach and player workflows

- **Opponent prep** — Saved opponent profiles and searches, reusable map pools, date and roster splits, buy-specific executes, defaults, rotations, retakes, post-plants, utility timing and comparison between periods. Show eligible rounds, missing data and supporting clips for every finding. Flag weak samples. Distinguish visiting an area from controlling it.
- **Search and overlays** — Custom callouts and aliases, floor-aware regions, ordered multi-player searches, AND/OR groups, exclusions, timing tolerances, synchronized starts at first contact or plant, and saved comparison sets. Validate ranking on coach-selected examples.
- **Voice** — Waveform, multiple tracks, offsets, drift anchors, pause handling, playback speed, device selection, missing-media recovery and consent indicators. Test the actual TS3 plugin. Offer optional timestamped transcripts and searchable comms with explicit processing and retention choices.
- **Review** — Clip in/out points, bookmarks, tags, annotations linked to clips, drawing layers and eraser, playlist chapters, presentation mode, assignments and follow-up status. Export a review package with a preview of included data.
- **Stratbook** — Blank-map creation, team roster templates, draggable and editable keyframes, hold positions, route timing, actual captured grenade trajectories, lineup details, variants, version history and per-role playback. Keep simulated paths visually distinct from recorded paths.
- **Integrations** — FACEIT setup and diagnostics, history pagination, expiry handling and retry. Validate ESEA coverage separately. Verify CS2 launch and exact round positioning on real installs. Prototype position copying and practice scenarios using supported game interfaces. Keep manual import and launch fallbacks.

**Gate** — A coach can produce an opponent report with evidence, turn a clip into an assigned execute, and hand it to another player. The player can replay it and practice without manual file editing.

## 4. Private team beta

Decide hosting region, storage budget, team size, retention and whether raw demos or only parsed data leave a device before enabling uploads. Default to private, explicit sharing. Keep local launch, filesystem and recording controls separate from the hosted service.

1. Accounts, team invites, owner/coach/player/guest permissions, membership removal, audit history, access recovery and team transfer. Enforce access on the server for every resource.
2. Private team libraries, resumable uploads, isolated processing jobs, storage quotas, encrypted transport and storage, scoped downloads, retention controls, deletion and tested restores. Share audio independently from the demo.
3. Links to a match, round, time, player and drawing. Add threaded replies, mentions, reactions, resolved comments and notification controls. Handle concurrent edits and offline conflicts.
4. Live review rooms with host control, follow/unfollow, presenter handoff, synchronized playback, cursors, drawings, reconnect and late join. Keep each participant's volume and microphone private.
5. Shared playbooks, revisions, roles, practice checklists and read receipts. Make it clear which version every player is viewing.

**Gate** — Two isolated teams and a guest complete a six-person review. Test revoked access, forwarded links, expired invitations, network loss and conflicting edits. Verify private audio stays inaccessible without its own grant.

## 5. Release and operations

- Run a pilot with real teams through onboarding, opponent prep, a scrim review, a practice session and an update. Track failed imports, abandoned workflows, alignment errors and support issues with consent.
- Exercise security and privacy controls for untrusted demos, archives and imported JSON. Review dependencies, signed distribution, secret handling, account recovery, recording consent, deletion, incident response and data export. Verify redistribution rights for radars, logos, fixtures, plugins and data feeds.
- Publish setup, shortcuts, supported maps/formats, known limitations, recovery guide, changelog, troubleshooting and support contact. Provide redacted diagnostics and opt-in crash reports. Keep private match names and comms out of logs.
- Before a paid launch, establish cost per team, quotas, billing recovery, cancellation, export grace periods and a support process. Test monitoring, alerts, restore drills and rollback.

**Gate** — No unresolved data-loss, cross-team access or core playback blockers. A clean install, upgrade, failed update, restore and rollback have all been exercised.

## Proposed acceptance targets

These are targets for the pilot, not current measurements. Record the machine, network, match size and browser alongside results.

| Workflow | Proposed test |
|---|---|
| Data recovery | All supported records and attachments survive the migration and restore matrix |
| Replay | 95th percentile cached seek under 200 ms, smooth 60 Hz playback on the reference desktop |
| Scale | Search 30 indexed matches on one map in under 2 seconds without loading every frame into memory |
| Voice | Within 150 ms at start, middle and end of an aligned 45-minute recording, including after seeks |
| Live review | Six participants within 250 ms of host playback after settling on a normal connection |
| Analysis | Every displayed count reconciles with its source rounds, fixtures cover both sides and overtime |
| Privacy | Denied access for all cross-team, revoked-user and unshared-audio test cases |

## Separate feasibility work

Track licensed professional demo feeds, historical scouting, veto simulation, server-hosted practice with bots, live 3D synchronization and generated coaching summaries separately. Each needs a supported data source or integration, a cost estimate and an accuracy test before it is promised. Do not block a useful local release on these.

## How to measure parity

Maintain separate SCL and Skybox desktop task lists with a source, expected behavior, test fixture, last verified build and status for each task. Score completed workflows only after an end-to-end pass. Report unavailable or unverified integrations separately. Use the existing walkthrough notes in [RESEARCH.md](RESEARCH.md) as the starting point. A percentage alone cannot waive a release gate.
