# Openbox Teams

Openbox works locally without sign-in. Teams is optional. Only data you explicitly publish goes to a connected hub. A hub administrator can read shared content. Access removal cannot recall downloaded copies.

## Host inside desktop Openbox

Choose **Teams → Host here**, enter your display name and first project, then **Create team**. Save your private member key from Members. Use **Join** to reconnect to that team. Creating again creates a different team. The hub uses a separate listener at http://127.0.0.1:5275 by default. It starts again with this Openbox installation until you choose **Stop hub**. Closing Openbox stops its embedded hub. The hub stores projects and replay rounds in the local .data/teams.sqlite database.

## Join a hub

On desktop or in the [browser viewer](https://axel0806.github.io/openbox/viewer/), choose **Teams → Join**. Supply the trusted hub address, your name and single-use invitation. Save **Members → Copy my private access key** to reconnect on another device. Each browser origin has separate storage. Existing Cloudflare memberships can still use their original service address and saved member key. There is no automatic migration.

Generate a separate invitation for each teammate. Give remote members the public HTTPS address of the hub and their code. Codes expire in 24 hours. Never share your member or owner key. Share a demo using **Teams → Share → Current match → Include 2D replay**.

## Standalone hub

Use **Team host.cmd** from the Windows ZIP or run **npm ci** followed by **npm run teams** with Node 26. Use **Teams → Custom host** with the printed setup key to create a team. Keep the process running. Use the same data directory when switching between embedded and standalone modes. Stop the other process first.

The hub accepts local viewer origins, https://openbox-cs2.vercel.app and https://axel0806.github.io. For another trusted static site set OPENBOX_TEAM_ORIGINS to a comma-separated list of exact origins without paths or trailing slashes. The same allowlist covers WebSocket subscriptions. Only expose the hub through HTTPS, never the desktop viewer. Browser builds cannot start a server.

## Remote hosting

Place the team service behind a reverse proxy with an HTTPS address and WebSocket support on the same host. Only proxy the Teams port. Keep the viewer on port 5274 private. A sample Caddy configuration follows. Replace the example hostname with your domain and point its DNS to your server.

```text
review.example.org {
    reverse_proxy 127.0.0.1:5275
}
```

All members connect to that HTTPS address from their own local Openbox viewer. A loopback URL always refers to the current computer. Remote access needs a reachable host, reverse proxy, TLS and a configured domain or private network. The repository does not provision these resources. Configure request limits and restrict network access for your deployment. No analytics, cloud provider account or hosted identity service is required.

- `OPENBOX_TEAM_PORT` changes the loopback port. `OPENBOX_TEAM_SETUP` accepts a private setup key of at least 24 characters. By default a new random setup key is printed each time the host starts. Restarting leaves existing memberships intact.
- Use one host process per persistent database. Back up `.data/teams.sqlite` with the service stopped or use a consistent SQLite backup. Protect host files and logs. A lost owner's membership cannot be recovered with the setup key.
- The service supports a small trusted group. It has not been audited for a public multi-tenant deployment. Host administrators can read stored data. Membership removal blocks future service requests. Previously downloaded files and offline copies cannot be recalled.

## Share a review

1. Open a demo and select **Teams → Share → Current match**. Preview the fields before publishing. A reference records the match fingerprint, map, teams and round starts. Teammates with the same extracted DEM can use their local copy regardless of filename.
2. Select **Include 2D replay** if teammates lack the match. The viewer projects the round fields used for 2D playback, compresses them and uploads one round per request. A retry skips rounds already uploaded. The preview lists player names. Original files, voice packets, attached audio, local paths and recorded account IDs are excluded. Anyone on the team can see the published player names, positions, equipment and events. Launching CS2 still requires the original local DEM.
3. Right-click the radar to create a private comment. From Comments use the team icon to preview sharing it. Assigning the pin makes it a review task. Members can open the linked moment, reply, and see assignments in **Tasks → Mine**. Shared pins and drawings display separately from private annotations.
4. Publish one drawing, playlist, strategy or scouting finding at a time. Playlist and scouting evidence links are scoped to the current match. Check the preview when a report includes more than one game. The summary text can still refer to the full sample. Shared strategies include assignments and snapshots. Download a revision and import it through Stratbook. Use **New revision** to replace the team's copy. History lists the 50 most recent revisions per record.
5. Select **Present playback** for a published match. Another member chooses **Follow**. The host relays round, playback time, speed and play state. Local seeking or switching rounds leaves Follow. Each viewer keeps their own layout, zoom and audio. Pass presentation to an online editor from the presenter menu. The recipient should open the same match and accept within seven seconds. No camera, microphone or screen recording is sent.
6. **Members** shows replay storage use, allows a JSON export of current project records and offers project deletion when another project remains. The export excludes replay binaries and access keys. Removing a feed entry hides it. Revisions and uploaded rounds remain until project deletion. Custom hosts default to 1 GiB of replay storage per project.

## Sync behavior

The local server stores the active project's cache and pending operations separately from private workspace revisions in `.data/workspace.sqlite`. Browser storage keeps the session and a copy of pending edits. Compressed downloaded rounds use the browser Cache API. Avoid clearing site data before pending edits finish.

Each publication has an operation ID and a base revision. The host derives authors from membership tokens, checks access for each project, and records an ordered change. WebSocket notifications trigger a delta request. Periodic checks also recover missed changes and update presence. Offline reference edits remain pending and retry on reconnect. A stale base revision presents both versions and lets the author save a separate copy or discard their draft. Simultaneous edits inside a strategy or playlist use whole-item revisions. They do not merge individual fields.

Live state expires on disconnect. Shared replays require an online membership check to open. Partially completed 2D uploads must be retried from Share. No original audio is transferred. A shared replay represents the original match using the viewer's 64-tick clock and schema version 1. This implementation uses a single SQLite host, opaque membership keys and per-round authenticated downloads in place of managed sign-in, PostgreSQL and external object storage.

## Verification

With the desktop viewer running, use **npm run test:web** for the browser build and isolated team flow. Run `npm test` for service authorization, idempotency, privacy projection and project isolation. With the viewer running, `npm run test:teams` launches two browser profiles against an ephemeral team server using the bundled example. The test exercises invites, 2D transfer, tasks, offline reload, replies and synced playback.
