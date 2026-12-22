import { Download, FileAudio, Link2, Trash2, Upload, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import './voice.css'
import AudioPreview from './AudioPreview'
import { audioAt, calibrate, type Calibration } from './sync'

type VoiceProps = {
  id: string
  demoTime: number
  playing: boolean
  speed: number
  open: boolean
  close: () => void
  recordings: string[]
  plugin: boolean
  pause: () => void
}

type Track = Calibration & {
  blob: Blob
  name: string
  duration: number
  muted: boolean
}

async function trackStore<T>(
  mode: IDBTransactionMode,
  request: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open('openbox-voice', 1)
    opening.onupgradeneeded = () => opening.result.createObjectStore('matches')
    opening.onsuccess = () => resolve(opening.result)
    opening.onerror = () => reject(opening.error)
  })

  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction('matches', mode)
      const result = request(transaction.objectStore('matches'))
      transaction.oncomplete = () => resolve(result.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    db.close()
  }
}

async function audioDuration(blob: Blob, signal: AbortSignal): Promise<number> {
  signal.throwIfAborted()
  const audio = new Audio()
  const url = URL.createObjectURL(blob)
  let abort: (() => void) | undefined
  try {
    return await new Promise<number>((resolve, reject) => {
      audio.preload = 'metadata'
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) resolve(audio.duration)
        else reject(new Error('This recording has no playable duration.'))
      }
      audio.onerror = () => reject(new Error('This audio file could not be opened.'))
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
      audio.src = url
    })
  } finally {
    if (abort) signal.removeEventListener('abort', abort)
    audio.onloadedmetadata = null
    audio.onerror = null
    audio.removeAttribute('src')
    audio.load()
    URL.revokeObjectURL(url)
  }
}

function demoClock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

export default function Voice(props: VoiceProps) {
  if (props.id.startsWith('team-'))
    return props.open ? <p>Shared 2D replays exclude voice. Open your local demo to review comms.</p> : null
  return <MatchVoice key={props.id} {...props} />
}

