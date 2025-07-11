// 文件路径: functions/api/[[path]].js

import { createOAuthAppAuth } from "@octokit/auth-oauth-app";

/**
 * 处理第一步：当用户点击登录时，将他们重定向到 GitHub 授权页面。
 */
const handleAuthRedirect = (request, env) => {
  const url = new URL(request.url);
  const siteId = url.searchParams.get("site_id"); // 这是您的网站域名
  const scope = url.searchParams.get("scope") || "repo,user";

  if (!siteId) {
    return new Response("Missing site_id parameter", { status: 400 });
  }

  // 构造 GitHub 授权页面的 URL
  const ghAuthUrl = new URL("https://github.com/login/oauth/authorize");
  ghAuthUrl.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  ghAuthUrl.searchParams.set("scope", scope);

  // 构造回调 URL，这是 GitHub 授权后将用户送回的地方。
  // 它必须是您的后台管理页面。
  const redirectUri = new URL(`https://${siteId}`);
  redirectUri.pathname = "/admin/";
  ghAuthUrl.searchParams.set("redirect_uri", redirectUri.toString());

  // 重定向用户的浏览器到 GitHub
  return Response.redirect(ghAuthUrl.toString(), 302);
};

/**
 * 处理第二步：接收 GitHub 返回的临时代码，并换取登录令牌。
 */
const handleTokenRequest = async (request, env) => {
  const auth = createOAuthAppAuth({
    clientType: "oauth-app",
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
  });

  try {
    const { code } = await request.json();
    if (!code) {
      return new Response('Missing code', { status: 400 });
    }
    const { token } = await auth({ type: "token", code });
    return new Response(JSON.stringify({ token }), {
      headers: { "content-type": "application/json" },
    });
  } catch (error) {
    return new Response(error.message, { status: 500 });
  }
};

/**
 * 主处理函数，根据请求类型（GET 或 POST）调用不同的子函数。
 */
export const onRequest = async ({ request, env, params }) => {
  const path = params.path.join("/");

  if (path !== "auth") {
    return new Response("Not Found", { status: 404 });
  }

  if (request.method === "GET") {
    return handleAuthRedirect(request, env);
  }

  if (request.method === "POST") {
    return handleTokenRequest(request, env);
  }

  return new Response("Method Not Allowed", { status: 405 });
};
