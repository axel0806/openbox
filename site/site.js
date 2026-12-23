const motion = matchMedia('(prefers-reduced-motion: reduce)')
const stage = document.querySelector('.stage')
const slider = stage.querySelector('input'),
  button = stage.querySelector('button'),
  output = stage.querySelector('output')
const ctx = stage.querySelector('canvas').getContext('2d')
const visibility = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.target === stage) {
      visible = entry.isIntersecting
      resume()
    } else if (entry.isIntersecting) {
      entry.target.classList.add('reveal')
      visibility.unobserve(entry.target)
    }
  }
})
let visible = false,
  playing = !motion.matches,
  frame = 0,
  last = 0,
  time = 15,
  game
visibility.observe(stage)
document.querySelectorAll('article,h2,figure').forEach((el) => visibility.observe(el))
function scroll() {
  stage.style.setProperty('--drift', (motion.matches ? 0 : Math.min(90, scrollY * 0.13)) + 'px')
}
addEventListener('scroll', scroll, { passive: true })
function render() {
  const { frames, names, ct } = game
  const idx = frames.findIndex((f) => f[0] >= time)
  const end = idx < 0 ? frames.length - 1 : idx
  const a = frames[Math.max(0, end - 1)],
    b = frames[end]
  const t = Math.min(1, Math.max(0, (time - a[0]) / (b[0] - a[0] || 1)))
  ctx.setTransform(960 / 1024, 0, 0, 960 / 1024, 0, 0)
  ctx.clearRect(0, 0, 1024, 1024)
  names.forEach((name, i) => {
    const start = a[i + 1],
      finish = b[i + 1]
    if (!start || !finish) return
    const x = start[0] + (finish[0] - start[0]) * t,
      y = start[1] + (finish[1] - start[1]) * t
    const color = i < ct ? '#65c0ff' : '#ffb650'
    ctx.beginPath()
    for (let n = Math.max(0, end - 14); n < end; n++) {
      const point = frames[n][i + 1]
      if (point) ctx.lineTo(...point)
    }
    ctx.lineTo(x, y)
    ctx.strokeStyle = color + 'ad'
    ctx.lineWidth = 7
    ctx.lineJoin = 'round'
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(x, y, 21, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = '#080808'
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.fillStyle = 'black'
    ctx.font = 'bold 27px Inter, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(String((i + 1) % 10), x, y + 10)
  })
  slider.value = time
  output.textContent = Math.floor(time / 60) + ':' + String(Math.floor(time % 60)).padStart(2, '0')
}
function tick(now) {
  if (last) time += (now - last) / 1000
  last = now
  if (time >= +slider.max) time = 0
  render()
  frame = requestAnimationFrame(tick)
}
function resume() {
  cancelAnimationFrame(frame)
  last = 0
  button.textContent = playing ? 'Ⅱ' : '▶'
  button.setAttribute('aria-label', playing ? 'Pause replay' : 'Play replay')
  if (game && playing && visible && !document.hidden) frame = requestAnimationFrame(tick)
}
button.onclick = () => {
  playing = !playing
  resume()
}
slider.oninput = () => {
  playing = false
  time = +slider.value
  resume()
  render()
}
slider.disabled = true
document.addEventListener('visibilitychange', resume)
motion.onchange = () => {
  playing = !motion.matches
  scroll()
  resume()
}
fetch('round.json')
  .then((r) => r.json())
  .then((data) => {
    game = data
    slider.disabled = button.disabled = false
    render()
    resume()
  })
  .catch(() => {
    stage.querySelector('.transport').innerHTML = '<a href="viewer/">Open sample replay ↗</a>'
  })
