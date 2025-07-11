// functions/[[path]].js  <-- 真正最终版

// 认证处理器 (保持不变)
async function handleAuth(request, env) {
  // ... (这部分代码是正确的，保持原样)
}

// 回调处理器 (保持不变)
async function handleCallback(request, env) {
  // ... (这部分代码是正确的，保持原样)
}

// 【最终修复】使用逻辑完全正确的代理函数
async function handleProxy(request, env) {
  const token = await env.DECAP_CMS_OAUTH_TOKEN.get('github');
  if (!token) {
    return new Response('Unauthorized: Missing token.', { status: 401 });
  }

  // 1. 从收到的请求中，提取出 GitHub API 想要访问的路径
  const url = new URL(request.url);
  const githubPath = url.pathname.replace('/api/proxy/', '');
  const githubUrl = 'https://api.github.com/' + githubPath + url.search;

  // 2. 创建一个全新的、发往 GitHub 的请求
  const githubRequest = new Request(githubUrl, {
    method: request.method,
    headers: request.headers,
    body: request.body,
  });

  // 3. 注入我们的认证信息和身份标识
  githubRequest.headers.set('Authorization', `token ${token}`);
  githubRequest.headers.set('User-Agent', 'Decap CMS Cloudflare Pages Proxy');
  githubRequest.headers.delete('host'); // 删除原始的 host 头，避免冲突

  // 4. 发送请求到 GitHub 并返回它的响应
  return fetch(githubRequest);
}

// 主入口 (将之前的函数定义粘贴到这里)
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

// --- 请将上面 handleAuth 和 handleCallback 的完整代码粘贴到这里 ---
// (为了简洁，这里省略了，请确保您的文件中包含它们)
