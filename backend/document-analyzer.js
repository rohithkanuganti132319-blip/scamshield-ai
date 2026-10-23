import AdmZip from 'adm-zip'
import { PDFParse } from 'pdf-parse'
import { extractUrls } from '../shared/detector.js'

const maxDocumentBytes = 25 * 1024 * 1024 // 25 MB limit
const maxExtractedTextChars = 20000

// Supported extensions mapping
const extensionTypes = {
  '.docx': 'Word Document',
  '.doc': 'Legacy Word Document',
  '.docm': 'Macro-Enabled Word Document',
  '.dotx': 'Word Template',
  '.xlsx': 'Excel Spreadsheet',
  '.xls': 'Legacy Excel Spreadsheet',
  '.xlsm': 'Macro-Enabled Excel Spreadsheet',
  '.csv': 'CSV Data File',
  '.tsv': 'TSV Data File',
  '.pptx': 'PowerPoint Presentation',
  '.ppt': 'Legacy PowerPoint Presentation',
  '.pptm': 'Macro-Enabled PowerPoint Presentation',
  '.pdf': 'PDF Document',
  '.txt': 'Plain Text File',
  '.rtf': 'Rich Text Document',
  '.md': 'Markdown Document',
  '.markdown': 'Markdown Document',
  '.log': 'Log File',
  '.json': 'JSON Document',
  '.eml': 'Email Message File'
}

export function getSupportedExtensions() {
  return Object.keys(extensionTypes)
}

function getFileExtension(filename = '') {
  const match = filename.toLowerCase().match(/\.[a-z0-9]+$/)
  return match ? match[0] : ''
}

function cleanExtractedText(text = '') {
  return text
    .normalize('NFC')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/[^\S\r\n]+/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function extractTextBetweenTags(xml, tagName) {
  const regex = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'gi')
  const results = []
  let match
  while ((match = regex.exec(xml)) !== null) {
    const text = match[1].replace(/<[^>]+>/g, '').trim()
    if (text) results.push(text)
  }
  return results
}

// ---------------------------------------------------------------------------
// 1. LLM Clichés, Stereotypical Transition Tropes & Formulaic Phrasing Rules
// ---------------------------------------------------------------------------
const aiClichés = [
  { pattern: /\bin today's (?:fast-paced|rapidly evolving|digital|interconnected|modern) (?:world|landscape|era|society|age)\b/i, name: "Formulaic opening cliché ('In today's fast-paced...')" },
  { pattern: /\bdelve(?:s|d|ing)? into\b/i, name: "Overused LLM verb ('delve into')" },
  { pattern: /\b(?:serves as a )?testament to\b/i, name: "Classic AI cliché ('testament to')" },
  { pattern: /\b(?:rich )?tapestry of\b/i, name: "Classic AI metaphor ('tapestry of')" },
  { pattern: /\bbeacon of (?:hope|light|innovation|progress)\b/i, name: "Classic AI trope ('beacon of...')" },
  { pattern: /\bplays a (?:pivotal|crucial|vital|fundamental) role\b/i, name: "Overused AI transition ('plays a pivotal role')" },
  { pattern: /\bharness(?:ing)? the power of\b/i, name: "Overused AI phrase ('harness the power of')" },
  { pattern: /\bseamlessly integrate(?:s|d|ing)?\b/i, name: "LLM buzzword ('seamlessly integrate')" },
  { pattern: /\bnavigat(?:e|ing|es) the (?:complexities|landscape|nuances) of\b/i, name: "LLM trope ('navigating the complexities of')" },
  { pattern: /\bit is (?:crucial|essential|imperative|paramount) to (?:remember|understand|note|recognize)\b/i, name: "Formulaic moralizing / emphasis ('It is crucial to understand')" },
  { pattern: /\bmultifaceted\b/i, name: "Overused LLM adjective ('multifaceted')" },
  { pattern: /\bnuanced (?:approach|understanding|perspective)\b/i, name: "Overused AI phrase ('nuanced approach')" },
  { pattern: /\bholistic (?:approach|perspective|view)\b/i, name: "Overused AI phrase ('holistic approach')" },
  { pattern: /\bfoster(?:ing)? (?:a culture of|innovation|growth|collaboration)\b/i, name: "Overused LLM verb ('fostering a culture of')" },
  { pattern: /\binextricably linked|intertwined\b/i, name: "Overused LLM trope ('inextricably linked')" },
  { pattern: /\blet's (?:explore|dive in|delve|take a closer look)\b/i, name: "Chatbot conversational prompt ('Let's explore')" },
  { pattern: /\bin conclusion, (?:it is clear that|we can see that|it is evident)\b/i, name: "Robotic essay conclusion ('In conclusion, ...')" },
  { pattern: /\bnot only\b.{5,60}\bbut also\b/i, name: "Overly symmetrical syntactic balancing ('not only... but also')" },
  { pattern: /\bever-evolving landscape\b/i, name: "AI cliché ('ever-evolving landscape')" },
  { pattern: /\bunlocking the (?:full )?potential\b/i, name: "AI buzzword ('unlocking the potential')" },
  { pattern: /\bdemystifying\b/i, name: "AI buzzword ('demystifying')" },
  { pattern: /\bgame-changer\b/i, name: "AI buzzword ('game-changer')" },
  { pattern: /\bcornerstone of\b/i, name: "AI metaphor ('cornerstone of')" },
  { pattern: /\bgroundbreaking\b/i, name: "AI hype adjective ('groundbreaking')" },
  { pattern: /\bparamount importance\b/i, name: "AI formal trope ('paramount importance')" },
  { pattern: /\bvaluable insights?\b/i, name: "AI filler ('valuable insights')" }
]

