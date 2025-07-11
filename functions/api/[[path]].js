// functions/[[path]].js  <-- 最终的、稳健的、无可辩驳的正确版本

/**
 * 主入口路由器
 * 根据请求的路径，将其分发给正确的处理器。
 */
export const onRequest = async ({ request, env }) => {
  // 浏览器发送的 CORS 预检请求，我们直接允许
  if (request.method === 'OPTIONS') {
    return handleOptions(request);
  }

  const url = new URL(request.url);
  if (url.pathname.startsWith('/api/proxy/')) {
    return handleProxy(request, env);
  }
  if (url.pathname === '/api/auth') {
    return handleAuth(request, env);
  }
  if (url.pathname === '/api/callback') {
    return handleCallback(request, env);
  }

  return new Response('Not Found', { status: 404 });
};

/**
 * 【最终修复】代理处理器
 * 手动重建一个纯净的请求，而不是复制原始请求。
 */
async function handleProxy(request, env) {
  const token = await env.DECAP_CMS_OAUTH_TOKEN.get('github');
  if (!token) {
    return new Response('Unauthorized: Missing token.', { status: 401 });
  }

  // 1. 确定目标 GitHub API URL
  const url = new URL(request.url);
  const githubPath = url.pathname.replace('/api/proxy/', '');
  const githubUrl = 'https://api.github.com/' + githubPath + url.search;

  // 2. 创建一个原始请求头的手动副本
  const headers = new Headers(request.headers);
  
  // 3. 在这个副本上进行修改：注入认证并清理无用信息
  headers.set('Authorization', `token ${token}`);
  headers.set('User-Agent', 'Decap CMS Cloudflare Pages Proxy (lijirou12)');
  headers.delete('host');
  headers.delete('cf-connecting-ip'); // 清理其他 Cloudflare 特定头
  // ... (可以根据需要清理更多 'cf-*' 或 'x-forwarded-*' 头)

  // 4. 手动重建一个全新的、纯净的请求对象
  const githubRequest = new Request(githubUrl, {
    method: request.method,
    headers: headers, // 使用我们手动处理过的头
    body: request.body,
  });

  // 5. 发送这个纯净的请求，并返回 GitHub 的响应
  const githubResponse = await fetch(githubRequest);

  // 6. 为浏览器返回的响应添加CORS头，确保跨域访问万无一失
  const response = new Response(githubResponse.body, githubResponse);
  const origin = request.headers.get('Origin');
  // 允许所有来源，这是最简单的CORS处理方式
  response.headers.set('Access-Control-Allow-Origin', '*'); 
  
  return response;
}

/**
 * CORS 预检请求处理器
 */
function handleOptions(request) {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*', // 允许所有来源
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}

// --- 下面的认证和回调函数保持不变 ---

async function handleAuth(request, env) {
  const url = new URL(request.url);
  const authUrl = new URL('https://github.com/login/oauth/authorize');
  authUrl.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  authUrl.searchParams.set('redirect_uri', url.origin + '/api/callback');
  authUrl.searchParams.set('scope', 'repo,user');
  authUrl.searchParams.set('state', 'decap_cms_github_oauth_state');
  return Response.redirect(authUrl.toString(), 302);
}

async function handleCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const response = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
    }),
  });
  const data = await response.json();
  if (data.access_token) {
    await env.DECAP_CMS_OAUTH_TOKEN.put('github', data.access_token, { metadata: { createdAt: Date.now() } });
  }
  return new Response(
    `<html><head><script>if (window.opener) { window.opener.postMessage("authorization:github:success:${JSON.stringify({ provider: 'github', token: data.access_token })}", location.origin); window.close(); }</script></head><body>Authentication successful.</body></html>`,
    { headers: { 'Content-Type': 'text/html' } }
  );
}
