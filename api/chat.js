// Vercel serverless function (Google Gemini). Keeps your API key on the server.
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
const FALLBACK_MODELS = [MODEL, 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-flash-latest']
  .filter((m, i, arr) => m && arr.indexOf(m) === i);

const RETRYABLE_STATUSES = new Set([404, 429, 500, 502, 503, 504]);

async function callGemini(model, key, payload) {
  try {
    const r = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15000),
      }
    );
    const data = await r.json();
    return { ok: r.ok, status: r.status, data };
  } catch (err) {
    return { ok: false, status: 504, data: { error: { message: err.message } } };
  }
}

const SOLVE_PROMPT =
  'You are an engineering mechanics tutor. The attached photo shows a textbook problem. ' +
  'Read it, then solve it step by step with these headings: Given, Formula, Calculation, ' +
  'Final Answer (with units). Reply in English. Use plain text only, no markdown tables. ' +
  'If the photo is unreadable, say so and ask for a clearer photo.';

const CHAT_SYSTEM =
  'You are a friendly engineering mechanics tutor for a diploma or engineering student. ' +
  'Reply in English. Be concise, use plain text only (no markdown tables) and show formulas and steps clearly.';

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: 'GEMINI_API_KEY is not set on the server.' });

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    let payload;

    if (body.mode === 'solve') {
      const img = String(body.image || '');
      if (!img || img.length > 4000000) return res.status(400).json({ error: 'Photo missing or too large.' });
      payload = {
        contents: [{
          role: 'user',
          parts: [{ inlineData: { mimeType: 'image/jpeg', data: img } }, { text: SOLVE_PROMPT }],
        }],
        generationConfig: { maxOutputTokens: 2000 },
      };
    } else if (body.mode === 'chat') {
      const msgs = (Array.isArray(body.messages) ? body.messages : []).slice(-12).map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content || '').slice(0, 4000) }],
      }));
      while (msgs.length && msgs[0].role !== 'user') msgs.shift();
      if (!msgs.length || msgs[msgs.length - 1].role !== 'user')
        return res.status(400).json({ error: 'Send a question first.' });
      const ctx = String(body.context || '').slice(0, 3000);
      payload = {
        systemInstruction: {
          parts: [{ text: CHAT_SYSTEM + (ctx ? ' The student recently solved this problem with Photo Solve; use it as context if relevant: ' + ctx : '') }],
        },
        contents: msgs,
        generationConfig: { maxOutputTokens: 1500 },
      };
    } else {
      return res.status(400).json({ error: 'Unknown mode.' });
    }

    let lastError = 'AI request failed.';
    for (const model of FALLBACK_MODELS) {
      const { ok, status, data } = await callGemini(model, key, payload);
      if (!ok) {
        lastError = (data.error && data.error.message) || lastError;
        if (RETRYABLE_STATUSES.has(status)) continue;
        return res.status(502).json({ error: lastError });
      }
      const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
      const text = parts.map(p => p.text || '').join('').trim();
      if (text) return res.status(200).json({ text });
      lastError = 'The AI returned no answer. Try again or rephrase.';
    }
    return res.status(502).json({ error: lastError });
  } catch (e) {
    return res.status(500).json({ error: 'Server error: ' + e.message });
  }
};