// Known AI tools and generator footprints in metadata
const knownAiGenerators = [
  { name: 'Gamma.app (AI Slides & Docs)', pattern: /gamma\.app|gamma app|gamma presentation/i },
  { name: 'Tome AI', pattern: /tome\.app|tome ai/i },
  { name: 'SlidesAI', pattern: /slidesai|slides ai/i },
  { name: 'Microsoft Copilot', pattern: /copilot|office365-copilot/i },
  { name: 'OpenAI / ChatGPT Export', pattern: /chatgpt|openai|gpt-4|gpt-3\.5/i },
  { name: 'Claude (Anthropic)', pattern: /claude|anthropic/i },
  { name: 'Canva Magic Design', pattern: /canva magic|canva ai/i },
  { name: 'Beautiful.ai', pattern: /beautiful\.ai/i },
  { name: 'QuillBot AI', pattern: /quillbot/i },
  { name: 'Jasper AI', pattern: /jasper\.ai|jasper ai/i },
  { name: 'ChatPDF', pattern: /chatpdf/i }
]

// ---------------------------------------------------------------------------
// 2. Stylometric & Statistical Parameters
// ---------------------------------------------------------------------------

/**
 * Calculates sentence length variance (Burstiness).
 * Humans naturally mix short, medium, and long meandering sentences (high std dev).
 * LLMs generate sentences with remarkably uniform pacing and word count (low std dev).
 */
function analyzeBurstiness(text) {
  const rawSentences = text
    .split(/(?:[.?!]+[\s\n]+|\n+)/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).filter(Boolean).length >= 3)

  if (rawSentences.length < 3) {
    return {
      stdDev: 0,
      meanWords: 0,
      sentenceCount: rawSentences.length,
      rating: 'Insufficient Data',
      explanation: 'Text contains too few sentences for reliable burstiness analysis.'
    }
  }

  const wordCounts = rawSentences.map((s) => s.split(/\s+/).filter(Boolean).length)
  const mean = wordCounts.reduce((a, b) => a + b, 0) / wordCounts.length
  const variance = wordCounts.reduce((sum, count) => sum + Math.pow(count - mean, 2), 0) / wordCounts.length
  const stdDev = Math.sqrt(variance)

  let rating = 'Normal'
  let explanation = 'Moderate sentence length variance.'
  if (stdDev < 4.2) {
    rating = 'Very Low (Uniform / Robotic)'
    explanation = `Sentence lengths average ${mean.toFixed(1)} words with very low variation (std dev: ${stdDev.toFixed(1)}). Uniform rhythm is a strong hallmark of AI generation.`
  } else if (stdDev < 6.2) {
    rating = 'Low-Moderate'
    explanation = `Sentence length variation is somewhat uniform (std dev: ${stdDev.toFixed(1)}).`
  } else if (stdDev > 8.5) {
    rating = 'High (Natural Human Variety)'
    explanation = `Sentence lengths fluctuate widely from short punchy statements to complex sentences (std dev: ${stdDev.toFixed(1)}). Strong indicator of human authorship.`
  }

  return {
    stdDev: Math.round(stdDev * 10) / 10,
    meanWords: Math.round(mean * 10) / 10,
    sentenceCount: rawSentences.length,
    rating,
    explanation
  }
}

