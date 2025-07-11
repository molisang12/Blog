// 文件路径: functions/api/[[path]].js

// 修正了这里的花括号，之前是 {-...-}，现在是 { ... }
import { createOAuthAppAuth } from "@octokit/auth-oauth-app";

export const onRequestPost = async ({ request, env, params }) => {
  const auth = createOAuthAppAuth({
    clientType: "oauth-app",
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
  });

  // 将路径参数拼接成字符串，例如 "api/auth"
  const path = params.path.join("/");

  // 我们只处理对 "/api/auth" 的POST请求
  if (path === "auth") {
    try {
      const { code } = await request.json();
      const { token } = await auth({ type: "token", code });
      return new Response(JSON.stringify({ token }), {
        headers: { "content-type": "application/json" },
      });
    } catch (error) {
      return new Response(error.message, { status: 500 });
    }
  }

  return new Response("Not Found", { status: 404 });
};
