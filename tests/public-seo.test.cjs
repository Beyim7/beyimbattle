// Run with node --import tsx --test tests/public-seo.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const { pages, pageMetadata, listingMetadata, origin, brand } = require("../src/lib/site-metadata.ts");
const { GET } = require("../src/app/llms.txt/route.ts");
const robots = require("../src/app/robots.ts").default;

test("public discovery files reference only canonical editorial pages", async () => {
  const titles = new Set(), descriptions = new Set();
  const response = GET();
  assert.match(response.headers.get("content-type"), /^text\/plain/);
  const overview = await response.text();
  assert.doesNotMatch(overview, /\/(?:admin|dashboard|auth|api|players|login|register)\b/);
  const links = [...overview.matchAll(/\]\((https?:\/\/[^)]+)\)/g)].map(m => m[1]);
  assert.deepEqual(links, Object.keys(pages).map(path => origin + path));
  for (const path of Object.keys(pages)) {
    const meta = pageMetadata(path);
    assert.equal(meta.alternates.canonical, origin + path);
    assert.equal(meta.robots.index, true);
    assert.equal(meta.title.absolute.split(brand).length, 2);
    assert.equal(meta.openGraph.url, meta.alternates.canonical);
    assert.equal(meta.twitter.description, meta.description);
    titles.add(meta.title.absolute);
    descriptions.add(meta.description);
  }
  assert.equal(titles.size, links.length);
  assert.equal(descriptions.size, links.length);
  assert.equal(robots().sitemap, origin + "/sitemap.xml");
  const google = robots().rules.find(rule => rule.userAgent.includes("Googlebot"));
  assert.equal(google.allow, "/");
  assert.deepEqual(google.disallow, ["/api/", "/auth/"]);
});

test("clean results, tracking links and genuine pagination remain discoverable", () => {
  for (const path of ["/leaderboard", "/tournaments"]) {
    const clean = listingMetadata(path, { utm_campaign: "summer", mode: "", gclid: "x" });
    assert.equal(clean.robots.index, true);
    assert.equal(clean.alternates.canonical, origin + path);
    assert.equal(listingMetadata(path, {mode: "solo"}).robots.index, false);
  }
  const page = listingMetadata("/tournaments", { page: "2", q: "", map: "" });
  assert.equal(page.alternates.canonical, origin + "/tournaments?page=2");
  assert.equal(page.robots.index, true);
  assert.equal(listingMetadata("/tournaments", { page: "2", q: "test" }).robots.index, false);
  for (const n of ["0", "1", "-1", "NaN", "1.5", "1e25"]) {
    assert.equal(listingMetadata("/tournaments", {page:n}).alternates.canonical, origin + "/tournaments");
  }
});
