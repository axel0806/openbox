export type Calibration = { anchor?: number; rate?: number; offset: number }
export function audioAt(track: Calibration, demo: number) {
  return demo * (track.rate ?? 1) + track.offset
}
export function calibrate(track: Calibration, demo: number, audio: number) {
  const start = track.anchor
  if (start === undefined || demo - start < 30)
    throw Error('Sync a starting point, then move at least 30 demo seconds ahead.')
  const base = audioAt(track, start)
  const rate = (audio - base) / (demo - start)
  if (!Number.isFinite(rate) || rate < 0.95 || rate > 1.05)
    throw Error('Drift exceeds 5%. Check both times or use Sync here to start again.')
  return { anchor: start, rate, offset: base - start * rate }
}

// Scan standard PCM WAV files in bounded chunks. Compressed tracks still have a seek bar.
export async function waveform(blob: Blob, signal: AbortSignal) {
  const header = new DataView(await blob.slice(0, 65536).arrayBuffer())
  if (header.byteLength < 44 || header.getUint32(0) !== 0x52494646 || header.getUint32(8) !== 0x57415645)
    return
  let pcm = false
  for (let i = 12; i + 8 <= header.byteLength;) {
    const type = header.getUint32(i)
    const length = header.getUint32(i + 4, true)
    i += 8
    if (type === 0x666d7420 && length >= 16 && i + 16 <= header.byteLength)
      pcm = header.getUint16(i, true) === 1 && header.getUint16(i + 14, true) === 16
    if (type === 0x64617461 && pcm) {
      const size = Math.min(length, blob.size - i)
      const peaks = new Float32Array(400)
      for (let pos = 0; pos < size; pos += 1048576) {
        signal.throwIfAborted()
        const chunk = new DataView(await blob.slice(i + pos, i + Math.min(size, pos + 1048576)).arrayBuffer())
        for (let j = 0; j + 1 < chunk.byteLength; j += 2) {
          const bin = Math.floor(((j + pos) * peaks.length) / size)
          peaks[bin] = Math.max(peaks[bin], Math.abs(chunk.getInt16(j, true)) / 32768)
        }
      }
      return peaks
    }
    i += length + (length % 2)
  }
}
