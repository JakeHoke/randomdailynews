import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {articleFromDocument, renderArticle, onRequest} from "../functions/_middleware.js";
const s = stringValue => ({stringValue});
const doc = {fields: {status:s("published"), title:s('Funny <script>alert(1)</script>'), tagline:s('A "joke"'), imageUrl:s("https://firebasestorage.googleapis.com/image.png?x=1&y=2"), body:{arrayValue:{values:[s("<img src=x onerror=alert(1)>")]}}}};
const article = articleFromDocument(doc);
const html = renderArticle(article,"example123");
assert.match(html,/og:image/);
assert.match(html,/https:\/\/firebasestorage.googleapis.com\/image.png\?x=1&amp;y=2/);
assert.match(html,/Parody: Funny &lt;script&gt;/);
assert.ok(!html.includes("<script>"));
assert.equal(articleFromDocument({fields:{...doc.fields,status:s("draft")}}),null);
assert.equal(articleFromDocument({fields:{...doc.fields,status:s("restricted")}}),null);
assert.equal(articleFromDocument({fields:{...doc.fields,imageUrl:s("javascript:alert(1)")}}).image,"");
const origin = "https://randomdailynews.com";
const canonical = origin + "/article?id=example123";
const request = (path, method = "GET") => onRequest({
  request: new Request(origin + path, {method}),
  env: {},
  next: () => { throw Error("unexpected static fallback"); }
});
const originalFetch = globalThis.fetch;
try {
  const paths = [
    "/article?id=example123",
    "/article?title=IgnoredTitle&id=example123",
    "/article?title=IgnoredTitle&date=IgnoredDate&id=example123",
    "/article.html?id=example123",
    "/article/?id=example123"
  ];
  const routes = JSON.parse(readFileSync(new URL("../_routes.json", import.meta.url), "utf8"));
  let fetches = 0;
  globalThis.fetch = async endpoint => {
    fetches++;
    assert.match(new URL(endpoint).pathname, /\/documents\/articles\/example123$/);
    return Response.json(doc);
  };
  for (const path of paths) {
    assert.ok(routes.include.includes(path.split("?")[0]), path);
    const response = await request(path);
    assert.equal(response.status, 200, path);
    const markup = await response.text();
    assert.equal(markup, html, path);
    assert.ok(markup.includes('<link rel="canonical" href="'+canonical+'">'));
    assert.ok(markup.includes('<meta property="og:url" content="'+canonical+'">'));
    assert.match(markup, /<meta property="og:title" content="Parody:/);
    assert.match(markup, /<meta property="og:image" content="https:/);
    assert.match(markup, /<h1 class="article-title">Funny &lt;script&gt;/);
    assert.match(markup, /<p>&lt;img src=x onerror=alert\(1\)&gt;<\/p>/);
    assert.ok(!/<script\b|IgnoredTitle|IgnoredDate/i.test(markup));
    const head = await request(path, "HEAD");
    assert.equal(head.status, response.status);
    assert.deepEqual([...head.headers], [...response.headers]);
    assert.equal(await head.text(), "");
  }
  assert.equal(fetches, paths.length * 2);
  for (const path of ["/article", "/article?id=%3Cscript%3E", "/article?id=example123&id=another"]) {
    assert.equal((await request(path)).status, 404, path);
  }
  const post = await request("/article?id=example123", "POST");
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("Allow"), "GET, HEAD");
  assert.equal(fetches, paths.length * 2, "invalid requests must not read Firestore");

  for (const status of ["draft", "restricted", ""]) {
    globalThis.fetch = async () => Response.json({fields: {...doc.fields, status: s(status)}});
    const denied = await request("/article.html?id=example123");
    assert.equal(denied.status, 404);
    assert.ok(!(await denied.text()).includes("Funny"));
    const deniedHead = await request("/article.html?id=example123", "HEAD");
    assert.equal(deniedHead.status, 404);
    assert.equal(await deniedHead.text(), "");
  }
  for (const [upstream, expected] of [[403, 404], [404, 404], [429, 503], [500, 503]]) {
    globalThis.fetch = async () => new Response(null, {status: upstream});
    const denied = await request("/article?id=example123");
    assert.equal(denied.status, expected);
    assert.ok(!(await denied.text()).includes("Funny"));
  }
  globalThis.fetch = async () => { throw Error("simulated outage"); };
  assert.equal((await request("/article?id=example123")).status, 503);
} finally {
  globalThis.fetch = originalFetch;
}
console.log("Article rendering, legacy routes, HEAD parity and eligibility tests passed.");