/**
 * Evaluates Type-Token Ratio (Vocabulary Richness).
 */
function analyzeVocabulary(text) {
  const words = text.toLowerCase().match(/\b[a-z]{2,}\b/g) || []
  if (words.length < 20) {
    return { totalWords: words.length, uniqueWords: 0, ttr: 0, rating: 'Short' }
  }
  const unique = new Set(words)
  const ttr = (unique.size / words.length) * 100

  return {
    totalWords: words.length,
    uniqueWords: unique.size,
    ttr: Math.round(ttr * 10) / 10,
    rating: ttr < 40 ? 'Repetitive' : ttr > 68 ? 'Rich' : 'Balanced'
  }
}

/**
 * Evaluates Symmetrical Formatting (Parallel bold bullet points typical of ChatGPT outlines).
 */
function analyzeSymmetry(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const boldBulletPattern = /^[-*•\d+.]\s*(?:\*\*[^*]+\*\*|"[^"]+"):?/
  const matchingBullets = lines.filter((l) => boldBulletPattern.test(l))
  const isSymmetrical = matchingBullets.length >= 3

  return {
    isSymmetrical,
    bulletCount: matchingBullets.length,
    explanation: isSymmetrical
      ? `Found ${matchingBullets.length} symmetrical bold-header bullet items. LLMs consistently generate lists with identical bold title + colon structure.`
      : null
  }
}

/**
 * Scans text for classic LLM clichés and overused tropes.
 */
function scanAiClichés(text) {
  const matches = []
  const seenPatterns = new Set()

  for (const item of aiClichés) {
    const found = text.match(item.pattern)
    if (found && !seenPatterns.has(item.name)) {
      seenPatterns.add(item.name)
      matches.push({
        name: item.name,
        quote: found[0],
        category: 'AI Phrasing Marker'
      })
    }
  }

  const words = text.split(/\s+/).filter(Boolean).length
  const densityPer100Words = words > 0 ? (matches.length / words) * 100 : 0

  return {
    matches,
    count: matches.length,
    density: Math.round(densityPer100Words * 100) / 100
  }
}

// ---------------------------------------------------------------------------
// 3. Document Parser & Metadata Extractor (PPT, Word, Excel, PDF, Text)
// ---------------------------------------------------------------------------

