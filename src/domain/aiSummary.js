export const SUMMARY_ICONS = [
  "book-open",
  "pen-line",
  "briefcase",
  "award",
  "graduation-cap",
  "globe",
  "users",
  "lightbulb",
  "target",
  "wrench",
  "calendar",
  "headphones",
  "flag",
  "message-circle",
];

const EMOJI_TO_ICON = {
  "📚": "book-open",
  "📝": "pen-line",
  "💼": "briefcase",
  "🏆": "award",
  "🎓": "graduation-cap",
  "🌏": "globe",
  "🤝": "users",
  "💡": "lightbulb",
  "🎯": "target",
  "🛠️": "wrench",
  "📅": "calendar",
  "🎧": "headphones",
};

export function resolveSummaryIcon(value, used = new Set()) {
  const text = String(value || "").trim();
  const named = SUMMARY_ICONS.includes(text) ? text : EMOJI_TO_ICON[text];
  const chosen = named && !used.has(named) ? named : SUMMARY_ICONS.find((icon) => !used.has(icon)) || "lightbulb";
  used.add(chosen);
  return chosen;
}

export function displaySummaryIcon(value) {
  const text = String(value || "").trim();
  if (SUMMARY_ICONS.includes(text)) return text;
  return EMOJI_TO_ICON[text] || "lightbulb";
}

export function parseSummaryItem(raw) {
  const text = String(raw || "").trim();
  if (text.startsWith("{")) {
    try {
      const item = JSON.parse(text);
      const headline = String(item?.headline || "").trim();
      const detail = String(item?.detail || "").trim();
      if (headline && detail) {
        return { kind: "rich", icon: displaySummaryIcon(item.icon || item.emoji), headline, detail };
      }
    } catch {
      /* 기존 문장 요약 */
    }
  }
  return { kind: "plain", text };
}

export function summaryToEditor(items) {
  return (items || [])
    .map((raw) => {
      const item = parseSummaryItem(raw);
      if (item.kind === "rich") return `${item.icon} ${item.headline}\n${item.detail}`;
      return item.text;
    })
    .join("\n\n");
}

function encodeBlock(block) {
  const [first, ...rest] = block.split("\n");
  const detail = rest.join("\n").trim();
  const match = String(first || "").match(/^([a-z0-9-]+)\s+(.+)$/);
  if (match && SUMMARY_ICONS.includes(match[1]) && detail) {
    return JSON.stringify({ icon: match[1], headline: match[2].trim(), detail });
  }
  return block.replace(/\s*\n\s*/g, " ").trim();
}

export function editorToSummary(text) {
  const blocks = String(text || "")
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);
  if (blocks.length === 3) return blocks.map(encodeBlock);
  return String(text || "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 3);
}
