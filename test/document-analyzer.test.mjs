import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import AdmZip from 'adm-zip'
import { analyzeDocument, getSupportedExtensions } from '../backend/document-analyzer.js'

describe('AI Document & Text Origin Detector', () => {
  it('supports daily file formats (PPT, Word, Excel, PDF, Text, CSV, etc.)', () => {
    const exts = getSupportedExtensions()
    assert.ok(exts.includes('.pdf'), 'must support PDF')
    assert.ok(exts.includes('.docx'), 'must support Word docx')
    assert.ok(exts.includes('.pptx'), 'must support PPT pptx')
    assert.ok(exts.includes('.xlsx'), 'must support Excel xlsx')
    assert.ok(exts.includes('.csv'), 'must support CSV')
    assert.ok(exts.includes('.txt'), 'must support TXT')
  })

  it('detects AI-generated text with classic LLM clichés, low burstiness and symmetry', async () => {
    const aiText = `In today's fast-paced digital world, it is crucial to understand the multifaceted landscape of modern technology.
Delving into this rich tapestry of innovation serves as a testament to human progress.
Artificial intelligence plays a pivotal role in shaping our ever-evolving landscape.
Furthermore, we must seamlessly integrate these tools to navigate the complexities of our era.
In conclusion, it is clear that embracing this paradigm is of paramount importance.

Key Strategic Pillars:
- **Scalable Architecture:** Ensures systems remain robust and responsive under growing demands.
- **Data Governance:** Maintains stringent compliance across all operational touchpoints.
- **User Centricity:** Fosters sustained user engagement and seamless customer journeys.
`
    const bytes = Buffer.from(aiText, 'utf8')
    const result = await analyzeDocument({
      bytes,
      fileName: 'Strategy_Executive_Summary.txt',
      mimeType: 'text/plain'
    })

    assert.equal(result.verdict, 'likely_ai_generated')
    assert.ok(result.aiProbability >= 65, `Expected high AI probability, got ${result.aiProbability}%`)
    assert.ok(result.parameters.clichés.count >= 4, 'Should detect multiple LLM clichés')
    assert.equal(result.parameters.symmetry.isSymmetrical, true, 'Should detect symmetrical bold bullet structure')
  })

  it('identifies human-authored text with high burstiness, contractions, and natural variance', async () => {
    const humanText = `Hey team, quick update on where we're at right now.
I was checking the latest deployment logs this morning and noticed a weird spike in latency around 3 AM.
It's not breaking anything yet, but we shouldn't just let it slide.
Can we jump on a 5-minute call before lunch?
Also, don't forget to submit your time-off requests by Thursday if you're taking off next week. Thanks!
`
    const bytes = Buffer.from(humanText, 'utf8')
    const result = await analyzeDocument({
      bytes,
      fileName: 'morning_standup_notes.txt',
      mimeType: 'text/plain'
    })

    assert.equal(result.verdict, 'likely_human_written')
    assert.ok(result.aiProbability < 35, `Expected low AI probability, got ${result.aiProbability}%`)
    assert.equal(result.parameters.clichés.count, 0)
  })

  it('detects AI-generated Word document with zero edit time and AI clichés', async () => {
    const zip = new AdmZip()
    zip.addFile('word/document.xml', Buffer.from(`
      <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>
          <w:p><w:r><w:t>In today's fast-paced world, organizations must delve into multifaceted solutions.</w:t></w:r></w:p>
          <w:p><w:r><w:t>This serves as a testament to unlocking the full potential of digital transformation.</w:t></w:r></w:p>
          <w:p><w:r><w:t>In conclusion, it is evident that these strategies play a pivotal role.</w:t></w:r></w:p>
        </w:body>
      </w:document>
    `))
    zip.addFile('docProps/app.xml', Buffer.from(`
      <Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
        <TotalTime>0</TotalTime>
        <Application>Microsoft Office Word</Application>
      </Properties>
    `))
    const bytes = zip.toBuffer()

    const result = await analyzeDocument({
      bytes,
      fileName: 'Digital_Transformation_Report.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    })

    assert.ok(result.aiProbability >= 60)
    assert.ok(result.parameters.clichés.count >= 3)
  })

  it('detects AI presentation tools and slide structure in PowerPoint (.pptx)', async () => {
    const zip = new AdmZip()
    zip.addFile('ppt/slides/slide1.xml', Buffer.from(`
      <p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
        <p:cSld><p:spTree><p:sp><p:txBody>
          <a:p><a:r><a:t>Harnessing the Power of Next-Gen Technology</a:t></a:r></a:p>
          <a:p><a:r><a:t>In today's fast-paced era, we must navigate the complexities of modern markets.</a:t></a:r></a:p>
        </p:txBody></p:sp></p:spTree></p:cSld>
      </p:sld>
    `))
    zip.addFile('docProps/core.xml', Buffer.from(`
      <cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/">
        <dc:creator>Gamma.app AI Generator</dc:creator>
      </cp:coreProperties>
    `))
    const bytes = zip.toBuffer()

    const result = await analyzeDocument({
      bytes,
      fileName: 'Market_Overview.pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    })

    assert.equal(result.verdict, 'likely_ai_generated')
    assert.ok(result.parameters.metadata.detectedGenerators.length > 0)
    assert.ok(result.parameters.metadata.detectedGenerators[0].includes('Gamma'))
  })
})
