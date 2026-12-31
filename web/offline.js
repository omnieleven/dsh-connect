// The worker cannot read the browser's localStorage language or pairing.
// Only static text is included. Do not include the request URL or a host.
export function offlinePage(language) {
  const zh = /^zh(?:-|$)/i.test(language);
  const heading = zh ? "暂时无法连接" : "Can’t reach DSH";
  const body = zh
    ? "请检查网络后重试。使用邀请配对时，请重新打开原链接。"
    : "Check your connection and try again. If you were pairing, reopen the original invite.";
  return new Response(
    `<!doctype html>
<html lang="${zh ? "zh-CN" : "en"}">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>DeepSeek Harness</title>
<style>
:root{color-scheme:light dark;font:16px/1.55 system-ui,sans-serif}
body{display:grid;min-height:100svh;place-items:center;margin:0}
main{max-width:22rem;padding:24px;text-align:center;text-wrap:balance}
h1{font-size:1.28rem;font-weight:560}
p{color:color-mix(in srgb,CanvasText 74%,Canvas);font-size:.94rem}
a{display:inline-block;background:CanvasText;color:Canvas;padding:10px 22px;border-radius:12px;text-decoration:none;font-size:.9rem}
</style>
<main><h1>${heading}</h1><p>${body}</p><a href="./">${zh ? "重试" : "Try again"}</a></main></html>`,
    {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
}
