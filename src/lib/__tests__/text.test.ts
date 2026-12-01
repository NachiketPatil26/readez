import { describe, expect, it } from 'vitest'
import { markdownToHtml, txtToHtml } from '../formats/text'

describe('markdownToHtml', () => {
  it('converts headings, emphasis, lists and code', () => {
    const html = markdownToHtml('# Title\n\nSome *em* and **bold**.\n\n- one\n- two\n\n```\ncode <b>\n```')
    expect(html).toContain('<h1>Title</h1>')
    expect(html).toContain('<em>em</em>')
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('<ul><li>one</li><li>two</li></ul>')
    expect(html).toContain('<pre><code>code &lt;b&gt;</code></pre>')
  })
})

describe('txtToHtml', () => {
  it('turns chapter-like lines into headings and blocks into paragraphs', () => {
    const html = txtToHtml('CHAPTER I\n\nIt was a dark\nand stormy night.\n\nThe end.')
    expect(html).toContain('<h2>CHAPTER I</h2>')
    expect(html).toContain('<p>It was a dark and stormy night.</p>')
  })
})