function parseOfficeDocument(bytes, ext) {
  const zip = new AdmZip(bytes)
  const entries = zip.getEntries()
  const textParts = []
  const metadata = {}
  let totalEditTime = null
  let revision = null
  let application = ''
  let creator = ''
  let slideCount = 0
  let sheetCount = 0

  for (const entry of entries) {
    const entryName = entry.entryName
    const lower = entryName.toLowerCase()

    // 1. Core and App Metadata
    if (lower === 'docprops/app.xml') {
      try {
        const xml = entry.getData().toString('utf8')
        const totalTimeMatch = xml.match(/<TotalTime>(\d+)<\/TotalTime>/i)
        if (totalTimeMatch) totalEditTime = Number(totalTimeMatch[1])
        const appMatch = xml.match(/<Application>([^<]+)<\/Application>/i)
        if (appMatch) application = appMatch[1]
      } catch {
        // ignore
      }
    }
    if (lower === 'docprops/core.xml') {
      try {
        const xml = entry.getData().toString('utf8')
        const creatorMatch = xml.match(/<dc:creator>([^<]+)<\/dc:creator>/i)
        if (creatorMatch) creator = creatorMatch[1]
        const revMatch = xml.match(/<cp:revision>(\d+)<\/cp:revision>/i)
        if (revMatch) revision = Number(revMatch[1])
      } catch {
        // ignore
      }
    }

    // 2. Word Document Text
    if (['.docx', '.docm', '.dotx'].includes(ext)) {
      if (lower === 'word/document.xml' || lower.startsWith('word/header') || lower.startsWith('word/footer')) {
        try {
          const xml = entry.getData().toString('utf8')
          const tags = extractTextBetweenTags(xml, 'w:t')
          if (tags.length) textParts.push(tags.join(' '))
        } catch {
          // ignore
        }
      }
    }

    // 3. Excel Spreadsheet Text & Sheets
    if (['.xlsx', '.xlsm'].includes(ext)) {
      if (lower === 'xl/sharedstrings.xml') {
        try {
          const xml = entry.getData().toString('utf8')
          const tags = extractTextBetweenTags(xml, 't')
          if (tags.length) textParts.push(tags.join(' '))
        } catch {
          // ignore
        }
      }
      if (lower.startsWith('xl/worksheets/sheet') && lower.endsWith('.xml')) {
        sheetCount++
      }
    }

    // 4. PowerPoint Presentation Text & Slides
    if (['.pptx', '.pptm'].includes(ext)) {
      if (lower.startsWith('ppt/slides/slide') && lower.endsWith('.xml')) {
        slideCount++
        try {
          const xml = entry.getData().toString('utf8')
          const tags = extractTextBetweenTags(xml, 'a:t')
          if (tags.length) textParts.push(tags.join(' '))
        } catch {
          // ignore
        }
      }
    }
  }

  metadata.totalEditTime = totalEditTime
  metadata.revision = revision
  metadata.application = application
  metadata.creator = creator
  if (slideCount) metadata.slideCount = slideCount
  if (sheetCount) metadata.sheetCount = sheetCount

  return {
    text: cleanExtractedText(textParts.join('\n')),
    metadata
  }
}

async function parsePdfDocument(bytes) {
  let text = ''
  let metadata = {}
  try {
    const parser = new PDFParse({ data: bytes })
    const parsed = await parser.getText()
    text = cleanExtractedText(parsed.text || '')
    const info = (await parser.getInfo())?.info || {}
    metadata.producer = info.Producer || ''
    metadata.creator = info.Creator || ''
    metadata.pageCount = parsed.pages?.length || parsed.total || 0
    metadata.creationDate = info.CreationDate || ''
    metadata.modDate = info.ModDate || ''
  } catch {
    // fallback raw string
    const raw = bytes.toString('binary')
    text = cleanExtractedText(raw.replace(/[^\x20-\x7E\r\n\t]/g, ' '))
  }
  return { text, metadata }
}

function parseTextFile(bytes) {
  const content = bytes.toString('utf8')
  return {
    text: cleanExtractedText(content),
    metadata: { characterCount: content.length }
  }
}

// ---------------------------------------------------------------------------
// 4. External AI Stylometric Cross-Validation (Gemini / Groq)
// ---------------------------------------------------------------------------

async function evaluateWithAiModel(text, fileName, { apiKey, aiProvider, aiModel }) {
  if (!apiKey || (!aiProvider || aiProvider === 'rules')) return null

  const prompt = `You are an expert stylometrist and AI text forensic reviewer.
Evaluate whether the following text was generated by an AI language model (such as ChatGPT, GPT-4, Claude, Gemini, or Copilot) or written by a human.
Examine:
- Predictability of phrasing, standard transitions, and lack of personal idiosyncrasies.
- Burstiness and sentence length uniformity.
- Typical LLM tropes (e.g. "delve into", "tapestry", "in conclusion", "it is crucial to recognize").
- Symmetrical formatting or robotic hedging.

Document Filename: "${fileName}"
Document Excerpt:
"""
${text.slice(0, 3500)}
"""

Return a JSON object with:
{
  "ai_probability": number (0 to 100),
  "verdict": "likely_ai_generated" | "mixed_or_edited" | "likely_human_written",
  "confidence": "high" | "medium" | "low",
  "reasons": string[],
  "detected_ai_phrases": string[],
  "summary": string
}`

  try {
    if (aiProvider === 'gemini') {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${aiModel || 'gemini-3.8-flash'}:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json' }
        }),
        signal: AbortSignal.timeout(15000)
      })
      if (!res.ok) return null
      const data = await res.json()
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text
      return JSON.parse(rawText)
    }

    if (aiProvider === 'groq') {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: aiModel || 'openai/gpt-oss-20b',
          messages: [
            { role: 'system', content: 'You are an AI origin detector. Respond strictly with valid JSON.' },
            { role: 'user', content: prompt }
          ],
          response_format: { type: 'json_object' }
        }),
        signal: AbortSignal.timeout(15000)
      })
      if (!res.ok) return null
      const data = await res.json()
      const rawText = data?.choices?.[0]?.message?.content
      return JSON.parse(rawText)
    }
  } catch (err) {
    console.warn('AI provider stylometric check skipped:', err.message)
  }
  return null
}

