
import {-createOAuthAppAuth-} from "@octokit/auth-oauth-app";

export const onRequestPost = async ({ request, env, params }) => {
  const auth = createOAuthAppAuth({
    clientType: "oauth-app",
    clientId: env.GITHUB_CLIENT_ID,
    clientSecret: env.GITHUB_CLIENT_SECRET,
  });

  const path = params.path.join("/");

  if (path === "auth") {
    const { code } = await request.json();
    const { token } = await auth({ type: "token", code });
    return new Response(JSON.stringify({ token }), {
      headers: { "content-type": "application/json" },
    });
  }

  return new Response("Not found", { status: 404 });
};
