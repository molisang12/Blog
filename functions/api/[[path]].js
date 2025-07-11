// functions/[[path]].js  <-- 真正最终的、完整的、无可辩驳的正确版本

/**
 * 认证处理器
 * 当用户需要登录时，将他们重定向到 GitHub 授权页面。
 */
async function handleAuth(request, env) {
  const url = new URL(request.url);
  const token = await env.DECAP_CMS_OAUTH_TOKEN.get('github');
  
  // 如果我们已经有了 token，理论上不应该到这里，但作为保险，直接返回成功信息
  if (token) {
    return new Response(JSON.stringify({ token }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 如果没有 token，构建 GitHub 授权 URL 并重定向
  const authUrl = new URL('https://github.com/login/oauth/authorize');
  authUrl.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  authUrl.searchParams.set('redirect_uri', url.origin + '/api/callback'); // 使用动态的源，更健壮
  authUrl.searchParams.set('scope', 'repo,user');
  authUrl.searchParams.set('state', 'decap_cms_github_oauth_state');
  
  return Response.redirect(authUrl.toString(), 302);
}

/**
 * 回调处理器
 * 当用户从 GitHub 授权后返回时，用收到的 code 换取 access_token。
 */
async function handleCallback(request, env) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');

  // 向 GitHub 发送请求，用 code 换取 token
  const response = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify({
      client_id: env.GITHUB_CLIENT_ID,
      client_secret: env.GITHUB_CLIENT_SECRET,
      code,
    }),
  });

  const data = await response.json();

  // 如果成功获取 token，将其安全地存储在 KV 中
  if (data.access_token) {
    await env.DECAP_CMS_OAUTH_TOKEN.put('github', data.access_token, {
      metadata: { createdAt: Date.now() },
    });
  }

  // 返回一段 HTML 和脚本，通知父窗口认证成功，然后自动关闭
  return new Response(
    `<html><head><script>
      if (window.opener) {
        window.opener.postMessage("authorization:github:success:${JSON.stringify({
          provider: 'github',
          token: data.access_token,
        })}", location.origin);
        window.close();
      } else {
        document.write("Authentication successful. You can close this window.");
      }
    </script></head><body>Authentication successful. You can close this window.</body></html>`,
    { headers: { 'Content-Type': 'text/html' } }
  );
}

/**
 * 【最终修复】代理处理器
 * 接收来自 Decap CMS 的请求，正确地转发给 GitHub API。
 */
async function handleProxy(request, env) {
  // 1. 从 KV 中获取已存储的认证 token
  const token = await env.DECAP_CMS_OAUTH_TOKEN.get('github');
  if (!token) {
    // 如果没有 token，说明用户未认证，返回 401 错误
    return new Response('Unauthorized: Missing authentication token.', { status: 401 });
  }

  // 2. 从收到的请求 URL 中，剥离掉我们的代理前缀，得到真正的 GitHub API 路径
  const url = new URL(request.url);
  const githubPath = url.pathname.replace('/api/proxy/', '');
  const githubUrl = 'https://api.github.com/' + githubPath + url.search;

  // 3. 创建一个全新的、发往 GitHub 的请求对象
  const githubRequest = new Request(githubUrl, {
    method: request.method,
    headers: request.headers, // 先复制所有原始请求头
    body: request.body,
  });

  // 4. 注入关键的认证头和 User-Agent，并清理掉无用的原始 Host 头
  githubRequest.headers.set('Authorization', `token ${token}`);
  githubRequest.headers.set('User-Agent', 'Decap CMS Cloudflare Pages Proxy (lijirou12)');
  githubRequest.headers.delete('host');

  // 5. 将这个构造好的请求发往 GitHub，并直接返回 GitHub 的响应
  return fetch(githubRequest);
}

/**
 * 主入口路由器
 * 根据请求的路径，将其分发给正确的处理器。
 */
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

  // 如果没有匹配的路径，返回 404
  return new Response('Not Found', { status: 404 });
};
