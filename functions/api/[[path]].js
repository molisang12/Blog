// functions/[[path]].js - 极简密码模式最终版

// 引入 Web Crypto API 用于签名
const { subtle } = globalThis.crypto;

/**
 * 主入口路由器
 */
export const onRequest = async ({ request, env }) => {
  const url = new URL(request.url);

  if (request.method === 'OPTIONS') {
    return handleOptions(request);
  }
  if (url.pathname === '/api/login') {
    return handleLogin(request, env);
  }
  if (url.pathname.startsWith('/api/proxy/')) {
    return handleProxy(request, env);
  }
  if (url.pathname === '/api/image-proxy') {
    return handleImageProxy(request);
  }

  return new Response('Not Found', { status: 404 });
};

/**
 * 登录处理器
 * 验证密码并返回一个有时效性的 JWT 令牌。
 */
async function handleLogin(request, env) {
  const { password } = await request.json();

  if (password === env.ADMIN_PASSWORD) {
    const token = await createJwt(env.JWT_SECRET);
    return new Response(JSON.stringify({ token }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new Response('Invalid password', { status: 401 });
}

/**
 * 代理处理器
 * 验证 JWT 令牌，如果有效，则使用 PAT 代理请求到 GitHub。
 */
async function handleProxy(request, env) {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ message: 'Missing authorization header' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const token = authHeader.substring(7);
  const isValid = await verifyJwt(token, env.JWT_SECRET);

  if (!isValid) {
    return new Response(JSON.stringify({ message: 'Invalid token' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 使用 GITHUB_PAT 代理请求
  const url = new URL(request.url);
  const githubPath = url.pathname.replace('/api/proxy/', '');
  const githubUrl = 'https://api.github.com/' + githubPath + url.search;

  const headers = new Headers(request.headers);
  headers.set('Authorization', `token ${env.GITHUB_PAT}`);
  headers.set('User-Agent', 'Decap CMS Simple Auth Proxy');
  headers.delete('host');

  const githubRequest = new Request(githubUrl, {
    method: request.method,
    headers: headers,
    body: request.body,
  });

  const githubResponse = await fetch(githubRequest);
  const response = new Response(githubResponse.body, githubResponse);
  response.headers.set('Access-Control-Allow-Origin', '*');
  return response;
}

// --- JWT (JSON Web Token) 辅助函数 ---

async function createJwt(secret) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const payload = { exp: Math.floor(Date.now() / 1000) + (60 * 60 * 8) }; // 8小时有效期
  const encodedHeader = btoa(JSON.stringify(header)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const encodedPayload = btoa(JSON.stringify(payload)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const data = `${encodedHeader}.${encodedPayload}`;
  const signature = await sign(data, secret);
  return `${data}.${signature}`;
}

async function verifyJwt(token, secret) {
  try {
    const [header, payload, signature] = token.split('.');
    const data = `${header}.${payload}`;
    const isValid = await verify(data, signature, secret);
    const decodedPayload = JSON.parse(atob(payload));
    return isValid && decodedPayload.exp > Math.floor(Date.now() / 1000);
  } catch (e) {
    return false;
  }
}

async function sign(data, secret) {
    const key = await subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const signature = await subtle.sign('HMAC', key, new TextEncoder().encode(data));
    return btoa(String.fromCharCode(...new Uint8Array(signature))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function verify(data, signature, secret) {
    const expectedSignature = await sign(data, secret);
    return expectedSignature === signature;
}

// --- CORS 处理器 ---
function handleOptions(request) {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}

/**
 * 图片代理处理器
 * 获取外部图片，移除 Content-Disposition 头，然后返回给客户端。
 */
async function handleImageProxy(request) {
  const url = new URL(request.url);
  const imageUrl = url.searchParams.get('url');

  if (!imageUrl) {
    return new Response('Missing image URL', { status: 400 });
  }

  try {
    const imageResponse = await fetch(imageUrl);
    if (!imageResponse.ok) {
      return new Response('Failed to fetch image', { status: imageResponse.status });
    }

    const headers = new Headers(imageResponse.headers);
    // 关键：移除强制下载的指令
    headers.delete('Content-Disposition');
    // 允许跨域访问
    headers.set('Access-Control-Allow-Origin', '*');

    return new Response(imageResponse.body, {
      status: imageResponse.status,
      headers: headers,
    });
  } catch (error) {
    return new Response('Error fetching image', { status: 500 });
  }
}
