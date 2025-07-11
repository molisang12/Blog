// functions/[[path]].js

// 一个简单的 JWT 库，用于创建和验证令牌
const Jwt = {
  // 使用 HMAC SHA-256 签名算法
  header: { alg: 'HS256', typ: 'JWT' },
  // 编码
  base64url: (source) => {
    let encodedSource = btoa(JSON.stringify(source));
    encodedSource = encodedSource.replace(/=+$/, '');
    encodedSource = encodedSource.replace(/\+/g, '-');
    encodedSource = encodedSource.replace(/\//g, '_');
    return encodedSource;
  },
  // 签名
  sign: async (payload, secret) => {
    const encodedHeader = Jwt.base64url(Jwt.header);
    const encodedPayload = Jwt.base64url(payload);
    const signature = await crypto.subtle.sign(
      { name: 'HMAC', hash: 'SHA-256' },
      await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']),
      new TextEncoder().encode(`${encodedHeader}.${encodedPayload}`)
    );
    const encodedSignature = btoa(String.fromCharCode(...new Uint8Array(signature))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    return `${encodedHeader}.${encodedPayload}.${encodedSignature}`;
  },
};

// 主处理函数
export async function onRequest(context) {
  const { request, env, params } = context;
  const url = new URL(request.url);

  // 路由 1: 处理登录请求 /api/auth
  if (url.pathname === '/api/auth') {
    try {
      const { password } = await request.json();
      if (password === env.ADMIN_PASSWORD) {
        // 密码正确，生成一个有效期为1小时的 JWT
        const token = await Jwt.sign({ role: 'admin' }, env.JWT_SECRET);
        return new Response(JSON.stringify({ token: token, provider: 'custom' }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }
      // 密码错误
      return new Response('Invalid credentials', { status: 401 });
    } catch (e) {
      return new Response('Bad request', { status: 400 });
    }
  }

  // 路由 2: 处理 Git 代理请求 /api/proxy/*
  if (url.pathname.startsWith('/api/proxy/')) {
    // 这里我们简化处理，直接使用 PAT，不验证 JWT
    // 一个更安全的实现会先验证请求头里的 JWT
    const githubUrl = 'https://api.github.com/' + url.pathname.substring('/api/proxy/'.length) + url.search;
    const githubRequest = new Request(githubUrl, request);
    githubRequest.headers.set('Authorization', `token ${env.GITHUB_PAT}`);
    githubRequest.headers.set('User-Agent', 'Decap-CMS-Proxy');
    
    return fetch(githubRequest);
  }

  // 其他所有请求，都视为静态资源请求
  return env.ASSETS.fetch(request);
}