// ---------------------------------------------------------------------------
// 5. Main Orchestrator: Comprehensive Document AI Detection
// ---------------------------------------------------------------------------

export async function analyzeDocument({
  bytes,
  fileName,
  mimeType,
  apiKey,
  aiProvider = 'rules',
  aiModel,
  useAiAnalysis = false
}) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    const error = new Error('Please choose a document to inspect.')
    error.status = 400
    throw error
  }
  if (bytes.length > maxDocumentBytes) {
    const error = new Error('Document must be 25 MB or smaller.')
    error.status = 413
    throw error
  }

  const ext = getFileExtension(fileName)
  let parseResult = { text: '', metadata: {} }

  // 1. Extract text and metadata according to file type
  if (['.docx', '.xlsx', '.pptx', '.docm', '.xlsm', '.pptm', '.dotx'].includes(ext)) {
    try {
      parseResult = parseOfficeDocument(bytes, ext)
    } catch {
      parseResult = parseTextFile(bytes)
    }
  } else if (ext === '.pdf') {
    parseResult = await parsePdfDocument(bytes)
  } else {
    parseResult = parseTextFile(bytes)
  }

  const extractedText = (parseResult.text || '').slice(0, maxExtractedTextChars)
  const metadata = parseResult.metadata || {}

  // 2. Statistical & Linguistic Rule Calculations
  const burstiness = analyzeBurstiness(extractedText)
  const vocabulary = analyzeVocabulary(extractedText)
  const symmetry = analyzeSymmetry(extractedText)
  const clichés = scanAiClichés(extractedText)

  // 3. Scan Metadata for Known AI Tool Fingerprints
  const detectedGenerators = []
  const metadataBlob = JSON.stringify(metadata)

  for (const gen of knownAiGenerators) {
    if (gen.pattern.test(metadataBlob) || gen.pattern.test(fileName)) {
      detectedGenerators.push(gen.name)
    }
  }

  // Check PDF Producers
  if (metadata.producer && /headlesschrome|wkhtmltopdf|skia|pdfmake|chromium/i.test(metadata.producer)) {
    detectedGenerators.push(`Automated Web/Headless PDF Generator (${metadata.producer})`)
  }

  // Check TotalEditTime in Office docs (0 minutes with high word count is an AI copy-paste clue)
  const hasZeroEditTime = metadata.totalEditTime === 0 && vocabulary.totalWords > 150

  // 4. Multi-Parameter Scoring Engine
  let aiPoints = 0
  const reasons = []

  // Clichés points
  if (clichés.count > 0) {
    aiPoints += Math.min(45, clichés.count * 12)
    reasons.push(`Contains ${clichés.count} stereotypical AI cliché(s) (e.g. ${clichés.matches.slice(0, 3).map((c) => `"${c.quote}"`).join(', ')})`)
  }

  // Burstiness points
  if (burstiness.stdDev > 0 && burstiness.stdDev < 4.2) {
    aiPoints += 25
    reasons.push(`Very low sentence length variation (std dev: ${burstiness.stdDev}). Sentences maintain an unnaturally uniform cadence characteristic of LLMs.`)
  } else if (burstiness.stdDev > 0 && burstiness.stdDev < 6.0) {
    aiPoints += 12
    reasons.push(`Slightly uniform sentence pacing (std dev: ${burstiness.stdDev}).`)
  } else if (burstiness.stdDev > 8.5) {
    aiPoints -= 25
    reasons.push(`High natural burstiness (std dev: ${burstiness.stdDev}). Sentences vary widely in length, which strongly reflects human writing.`)
  }

  // Symmetrical bullet points
  if (symmetry.isSymmetrical) {
    aiPoints += 15
    reasons.push(symmetry.explanation)
  }

  // AI Tool Metadata
  if (detectedGenerators.length > 0) {
    aiPoints += 40
    reasons.push(`Document metadata identifies known AI tool signatures: ${detectedGenerators.join(', ')}.`)
  }

  // Zero edit time
  if (hasZeroEditTime) {
    aiPoints += 18
    reasons.push('Word document metadata reports 0 minutes of total editing time, consistent with immediate AI generation or paste.')
  }

  // Check for natural human markers (contractions, first-person narrative)
  const contractions = (extractedText.match(/\b(?:I'm|can't|don't|won't|it's|we've|shouldn't|you're)\b/gi) || []).length
  if (contractions > 4 && clichés.count === 0) {
    aiPoints -= 15
    reasons.push(`Uses frequent natural contractions (${contractions} found) without AI corporate clichés.`)
  }

  // 5. Optional Deep AI Stylometric Cross-Validation
  let aiModelEval = null
  if (useAiAnalysis && extractedText.length > 80 && (aiProvider === 'gemini' || aiProvider === 'groq')) {
    aiModelEval = await evaluateWithAiModel(extractedText, fileName, { apiKey, aiProvider, aiModel })
    if (aiModelEval?.ai_probability !== undefined) {
      // Blend 60% rule-based + 40% AI model evaluation
      const blendedScore = Math.round((aiPoints * 0.6) + (aiModelEval.ai_probability * 0.4))
      aiPoints = Math.max(0, Math.min(100, blendedScore))
      if (aiModelEval.reasons?.length) {
        for (const r of aiModelEval.reasons) {
          if (!reasons.includes(r)) reasons.push(r)
        }
      }
    }
  }

  // Clamp probability 0 to 100
  const aiProbability = Math.max(0, Math.min(100, aiPoints))

  // Determine Verdict
  let verdict = 'likely_human_written'
  let verdictLabel = 'Likely Human-Written'
  let confidence = 'medium'

  if (aiProbability >= 65) {
    verdict = 'likely_ai_generated'
    verdictLabel = 'Likely AI-Generated'
    confidence = aiProbability >= 80 ? 'high' : 'medium'
  } else if (aiProbability >= 35) {
    verdict = 'mixed_or_edited'
    verdictLabel = 'Mixed / AI-Assisted Edit'
    confidence = 'medium'
  } else {
    verdict = 'likely_human_written'
    verdictLabel = 'Likely Human-Written'
    confidence = aiProbability <= 15 ? 'high' : 'medium'
  }

  const summary = verdict === 'likely_ai_generated'
    ? `This document demonstrates strong markers of AI generation (${aiProbability}% AI probability). Telltale indicators include ${reasons.slice(0, 2).join(' and ')}.`
    : verdict === 'mixed_or_edited'
      ? `This document shows a combination of AI-assisted and human editing (${aiProbability}% AI probability). Certain sections show formulaic LLM patterns alongside natural human variability.`
      : `This document shows natural human writing characteristics (${100 - aiProbability}% human confidence). Sentence rhythm, phrasing, and metadata reflect genuine human authorship.`

  return {
    fileName,
    fileType: extensionTypes[ext] || 'Document File',
    fileSize: bytes.length,
    verdict,
    verdictLabel,
    aiProbability,
    confidence,
    summary,
    parameters: {
      burstiness,
      vocabulary,
      symmetry,
      clichés: {
        count: clichés.count,
        density: clichés.density,
        detected: clichés.matches
      },
      metadata: {
        totalEditTime: metadata.totalEditTime !== null ? `${metadata.totalEditTime} min` : undefined,
        application: metadata.application || undefined,
        creator: metadata.creator || undefined,
        producer: metadata.producer || undefined,
        slideCount: metadata.slideCount || undefined,
        sheetCount: metadata.sheetCount || undefined,
        pageCount: metadata.pageCount || undefined,
        detectedGenerators
      }
    },
    reasons: reasons.length ? reasons : ['No distinctive AI generation markers were found.'],
    textPreview: extractedText ? extractedText.slice(0, 1200) : null
  }
}
