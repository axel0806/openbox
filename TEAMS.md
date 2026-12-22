# Openbox Teams

Openbox Teams is hosted on Cloudflare. Teammates can open the browser viewer without installing anything. Published records and optional compressed 2D replay rounds stay available when the owner's computer is off.

## Managed Teams

1. On the provisioned Windows account, open **Teams → Create**, enter your display name and first project, then choose **Create team**. Each use creates a separate team.
2. In **Members**, choose **Copy my private access key** and save it in a password manager. Use **Join** with this key to recover your membership on another device or after clearing site data.
3. Choose **Create invitation** for each teammate. Send each code privately. Use **Copy invite link** to send a browser invitation. Teammates enter a display name and choose **Join team**. They can also paste the code at [Openbox Teams](https://openbox-teams.openbox-sync-f19f2b.workers.dev/). A code works once and expires in 24 hours.
4. Use **Members** to manage roles. All members can read all projects. Editors publish and revise shared material. Viewers can optionally reply and resolve assigned tasks. Removal blocks future requests. It cannot recall downloaded copies.

The creation credential lives outside the repository and ZIP at `%LOCALAPPDATA%\Openbox\managed-owner.key`. Keep it private. The viewer sends it directly to the configured HTTPS service only when creating a team. Cloudflare holds the verifier. The creation credential cannot recover a membership. Your browser remembers one membership per viewer origin.

The managed service uses one SQLite-backed Durable Object with WebSocket notifications. The app allows 512 MiB of compressed replay storage per managed project and 2,000,000 bytes per compressed round, subject to shared [platform limits](https://developers.cloudflare.com/durable-objects/platform/limits/) and [usage quotas](https://developers.cloudflare.com/durable-objects/platform/pricing/). Shared content is readable by the service administrator. Only publish material your team has permission to share. Private offline review remains available if the service is unreachable.

## Browser review

In the desktop viewer, open a match and choose **Teams → Share → Current match**. Check **Include 2D replay for browser access**, preview the shared fields and publish. You can repeat this for an existing reference to add its replay. The original demo and voice stay local.

Teammates open **Activity** or **Matches** and choose **Open replay**. **Follow** tracks a live presenter. For asynchronous review, pause at a specific time and use **Copy browser link** in the desktop Teams panel. That link requires membership and can be reused. Invitation links contain a private single-use code in the URL fragment. Keep those links private.

Browser users can review shared replays, analyze rounds and collaborate according to their role. Private browser notes and saved access stay in that browser profile. Save your member key before clearing site data. Demo ingestion, voice, launching CS2 and Codex sign-in require the desktop viewer. Custom hosts need their own browser deployment.

## Optional custom host

Choose **Custom host** to use an independent service. Existing custom memberships stay on their original host.

1. On the host, run **Team host.cmd** from the extracted Windows build. From source, run `npm ci` and `npm run teams` with the same Node version as the viewer. Keep this process running. It listens on 127.0.0.1 port 5275 by default.
2. Open the viewer normally. In **Teams**, enter the host address, display name, private owner setup key printed by the host and first project name. Use the setup key once per new team. Each use creates a separate team.
3. In **Members**, copy your private access key and store it privately. Use it in the invitation field to sign in again on another device or after clearing browser storage. The member key grants that member's access. Never share your owner or member key with teammates.
4. Choose **Create invitation** for each teammate. Give them the host URL and the single-use invitation privately. Invitations expire after 24 hours. An owner can change a role, grant a viewer permission to reply and resolve assigned tasks, or remove a member. Editors publish, revise and remove shared material. All members can read all projects within that team.
5. The same browser profile reconnects to its last membership on this viewer origin. Use separate browser profiles for different memberships. Switching between localhost and 127.0.0.1 also changes browser storage.

### Custom remote hosting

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
