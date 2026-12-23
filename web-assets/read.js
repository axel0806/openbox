importScripts('./wasm_exec.js')
onmessage = async ({ data: file }) => {
  const reader = new FileReaderSync()
  let offset = 0,
    chunk = new Uint8Array(),
    last = -1,
    finished = false
  const rounds = []
  self.demoName = file.name
  self.readDemo = (n) => {
    if (!chunk.length && offset < file.size) {
      chunk = new Uint8Array(reader.readAsArrayBuffer(file.slice(offset, offset + 1024 * 1024)))
      offset += chunk.length
      const progress = Math.floor((98 * offset) / file.size)
      if (progress > last) postMessage({ progress: (last = progress) })
    }
    const result = chunk.subarray(0, n)
    chunk = chunk.subarray(n)
    return result
  }
  self.demoError = (message) => {
    finished = true
    postMessage({ error: message.slice(0, 200) })
  }
  self.demoRound = (bytes) => rounds.push(bytes)
  self.demoDone = (map, skipped, digest) => {
    const { Teams, Score, Winner } = JSON.parse(new TextDecoder().decode(rounds.at(-1)))
    finished = true
    postMessage(
      { map, skipped, digest, rounds, last: { Teams, Score, Winner } },
      rounds.map((r) => r.buffer),
    )
  }
  try {
    const response = await fetch('./parser.bin')
    if (!response.ok) throw Error('Parser download failed. Reconnect and retry.')
    const wasm = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    const go = new Go()
    const { instance } = await WebAssembly.instantiate(wasm, go.importObject)
    await go.run(instance)
    if (!finished) demoError('The parser stopped. Try a smaller recording.')
  } catch (e) {
    demoError(e.message)
  }
}
