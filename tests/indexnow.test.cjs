const test = require("node:test");
const assert = require("node:assert/strict");
const { eligible, fingerprint, sync, keyLocation, endpoint } = require("../scripts/indexnow.cjs");
const host = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://beyimbattle.vercel.app").origin;
test("IndexNow verification stays on the configured public origin", () => {
  assert.equal(new URL(keyLocation).origin, host);
  for (const name of ["https://beyimbattle.vercel.app", "https://beyimbattlezone.netlify.app"]) {
    assert.equal(eligible(name + "/"), name === host);
  }
});
const root = host + "/";
const event = host + "/tournaments/test-cup";
const key = keyLocation.slice(root.length, -4);
const response = (text, type) => new Response(text, { headers: { "content-type": type } });
const html = (url, text) => '<html><head><title>Test</title><link rel="canonical" href="'+url+'"><meta name="robots" content="index, follow"><meta name="description" content="Test"></head><body><main><h1>'+text+'</h1></main></body></html>';
function fixture(status, previous = {}, text = "Cup", wrongKey = false) {
  const logs = [], posts = [];
  const run = () => sync({
    previous, log: e => logs.push(e), persist: state => Object.assign(previous, state),
    request: async (url, options) => {
      if (url === keyLocation) return response(wrongKey ? "wrong" : key, "text/plain");
      if (url === host+"/sitemap.xml") return response('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[root,event,event].map(u=>'<url><loc>'+u+'</loc></url>').join("")+'</urlset>', "application/xml");
      if (url === endpoint) {
        assert.equal(options.method,"POST");
        assert.equal(options.redirect,"error");
        posts.push(JSON.parse(options.body));
        return new Response("", {status});
      }
      return response(html(url, url === root ? "Home" : text), "text/html");
    }
  });
  return { run, logs, posts, previous };
}

test("IndexNow permits only canonical public paths and indexable pages", () => {
  for (const p of ["/admin","/dashboard/wallet","/players/name","/api/health","/login","/auth","/register","/teams","/tournaments/../admin","/tournaments/%2F","/tournaments?q=a","/tournaments/abc#private","/tournaments/abc/"]) {
    assert.equal(eligible(host+p),false);
  }
  assert.equal(eligible("https://example.org/"),false);
  assert.equal(fingerprint(root,html(event,"bad canonical")),null);
  assert.equal(fingerprint(root,html(root,"private"),"noindex"),null);
  assert.equal(fingerprint(event,html(event,"draft").replace("index, follow","noindex, follow")),null);
});

test("IndexNow detects public link and schema edits but ignores Next runtime changes", () => {
  const page = html(root, 'Home').replace('</main>', '<a href="/rules">Read</a></main>');
  const original = fingerprint(root, page);
  assert.notEqual(original, fingerprint(root, page.replace('/rules', '/terms')));
  assert.notEqual(original, fingerprint(root, page.replace('</body>', '<script type="application/ld+json">{}</script></body>')));
  assert.equal(original, fingerprint(root, page.replace('</body>', '<script>self.__next_f=[]</script></body>')));
});

test("IndexNow deduplicates and sends only changed content after acknowledgement",async()=>{
  const first=fixture(200);
  await first.run();
  assert.deepEqual(first.posts,[{host:new URL(host).hostname,key,keyLocation,urlList:[root,event]}]);
  assert.equal(first.logs[1].status,200);
  const same=fixture(200,first.previous);
  await same.run();
  assert.equal(same.posts.length,0);
  const next=fixture(202,first.previous,"Updated");
  await next.run();
  assert.deepEqual(next.posts[0].urlList,[event]);
  assert.match(next.logs[1].result,/pending/);
});

test("IndexNow never posts with a mismatched verification file",async()=>{
  const f=fixture(200,{},"Cup",true);
  await assert.rejects(f.run(),/Key mismatch/);
  assert.equal(f.posts.length,0);
});

test("IndexNow logs rejected status without marking failures as submitted",async()=>{
  for(const status of [400,403,422,429,500]){
    const f=fixture(status);
    await assert.rejects(f.run(),/rejected/);
    assert.deepEqual(f.previous,{});
    assert.equal(f.logs[1].status,status);
    const retry=fixture(200,f.previous);
    await retry.run();
    assert.equal(retry.posts.length,1);
  }
});
