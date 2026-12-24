const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { parse } = require("next/dist/compiled/node-html-parser");
const { origin, pages } = require("../src/lib/site-metadata.ts");

const endpoint = "https://api.indexnow.org/indexnow";
const key = fs.readFileSync(path.join(__dirname, "../public/b4ef73d23dcb86f1cb6847b13d154099.txt"), "utf8");
if (!/^[a-f0-9]{32}$/.test(key)) throw Error("Invalid IndexNow verification file");
const keyLocation = origin + "/" + key + ".txt";
const digest = value => createHash("sha256").update(value).digest("hex");

function eligible(url) {
  if (!url.startsWith(origin + "/")) return false;
  const pathname = url.slice(origin.length);
  return Object.hasOwn(pages, pathname) || /^\/tournaments\/[a-z0-9]+(-[a-z0-9]+)*$/.test(pathname);
}

function sitemapUrls(xml) {
  const doc = parse(xml);
  if (!doc.querySelector('urlset[xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"]')) throw Error("Invalid sitemap");
  const urls = new Set(doc.querySelectorAll("urlset > url > loc").map(el => el.text.trim()));
  if (!urls.has(origin + "/") || [...urls].some(url => !eligible(url))) throw Error("Unexpected sitemap URL");
  return [...urls];
}

// Only anonymous rendered content matters. Exclude Next's per-request scripts,
// transient navigation/loading UI and generated build identifiers.
function fingerprint(url, html, robots = "") {
  if (!eligible(url)) return null;
  const doc = parse(html);
  const canonical = doc.querySelectorAll('link[rel="canonical"]');
  const directives = [robots, ...doc.querySelectorAll('meta[name="robots"]').map(el => el.getAttribute("content"))].join(",");
  if (canonical.length !== 1 || new URL(canonical[0].getAttribute("href")).href !== url ||
      /\b(noindex|none)\b/i.test(directives) || !/\bindex\b/i.test(directives)) return null;
  const title = doc.querySelector("title")?.text;
  const description = doc.querySelector('meta[name="description"]')?.getAttribute("content");
  if (!title || !description || !doc.querySelector("main h1")) throw Error("Incomplete page");
  const body = doc.querySelector("body");
  const schema = doc.querySelectorAll('script[type="application/ld+json"]').map(el => el.text).sort();
  body.querySelectorAll('script,style,template,header,footer,nav,[role="status"],meta,link,title').forEach(el => el.remove());
  const links = body.querySelectorAll("a[href]").map(el => el.getAttribute("href")).sort();
  // Streamed segments can arrive out of order; compare their contents independently.
  const segments = body.querySelectorAll('div[hidden][id^="S:"]');
  const normalize = el => el.text.replace(/\s+/g, " ").trim();
  const blocks = segments.map(normalize).sort();
  segments.forEach(el => el.remove());
  return digest(JSON.stringify([title, description, normalize(body), blocks, links, schema]));
}

async function read(request, url, type) {
  const res = await request(url, { redirect: "error", signal: AbortSignal.timeout(20000) });
  if (res.status !== 200 || !res.headers.get("content-type")?.toLowerCase().startsWith(type)) {
    throw Error("Unexpected public response");
  }
  return res;
}

async function sync({ request, previous, log, persist }) {
  const verification = await read(request, keyLocation, "text/plain");
  if (!(Buffer.from(await verification.arrayBuffer()).equals(Buffer.from(key)))) throw Error("Key mismatch");
  const sitemap = await read(request, origin + "/sitemap.xml", "application/xml");
  const urls = sitemapUrls(await sitemap.text());
  const state = {};
  const changed = [];
  let failures = 0;
  for (const url of urls) {
    try {
      const page = await read(request, url, "text/html");
      const hash = fingerprint(url, await page.text(), page.headers.get("x-robots-tag"));
      if (!hash) throw Error("Not indexable");
      if (previous[url] === hash) state[url] = hash;
      else changed.push({ url, hash });
    } catch {
      if (Object.hasOwn(previous, url)) state[url] = previous[url];
      failures++;
    }
  }
  log({ checked: urls.length, changed: changed.length, failedChecks: failures });
  for (let i = 0; i < changed.length; i += 10000) {
    const batch = changed.slice(i, i + 10000);
    const response = await request(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: new URL(origin).hostname, key, keyLocation, urlList: batch.map(row => row.url) }),
    });
    const status = response.status;
    log({ status, count: batch.length, result: status === 200 ? "received" :
      status === 202 ? "accepted, key validation pending" : "rejected" });
    if (status !== 200 && status !== 202) throw Error("IndexNow rejected submission");
    for (const { url, hash } of batch) state[url] = hash;
    persist(state);
  }
  if (!changed.length && Object.keys(previous).length !== Object.keys(state).length) persist(state);
  if (failures) throw Error("Some public pages could not be verified");
}

module.exports = { sync, eligible, fingerprint, sitemapUrls, endpoint, keyLocation };

if (require.main === module) {
  const file = ".indexnow/state.json";
  async function run() {
    if (process.env.GITHUB_ACTIONS !== "true" || process.env.GITHUB_REPOSITORY?.toLowerCase() !== "beyim7/beyimbattle" ||
        process.env.GITHUB_REF !== "refs/heads/main") throw Error("Not the production workflow");
    const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
    await sync({
      request: fetch, previous, log: event => console.log(JSON.stringify(event)),
      persist: state => {
        fs.mkdirSync(".indexnow", { recursive: true });
        fs.writeFileSync(file, JSON.stringify(state));
        fs.appendFileSync(process.env.GITHUB_OUTPUT, "changed=true\n");
      },
    });
  }
  run().catch(() => {
    console.error("IndexNow sync failed. Check key, sitemap, page availability and response status. Unconfirmed changes remain eligible on the next run.");
    process.exitCode = 1;
  });
}
