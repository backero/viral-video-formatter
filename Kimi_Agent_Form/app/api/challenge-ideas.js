// Vercel Serverless Function: AI challenge for the writer's OWN ideas (Phase 0).
// The AI only asks questions and flags weak spots. It never writes, rewrites or replaces ideas.

const MAX_IDEAS = 10;
const MAX_IDEA_CHARS = 300;

// Keep output pure ASCII, matching the other endpoints (Thanglish in Roman letters).
function toASCII(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim();
}

function clampText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function extractJson(raw) {
  const cleaned = String(raw).replace(/```json|```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) throw new Error('JSON not found in AI response');
  return JSON.parse(cleaned.slice(start, end + 1));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Invalid request method. Use POST.' });
  }

  const body = req.body || {};
  const ideasIn = Array.isArray(body.ideas) ? body.ideas.slice(0, MAX_IDEAS) : [];
  const ideas = ideasIn
    .map((i) => ({
      index: Number.isInteger(i?.index) ? i.index : -1,
      text: clampText(i?.text, MAX_IDEA_CHARS),
      from: clampText(i?.from, 60),
    }))
    .filter((i) => i.index >= 0 && i.text.length >= 15);

  if (ideas.length < 3) {
    return res.status(400).json({
      error: 'Write at least 3 ideas in your own words before asking for a challenge.',
    });
  }

  const audience = clampText(body.audience, 300);
  const mindset = clampText(body.mindset, 40);
  const intent = clampText(body.intent, 40);
  const keywords = (Array.isArray(body.keywords) ? body.keywords : []).map((k) => clampText(k, 80)).filter(Boolean).slice(0, 3);
  const phrases = (Array.isArray(body.phrases) ? body.phrases : []).map((p) => clampText(p, 160)).filter(Boolean).slice(0, 5);

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    console.error('OPENROUTER_API_KEY not set');
    return res.status(500).json({ error: 'Backend configuration error: API key missing. Contact support.' });
  }

  const ideaLines = ideas.map((i) => `[${i.index}] (source: ${i.from || 'unknown'}) ${i.text}`).join('\n');

  const prompt = `You are a skeptical viewer and a strict research editor for short videos made by an Indian beauty and fashion e-commerce team.

The writer researched and wrote the ideas below THEMSELVES. Your job is to CHALLENGE them, not to improve or replace them.

STRICT RULES:
1. Do NOT write new ideas, hooks, scripts, titles or captions. Do NOT rewrite or rephrase any idea.
2. Every item in "questions" MUST be a question ending with "?". Maximum 18 words each.
3. "vague" lists the exact vague words or phrases copied from the idea (empty list if none).
4. "evidence" is ONE sentence naming what proof is missing (a number, demo, source or experience).
5. Mirror the language and style the writer used. If they wrote Tanglish (romanized Tamil), answer in the same Tanglish. Use only Roman letters a-z, digits, spaces and basic punctuation. No Tamil script, no other Unicode.
6. Return ONLY valid JSON. No markdown, no commentary.

Audience: ${audience || '(not given)'}
Viewer mindset: ${mindset || '(not given)'}
Search intent: ${intent || '(not given)'}
Searched keywords: ${keywords.join(' | ') || '(none)'}
Customer phrases: ${phrases.join(' | ') || '(none)'}

Ideas:
${ideaLines}

Return JSON in exactly this shape:
{
  "ideas": [
    { "index": <number from brackets>, "questions": ["skeptical viewer question?", "question?", "question?"], "vague": ["..."], "evidence": "..." }
  ],
  "researchGaps": ["question about what research is missing?", "question?", "question?"],
  "weakestIndex": <index of the weakest idea>,
  "weakestReason": "one sentence on why it is weakest"
}`;

  try {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://viralform.app',
        'X-Title': 'Viral Form Research Lab',
      },
      body: JSON.stringify({
        // Same default model as extract-nuggets.js; override with OPENROUTER_MODEL if needed.
        model: process.env.OPENROUTER_MODEL || 'openai/gpt-6.1-terra-pro',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.4,
        max_tokens: 2000,
      }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error?.message || `OpenRouter API error: ${response.status}`);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error('No content in API response');

    const parsed = extractJson(content);
    const validIndexes = new Set(ideas.map((i) => i.index));

    const cleanedIdeas = (Array.isArray(parsed.ideas) ? parsed.ideas : [])
      .filter((i) => validIndexes.has(i?.index))
      .map((i) => ({
        index: i.index,
        // Questions only: anything that is not a question is dropped, so the AI cannot slip in rewrites.
        questions: (Array.isArray(i.questions) ? i.questions : [])
          .map(toASCII)
          .filter((q) => q.endsWith('?'))
          .slice(0, 3),
        vague: (Array.isArray(i.vague) ? i.vague : []).map(toASCII).filter(Boolean).slice(0, 5),
        evidence: toASCII(i.evidence).slice(0, 220),
      }));

    if (cleanedIdeas.length === 0) throw new Error('did not return valid ideas feedback');

    const researchGaps = (Array.isArray(parsed.researchGaps) ? parsed.researchGaps : [])
      .map(toASCII)
      .filter((q) => q.endsWith('?'))
      .slice(0, 3);

    return res.status(200).json({
      success: true,
      challenge: {
        ideas: cleanedIdeas,
        researchGaps,
        weakestIndex: validIndexes.has(parsed.weakestIndex) ? parsed.weakestIndex : null,
        weakestReason: toASCII(parsed.weakestReason).slice(0, 220),
      },
    });
  } catch (error) {
    console.error('Challenge ideas error:', error);

    let userMessage = 'Could not challenge the ideas. Try again.';
    if (error.message?.includes('API error') || error.message?.includes('timeout')) {
      userMessage = 'AI service is slow right now. Try again in a few seconds.';
    } else if (error.message?.includes('did not return valid') || error.message?.includes('JSON')) {
      userMessage = 'AI response was incomplete. Try again.';
    } else if (error.message?.includes('No content')) {
      userMessage = 'AI service returned an empty response. Try again.';
    }
    return res.status(500).json({ error: userMessage });
  }
}
