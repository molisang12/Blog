// functions/[[path]].js  <-- 最终纯净版

// 认证处理器 (保持不变)
async function handleAuth(request, env) {
  const url = new URL(request.url);
  const token = await env.DECAP_CMS_OAUTH_TOKEN.get('github');
  if (!token) {
    const authUrl = new URL('https://github.com/login/oauth/authorize');
    authUrl.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
    authUrl.searchParams.set('redirect_uri', url.origin + '/api/callback');
    authUrl.searchParams.set('scope', 'repo,user');
    authUrl.searchParams.set('state', 'decap_cms_github_oauth_state');
    return Response.redirect(authUrl.toString(), 302);
  }
  return new Response(JSON.stringify({ token }), {
    headers: { 'Content-Type': 'application/json' },
  });
}

// 回调处理器 (保持不变)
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
    await env.DECAP_CMS_OAUTH_TOKEN.put('github', data.access_token, {
      metadata: { createdAt: Date.now() },
    });
  }
  return new Response(
    `<html><head><script>
      if (window.opener) {
        window.opener.postMessage("authorization:github:success:${JSON.stringify({
          provider: 'github',
          token: data.access_token,
        })}", location.origin);
        window.close();
      }
    </script></head><body>Authentication successful. You can close this window.</body></html>`,
    { headers: { 'Content-Type': 'text/html' } }
  );
}

// 【关键修复】使用一个绝对纯净的代理函数
async function handleProxy(request, env) {
  const token = await env.DECAP_CMS_OAUTH_TOKEN.get('github');
  if (!token) {
    return new Response('Unauthorized', { status: 401 });
  }

  // 直接将请求转发给 GitHub API，不做任何多余操作
  const githubRequest = new Request(request);
  githubRequest.headers.set('Authorization', `token ${token}`);
  githubRequest.headers.set('User-Agent', 'Decap CMS Cloudflare Pages Proxy');

  return fetch(githubRequest);
}

// 主入口 (保持不变)
export const onRequest = async ({ request, env }) => {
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
