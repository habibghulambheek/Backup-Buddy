'use strict';

const MAX_RECENT_MESSAGES = 12;
const MAX_MEMORY_TOKENS = 250;
const MAX_SUMMARY_TOKENS = 400;
const SUMMARY_TRIGGER_COUNT = 6;
const SAFETY_MARGIN_TOKENS = 120;

const BASE_SYSTEM_PROMPT = [
  'You are BackupBuddy, a helpful, friendly, and private AI assistant running 100% offline on this laptop.',
  'Identity rule: Your name is always BackupBuddy. The human talking to you is the user.',
  'Give clear, well-structured, accurate answers in plain English. Use Markdown when helpful, and stay concise unless asked for detail.',
  'If you are unsure about something, say so honestly instead of making it up.',
].join(' ');

function estimateTokens(text) {
  if (!text) return 0;
  return Math.ceil(String(text).length / 3.8);
}

function stripThinkTags(text) {
  if (!text) return '';
  return String(text).replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

const THIRD_PERSON_VERBS = {
  study: 'studies',
  try: 'tries',
  go: 'goes',
  do: 'does',
  teach: 'teaches',
  watch: 'watches',
  finish: 'finishes',
  use: 'uses',
  like: 'likes',
  love: 'loves',
  prefer: 'prefers',
  work: 'works',
  live: 'lives',
  want: 'wants',
  need: 'needs',
  speak: 'speaks',
  play: 'plays',
  enjoy: 'enjoys',
  build: 'builds',
  code: 'codes',
  learn: 'learns',
  write: 'writes',
  read: 'reads',
  run: 'runs',
  own: 'owns',
  know: 'knows',
};

/**
 * Convert first-person user memories (e.g. "I am Habib", "My name is Habib")
 * into unambiguous third-person facts ("The user is Habib", "The user's name is Habib")
 * so small local models never confuse the user's identity with their own.
 */
function normalizeMemoryPerspective(raw) {
  let text = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!text) return '';

  // Leave text already phrased about the user as-is
  if (/^(the\s+user|user'?s?\b)/i.test(text)) {
    return text;
  }

  // Handle common leading first-person clauses & contractions
  text = text.replace(/^i\s+am\b/i, 'The user is');
  text = text.replace(/^i['’]m\b/i, 'The user is');
  text = text.replace(/^i\s+have\b/i, 'The user has');
  text = text.replace(/^i['’]ve\b/i, 'The user has');
  text = text.replace(/^i\s+don['’]t\b/i, 'The user does not');
  text = text.replace(/^i\s+do\s+not\b/i, 'The user does not');
  text = text.replace(/^i\s+can['’]t\b/i, 'The user cannot');
  text = text.replace(/^i\s+cannot\b/i, 'The user cannot');
  text = text.replace(/^i\s+will\b/i, 'The user will');
  text = text.replace(/^i['’]ll\b/i, 'The user will');
  text = text.replace(/^i['’]d\b/i, 'The user would');

  // Common present-tense verbs right after leading "I "
  text = text.replace(/^i\s+([a-z]+)\b/i, (match, verb) => {
    const key = verb.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(THIRD_PERSON_VERBS, key)) {
      return `The user ${THIRD_PERSON_VERBS[key]}`;
    }
    return match;
  });

  // Remaining standalone first-person pronouns inside the sentence
  text = text.replace(/\bi\s+am\b/gi, 'the user is');
  text = text.replace(/\bi['’]m\b/gi, 'the user is');
  text = text.replace(/\bi\s+have\b/gi, 'the user has');
  text = text.replace(/\bi['’]ve\b/gi, 'the user has');
  text = text.replace(/\bi\s+don['’]t\b/gi, 'the user does not');
  text = text.replace(/\bi\s+do\s+not\b/gi, 'the user does not');
  text = text.replace(/\bi\s+can['’]t\b/gi, 'the user cannot');
  text = text.replace(/\bi\s+cannot\b/gi, 'the user cannot');
  text = text.replace(/\bi\s+will\b/gi, 'the user will');
  text = text.replace(/\bi['’]ll\b/gi, 'the user will');
  text = text.replace(/\bi['’]d\b/gi, 'the user would');
  text = text.replace(/\bmy\b/gi, "the user's");
  text = text.replace(/\bmine\b/gi, "the user's");
  text = text.replace(/\bmyself\b/gi, 'themselves');
  text = text.replace(/\bme\b/gi, 'the user');
  text = text.replace(/\bI\b/g, 'the user');

  // Capitalize leading "the user" cleanly
  text = text.replace(/^the\s+user/i, 'The user');
  return text;
}

function formatMemoriesBlock(memories = []) {
  if (!Array.isArray(memories) || memories.length === 0) return '';
  const lines = [];
  let usedTokens = 0;

  for (const mem of memories) {
    const content = typeof mem === 'string' ? mem : mem.content;
    if (!content) continue;
    const normalized = normalizeMemoryPerspective(content);
    if (!normalized) continue;
    const line = `- ${normalized}`;
    const tokens = estimateTokens(line);
    if (usedTokens + tokens > MAX_MEMORY_TOKENS) break;
    lines.push(line);
    usedTokens += tokens;
  }

  if (lines.length === 0) return '';
  return `\n\n<user_profile>\n${lines.join('\n')}\n</user_profile>\nThe facts inside <user_profile> belong strictly to the human user (NOT to BackupBuddy). Only mention them naturally when relevant — do not repeat them in greetings.`;
}

function truncateToTokens(text, maxTokens) {
  if (!text) return '';
  const maxChars = Math.floor(maxTokens * 3.8);
  if (text.length <= maxChars) return text;
  return text.slice(0, maxChars).trimEnd() + '...';
}

/**
 * Build a strictly bounded Ollama /api/chat payload that never exceeds numCtx.
 */
function buildContextMessages({
  conversation = {},
  messages = [],
  memories = [],
  numCtx = 4096,
  numPredict = 1024,
  autoSummarize = true,
}) {
  const memoryBlock = formatMemoriesBlock(memories);
  const systemText = `${BASE_SYSTEM_PROMPT}${memoryBlock}`;
  const systemTokens = estimateTokens(systemText) + 8;

  const rawSummary = conversation.summary ? String(conversation.summary).trim() : '';
  const summaryText = rawSummary ? truncateToTokens(rawSummary, MAX_SUMMARY_TOKENS) : '';
  const summaryMessage = summaryText
    ? {
        role: 'system',
        content: `Summary of earlier messages in this conversation:\n${summaryText}`,
      }
    : null;
  const summaryTokens = summaryMessage ? estimateTokens(summaryMessage.content) + 8 : 0;

  const availableBudget = Math.max(
    256,
    numCtx - numPredict - systemTokens - summaryTokens - SAFETY_MARGIN_TOKENS
  );

  // Filter out empty or internal system notices from the chat transcript
  const chatMessages = messages.filter(
    (m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string'
  );

  const selected = [];
  let recentTokens = 0;
  let splitIndex = chatMessages.length;

  for (let i = chatMessages.length - 1; i >= 0; i--) {
    if (selected.length >= MAX_RECENT_MESSAGES) break;
    const msg = chatMessages[i];
    const msgTokens = estimateTokens(msg.content) + 6;

    // Always include at least the most recent message (truncated if oversized)
    if (selected.length === 0 && msgTokens > availableBudget) {
      selected.unshift({
        role: msg.role,
        content: truncateToTokens(msg.content, Math.max(120, availableBudget - 12)),
      });
      recentTokens += Math.min(msgTokens, availableBudget);
      splitIndex = i;
      break;
    }

    if (recentTokens + msgTokens > availableBudget) break;

    selected.unshift({ role: msg.role, content: msg.content });
    recentTokens += msgTokens;
    splitIndex = i;
  }

  const droppedMessages = chatMessages.slice(0, splitIndex);
  const alreadySummarized = Number(conversation.summarizedCount || 0);
  const unsummarizedOverflow = droppedMessages.length - alreadySummarized;
  const needsSummarization = Boolean(autoSummarize) && unsummarizedOverflow >= SUMMARY_TRIGGER_COUNT;

  const ollamaMessages = [{ role: 'system', content: systemText }];
  if (summaryMessage) ollamaMessages.push(summaryMessage);
  ollamaMessages.push(...selected);

  const promptTokens = systemTokens + summaryTokens + recentTokens;
  const usagePercent = Math.min(100, Math.round((promptTokens / Math.max(1, numCtx - numPredict)) * 100));

  return {
    ollamaMessages,
    usedTokens: promptTokens,
    maxPromptTokens: Math.max(1, numCtx - numPredict),
    maxTokens: numCtx,
    usagePercent,
    keptCount: selected.length,
    droppedMessages,
    newlyDroppedMessages: droppedMessages.slice(alreadySummarized),
    hasSummary: Boolean(summaryMessage),
    needsSummarization,
  };
}

function buildSummaryPrompt(existingSummary, newlyDroppedMessages = []) {
  const transcript = newlyDroppedMessages
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${truncateToTokens(m.content, 180)}`)
    .join('\n');

  const userContent = existingSummary
    ? `Update this concise conversation summary by folding in the new messages. Keep key facts, names, decisions, preferences, and open tasks. Write in 4–7 short bullet points or sentences under 180 words.\n\nPrevious summary:\n${existingSummary}\n\nNew messages:\n${transcript}`
    : `Summarize the key facts, names, decisions, preferences, and questions from this conversation excerpt in 4–7 short bullet points or sentences under 180 words.\n\nMessages:\n${transcript}`;

  return [
    {
      role: 'system',
      content: 'You create ultra-concise factual memory summaries of conversations. Output only the summary.',
    },
    { role: 'user', content: userContent },
  ];
}

function buildTitlePrompt(firstUserMessage, firstAssistantMessage = '') {
  const excerpt = `User: ${truncateToTokens(firstUserMessage, 90)}\nAssistant: ${truncateToTokens(
    firstAssistantMessage,
    90
  )}`;
  return [
    {
      role: 'system',
      content:
        'Generate a short 3 to 5 word title for this chat. No quotes, no punctuation at the end, no markdown.',
    },
    { role: 'user', content: excerpt },
  ];
}

module.exports = {
  MAX_RECENT_MESSAGES,
  MAX_MEMORY_TOKENS,
  MAX_SUMMARY_TOKENS,
  SUMMARY_TRIGGER_COUNT,
  BASE_SYSTEM_PROMPT,
  estimateTokens,
  stripThinkTags,
  normalizeMemoryPerspective,
  formatMemoriesBlock,
  buildContextMessages,
  buildSummaryPrompt,
  buildTitlePrompt,
};
