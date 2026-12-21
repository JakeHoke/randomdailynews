// Cloudflare Pages middleware: server-render published parody articles for every client.
// No admin credentials: Firestore's public security rules remain authoritative.
const ORIGIN = "https://randomdailynews.com";
const PROJECT = "fakenewsprank-44553";
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const str = field => typeof field?.stringValue === "string" ? field.stringValue : "";
const array = field => (field?.arrayValue?.values || []).map(str).filter(Boolean);
function safeImage(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return "";
    return url.href;
  } catch { return ""; }
}
export function articleFromDocument(document) {
  const f = document?.fields || {};
  if (str(f.status) !== "published") return null;
  const title = str(f.title).trim();
  if (!title) return null;
  // Never expose draft imageOptions or uploaded originals in public metadata.
  const image = safeImage(str(f.imageUrl)) || safeImage(str(f.image));
  return { title, image, description: str(f.tagline) || "A fictional, AI-generated parody article.", alt: str(f.imageAlt), caption: str(f.imageCaption), body: array(f.body), date: f.publishedAt?.timestampValue || "", category: str(f.category) };
}
function reply(body, status = 200, method = "GET") {
  return new Response(method === "HEAD" ? null : body, {status, headers: {
    "Content-Type":"text/html; charset=utf-8",
    "Cache-Control":"no-store",
    "X-Robots-Tag":"noindex, nofollow",
    "X-Content-Type-Options":"nosniff",
    "Referrer-Policy":"no-referrer",
    "X-Frame-Options":"DENY",
    "Content-Security-Policy":"default-src 'none'; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; img-src https:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    "Permissions-Policy":"camera=(), microphone=(), geolocation=()"
  }});
}
export function renderArticle(article, id) {
  const canonical = ORIGIN + "/article?id=" + encodeURIComponent(id);
  const title = "Parody: " + article.title;
  const description = "Fictional satire — " + article.description;
  const imageMeta = article.image ? '<meta property="og:image" content="'+esc(article.image)+'"><meta name="twitter:image" content="'+esc(article.image)+'"><meta property="og:image:alt" content="'+esc(article.alt || "Illustration for fictional parody article")+'">' : "";
  let date = "";
  if (article.date) { const parsed = new Date(article.date); if (!Number.isNaN(parsed.getTime())) date = parsed.toLocaleDateString("en-US",{year:"numeric",month:"long",day:"numeric",timeZone:"UTC"}); }
  const figure = article.image ? '<figure class="article-figure"><img class="article-image" src="'+esc(article.image)+'" alt="'+esc(article.alt || "Parody illustration")+'" fetchpriority="high"><figcaption class="article-caption">'+esc(article.caption)+'</figcaption></figure>' : "";
  const paragraphs = article.body.map(p=>"<p>"+esc(p)+"</p>").join("");
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+esc(title)+' — Random Daily News</title><meta name="description" content="'+esc(description)+'"><meta name="robots" content="noindex,nofollow"><link rel="canonical" href="'+esc(canonical)+'"><meta property="og:type" content="article"><meta property="og:site_name" content="Random Daily News — Satire"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(description)+'"><meta property="og:url" content="'+esc(canonical)+'">'+imageMeta+'<meta name="twitter:card" content="'+(article.image?"summary_large_image":"summary")+'"><meta name="twitter:title" content="'+esc(title)+'"><meta name="twitter:description" content="'+esc(description)+'"><link rel="stylesheet" href="/css/styles.css"><link rel="stylesheet" href="/css/article.css"></head><body><header style="border-bottom:1px solid #ddd;padding:18px 24px;text-align:center"><a href="/" style="font: bold 28px Georgia,serif;text-decoration:none;color:inherit">Random Daily News</a><p style="margin:4px 0 0;font-size:12px;font-weight:bold">FICTIONAL PARODY • NOT REAL NEWS</p></header><main class="article-page"><div class="article-wrap"><header class="article-header"><div class="article-meta-top"><span class="category-pill pill-satire">PARODY</span><span class="article-read-time">'+esc(date)+'</span></div><div class="satire-notice" role="note"><strong>Satire notice:</strong> This is AI-generated fictional entertainment and not a factual claim.</div><h1 class="article-title">'+esc(article.title)+'</h1><p class="article-tagline">'+esc(article.description)+'</p></header>'+figure+'<div class="article-body">'+paragraphs+'</div><div class="satire-notice" role="note">This story is fictional. Do not share it as factual news.</div><div class="article-share"><a class="share-btn" href="https://fakenewsprank.com/">Create a parody article</a><a class="share-btn" href="https://fakenewsprank.com/contact">Report or request removal</a></div></div></main></body></html>';
}
const errorPage = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Article unavailable — Random Daily News</title></head><body><main><h1>Article unavailable</h1><p>This fictional story could not be found or is no longer published.</p><a href="/">Back to home</a></main></body></html>';
export async function onRequest(context) {
  const {request, env, next} = context;
  const url = new URL(request.url);
  if (!["/article","/article/","/article.html"].includes(url.pathname)) return next();
  if (!["GET","HEAD"].includes(request.method)) return new Response(null,{status:405,headers:{Allow:"GET, HEAD"}});
  const ids = url.searchParams.getAll("id");
  const id = ids[0];
  if (ids.length !== 1 || !/^[A-Za-z0-9_-]{1,128}$/.test(id || "")) return reply(errorPage,404,request.method);
  const endpoint = new URL("https://firestore.googleapis.com/v1/projects/"+PROJECT+"/databases/(default)/documents/articles/"+encodeURIComponent(id));
  if (env.FIREBASE_WEB_API_KEY) endpoint.searchParams.set("key",env.FIREBASE_WEB_API_KEY);
  try {
    const res = await fetch(endpoint,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(7000)});
    if ([403,404].includes(res.status)) return reply(errorPage,404,request.method);
    if (!res.ok) return reply(errorPage,503,request.method);
    const article = articleFromDocument(await res.json());
    return article ? reply(renderArticle(article,id),200,request.method) : reply(errorPage,404,request.method);
  } catch { return reply(errorPage,503,request.method); }
}
