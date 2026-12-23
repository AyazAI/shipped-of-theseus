// Did this commit say an AI helped write it? Only explicit labels count. No guessing.
const TOOLS = [
  ['Claude', /@anthropic\.com>|^claude(\[bot\]| code| opus| sonnet| haiku| fable| \d|\s*<|$)/i],
  ['Copilot', /^(github )?copilot\b|copilot-swe-agent|\+copilot@users/i],
  ['Codex', /codex|@openai\.com>|^chatgpt\b|^gpt-\d/i],
  ['Cursor', /@cursor\.com>|^cursor( agent|\s*<|$)/i],
  ['Gemini', /^gemini\b|gemini-(cli|code-assist)|google-labs-jules|^jules\b/i],
  ['Aider', /^aider\b|@aider\.chat>/i],
  ['Devin', /devin-ai-integration|@cognition\.(ai|com)>|^devin( ai|\s*<\S*(ai|bot))/i],
  ['Windsurf', /@(windsurf|codeium)\.com>|^windsurf\b/i],
  ['Other AI', /^(amp|opencode|kiro|amazon q|qwen[- ]code|kilo ?code|roo ?code|cline|openhands|goose|crush)\b.*(<|$)|@(ampcode|opencode)\.\w+>/i],
];
const match = who => { const t = TOOLS.find(([, re]) => re.test(who)); return t && t[0]; };

export function whichAI({ author = '', message }) {
  if (/\(aider\)/i.test(author)) return 'Aider';
  if (/\[bot\]|@(anthropic|openai|cursor|cognition)\.|cursoragent/i.test(author)) { const t = match(author); if (t) return t; }
  for (const line of message.split('\n')) {
    const by = line.match(/^\s*(?:co-authored|assisted|generated|written)-by:\s*(.+)$/i);
    if (by) { const t = match(by[1].trim()); if (t) return t; }
    const made = line.match(/^\W*(?:generated|made|created) (?:with|by) \[?(claude code|cursor|codex|copilot|github copilot|gemini cli|aider|devin|windsurf|amp|opencode)\b/i);
    if (made) return match(made[1]) || 'Other AI';
  }
  return null;
}
