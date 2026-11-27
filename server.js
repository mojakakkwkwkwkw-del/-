require('dotenv').config();
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const crypto = require('crypto');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '20kb' }));
app.use(session({
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(express.static('public'));

const User = mongoose.model('User', new mongoose.Schema({
  firstName: { type: String, trim: true, maxlength: 40, required: true },
  lastName: { type: String, trim: true, maxlength: 40, required: true },
  email: { type: String, unique: true, lowercase: true, trim: true, required: true },
  password: { type: String, required: true },
  points: { type: Number, default: 0, min: 0 },
  lastSpin: { type: Date, default: null },
  adsToday: { type: Number, default: 0 },
  adsDay: { type: String, default: '' },
  lastAd: { type: Date, default: null }
}));

const Redeem = mongoose.model('Redeem', new mongoose.Schema({
  userId: { type: String, required: true },
  email: String,
  rewardId: { type: String, required: true },
  rewardName: { type: String, required: true },
  rewardDetails: String,
  points: { type: Number, required: true },
  status: { type: String, default: 'pending', enum: ['pending', 'approved', 'completed', 'rejected'] },
  date: { type: Date, default: Date.now }
}));

const rewards = {
  ff200: { name: 'Free Fire — 200 Diamonds', points: 2000, type: 'freefire' },
  ff500: { name: 'Free Fire — 500 Diamonds', points: 5000, type: 'freefire' },
  gp10: { name: 'Google Play Gift Card — $10', points: 10000, type: 'googleplay' }
};
function auth(req, res, next) {
  if (!req.session.userId) return res.status(401).json({ error: 'Please sign in first.' });
  next();
}
function emailValid(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim()); }

app.post('/api/register', async (req, res) => {
  const { firstName, lastName, email, password } = req.body || {};
  if (!firstName || !lastName || !emailValid(email) || !password || String(password).length < 8)
    return res.status(400).json({ error: 'Complete all fields. Password must be at least 8 characters.' });
  try {
    const hash = await bcrypt.hash(String(password), 12);
    const user = await User.create({ firstName, lastName, email, password: hash });
    req.session.userId = String(user._id);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: 'This email may already be registered.' });
  }
});
app.post('/api/login', async (req, res) => {
  const email = String(req.body?.email || '').toLowerCase().trim();
  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(String(req.body?.password || ''), user.password)))
    return res.status(400).json({ error: 'Invalid email or password.' });
  req.session.userId = String(user._id);
  res.json({ ok: true });
});
app.post('/api/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get('/api/me', auth, async (req, res) => {
  const u = await User.findById(req.session.userId).select('firstName points adsToday');
  if (!u) return res.status(401).json({ error: 'Session expired. Sign in again.' });
  res.json({ name: u.firstName, points: u.points, adsToday: u.adsToday });
});
app.post('/api/spin', auth, async (req, res) => {
  const u = await User.findById(req.session.userId);
  if (!u) return res.status(401).json({ error: 'Session expired.' });
  const now = new Date();
  if (u.lastSpin && now - u.lastSpin < 24 * 60 * 60 * 1000)
    return res.status(400).json({ error: 'You already spun today. Come back tomorrow.' });
  const prizes = [25, 25, 25, 30, 30, 100];
  const prize = prizes[Math.floor(Math.random() * prizes.length)];
  u.points += prize;
  u.lastSpin = now;
  await u.save();
  res.json({ prize, points: u.points });
});
app.post('/api/ad-watched', auth, async (req, res) => {
  if (process.env.DEMO_AD_REWARDS !== 'true')
    return res.status(403).json({ error: 'Ad rewards are disabled until AADS-compatible completion verification is integrated. A banner impression is not proof of a completed rewarded ad.' });
  const u = await User.findById(req.session.userId);
  if (!u) return res.status(401).json({ error: 'Session expired.' });
  const now = new Date();
  if (u.lastAd && now - u.lastAd < 14000) return res.status(429).json({ error: 'Please wait before the next reward.' });
  const today = now.toISOString().slice(0, 10);
  if (u.adsDay !== today) { u.adsDay = today; u.adsToday = 0; }
  if (u.adsToday >= 30) return res.status(429).json({ error: 'Daily limit reached (30 demo rewards).' });
  u.adsToday += 1; u.points += 15; u.lastAd = now;
  await u.save();
  res.json({ points: u.points, adsToday: u.adsToday });
});
app.get('/api/rewards', (req, res) => res.json(Object.entries(rewards).map(([id, r]) => ({ id, name: r.name, points: r.points, type: r.type }))));
app.post('/api/redeem', auth, async (req, res) => {
  const reward = rewards[req.body?.rewardId];
  if (!reward) return res.status(400).json({ error: 'Please choose a valid reward.' });
  const details = String(req.body?.details || '').trim();
  if (reward.type === 'freefire' && !/^\d{6,15}$/.test(details))
    return res.status(400).json({ error: 'Enter a valid Free Fire Player ID (digits only).' });
  if (reward.type === 'googleplay' && !emailValid(details))
    return res.status(400).json({ error: 'Enter a valid email for delivery.' });
  const user = await User.findById(req.session.userId);
  if (!user) return res.status(401).json({ error: 'Session expired.' });
  if (user.points < reward.points) return res.status(400).json({ error: `You need ${reward.points.toLocaleString()} points for this reward.` });
  // Debit and request creation occur together as a transaction when MongoDB supports transactions.
  // Keep the balance check/debit server-side; pending rewards are manually fulfilled.
  const debited = await User.updateOne({ _id: user._id, points: { $gte: reward.points } }, { $inc: { points: -reward.points } });
  if (!debited.modifiedCount) return res.status(400).json({ error: 'Not enough points for this reward.' });
  try {
    await Redeem.create({ userId: String(user._id), email: reward.type === 'googleplay' ? details : user.email, rewardId: req.body.rewardId, rewardName: reward.name, rewardDetails: reward.type === 'freefire' ? details : '', points: reward.points });
  } catch (err) {
    await User.updateOne({ _id: user._id }, { $inc: { points: reward.points } });
    return res.status(500).json({ error: 'Request failed. Points were restored; please try again.' });
  }
  res.json({ ok: true, message: 'Redemption request submitted. It is pending manual review and delivery.' });
});

const PORT = process.env.PORT || 3000;
mongoose.connect(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/tsawi')
  .then(() => app.listen(PORT, () => console.log(`Tsawi is running on port ${PORT}`)))
  .catch(err => { console.error('MongoDB connection failed:', err.message); process.exit(1); });
