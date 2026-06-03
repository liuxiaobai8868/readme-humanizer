#!/usr/bin/env node
/**
 * readme-humanizer
 * Strips AI-speak from README files. Keeps code blocks and links intact.
 *
 * Usage:
 *   readme-humanizer input.md [output.md]
 *
 * Env vars:
 *   ANTHROPIC_API_KEY or CLAUDE_API_KEY  — required
 *   CLAUDE_API_BASE   — override base URL (default: https://api.anthropic.com)
 *   CLAUDE_MODEL      — override model (default: claude-sonnet-4-20250514)
 *   PROXY_URL         — HTTP/HTTPS proxy
 */

const fs = require("fs")
const path = require("path")
const { scan, detectLanguage } = require("./lib/scan")

const API_KEY = process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY
const API_BASE = process.env.CLAUDE_API_BASE || "https://api.anthropic.com"
const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-4-20250514"
const PROXY_URL = process.env.PROXY_URL || process.env.HTTPS_PROXY || process.env.https_proxy || ""

// ── CLI args ──────────────────────────────────────────────────────────────────

const args = process.argv.slice(2).filter(a => !a.startsWith("--"))
const flags = process.argv.slice(2).filter(a => a.startsWith("--"))
const scanOnly = flags.includes("--scan-only")

const inputArg = args[0]
if (!inputArg) {
  console.error(`
readme-humanizer — strip AI-speak from README files

Usage:
  readme-humanizer input.md [output.md] [--scan-only]

Options:
  --scan-only   Only score the file, no rewriting

Env vars:
  ANTHROPIC_API_KEY   Your Anthropic API key (or CLAUDE_API_KEY)
  CLAUDE_API_BASE     Proxy/custom base URL
  CLAUDE_MODEL        Model to use (default: claude-sonnet-4-20250514)
  PROXY_URL           HTTP proxy

Examples:
  readme-humanizer README.md
  readme-humanizer README.md README-clean.md
  readme-humanizer README.md --scan-only
`)
  process.exit(1)
}

const inputPath = path.resolve(inputArg)
if (!fs.existsSync(inputPath)) {
  console.error(`Error: file not found: ${inputPath}`)
  process.exit(1)
}

const outputPath = args[1]
  ? path.resolve(args[1])
  : inputPath.replace(/\.md$/i, "-humanized.md")

const rawText = fs.readFileSync(inputPath, "utf-8")

// ── Score helper ──────────────────────────────────────────────────────────────

function scoreText(text, label) {
  const lang = detectLanguage(text)
  // For READMEs, most text is English even if auto-detection is uncertain
  const effectiveLang = (lang === "zh" && !/[一-鿿]{10,}/.test(text)) ? "en" : lang
  const results = scan(text, effectiveLang)
  return { results, lang: effectiveLang }
}

function printScore(label, results) {
  const t1 = results.tier1.reduce((s, i) => s + i.count, 0)
  const t2 = results.tier2.length
  const t3 = results.tier3.reduce((s, i) => s + i.count, 0)
  const structural = results.structural.length
  const grade =
    results.score >= 85 ? "clean" :
    results.score >= 70 ? "needs polish" :
    "AI-heavy"

  console.log(`  ${label}`)
  console.log(`    Score: ${results.score}/100  [${grade}]`)
  console.log(`    Kill words: ${t1}  |  Suspect: ${t2} types  |  Waste phrases: ${t3}  |  Structural: ${structural}`)

  if (results.tier1.length) {
    const top = results.tier1.sort((a, b) => b.count - a.count).slice(0, 5)
    console.log(`    Top kill words: ${top.map(i => `"${i.word}" ×${i.count}`).join(", ")}`)
  }
  if (results.tier3.length) {
    const top = results.tier3.sort((a, b) => b.count - a.count).slice(0, 3)
    console.log(`    Top waste phrases: ${top.map(i => `"${i.phrase}" ×${i.count}`).join(", ")}`)
  }
}

// ── Scan-only mode ────────────────────────────────────────────────────────────

if (scanOnly) {
  console.log(`\nreadme-humanizer — scan\n`)
  const { results } = scoreText(rawText, "en")
  printScore(inputArg, results)
  console.log()
  process.exit(0)
}