function MatchVoice({ id, demoTime, playing, speed, open, recordings, plugin, pause }: VoiceProps) {
  const [track, setTrack] = useState<Track>()
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [playbackError, setPlaybackError] = useState('')
  const [readyBlob, setReadyBlob] = useState<Blob>()
  const [alignment, setAlignment] = useState<string>()
  const [recording, setRecording] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const lifetime = useRef<AbortController>(null)
  const player = useRef<{ audio: HTMLAudioElement; pending: boolean; blocked: boolean }>(null)
  const fieldId = useId()
  const blob = track?.blob
  const selectedRecording = recordings.includes(recording) ? recording : ''
  const audioTime = track ? audioAt(track, demoTime) : 0

  useEffect(() => {
    const controller = new AbortController()
    lifetime.current = controller
    const { signal } = controller
    async function readAudio() {
      const options = { signal, headers: { 'X-Openbox': '1' } }
      const response = await fetch('/api/voice?id=' + encodeURIComponent(id), options)
      if (!response.ok) throw Error()
      const meta = await response.json()
      if (meta.removed) return undefined
      if (!meta.name) return trackStore<Track | undefined>('readonly', (store) => store.get(id))
      const audio = await fetch('/api/voice?media=1&id=' + encodeURIComponent(id), options)
      if (!audio.ok) throw Error()
      const blob = await audio.blob()
      disk.current = blob.slice(0, blob.size, meta.type)
      return { ...meta, blob: disk.current } as Track
    }
    void readAudio()
      .then((saved) => {
        if (!signal.aborted) setTrack(saved)
      })
      .catch(() => {
        if (!signal.aborted) setError('Could not load the saved recording.')
      })
      .finally(() => {
        if (!signal.aborted) setBusy(false)
      })
    return () => controller.abort()
  }, [id])

  useEffect(() => {
    setReadyBlob(undefined)
    setPlaybackError('')
    if (!blob) return

    const audio = new Audio()
    const url = URL.createObjectURL(blob)
    const session = { audio, pending: false, blocked: false }
    player.current = session
    audio.preload = 'auto'
    audio.onloadedmetadata = () => setReadyBlob(blob)
    audio.onerror = () => setPlaybackError('The recording could not be played.')
    audio.src = url

    return () => {
      player.current = null
      audio.onloadedmetadata = null
      audio.onerror = null
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      URL.revokeObjectURL(url)
    }
  }, [blob])

  function startAudio() {
    const session = player.current
    if (!session || session.pending || session.blocked || !session.audio.paused) return
    session.pending = true
    void session.audio
      .play()
      .catch((reason: unknown) => {
        if (player.current !== session || (reason instanceof DOMException && reason.name === 'AbortError'))
          return
        session.blocked = true
        setPlaybackError(
          reason instanceof DOMException && reason.name === 'NotAllowedError'
            ? 'Allow recording playback to hear the synced audio.'
            : 'The recording could not be played.',
        )
      })
      .finally(() => {
        session.pending = false
      })
  }

  useEffect(() => {
    const session = player.current
    if (!session || !track) return
    const { audio } = session
    audio.muted = track.muted
    if (readyBlob !== track.blob) return

    const inRange = audioTime >= 0 && audioTime < track.duration
    const shouldPlay = playing && inRange && Number.isFinite(speed) && speed > 0
    if (!shouldPlay) audio.pause()
    const target = Math.max(0, Math.min(audioTime, track.duration))
    const tolerance = shouldPlay && !audio.paused ? 0.2 : 0.02
    if (Math.abs(audio.currentTime - target) > tolerance) audio.currentTime = target
    if (shouldPlay) {
      audio.playbackRate = Math.max(0.0625, Math.min(16, speed * (track.rate ?? 1)))
      startAudio()
    } else if (!playing && session.blocked) {
      session.blocked = false
      setPlaybackError('')
    }
  }, [audioTime, playing, readyBlob, speed, track])

  const disk = useRef<Blob | undefined>(undefined)
  async function saveTrack(
    nextTrack: (signal: AbortSignal) => Track | undefined | Promise<Track>,
    resetAlignment = true,
  ) {
    const signal = lifetime.current?.signal
    if (busy || !signal || signal.aborted) return
    setBusy(true)
    setError('')
    try {
      const next = await nextTrack(signal)
      signal.throwIfAborted()
      const action = !next ? 'remove' : next.blob === disk.current ? 'align' : 'attach'
      const metadata = next
        ? {
            name: next.name,
            duration: next.duration,
            offset: next.offset,
            anchor: next.anchor,
            rate: next.rate,
            muted: next.muted,
            type: next.blob.type,
          }
        : null
      const response = await fetch('/api/voice?id=' + encodeURIComponent(id) + '&action=' + action, {
        method: 'POST',
        headers: { 'X-Openbox': '1', 'X-Track': encodeURIComponent(JSON.stringify(metadata)) },
        body: action === 'attach' ? next?.blob : undefined,
        signal,
      })
      if (!response.ok) throw Error((await response.json()).error || 'Audio could not be saved.')
      disk.current = next?.blob
      if (!next) await trackStore('readwrite', (store) => store.delete(id))
      if (!signal.aborted) {
        setTrack(next)
        if (resetAlignment) setAlignment(undefined)
      }
    } catch (reason) {
      if (!signal.aborted) {
        setError(
          reason instanceof Error && !(reason instanceof DOMException)
            ? reason.message
            : 'Could not save the recording settings on this device.',
        )
      }
    } finally {
      if (!signal.aborted) setBusy(false)
    }
  }

  function attach(name: string, load: (signal: AbortSignal) => Promise<Blob>) {
    pause()
    void saveTrack(async (signal) => {
      const recordingBlob = await load(signal)
      return {
        blob: recordingBlob,
        name,
        duration: await audioDuration(recordingBlob, signal),
        offset: -demoTime,
        anchor: demoTime,
        muted: track?.muted ?? false,
      }
    })
  }

  function align(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!track) return
    const seconds = Number(alignment ?? displayedTime)
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > track.duration) return
    pause()
    void saveTrack(() => ({ ...track, offset: seconds - demoTime, anchor: demoTime, rate: 1 }))
  }

  const displayedTime = track
    ? String(Math.min(track.duration, Math.round(Math.max(0, audioTime) * 100) / 100))
    : '0'

  useEffect(() => {
    if (!open) setAlignment(undefined)
  }, [open])
  if (!open) return null

  return (
    <div className="ob-voice" aria-busy={busy}>
      {track && (
        <section className="ob-voice__track" aria-label="Attached recording">
          <div className="ob-voice__row">
            <FileAudio className="ob-voice__track-icon" aria-hidden="true" size={18} />
            <strong className="ob-voice__name" title={track.name}>
              {track.name}
            </strong>
            <button
              type="button"
              className="ob-voice__icon"
              disabled={busy}
              aria-label={track.muted ? 'Unmute recording' : 'Mute recording'}
              title={track.muted ? 'Unmute recording' : 'Mute recording'}
              onClick={() => void saveTrack(() => ({ ...track, muted: !track.muted }), false)}
            >
              {track.muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
            </button>
            <button
              type="button"
              className="ob-voice__icon"
              disabled={busy}
              aria-label="Remove recording"
              title="Remove recording"
              onClick={() => void saveTrack(() => undefined)}
            >
              <Trash2 size={17} />
            </button>
          </div>
          <AudioPreview
            blob={track.blob}
            duration={track.duration}
            time={Number(alignment ?? displayedTime)}
            disabled={busy}
            change={setAlignment}
          />
          <form onSubmit={align} className="ob-voice__sync">
            <label htmlFor={fieldId}>Recording time (seconds)</label>
            <div className="ob-voice__row">
              <input
                id={fieldId}
                type="number"
                min="0"
                max={track.duration}
                step="any"
                required
                disabled={busy}
                value={alignment ?? displayedTime}
                onFocus={() => {
                  pause()
                  setAlignment(alignment ?? displayedTime)
                }}
                onChange={(event) => setAlignment(event.target.value)}
              />
              <button type="submit" className="ob-voice__accent" disabled={busy}>
                <Link2 size={16} /> Sync here
              </button>
            </div>
            <p>Sync here sets a new start at demo {demoClock(demoTime)}.</p>
            {track.anchor !== undefined && (
              <div className="ob-voice__row">
                <button
                  type="button"
                  disabled={
                    busy ||
                    demoTime - track.anchor < 30 ||
                    alignment === '' ||
                    Number(alignment ?? displayedTime) > track.duration ||
                    Number(alignment ?? displayedTime) < 0
                  }
                  onClick={() =>
                    void saveTrack(() => ({
                      ...track,
                      ...calibrate(track, demoTime, Number(alignment ?? displayedTime)),
                    }))
                  }
                >
                  Correct drift
                </button>
                <p>
                  {demoTime - track.anchor < 30
                    ? 'Move 30s past the start to set a second sync point.'
                    : 'Keep the start at ' + demoClock(track.anchor) + ' and align this point.'}{' '}
                  {track.rate && track.rate !== 1 ? 'Speed ' + (track.rate * 100).toFixed(3) + '%' : ''}
                </p>
              </div>
            )}
          </form>
        </section>
      )}

      <div className="ob-voice__sources">
        <p>Audio stays on this PC and is excluded from workspace exports.</p>
        {track && disk.current !== track.blob && (
          <button type="button" disabled={busy} onClick={() => void saveTrack(() => track)}>
            Save browser recording to this PC
          </button>
        )}
        <input
          ref={fileInput}
          type="file"
          accept="audio/*,.wav,.mp3,.ogg,.m4a,.flac,.aac,.webm"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) attach(file.name, async () => file)
          }}
        />
        <button type="button" disabled={busy} onClick={() => fileInput.current?.click()}>
          <Upload size={16} /> {track ? 'Replace with audio file' : 'Attach audio file'}
        </button>
        {recordings.length > 0 && (
          <div className="ob-voice__row">
            <select
              aria-label="TeamSpeak recording"
              disabled={busy}
              value={selectedRecording}
              onChange={(event) => setRecording(event.target.value)}
            >
              <option value="">Choose a TeamSpeak recording</option>
              {recordings.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy || !selectedRecording}
              onClick={() => {
                attach(selectedRecording, async (signal) => {
                  const response = await fetch(`/api/audio?id=${encodeURIComponent(selectedRecording)}`, {
                    signal,
                  })
                  if (!response.ok) throw new Error('Could not read the TeamSpeak recording.')
                  return response.blob()
                })
              }}
            >
              {track ? 'Replace' : 'Attach'}
            </button>
          </div>
        )}
      </div>

      {busy && <p role="status">Working with the local recording…</p>}
      {error && (
        <p className="ob-voice__error" role="alert">
          {error}
        </p>
      )}
      {playbackError && (
        <div className="ob-voice__row">
          <p role="status">{playbackError}</p>
          {player.current?.blocked && (
            <button
              type="button"
              onClick={() => {
                if (player.current) player.current.blocked = false
                setPlaybackError('')
                if (playing && track && audioTime >= 0 && audioTime < track.duration) startAudio()
              }}
            >
              Retry audio
            </button>
          )}
        </div>
      )}

      <section className="ob-voice__help" aria-label="TeamSpeak recording instructions">
        {plugin && (
          <a className="ob-voice__download" href="/api/plugin" download>
            <Download size={16} /> Download TeamSpeak plugin
          </a>
        )}
        <p>TeamSpeak 3 · Windows 64-bit · Plugin API 26</p>
        <p>
          Get consent from everyone before recording. Enter <code>/openbox start</code> in TeamSpeak to
          record, then <code>/openbox stop</code> to save the WAV.
        </p>
      </section>
    </div>
  )
}
