// Generate a self-contained page for an isolated WebView2. No mic, network or app profile.
// node scripts/test-mesh-voice.mjs /path/to/new-test.html
import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { URL } from 'node:url'
import ts from 'typescript'

const source = readFileSync(new URL('../src/mesh/voice.ts', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
})

async function record({ VOICE_BITRATE, readWebmOpus, voiceAttachment, isOggOpus }) {
  const { AudioContext, MediaRecorder, setTimeout, Blob, window, navigator } = globalThis
  const context = new AudioContext({ sampleRate: 48000 })
  const tone = context.createOscillator()
  const sink = context.createMediaStreamDestination()
  tone.connect(sink)
  try {
    await context.resume()
    const mimeType = 'audio/webm;codecs=opus'
    const recorder = new MediaRecorder(sink.stream, { mimeType, audioBitsPerSecond: VOICE_BITRATE })
    const chunks = []
    const stopped = new Promise((resolve, reject) => {
      recorder.ondataavailable = (event) => chunks.push(event.data)
      recorder.onerror = reject
      recorder.onstop = resolve
    })
    recorder.start()
    tone.start()
    await new Promise((resolve) => setTimeout(resolve, 2000))
    recorder.stop()
    await stopped
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer())
    const packets = readWebmOpus(bytes)?.packets.length
    const attachment = voiceAttachment(bytes)
    if (!packets || !attachment || !isOggOpus(attachment.data)) throw Error('Invalid Opus')
    const decoded = await context.decodeAudioData(attachment.data.slice().buffer)
    const samples = decoded.getChannelData(0)
    const crossings = samples.reduce(
      (sum, value, i) => sum + Number(value > 0 && samples[i - 1] <= 0),
      0
    )
    const hz = Math.round(crossings / decoded.duration)
    if (decoded.duration < 1.5 || Math.abs(hz - 440) > 15) throw Error('Invalid tone ' + hz)
    const runtime = window.chrome?.webview ? 'WebView2' : navigator.userAgent
    return [
      'PASS',
      runtime,
      recorder.mimeType,
      bytes.length,
      packets,
      attachment.name,
      attachment.data.length,
      hz,
    ].join(' | ')
  } finally {
    sink.stream.getTracks().forEach((track) => track.stop())
    await context.close()
  }
}

writeFileSync(
  process.argv[2],
  `<!doctype html><meta charset="utf-8"><title>Mesh Opus</title>
<button>Record 440 Hz</button><output></output>
<script type="module">
${outputText}
${record.toString()}
const button = document.querySelector('button')
button.onclick = async () => {
  button.disabled = true
  const output = document.querySelector('output')
  try { output.textContent = await record({ VOICE_BITRATE, readWebmOpus, voiceAttachment, isOggOpus }) }
  catch (error) { output.textContent = 'FAIL ' + error }
  finally { button.disabled = false }
}
</script>`,
  { flag: 'wx' }
)
