(()=>{var h={html:`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; manifest-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self' wss: ws://localhost:* ws://127.0.0.1:*; worker-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'" />
    <meta
      name="viewport"
      content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"
    />
    <meta name="referrer" content="no-referrer" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="DSH" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
    <link rel="manifest" href="./manifest.webmanifest?v=2abdb018a1e6fa88beef" />
    <link rel="apple-touch-icon" href="./apple-touch-icon.png?v=30a68c6871fc3974968c" />
    <link rel="license" href="./licenses.txt" />
    <title>DeepSeek Harness</title>
    <link rel="icon" type="image/svg+xml" href="./favicon.svg?v=9e983b4f649c25c6ca06" />
    <link
      rel="icon"
      type="image/svg+xml"
      href="./favicon-dark.svg?v=dde7db781f41e7aeb470"
      media="(prefers-color-scheme: dark)"
    />
    <link rel="stylesheet" href="./dsh.css?v=fdf651059392b6d8f2c1" integrity="sha256-/fZRBZOSttjywWE+BPqq9teW3yZO1ag9Z5lLt6E4B9E=" />
    <script src="./client.js?v=40a11a8b738331c167c1" integrity="sha256-QKEai3ODMcFnwe+NlwRYhkq49Z82YkXiZaIltHqZBlM=" defer><\/script>
    <script src="./shell.js?v=3daff193e2d967924119" integrity="sha256-Pa/xk+LZZ5JBGcNaM3RCinFaOkYuOcFH1c89HrT+hZQ=" defer><\/script>
    <script type="module" src="./dsh.js?v=6781cdacfe461f2d0bfa" integrity="sha256-Z4HNrP5GHy0L+sFgzh+s15i2TuKZTBEe9fwC9Ang6R4="><\/script>
  </head>
  <body>
    <div id="root"></div>
    <noscript>
      <p lang="en">Enable JavaScript to use DeepSeek Harness.</p>
      <p lang="zh-CN">\u8BF7\u542F\u7528 JavaScript \u6765\u4F7F\u7528 DeepSeek Harness\u3002</p>
    </noscript>
  </body>
</html>
`,headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store, no-transform","referrer-policy":"no-referrer","x-content-type-options":"nosniff","x-frame-options":"SAMEORIGIN","content-security-policy":"default-src 'none'; manifest-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self' wss: ws://localhost:* ws://127.0.0.1:*; worker-src 'self'; frame-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'none'"},id:"f324694d90cd1489da6c",files:[["/shell.js?v=3daff193e2d967924119","sha256-Pa/xk+LZZ5JBGcNaM3RCinFaOkYuOcFH1c89HrT+hZQ=",2802742],["/dsh.js?v=6781cdacfe461f2d0bfa","sha256-Z4HNrP5GHy0L+sFgzh+s15i2TuKZTBEe9fwC9Ang6R4=",461144],["/dsh.css?v=fdf651059392b6d8f2c1","sha256-/fZRBZOSttjywWE+BPqq9teW3yZO1ag9Z5lLt6E4B9E=",3874],["/client.js?v=40a11a8b738331c167c1","sha256-QKEai3ODMcFnwe+NlwRYhkq49Z82YkXiZaIltHqZBlM=",398532]]};function u(e=globalThis.location?.href){if(!e)return"/";let t=new URL(".",e).pathname;if(!/^\/(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*$/.test(t))throw Error("Unsupported site path");return t}function m(e,t=u()){return t==="/"?e:"dsh-site:"+t+":"+e}var x="public";async function k(e,t){let n=await new Promise((a,s)=>{let r=indexedDB.open(m("dsh.connect.static.v1"),1);r.onupgradeneeded=()=>r.result.createObjectStore(x),r.onerror=()=>s(r.error),r.onsuccess=()=>a(r.result)});try{return await new Promise((a,s)=>{let r=n.transaction(x,e?"readwrite":"readonly"),i=t(r.objectStore(x));r.oncomplete=()=>a(i.result),r.onerror=r.onabort=()=>s(r.error)})}finally{n.close()}}async function H(e,t){return!Array.isArray(t)||t.length!==e.length?!1:(await Promise.all(e.map(async([a,s,r],i)=>{if(!/^\/[a-z]+\.(?:js|css)\?v=[0-9a-f]{20}$/.test(a)||!(t[i]instanceof ArrayBuffer)||t[i].byteLength!==r)return!1;let g=new Uint8Array(await crypto.subtle.digest("SHA-256",t[i]));return"sha256-"+btoa(String.fromCharCode(...g))===s}))).every(Boolean)}async function j(e,t){let n=await R(e).catch(()=>!1);if(n)return n;let a=await Promise.all(e.files.map(async([s])=>(await t.match(u()+s.slice(1))).arrayBuffer()));if(await H(e.files,a))return await k(!0,s=>(s.clear(),s.put(a,e.id))).catch(()=>{}),new Map(e.files.map(([s],r)=>[s,a[r]]))}async function R(e){let t=await k(!1,n=>n.get(e.id));return t?await H(e.files,t)?new Map(e.files.map(([n],a)=>[n,t[a]])):(await k(!0,n=>n.delete(e.id)),!1):!1}function w(e,t){let n={"content-type":(e.includes(".css?")?"text/css":"text/javascript")+"; charset=utf-8","cache-control":"public, max-age=31536000, immutable","referrer-policy":"no-referrer","x-content-type-options":"nosniff","x-frame-options":"SAMEORIGIN"};return new Response(t,{headers:n})}async function P(e,t){let n;try{n=await e()}catch{}return n&&n.status<500?n:await t()||n}function q(e){let t=/^zh(?:-|$)/i.test(e),n=t?"\u6682\u65F6\u65E0\u6CD5\u8FDE\u63A5":"Can\u2019t reach DSH",a=t?"\u8BF7\u68C0\u67E5\u7F51\u7EDC\u540E\u91CD\u8BD5\u3002\u4F7F\u7528\u9080\u8BF7\u914D\u5BF9\u65F6\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00\u539F\u94FE\u63A5\u3002":"Check your connection and try again. If you were pairing, reopen the original invite.";return new Response(`<!doctype html>
<html lang="${t?"zh-CN":"en"}">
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
<main><h1>${n}</h1><p>${a}</p><a href="./">${t?"\u91CD\u8BD5":"Try again"}</a></main></html>`,{status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'","Referrer-Policy":"no-referrer"}})}var c=u(),O=e=>e===c||e===c+"index.html",A=e=>e.origin===location.origin&&O(e.pathname),U=e=>location.origin+c+e.slice(1);self.addEventListener("install",e=>{if(self.registration.scope!==location.origin+c)return e.waitUntil(Promise.reject(Error("Invalid application scope")));e.waitUntil(self.skipWaiting())});var l=h,M=m("dsh.connect.shell.",c),p=M+l.id,$=new Map(l.files);async function N(){let e=(await caches.keys()).filter(t=>t.startsWith(M)&&t!==p);e.length&&(await C(),await Promise.all(e.map(t=>caches.delete(t))))}self.addEventListener("activate",e=>{e.waitUntil(Promise.all([self.clients.claim(),N().catch(()=>{})]))});async function D(){if(!await caches.has(p))return!1;let e=await caches.open(p),t=new Set((await e.keys()).map(n=>n.url));return l.files.every(([n])=>t.has(U(n)))}var Z,z;function C(){return z??=K().finally(()=>{z=void 0})}async function K(){let e=await caches.open(p);await D()||await e.addAll(l.files.map(([t,n])=>new Request(U(t),{integrity:n,credentials:"omit",redirect:"error"}))),o||(o=await j(l,e).catch(()=>o))}self.addEventListener("message",e=>{e.data?.type!=="connect:prepare"||!e.source?.url||!A(new URL(e.source.url))||(Z??=C().catch(()=>self.navigator.onLine===!1?void 0:C()).then(N).catch(()=>{}).finally(()=>{Z=void 0}),e.waitUntil(Z))});var o,E;async function y(e=!1){if(o)return o;E??=R(l).then(n=>o||=n).catch(()=>!1).finally(()=>{E=void 0});let t;try{return await Promise.race([E,new Promise(n=>{t=setTimeout(()=>n(!1),e||self.navigator.onLine===!1?5e3:2500)})])}finally{clearTimeout(t)}}async function Y(e,t){if(o)return w(t,o.get(t));let n=await caches.match(e,{cacheName:p}).catch(()=>{});if(n)return n;let a=await y();return a?w(t,a.get(t)):await P(()=>fetch(e),async()=>{let s=await y(!0);return s&&w(t,s.get(t))})||Response.error()}async function J(e,t){let n=!t.search&&(o||await D().catch(()=>!1)||await y()),a=()=>new Response(l.html,{headers:l.headers});return n&&!["reload","no-cache"].includes(e.cache)?a():await P(()=>fetch(e),async()=>{if(n)return a();if(!t.search)return await y(!0)&&a()})||q(self.navigator.language)}async function Q(e,t){let{request:n,clientId:a}=e,[,s,...r]=t.pathname.slice(c.length).split("/");if(!a||!/^[a-f0-9]{32}$/.test(s))return new Response(null,{status:404});let i=await self.clients.get(a);if(!i||!A(new URL(i.url)))return new Response(null,{status:410});let g="/"+r.join("/")+t.search,L=await n.arrayBuffer();if(L.byteLength>32*1024*1024)return new Response(null,{status:413});let W=await new Promise((G,T)=>{let d=new MessageChannel,B=setTimeout(()=>{d.port1.close(),T(Error("timeout"))},9e4);d.port1.onmessage=f=>{clearTimeout(B),d.port1.close(),G(f.data)};try{let f=L;i.postMessage({sid:s,path:g,body:f,method:n.method,destination:n.destination,headers:Object.fromEntries(n.headers)},[d.port2,f])}catch(f){clearTimeout(B),T(f)}}),{status:b,headers:S,body:F,zip:I}=W;if([204,205,304].includes(b)||n.method==="HEAD")return new Response(null,{status:b,headers:S});let v=new Blob([F]).stream();return I&&(v=v.pipeThrough(new DecompressionStream("gzip"))),new Response(v,{status:b,headers:S})}self.addEventListener("fetch",e=>{let t=new URL(e.request.url);if(t.origin!==location.origin||!t.pathname.startsWith(c))return;let n=t.pathname.slice(c.length-1);O(t.pathname)&&e.request.mode==="navigate"&&e.request.method==="GET"?e.respondWith(J(e.request,t)):e.request.method==="GET"&&$.has(n+t.search)?e.respondWith(Y(e.request,n+t.search)):n.startsWith("/_dsh/")&&e.respondWith(Q(e,t).catch(()=>new Response(null,{status:502})))});})();
