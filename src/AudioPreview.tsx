import { useEffect, useRef, useState } from 'react'
import { waveform } from './sync'
import { clock } from './model'
import { Play, Square } from 'lucide-react'

const cache = new WeakMap<Blob, Float32Array>()
export default function AudioPreview({
  blob,
  duration,
  time,
  change,
  disabled,
}: {
  blob: Blob
  duration: number
  time: number
  change: (v: string) => void
  disabled: boolean
}) {
  const ref = useRef<HTMLAudioElement>(null)
  const [listening, listen] = useState(false)
  const [error, warn] = useState('')
  const [peaks, setPeaks] = useState(cache.get(blob))
  const value = Math.min(duration, Math.max(0, time || 0))
  useEffect(() => {
    const audio = ref.current!
    const url = URL.createObjectURL(blob)
    audio.src = url
    const controller = new AbortController()
    setPeaks(cache.get(blob))
    if (!cache.has(blob))
      void waveform(blob, controller.signal)
        .then((result) => {
          if (result && !controller.signal.aborted) {
            cache.set(blob, result)
            setPeaks(result)
          }
        })
        .catch(() => {})
    return () => {
      controller.abort()
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      URL.revokeObjectURL(url)
    }
  }, [blob])
  useEffect(() => {
    ref.current?.pause()
    listen(false)
  }, [value, disabled, blob])
  function adjust(v: number) {
    change(String(Math.min(duration, Math.max(0, Math.round(v * 1000) / 1000))))
  }
  return (
    <div className="audio-preview">
      <audio
        ref={ref}
        preload="metadata"
        onPause={() => listen(false)}
        onPlaying={() => listen(true)}
        onTimeUpdate={(e) => {
          if (e.currentTarget.currentTime >= value + 4) e.currentTarget.pause()
        }}
      />
      <div className="wave">
        {peaks && (
          <svg viewBox="0 0 400 48" preserveAspectRatio="none" aria-hidden="true">
            <path
              stroke="currentColor"
              d={Array.from(peaks, (v, i) => {
                const a = Math.max(0.65, Math.sqrt(v) * 23)
                return 'M' + (i + 0.5) + ' ' + (24 - a) + 'v' + 2 * a
              }).join(' ')}
            />
          </svg>
        )}
        <input
          type="range"
          min={0}
          step="any"
          max={duration}
          value={value}
          aria-label="Recording preview position"
          aria-valuetext={clock(value)}
          disabled={disabled}
          onChange={(e) => adjust(+e.target.value)}
        />
      </div>
      <div className="ob-voice__row">
        <button
          type="button"
          disabled={disabled || value >= duration}
          title="Listen to four seconds from the selected recording time"
          onClick={() => {
            const audio = ref.current!
            if (listening) return audio.pause()
            warn('')
            audio.currentTime = value
            void audio.play().catch((e) => {
              if (e.name !== 'AbortError') warn('Could not preview this recording.')
            })
          }}
        >
          {listening ? (
            <>
              <Square size={13} />
              Stop
            </>
          ) : (
            <>
              <Play size={13} />
              Listen
            </>
          )}
        </button>
        <button type="button" disabled={disabled || value === 0} onClick={() => adjust(value - 0.1)}>
          −100 ms
        </button>
        <button type="button" disabled={disabled || value === duration} onClick={() => adjust(value + 0.1)}>
          +100 ms
        </button>
        <small>{clock(duration)}</small>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
