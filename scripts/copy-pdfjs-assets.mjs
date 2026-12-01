// Copies pdf.js runtime data (CJK cmaps, standard fonts, wasm decoders) into
// public/pdfjs so PDFs render fully offline.
import fs from 'node:fs'
const from = 'node_modules/pdfjs-dist'
const to = 'public/pdfjs'
fs.rmSync(to, { recursive: true, force: true })
for (const dir of ['cmaps', 'standard_fonts', 'wasm']) {
  if (fs.existsSync(`${from}/${dir}`)) fs.cpSync(`${from}/${dir}`, `${to}/${dir}`, { recursive: true })
}
console.log('pdf.js assets copied to', to)
