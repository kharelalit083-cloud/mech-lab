# MechLab on Vercel (Gemini)

1. Get a free key: https://aistudio.google.com/apikey (sign in with a Google account, click Create API key).
2. Deploy this folder to Vercel (drag it into vercel.com/new, import from GitHub, or run `npx vercel` here).
3. In Vercel: Project, Settings, Environment Variables. Add `GEMINI_API_KEY` with your key.
   Optional: `GEMINI_MODEL` to pick another model (default: gemini-flash-latest).
4. Redeploy once so the variable takes effect, then open your *.vercel.app link.

The key stays on the server in `api/chat.js`. Never put it in index.html or on GitHub.
Free tier has usage limits, so heavy use may show a "quota" error for a while.
