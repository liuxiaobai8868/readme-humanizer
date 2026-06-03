# readme-humanizer

Rewrites AI-heavy README files to sound like a developer actually wrote them.

Scores the input with [ai-slop-detector](https://github.com/liuxiaobai8868/ai-slop-detector) before and after rewriting, so you can see the improvement.

---

## What it does

1. Scans the input file for AI tells (hollow adjectives, filler transitions, waste phrases)
2. Protects code blocks, inline code, links, and images — these are never touched
3. Sends each section to Claude with a README-specific prompt: cut the slop, keep the facts
4. Scores the result and prints a before/after comparison

The prompt tells Claude to drop "robust", "seamless", "cutting-edge", "In today's fast-paced world", "It's worth noting that", and similar patterns — without losing any technical content.

---

## Install

```bash
git clone https://github.com/liuxiaobai8868/readme-humanizer
cd readme-humanizer
chmod +x humanize.js
```

No npm install needed. Node.js 18+ only dependency.

---

## Usage

```bash
# Rewrite a README
node humanize.js README.md

# Write to a specific output file
node humanize.js README.md README-clean.md

# Score only — no API call
node humanize.js README.md --scan-only

# As a global CLI (after npm link or npm install -g .)
readme-humanizer README.md
```

---

## Env vars

| Variable | Description |
|---|---|
| `ANTHROPIC_API_KEY` | Your Anthropic API key (required) |
| `CLAUDE_API_KEY` | Alternative key name (same slot) |
| `CLAUDE_API_BASE` | Custom base URL for proxy setups (default: `https://api.anthropic.com`) |
| `CLAUDE_MODEL` | Override the model (default: `claude-sonnet-4-20250514`) |
| `PROXY_URL` | HTTP/HTTPS proxy URL |

```bash
export ANTHROPIC_API_KEY=sk-ant-...
node humanize.js README.md
```

---

## Output

```
readme-humanizer

  Model:  claude-sonnet-4-20250514
  API:    https://api.anthropic.com
  Input:  /path/to/README.md
  Output: /path/to/README-humanized.md

Scoring original...
  Before
    Score: 28/100  [AI-heavy]
    Kill words: 31  |  Suspect: 8 types  |  Waste phrases: 4  |  Structural: 1
    Top kill words: "seamless" ×6, "leverage" ×4, "comprehensive" ×3 ...

Rewriting in 3 chunk(s)...

  [1/3] done
  [2/3] done
  [3/3] done

Scoring result...
  After
    Score: 79/100  [needs polish]
    Kill words: 3  |  Suspect: 2 types  |  Waste phrases: 0  |  Structural: 0

  Score delta: +51  (28 → 79)
  Output: /path/to/README-humanized.md
```

---

## Try the example

```bash
# Scan the bundled AI-heavy example (no API key needed)
node humanize.js examples/ai-heavy-readme.md --scan-only

# Rewrite it
ANTHROPIC_API_KEY=sk-ant-... node humanize.js examples/ai-heavy-readme.md
```

---

## How code blocks are protected

Before sending anything to Claude, the tool replaces all fenced code blocks, inline code, images, links, and HTML tags with stable placeholders (`\x00PLACEHOLDER_N\x00`). After rewriting, they're restored verbatim. Claude only rewrites prose.

---

## Score meaning

Scores come from the bundled English slop list (same data as [ai-slop-detector](https://github.com/liuxiaobai8868/ai-slop-detector)):

| Score | Status |
|---|---|
| 85–100 | clean |
| 70–84 | needs polish |
| 0–69 | AI-heavy |

---

## License

MIT — see [LICENSE](LICENSE).

---

*A focused wrapper around [ai-slop-detector](https://github.com/liuxiaobai8868/ai-slop-detector) by liuxiaobai.*

---

# readme-humanizer

把 AI 腔很重的 README 改写成像开发者写的。

在改写前后分别用 [ai-slop-detector](https://github.com/liuxiaobai8868/ai-slop-detector) 评分，所见即所得。

---

## 做什么

1. 扫描输入文件，找出 AI 腔特征（空洞形容词、填充转折词、废话短语）
2. 保护代码块、行内代码、链接、图片——这些内容原样不动
3. 按段落发给 Claude，用专为 README 优化的提示词改写：去套话，保技术内容
4. 打印改写前后评分对比

---

## 安装

```bash
git clone https://github.com/liuxiaobai8868/readme-humanizer
cd readme-humanizer
chmod +x humanize.js
```

无需 npm install，只依赖 Node.js 18+。

---

## 用法

```bash
# 改写 README
node humanize.js README.md

# 指定输出文件
node humanize.js README.md README-clean.md

# 仅评分，不调 API
node humanize.js README.md --scan-only
```

---

## 环境变量

| 变量 | 说明 |
|---|---|
| `ANTHROPIC_API_KEY` | Anthropic API key（必须） |
| `CLAUDE_API_KEY` | 备用 key 名称 |
| `CLAUDE_API_BASE` | 自定义 base URL（中转代理用） |
| `CLAUDE_MODEL` | 指定模型（默认 claude-sonnet-4-20250514） |
| `PROXY_URL` | HTTP/HTTPS 代理 |

---

## 试用样例

```bash
# 只扫描（不需要 API key）
node humanize.js examples/ai-heavy-readme.md --scan-only

# 完整改写
ANTHROPIC_API_KEY=sk-ant-... node humanize.js examples/ai-heavy-readme.md
```

---

## 许可证

MIT
