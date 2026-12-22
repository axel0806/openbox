import { test } from 'node:test'
import assert from 'node:assert/strict'
import { audioAt, calibrate, waveform } from '../src/sync.ts'
test('drift correction preserves both sync points and accepts legacy offsets', () => {
  assert.equal(audioAt({ offset: -40 }, 80), 40)
  const first = { anchor: 100, offset: -50 }
  const next = calibrate(first, 1100, 1051)
  assert.equal(audioAt(next, 100), 50)
  assert.ok(Math.abs(audioAt(next, 600) - 550.5) < 1e-8)
  assert.ok(Math.abs(audioAt(next, 1100) - 1051) < 1e-8)
  assert.throws(() => calibrate(first, 120, 70))
  assert.throws(() => calibrate(first, 1000, 1))
})
test('waveform reads PCM across chunk boundaries, skips compressed files and cancels', async () => {
  const data = Buffer.alloc(1048576 + 48)
  data.write('RIFF')
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(data.length - 44, 40)
  data.writeInt16LE(-32768, 44)
  data.writeInt16LE(16384, data.length - 2)
  const blob = new Blob([data])
  const signal = new AbortController().signal
  const peaks = await waveform(blob, signal)
  assert.equal(peaks[0], 1)
  assert.equal(peaks.at(-1), 0.5)
  assert.equal(await waveform(new Blob(['mp3']), signal), undefined)
  await assert.rejects(waveform(blob, AbortSignal.abort()))
})
