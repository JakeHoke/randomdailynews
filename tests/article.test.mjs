import assert from "node:assert/strict";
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
const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async () => Response.json(doc);
  const response = await onRequest({request:new Request("https://randomdailynews.com/article?id=example123"),env:{},next:()=>{throw Error("unexpected next")}});
  assert.equal(response.status,200);
  assert.match(await response.text(),/og:image/);
  const invalid = await onRequest({request:new Request("https://randomdailynews.com/article?id=%3Cscript%3E"),env:{},next:()=>{throw Error("unexpected next")}});
  assert.equal(invalid.status,404);
  globalThis.fetch = async () => Response.json({fields:{...doc.fields,status:s("restricted")}});
  assert.equal((await onRequest({request:new Request("https://randomdailynews.com/article.html?id=example123"),env:{},next:()=>{throw Error("unexpected next")}})).status,404);
} finally {globalThis.fetch=originalFetch;}
console.log("Article rendering and eligibility tests passed.");
