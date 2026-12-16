/* Vercel Serverless Function: POST /api/generate */
const { handleGenerate } = require('../generate-core.js');

const RATE_WINDOW_MS = 60 * 60 * 1000;
const RATE_MAX = Number(process.env.RATE_LIMIT_PER_HOUR) || 120;
const rateBuckets = globalThis.__fridgeRateBuckets || (globalThis.__fridgeRateBuckets = new Map());

function clientIp(req){
  const xff = req.headers && (req.headers['x-forwarded-for'] || req.headers['X-Forwarded-For']);
  if (xff) return String(xff).split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function allowAiRequest(req){
  const ip = clientIp(req);
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now - bucket.start >= RATE_WINDOW_MS){
    rateBuckets.set(ip, { start: now, count: 1 });
    return true;
  }
  if (bucket.count >= RATE_MAX) return false;
  bucket.count += 1;
  return true;
}

function readRawBody(req){
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 1_000_000) { reject(new Error('请求体过大')); req.destroy(); return; }
      raw += chunk;
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch (e) { reject(new Error('请求体不是合法 JSON')); }
    });
    req.on('error', reject);
  });
}

async function readBody(req){
  if (req.body !== undefined) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
    const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
    return raw ? JSON.parse(raw) : {};
  }
  return readRawBody(req);
}

module.exports = async function handler(req, res){
  const send = (status, obj) => {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(obj));
  };

  if (req.method !== 'POST') return send(405, { error: 'Method Not Allowed' });
  if (!allowAiRequest(req)) return send(429, { error: `请求太频繁，请稍后再试（当前限制每小时 ${RATE_MAX} 次）` });

  let body;
  try { body = await readBody(req); }
  catch (e) { return send(400, { error: e.message || '请求体不是合法 JSON' }); }

  try {
    const result = await handleGenerate(body);
    return send(200, result);
  } catch (err) {
    console.error('[api/generate]', err && err.message);
    return send((err && err.status) || 500, { error: (err && err.message) || '生成失败' });
  }
};
