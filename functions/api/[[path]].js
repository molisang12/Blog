// functions/[[path]].js  <-- 调试专用版本

export const onRequest = async ({ request }) => {
  const url = new URL(request.url);
  const pathname = url.pathname;

  // 默认的回复
  let responseText = `[哨兵报告] 未知路径: ${pathname}`;

  // 检查我们关心的路径
  if (pathname.startsWith('/api/proxy/')) {
    responseText = `[哨兵报告] 成功捕获 /api/proxy/ 路径！`;
  } else if (pathname === '/api/auth') {
    responseText = `[哨兵报告] 成功捕获 /api/auth 路径！`;
  }

  // 将报告直接返回给浏览器
  return new Response(responseText, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
