import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { teamService } from '../server/teams.mjs'
import { reviewRound } from '../src/teamSchema.ts'
import { gunzipSync, gzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'

test('teams enforce membership, project boundaries, idempotency, conflicts and revocation', async (t) => {
  const key = randomUUID(),
    server = teamService(':memory:', key)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  async function request(who, path, body = {}, expected = 200) {
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/' + path, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + who?.token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const result = await res.json()
    assert.equal(res.status, expected, JSON.stringify(result))
    return result
  }
  const admin = await request(null, 'join', { code: key, name: 'Owner', project: 'Team A' })
  const other = await request(null, 'join', { code: key, name: 'Owner B', project: 'Team B' })
  const join = async (role, name, participate = false) => {
    const { code } = await request(admin, 'invite', { role, participate })
    const result = await request(null, 'join', { code, name })
    await request(null, 'join', { code, name: 'Duplicate' }, 403)
    return result
  }
  const editor = await join('editor', 'Analyst')
  const player = await join('viewer', 'Player', true)
  const viewer = await join('viewer', 'Viewer')
  const { project } = await request(admin, 'sync')
  await request(other, 'sync', { project }, 404)
  await request(viewer, 'invite', { role: 'editor' }, 403)
  const body = { kind: 'task', text: 'Test', assignee: player.id }
  const task = { project, entity: randomUUID(), base: 0, op: randomUUID(), body }
  await request(viewer, 'write', task, 403)
  const first = await request(editor, 'write', task)
  assert.deepEqual(await request(editor, 'write', task), first)
  const resolved = await request(player, 'write', {
    ...task,
    base: first.seq,
    op: randomUUID(),
    body: { ...body, text: 'Changed', done: true },
  })
  const stale = await request(editor, 'write', { ...task, op: randomUUID(), base: first.seq }, 409)
  assert.equal(stale.current.body.text, body.text)
  assert.equal(stale.current.body.done, true)
  const reply = {
    project,
    entity: randomUUID(),
    op: randomUUID(),
    base: 0,
    body: { kind: 'reply', parent: task.entity, text: 'Done' },
  }
  await request(viewer, 'write', reply, 403)
  await request(player, 'write', reply)
  assert.equal((await request(editor, 'sync', { after: resolved.seq })).changes.length, 1)
  const next = await request(admin, 'project', { name: 'Second' })
  assert.equal((await request(player, 'sync', next)).changes.length, 0)
  const part = { project, digest: 'f'.repeat(64), n: 1, data: gzipSync('demo').toString('base64') }
  await request(editor, 'upload', part)
  assert.equal((await request(viewer, 'download', part)).data, part.data)
  await request(other, 'download', part, 404)
  await request(viewer, 'upload', part, 403)
  await request(editor, 'download', { ...part, ...next }, 404)
  await request(editor, 'live', { ...part, seq: 4, playing: true, time: 4, speed: 1 })
  await request(editor, 'live', { ...part, seq: 3, playing: true, time: 3, speed: 1 })
  assert.equal((await request(player, 'sync')).live.time, 4)
  await request(admin, 'member', { id: editor.id, role: 'viewer' })
  await request(editor, 'write', { ...task, op: randomUUID() }, 403)
  assert.equal((await request(player, 'sync')).live, null)
  await request(admin, 'member', { id: editor.id, role: 'remove' })
  await request(editor, 'sync', {}, 401)
  await request(editor, 'download', part, 401)
  await request(admin, 'delete-project', next)
  await request(viewer, 'sync', next, 404)
})

test('2D replay projection excludes voice, identifiers and private fields at every level', () => {
  const game = JSON.parse(gunzipSync(readFileSync(new URL('../server/example.json.gz', import.meta.url))))
  const round = game.Rounds[0]
  round.Voice = [{ Data: 'SECRET' }]
  round.IDs = ['SECRET']
  round.private = 'SECRET'
  round.Frames[0].P[0].extra = 'SECRET'
  round.Events[0].file = 'SECRET'
  const projected = reviewRound(round)
  assert.equal(JSON.stringify(projected).includes('SECRET'), false)
  assert.equal(projected.Frames.length, round.Frames.length)
  assert.deepEqual(projected.Players, round.Players)
  assert.throws(() => reviewRound({ ...round, Frames: [] }))
})
