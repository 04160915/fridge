/* 本地服务：静态页面 + AI 菜谱生成接口
 * 启动：node serve.js
 * 先配置 DEEPSEEK_API_KEY（环境变量或同目录 .env 文件）
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { handleGenerate } = require('./generate-core.js');

const DIR = __dirname;
const MIME = {
  '.html':'text/html; charset=utf-8',
  '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8',
  '.png':'image/png', '.jpg':'image/jpeg', '.svg':'image/svg+xml'
};

function loadEnvFile(){
  const envPath = path.join(DIR, '.env');
  try {
    if (!fs.existsSync(envPath)) return;
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (!(m[1] in process.env)) process.env[m[1]] = v;
    }
  } catch (e) {}
}
loadEnvFile();

const PORT = Number(process.env.PORT) || 8790;
const HOST = process.env.HOST || '127.0.0.1';
const RATE_WINDOW_MS = 60 * 60 * 1000;
const RATE_MAX = Number(process.env.RATE_LIMIT_PER_HOUR) || 120;
const rateBuckets = new Map();

function clientIp(req){
  const xff = req.headers['x-forwarded-for'];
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

function sendJson(res, status, obj){
  res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' });
  res.end(JSON.stringify(obj));
}

function readBody(req){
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

const server = http.createServer(async (req, res) => {
  try {
    const urlPath = decodeURIComponent(req.url.split('?')[0]);
    if (req.method === 'POST' && urlPath === '/api/generate'){
      if (!allowAiRequest(req)) {
        return sendJson(res, 429, { error: `请求太频繁，请稍后再试（当前限制每小时 ${RATE_MAX} 次）` });
      }
      let body;
      try { body = await readBody(req); }
      catch (e) { return sendJson(res, 400, { error: e.message }); }
      try {
        const result = await handleGenerate(body);
        return sendJson(res, 200, result);
      } catch (err) {
        console.error('[api/generate]', err && err.message);
        return sendJson(res, (err && err.status) || 500, { error: (err && err.message) || '生成失败' });
      }
    }
    if (req.method !== 'GET' && req.method !== 'HEAD'){
      return sendJson(res, 405, { error: 'Method Not Allowed' });
    }
    let p = urlPath === '/' ? '/index.html' : urlPath;
    if (p.startsWith('/.') || p.includes('/.')){
      res.writeHead(403, { 'Content-Type':'text/plain; charset=utf-8' });
      return res.end('403');
    }
    const fp = path.join(DIR, p);
    if (!fp.startsWith(DIR)) { res.writeHead(403); return res.end('403'); }
    fs.readFile(fp, (e, buf) => {
      if (e) { res.writeHead(404, { 'Content-Type':'text/plain; charset=utf-8' }); return res.end('404 ' + p); }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      });
      res.end(buf);
    });
  } catch (err) {
    console.error('[server]', err);
    if (!res.headersSent) sendJson(res, 500, { error: '服务器错误' });
  }
});

server.listen(PORT, HOST, () => {
  console.log('预览已启动: http://' + HOST + ':' + PORT + '/a.html');
});
