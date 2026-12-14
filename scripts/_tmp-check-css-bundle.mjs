const res = await fetch("http://127.0.0.1:3010/");
const html = await res.text();
const m = html.match(/\/_next\/static\/chunks\/[^"']+\.css/g) || [];
console.log("css links", m);
for (const href of [...new Set(m)]) {
  const r = await fetch("http://127.0.0.1:3010" + href);
  const css = await r.text();
  console.log(href, "status", r.status, "len", css.length, {
    unparsable: css.includes("unparsable"),
    loShell: (css.match(/lo-shell/g) || []).length,
    loNavLinks: (css.match(/lo-nav-links/g) || []).length,
  });
}
