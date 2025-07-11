// functions/[[path]].js

const GITHUB_API_URL = 'https://api.github.com';

// 这是新的、至关重要的部分：处理 CORS 预检请求
const handleOptions = (request) => {
  const headers = new Headers();
  headers.set('Access-Control-Allow-Origin', new URL(request.headers.get('Origin')).origin);
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  headers.set('Access-Control-Max-Age', '86400'); // 24 hours
  return new Response(null, { status: 204, headers });
};

// 认证逻辑保持不变
const handleAuth = async (request, env) => {
  const { password } = await request.json();
  if (password === env.ADMIN_PASSWORD) {
    const token = await createJwt(env.JWT_SECRET);
    return new Response(JSON.stringify({ token: token, roles: ['admin'] }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }
  return new Response('Invalid password', { status: 401 });
};

// 代理逻辑保持不变
const handleProxy = async (request, env) => {
  const url = new URL(request.url);
  const proxyUrl = new URL(GITHUB_API_URL + url.pathname.replace('/api/proxy', ''));
  
  // 将查询参数也一并转发
  proxyUrl.search = url.search;

  const proxyRequest = new Request(proxyUrl, request.clone());
  proxyRequest.headers.set('Authorization', `token ${env.GITHUB_PAT}`);
  proxyRequest.headers.set('User-Agent', 'Decap-CMS-Proxy');
  
  return fetch(proxyRequest);
};

// 主入口函数，现在有了正确的路由逻辑
export const onRequest = async ({ request, env }) => {
  // 1. 如果是 OPTIONS 请求，直接处理并返回
  if (request.method === 'OPTIONS') {
    return handleOptions(request);
  }

  const url = new URL(request.url);

  // 2. 认证路由
  if (url.pathname === '/api/auth') {
    return handleAuth(request, env);
  }

  // 3. GitHub 代理路由
// 【关键修复 #2】同样检查以斜杠结尾的路径，与 config.yml 保持一致
if (url.pathname.startsWith('/api/proxy/')) {
  return handleProxy(request, env);
}


  // 4. 如果都未匹配，返回 404
  return new Response('Not Found', { status: 404 });
};

// JWT 创建函数，保持不变
async function createJwt(secret) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = { sub: 'admin', exp: Math.floor(Date.now() / 1000) + (60 * 60 * 24) }; // 24小时有效期
  const encodedHeader = btoa(JSON.stringify(header)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const encodedPayload = btoa(JSON.stringify(payload)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const data = `${encodedHeader}.${encodedPayload}`;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  const encodedSignature = btoa(String.fromCharCode(...new Uint8Array(signature))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${data}.${encodedSignature}`;
}
