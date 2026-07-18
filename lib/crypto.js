import crypto from 'crypto';
import axios from 'axios';
import https from 'https';

const algorithm = 'aes-256-cbc';
// Use process.env.SESSION_SECRET if available, otherwise a strong fallback key.
const secret = process.env.SESSION_SECRET || 'vitc-events-radar-default-fallback-secret-key-12345';
const key = crypto.scryptSync(secret, 'salt', 32);

export const EVENT_HUB_ORIGIN = 'https://eventhubcc.vit.ac.in';

export const axiosInstance = axios.create({
  timeout: 15000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9'
  },
  httpsAgent: new https.Agent({  
    rejectUnauthorized: false
  })
});

export function encrypt(text) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(algorithm, key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return iv.toString('hex') + ':' + encrypted;
}

export function decrypt(text) {
  if (!text) return null;
  try {
    const parts = text.split(':');
    const iv = Buffer.from(parts.shift(), 'hex');
    const encryptedText = Buffer.from(parts.join(':'), 'hex');
    const decipher = crypto.createDecipheriv(algorithm, key, iv);
    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch (e) {
    return null;
  }
}

export function createSession(cookie, username) {
  const sessionData = {
    cookie,
    username,
    expiresAt: Date.now() + 2 * 60 * 60 * 1000 // 2 hours
  };
  return encrypt(JSON.stringify(sessionData));
}

export function getSession(token) {
  if (!token) return null;
  const decrypted = decrypt(token);
  if (!decrypted) return null;
  try {
    const session = JSON.parse(decrypted);
    if (session.expiresAt < Date.now()) {
      return null;
    }
    return session;
  } catch (e) {
    return null;
  }
}

export function authenticatedHeaders(token) {
  const session = getSession(token);
  return session ? { Cookie: session.cookie } : null;
}

export function isLoginDocument($) {
  return $('form[action*="mainDashboard"] input[name="password"]').length > 0 ||
    ($('#errorMsg, #userErrorMsg').length > 0 && $('input[name="username"]').length > 0);
}