// ── API key check ─────────────────────────────────────────────────────────────

if (!API_KEY) {
  console.error(`
Error: API key not set.

  Direct:  export ANTHROPIC_API_KEY=sk-ant-...
  Proxy:   export CLAUDE_API_KEY=your-key CLAUDE_API_BASE=https://your-proxy.com
`)
  process.exit(1)
}

// ── Code-block protection ─────────────────────────────────────────────────────
// Replace fenced code blocks, inline code, images, and bare URLs with
// stable placeholders before sending to Claude. Restore after.

const PLACEHOLDER_PREFIX = "\x00PLACEHOLDER_"

function protect(text) {
  const slots = []

  // 1. Fenced code blocks (``` or ~~~), including language tag
  text = text.replace(/```[\s\S]*?```/g, (match) => {
    const id = slots.length
    slots.push(match)
    return `${PLACEHOLDER_PREFIX}${id}\x00`
  })
  text = text.replace(/~~~[\s\S]*?~~~/g, (match) => {
    const id = slots.length
    slots.push(match)
    return `${PLACEHOLDER_PREFIX}${id}\x00`
  })

  // 2. Inline code `...`
  text = text.replace(/`[^`\n]+`/g, (match) => {
    const id = slots.length
    slots.push(match)
    return `${PLACEHOLDER_PREFIX}${id}\x00`
  })

  // 3. Markdown images ![alt](url)
  text = text.replace(/!\[[^\]]*\]\([^)]+\)/g, (match) => {
    const id = slots.length
    slots.push(match)
    return `${PLACEHOLDER_PREFIX}${id}\x00`
  })

  // 4. Markdown links [text](url) — protect the URL part only
  text = text.replace(/\[([^\]]*)\]\(([^)]+)\)/g, (match, alt, url) => {
    const id = slots.length
    slots.push(match) // protect entire link; Claude rewrites [text] but must not touch URLs
    return `${PLACEHOLDER_PREFIX}${id}\x00`
  })

  // 5. Bare URLs
  text = text.replace(/https?:\/\/[^\s)>"]+/g, (match) => {
    const id = slots.length
    slots.push(match)
    return `${PLACEHOLDER_PREFIX}${id}\x00`
  })

  // 6. HTML tags and badges
  text = text.replace(/<[^>]+>/g, (match) => {
    const id = slots.length
    slots.push(match)
    return `${PLACEHOLDER_PREFIX}${id}\x00`
  })

  return { text, slots }
}

function restore(text, slots) {
  return text.replace(/\x00PLACEHOLDER_(\d+)\x00/g, (_, id) => {
    return slots[parseInt(id, 10)] ?? ""
  })
}

// ── Chunking ──────────────────────────────────────────────────────────────────
// Split on H2/H3 headings to keep logical sections together.
// Max ~3000 words per chunk.

function splitIntoChunks(text, maxWords = 3000) {
  const lines = text.split("\n")
  const chunks = []
  let current = []
  let currentWords = 0

  for (const line of lines) {
    const isHeading = /^#{1,3}\s/.test(line)
    const lineWords = line.split(/\s+/).filter(Boolean).length

    if (isHeading && current.length > 0 && currentWords > 200) {
      chunks.push(current.join("\n"))
      current = []
      currentWords = 0
    }

    // Hard split if a single chunk gets too long
    if (currentWords + lineWords > maxWords && current.length > 0) {
      chunks.push(current.join("\n"))
      current = []
      currentWords = 0
    }

    current.push(line)
    currentWords += lineWords
  }
  if (current.length > 0) chunks.push(current.join("\n"))
  return chunks
}

// ── README-specific rewrite prompt ───────────────────────────────────────────

const SYSTEM_PROMPT = `You are an editor who makes AI-generated README files read like they were written by a real developer.

HARD RULES — never break these:
1. Placeholders like \x00PLACEHOLDER_N\x00 MUST be reproduced exactly as-is. Do not modify, move, or explain them.
2. Heading text may be rewritten (make it shorter and clearer) but heading level (# ## ###) must stay the same.
3. Do not add sections that don't exist in the original.
4. Do not remove sections.
5. Keep lists as lists. Keep tables as tables.
6. Preserve all technical accuracy.

WHAT TO CUT:
- Filler openers: "In today's world", "In the rapidly evolving landscape", "Are you tired of..."
- Hollow adjectives: "robust", "comprehensive", "seamless", "powerful", "cutting-edge", "innovative", "state-of-the-art", "industry-leading"
- AI throat-clearing: "It's worth noting that", "Notably", "Furthermore", "Moreover", "Additionally", "It's important to understand"
- Redundant superlatives: "ultimate", "revolutionary", "game-changing", "next-generation"
- Passive voice where active is shorter
- Padded intros that restate what the tool name already says

WHAT TO KEEP:
- All technical content: commands, configs, flags, env vars, version numbers
- Feature lists — just strip the fluff adjectives
- Warnings and caveats
- Opinionated tone if the original has it (just kill the buzzwords)

TARGET VOICE:
- Concise. A developer wrote this at 11pm and got straight to the point.
- Sentences under 20 words where possible.
- Active voice.
- No em-dashes followed by corporate-speak.
- No "This tool allows you to..." — just say what it does.

Return only the rewritten markdown. No commentary. No "Here's the rewritten version:".`

// ── API call ──────────────────────────────────────────────────────────────────

async function callClaude(text, chunkIdx, total) {
  const url = `${API_BASE.replace(/\/$/, "")}/v1/messages`

  const fetchOptions = {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 4096,
      temperature: 0.7,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: `Rewrite this README section (chunk ${chunkIdx + 1}/${total}). Follow the system prompt rules exactly.\n\n${text}`,
        },
      ],
    }),
  }

  if (PROXY_URL) {
    try {
      const { ProxyAgent } = require("undici")
      fetchOptions.dispatcher = new ProxyAgent(PROXY_URL)
    } catch {
      // undici not available, fallback — proxy via env var may still work
      process.env.HTTPS_PROXY = PROXY_URL
    }
  }

  const res = await fetch(url, fetchOptions)

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`Claude API ${res.status}: ${errText.slice(0, 300)}`)
  }

  const data = await res.json()
  return data.content?.[0]?.text ?? ""
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log(`\nreadme-humanizer\n`)
  console.log(`  Model:  ${MODEL}`)
  console.log(`  API:    ${API_BASE}`)
  console.log(`  Input:  ${inputPath}`)
  console.log(`  Output: ${outputPath}\n`)

  // Score before
  console.log("Scoring original...")
  const { results: beforeResults } = scoreText(rawText, "en")
  printScore("Before", beforeResults)

  // Protect code blocks / links
  const { text: protectedText, slots } = protect(rawText)

  // Split into chunks
  const chunks = splitIntoChunks(protectedText)
  console.log(`\nRewriting in ${chunks.length} chunk(s)...\n`)

  const rewrittenChunks = []
  let anyFailed = false

  for (let i = 0; i < chunks.length; i++) {
    process.stdout.write(`  [${i + 1}/${chunks.length}] `)
    try {
      const result = await callClaude(chunks[i], i, chunks.length)
      rewrittenChunks.push(result)
      console.log("done")
    } catch (err) {
      console.log(`failed — ${err.message}`)
      console.log("          (keeping original chunk)")
      rewrittenChunks.push(chunks[i])
      anyFailed = true
    }
  }

  // Restore placeholders
  const combined = rewrittenChunks.join("\n\n")
  const finalText = restore(combined, slots)

  fs.writeFileSync(outputPath, finalText, "utf-8")

  // Score after
  console.log("\nScoring result...")
  const { results: afterResults } = scoreText(finalText, "en")
  printScore("After ", afterResults)

  // Summary
  const delta = afterResults.score - beforeResults.score
  const sign = delta >= 0 ? "+" : ""
  console.log(`\n  Score delta: ${sign}${delta}  (${beforeResults.score} → ${afterResults.score})`)
  console.log(`  Output: ${outputPath}`)
  if (anyFailed) {
    console.log(`\n  Warning: some chunks failed and kept the original text.`)
  }
  console.log()
}

main().catch(err => {
  console.error(`\nFatal: ${err.message}`)
  process.exit(1)
})
