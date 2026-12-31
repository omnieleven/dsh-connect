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
    <script src="./client.js?v=6fc5d7083359f43b43d0" integrity="sha256-b8XXCDNZ9DtD0JDg18eUxIW6agzgv+eS0YbG5I//lGg=" defer><\/script>
    <script src="./shell.js?v=33195469d04e66153b0d" integrity="sha256-MxlUadBOZhU7DaqUJBSfnjU054bXpgSUG9cXbJV2rkI=" defer><\/script>
    <script type="module" src="./dsh.js?v=928719492d6f5e6334c6" integrity="sha256-kocZSS1vXmM0xrn5+aybrsW2p8XxcRKHoD1iOyDuCh0="><\/script>
  </head>
  <body>
    <div id="root"></div>
    <noscript>
      <p lang="en">Enable JavaScript to use DeepSeek Harness.</p>
      <p lang="zh-CN">\u8BF7\u542F\u7528 JavaScript \u6765\u4F7F\u7528 DeepSeek Harness\u3002</p>
    </noscript>
  </body>
</html>
`,headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store, no-transform","referrer-policy":"no-referrer","x-content-type-options":"nosniff","x-frame-options":"SAMEORIGIN","content-security-policy":"default-src 'none'; manifest-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; connect-src 'self' wss: ws://localhost:* ws://127.0.0.1:*; worker-src 'self'; frame-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'none'"},id:"866b61b2b9d45d608ca4",files:[["/shell.js?v=33195469d04e66153b0d","sha256-MxlUadBOZhU7DaqUJBSfnjU054bXpgSUG9cXbJV2rkI=",2795367],["/dsh.js?v=928719492d6f5e6334c6","sha256-kocZSS1vXmM0xrn5+aybrsW2p8XxcRKHoD1iOyDuCh0=",460929],["/dsh.css?v=fdf651059392b6d8f2c1","sha256-/fZRBZOSttjywWE+BPqq9teW3yZO1ag9Z5lLt6E4B9E=",3874],["/client.js?v=6fc5d7083359f43b43d0","sha256-b8XXCDNZ9DtD0JDg18eUxIW6agzgv+eS0YbG5I//lGg=",397889]]};function p(e=globalThis.location?.href){if(!e)return"/";let t=new URL(".",e).pathname;if(!/^\/(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*$/.test(t))throw Error("Unsupported site path");return t}function m(e,t=p()){return t==="/"?e:"dsh-site:"+t+":"+e}var x="public";async function k(e,t){let n=await new Promise((r,a)=>{let s=indexedDB.open(m("dsh.connect.static.v1"),1);s.onupgradeneeded=()=>s.result.createObjectStore(x),s.onerror=()=>a(s.error),s.onsuccess=()=>r(s.result)});try{return await new Promise((r,a)=>{let s=n.transaction(x,e?"readwrite":"readonly"),i=t(s.objectStore(x));s.oncomplete=()=>r(i.result),s.onerror=s.onabort=()=>a(s.error)})}finally{n.close()}}async function B(e,t){return!Array.isArray(t)||t.length!==e.length?!1:(await Promise.all(e.map(async([r,a,s],i)=>{if(!/^\/[a-z]+\.(?:js|css)\?v=[0-9a-f]{20}$/.test(r)||!(t[i]instanceof ArrayBuffer)||t[i].byteLength!==s)return!1;let g=new Uint8Array(await crypto.subtle.digest("SHA-256",t[i]));return"sha256-"+btoa(String.fromCharCode(...g))===a}))).every(Boolean)}async function W(e,t){let n=await S(e).catch(()=>!1);if(n)return n;let r=await Promise.all(e.files.map(async([a])=>(await t.match(p()+a.slice(1))).arrayBuffer()));if(await B(e.files,r))return await k(!0,a=>(a.clear(),a.put(r,e.id))).catch(()=>{}),new Map(e.files.map(([a],s)=>[a,r[s]]))}async function S(e){let t=await k(!1,n=>n.get(e.id));return t?await B(e.files,t)?new Map(e.files.map(([n],r)=>[n,t[r]])):(await k(!0,n=>n.delete(e.id)),!1):!1}function w(e,t){let n={"content-type":(e.includes(".css?")?"text/css":"text/javascript")+"; charset=utf-8","cache-control":"public, max-age=31536000, immutable","referrer-policy":"no-referrer","x-content-type-options":"nosniff","x-frame-options":"SAMEORIGIN"};return new Response(t,{headers:n})}async function R(e,t){let n;try{n=await e()}catch{}return n&&n.status<500?n:await t()||n}function Z(e){let t=/^zh(?:-|$)/i.test(e),n=t?"\u6682\u65F6\u65E0\u6CD5\u8FDE\u63A5":"Can\u2019t reach DSH",r=t?"\u8BF7\u68C0\u67E5\u7F51\u7EDC\u540E\u91CD\u8BD5\u3002\u4F7F\u7528\u9080\u8BF7\u914D\u5BF9\u65F6\uFF0C\u8BF7\u91CD\u65B0\u6253\u5F00\u539F\u94FE\u63A5\u3002":"Check your connection and try again. If you were pairing, reopen the original invite.";return new Response(`<!doctype html>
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
<main><h1>${n}</h1><p>${r}</p><a href="./">${t?"\u91CD\u8BD5":"Try again"}</a></main></html>`,{status:503,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'","Referrer-Policy":"no-referrer"}})}var c=p(),q=e=>e===c||e===c+"index.html",I=e=>e.origin===location.origin&&q(e.pathname),T=e=>location.origin+c+e.slice(1);self.addEventListener("install",e=>{if(self.registration.scope!==location.origin+c)return e.waitUntil(Promise.reject(Error("Invalid application scope")));e.waitUntil(self.skipWaiting())});var l=h,O=m("dsh.connect.shell.",c),u=O+l.id,_=new Map(l.files);async function A(){let e=(await caches.keys()).filter(t=>t.startsWith(O)&&t!==u);e.length&&(await C(),await Promise.all(e.map(t=>caches.delete(t))))}self.addEventListener("activate",e=>{e.waitUntil(Promise.all([self.clients.claim(),A().catch(()=>{})]))});async function X(){if(!await caches.has(u))return!1;let e=await caches.open(u),t=new Set((await e.keys()).map(n=>n.url));return l.files.every(([n])=>t.has(T(n)))}var U,z;function C(){return z??=$().finally(()=>{z=void 0})}async function $(){let e=await caches.open(u);await X()||await e.addAll(l.files.map(([t,n])=>new Request(T(t),{integrity:n,credentials:"omit",redirect:"error"}))),o||(o=await W(l,e).catch(()=>o))}self.addEventListener("message",e=>{e.data?.type!=="connect:prepare"||!e.source?.url||!I(new URL(e.source.url))||(U??=C().catch(()=>self.navigator.onLine===!1?void 0:C()).then(A).catch(()=>{}).finally(()=>{U=void 0}),e.waitUntil(U))});var o,D;async function y(e=!1){if(o)return o;D??=S(l).then(n=>o||=n).catch(()=>!1).finally(()=>{D=void 0});let t;try{return await Promise.race([D,new Promise(n=>{t=setTimeout(()=>n(!1),e||self.navigator.onLine===!1?5e3:2500)})])}finally{clearTimeout(t)}}async function K(e,t){if(o)return w(t,o.get(t));let n=await caches.match(e,{cacheName:u}).catch(()=>{});if(n)return n;let r=await y();return r?w(t,r.get(t)):await R(()=>fetch(e),async()=>{let a=await y(!0);return a&&w(t,a.get(t))})||Response.error()}async function F(e,t){let n=!t.search&&(o||await X().catch(()=>!1)||await y()),r=()=>new Response(l.html,{headers:l.headers});return n&&!["reload","no-cache"].includes(e.cache)?r():await R(()=>fetch(e),async()=>{if(n)return r();if(!t.search)return await y(!0)&&r()})||Z(self.navigator.language)}async function V(e,t){let{request:n,clientId:r}=e,[,a,...s]=t.pathname.slice(c.length).split("/");if(!r||!/^[a-f0-9]{32}$/.test(a))return new Response(null,{status:404});let i=await self.clients.get(r);if(!i||!I(new URL(i.url)))return new Response(null,{status:410});let g="/"+s.join("/")+t.search,P=await n.arrayBuffer();if(P.byteLength>32*1024*1024)return new Response(null,{status:413});let M=await new Promise((N,j)=>{let d=new MessageChannel,L=setTimeout(()=>{d.port1.close(),j(Error("timeout"))},9e4);d.port1.onmessage=f=>{clearTimeout(L),d.port1.close(),N(f.data)};try{let f=P;i.postMessage({sid:a,path:g,body:f,method:n.method,destination:n.destination,headers:Object.fromEntries(n.headers)},[d.port2,f])}catch(f){clearTimeout(L),j(f)}}),{status:b,headers:E,body:G,zip:H}=M;if([204,205,304].includes(b)||n.method==="HEAD")return new Response(null,{status:b,headers:E});let v=new Blob([G]).stream();return H&&(v=v.pipeThrough(new DecompressionStream("gzip"))),new Response(v,{status:b,headers:E})}self.addEventListener("fetch",e=>{let t=new URL(e.request.url);if(t.origin!==location.origin||!t.pathname.startsWith(c))return;let n=t.pathname.slice(c.length-1);q(t.pathname)&&e.request.mode==="navigate"&&e.request.method==="GET"?e.respondWith(F(e.request,t)):e.request.method==="GET"&&_.has(n+t.search)?e.respondWith(K(e.request,n+t.search)):n.startsWith("/_dsh/")&&e.respondWith(V(e,t).catch(()=>new Response(null,{status:502})))});})();
