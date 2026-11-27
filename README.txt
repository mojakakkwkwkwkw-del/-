Tsawi Enhanced — responsive website

Requirements:
- Node.js 18+
- MongoDB (local or hosted)

Run locally:
1. Extract the ZIP.
2. Open a terminal in the tsawi folder.
3. Run: npm install
4. Copy .env.example to .env and set MONGO_URI and SESSION_SECRET.
5. Run: npm start
6. Open http://localhost:3000

Reward catalog:
- Free Fire 200 diamonds — 2,000 points
- Free Fire 500 diamonds — 5,000 points
- Google Play $10 — 10,000 points
- Daily wheel prizes (once every 24 hours)

AADS:
Paste the approved AADS ad-unit snippet into the reserved ad container in public/ads.html.
AADS banner display is not proof of a completed rewarded ad. /api/ad-watched grants points
only when DEMO_AD_REWARDS=true is set, for local demo/testing. Leave this off in production
until a legitimate provider completion-verification flow is integrated.

Security notes:
- Set a long random SESSION_SECRET.
- Use HTTPS in production and NODE_ENV=production.
- Configure a persistent session store (the default express-session MemoryStore is not suitable
  for production) and review rate-limits, CSRF protection, and admin fulfillment workflow
  before launching publicly.
- Redeem requests are pending/manual; no gift cards or diamonds are automatically delivered.
