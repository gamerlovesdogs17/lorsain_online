import http from "node:http";

function get(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: d }));
    });
    req.on("error", reject);
    req.setTimeout(8000, () => {
      req.destroy();
      reject(new Error("timeout"));
    });
  });
}

const BASE = process.env.BASE || "http://127.0.0.1:3010";
try {
  const r = await get(BASE + "/");
  console.log("status", r.status);
  const links = [...r.body.matchAll(/<link[^>]+>/g)].map((m) => m[0]);
  console.log("link count", links.length);
  for (const l of links.slice(0, 30)) console.log(l.slice(0, 220));
  const css = [...r.body.matchAll(/href="([^"]+\.css[^"]*)"/g)].map((m) => m[1]);
  console.log("css hrefs", css);
  for (const href of css.slice(0, 5)) {
    const u = href.startsWith("http") ? href : BASE + href;
    try {
      const c = await get(u);
      console.log("fetch", c.status, "len", c.body.length, "ct", c.headers["content-type"], u.slice(0, 120));
      console.log("css head", c.body.slice(0, 120).replace(/\n/g, " "));
    } catch (e) {
      console.log("fetch fail", u, e.message);
    }
  }
  // also check for inlined style presence of .lo-nav-inner
  console.log("html has lo-nav-inner text", r.body.includes("lo-nav-inner"));
  console.log("html has display:flex near nav?", /lo-nav-inner[^<{]{0,80}display:\s*flex/.test(r.body));
  const styleBlocks = [...r.body.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1].length);
  console.log("style block lengths", styleBlocks);
} catch (e) {
  console.log("server unreachable", e.message);
}
