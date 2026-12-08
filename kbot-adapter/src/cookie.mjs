// 宽松解析粘贴内容：cURL / `Cookie:` 头 / 裸串 / DevTools JSON。
// __kuus / __uus 是 httpOnly，document.cookie 读不到，必须从 Network 面板复制。
export function parseLooseCookies(text) {
  const raw = String(text ?? "").trim()
  if (!raw) return []

  if (raw.startsWith("[") || raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw)
      const list = Array.isArray(parsed) ? parsed : parsed.cookies || []
      const parts = list.filter((c) => c && c.name).map((c) => `${c.name}=${c.value ?? ""}`)
      if (parts.length) return toPairs(parts.join("; "))
    } catch { /* 不是 JSON */ }
  }

  if (/\bcurl\b/i.test(raw)) {
    for (const m of raw.matchAll(/-H\s+(['"])([\s\S]*?)\1/g)) {
      const line = m[2]
      const i = line.toLowerCase().indexOf("cookie:")
      if (i >= 0) return toPairs(line.slice(i + 7).trim())
    }
    const b = raw.match(/-b\s+(['"])([\s\S]*?)\1/) || raw.match(/--cookie\s+(['"])([\s\S]*?)\1/)
    if (b) return toPairs(b[2].trim())
  }

  const ci = raw.toLowerCase().indexOf("cookie:")
  if (ci >= 0) return toPairs(raw.slice(ci + 7).split(/\r?\n/)[0].trim())

  return toPairs(raw)
}

function toPairs(header) {
  const out = []
  for (const part of String(header ?? "").split(";")) {
    const i = part.indexOf("=")
    if (i <= 0) continue
    const name = part.slice(0, i).trim()
    if (!name) continue
    out.push({ name, value: part.slice(i + 1).trim() })
  }
  return out
}
