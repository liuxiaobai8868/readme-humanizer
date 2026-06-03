/**
 * AI-slop scanner — English-focused, README-aware.
 * Adapted from ai-slop-detector/scan.js by liuxiaobai.
 *
 * Exported: scan(text, lang?) → results
 *           detectLanguage(text) → "en"|"zh"|...
 */

"use strict"

const fs = require("fs")
const path = require("path")

const SLOP_FILE = path.join(__dirname, "../data/english-slop-list.json")

// ── Language detection (simplified — READMEs are almost always English) ───────

function detectLanguage(text) {
  const sample = text.slice(0, 3000)
  let chinese = 0
  let total = 0
  for (const ch of sample) {
    const code = ch.codePointAt(0)
    if (code <= 0x20) continue
    total++
    if (code >= 0x4e00 && code <= 0x9fff) chinese++
  }
  if (total === 0) return "en"
  return chinese / total > 0.3 ? "zh" : "en"
}

// ── JSON helpers ──────────────────────────────────────────────────────────────

function extractWords(wordsObj) {
  const result = []
  if (Array.isArray(wordsObj)) {
    for (const item of wordsObj) {
      if (typeof item === "string") result.push({ word: item, category: "general" })
    }
  } else if (typeof wordsObj === "object") {
    for (const [category, arr] of Object.entries(wordsObj)) {
      if (Array.isArray(arr)) {
        for (const item of arr) {
          if (typeof item === "string") result.push({ word: item, category })
        }
      }
    }
  }
  return result
}

// ── Core scan ─────────────────────────────────────────────────────────────────

function scan(text, lang = "en") {
  // Only English slop list is bundled; fall back gracefully for other langs
  let SLOP
  try {
    SLOP = JSON.parse(fs.readFileSync(SLOP_FILE, "utf-8"))
  } catch {
    return {
      lang,
      tier1: [], tier2: [], tier3: [], structural: [],
      stats: { totalUnits: 0, unitLabel: "words" },
      score: 100,
    }
  }

  const results = {
    lang,
    tier1: [],
    tier2: [],
    tier3: [],
    structural: [],
    stats: {},
    score: 100,
  }

  const paragraphs = text.split(/\n\n+/).filter(p => p.trim())

  // Tier 1 — kill on sight
  const tier1Items = extractWords(SLOP.tier1_kill?.words)
  for (const { word, category } of tier1Items) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const re = new RegExp(`\\b${escaped}\\b`, "gi")
    const matches = text.match(re)
    if (matches) {
      results.tier1.push({ word, count: matches.length, category })
      results.score -= matches.length * 3
    }
  }

  // Tier 2 — suspect (only penalise if frequent)
  const tier2Items = extractWords(SLOP.tier2_suspect?.words)
  for (const { word, category } of tier2Items) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const re = new RegExp(`\\b${escaped}\\b`, "gi")
    const matches = text.match(re)
    if (matches) {
      results.tier2.push({ word, count: matches.length, category })
      if (matches.length > paragraphs.length * 0.3) {
        results.score -= Math.floor(matches.length * 0.5)
      }
    }
  }

  // Tier 3 — waste phrases
  const tier3Phrases = Array.isArray(SLOP.tier3_waste?.phrases)
    ? SLOP.tier3_waste.phrases
    : []
  for (const phrase of tier3Phrases) {
    if (typeof phrase !== "string") continue
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const re = new RegExp(escaped, "gi")
    const matches = text.match(re)
    if (matches) {
      results.tier3.push({ phrase, count: matches.length })
      results.score -= matches.length * 2
    }
  }

  // Structural: sentence length uniformity
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map(s => s.replace(/[\n"""]/g, "").trim())
    .filter(s => s.length > 5)

  if (sentences.length > 8) {
    const lens = sentences.map(s => s.split(/\s+/).filter(Boolean).length)
    const mean = lens.reduce((a, b) => a + b, 0) / lens.length
    const stddev = Math.sqrt(
      lens.reduce((sum, l) => sum + (l - mean) ** 2, 0) / lens.length
    )
    results.stats.sentenceMeanLen = mean.toFixed(1)
    results.stats.sentenceLenStddev = stddev.toFixed(1)
    if (stddev < 4) {
      results.structural.push({
        id: "STAT",
        name: "Sentence length too uniform",
        stddev: stddev.toFixed(1),
      })
      results.score -= 5
    }
  }

  // Structural: paragraph uniformity
  const paraLengths = paragraphs
    .map(p => p.split(/\s+/).filter(Boolean).length)
    .filter(l => l > 5)
  if (paraLengths.length > 5) {
    const mean = paraLengths.reduce((a, b) => a + b, 0) / paraLengths.length
    const stddev = Math.sqrt(
      paraLengths.reduce((sum, l) => sum + (l - mean) ** 2, 0) / paraLengths.length
    )
    const cv = stddev / mean
    results.stats.paragraphCV = cv.toFixed(3)
    if (cv < 0.3) {
      results.structural.push({ id: "SP07", name: "Paragraph length too uniform", cv: cv.toFixed(3) })
      results.score -= 5
    }
  }

  // Stats
  results.stats.totalUnits = text.split(/\s+/).filter(Boolean).length
  results.stats.unitLabel = "words"
  results.stats.paragraphCount = paragraphs.length
  results.stats.sentenceCount = sentences.length

  results.score = Math.max(0, Math.min(100, results.score))
  return results
}

module.exports = { scan, detectLanguage }
