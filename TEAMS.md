# Openbox Teams proposal

This is a design for an optional team workspace. The current release stays local.

## A review session

1. A coach creates a team, invites analysts as editors and players as viewers, and opens a project for the next opponent.
2. An analyst chooses **Share with team** on a match. The dialog previews exactly which rounds, player names, notes and files will leave the device. Existing private annotations stay private unless selected.
3. Choose **References only** when everyone has the demo, or **Include 2D replay** for teammates who need the radar data. A reference with no local match shows an import prompt and keeps the discussion readable. The 2D replay lets a teammate review without the original file. Launching CS2 still requires a matching local DEM.
4. One analyst checks B entries while another reviews utility. A pin can start a thread, assign a review to a teammate and link to a round and timestamp. Shared findings include supporting rounds and counterexamples. A task inbox shows open, assigned and resolved work.
5. The coach clicks a finding and starts a live review. Teammates choose **Follow** to sync playback or stay independent. Seeking locally exits Follow. Everyone keeps their own sidebar, window positions, zoom and audio.
6. A player can open an assigned playlist later. Changes saved offline show **Pending** until the team service acknowledges them. A failed sync has a retry action and never presents local-only work as shared.

## Storage and transport

Keep the existing loopback Node server and private SQLite workspace. A separate hosted service handles team identity, invitations, membership and sync. The local app makes outbound HTTPS and WebSocket connections. No inbound port or always-on analyst PC is required.

- Use a managed sign-in provider, PostgreSQL and private object storage. Give each organization independent projects. Check membership and role on every read, mutation, subscription and download request. Owner manages membership, editor publishes and edits, viewer reads. A separate permission can allow players to reply and complete assigned tasks.
- Use the complete SHA-256 digest of the extracted DEM already computed in server/workspace.mjs. Map each local or legacy ID to a team-scoped replay UUID. Keep local paths out of shared records. Treat two different recordings of the same match as separate timelines. Store the parser schema, round start tick, tick rate and event tick to detect mismatches before seeking.
- Generate shared 2D bundles from an explicit allowlist of parsed fields. Split into compressed per-round files with a versioned manifest. Fetch only missing rounds through short-lived download links. Never automatically publish the original DEM, embedded voice, uploaded comms, transcripts, AI history, provider credentials or the private workspace. A shared bundle still reveals player names and tactics.
- Give pins, replies, drawing strokes, playlist items, assignments, strat revisions and published scouting findings stable IDs. Store team edits in separate local SQLite tables with an outbox. Write the edit and its pending operation together. Each operation has a unique ID, project, entity, base version and payload. The server derives the author from the session and commits the change and a project sequence number together.
- Fetch deltas after the last acknowledged sequence on reconnect. Deduplicate retries by operation ID. WebSocket notifications signal new changes. Recover from gaps with a fresh project snapshot and replay pending edits. Merge independent additions by ID. Flag concurrent edits to the same field for comparison and keep both drafts. Version deletions so older offline edits cannot resurrect removed records silently.
- Keep presence and live playback separate from durable edits. Publish host play, pause, seek and speed changes with a sequence number and periodic clock anchors. Followers render locally and correct drift. Drop stale events and stop following on host disconnect.
- Removing a member ends live subscriptions and blocks future access. Previously downloaded files cannot be recalled. Show storage usage, allow project export and deletion, and keep a revision history for accidental edits.

## Delivery order

1. Two accounts on two computers can exchange a time-linked pin, reply, assignment and shared playlist using matching local demos. Test offline edits, duplicate delivery, concurrent updates, role changes and isolation between teams.
2. Add optional 2D bundles, resumable downloads, shared strat revisions and published briefs with replay links. Verify a fresh machine can play a round without local media and inspect exported bundles for excluded fields.
3. Add live Follow, presence and presenter handoff. Test time drift, host disconnects and independent playback during a live session.

Start with references to keep storage and bandwidth low. Track compressed bytes per match and download volume before setting quotas. Hosting requires a service account, deployment and a retention policy before real team data is accepted.
