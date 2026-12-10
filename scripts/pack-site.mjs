import fs from "node:fs";
import path from "node:path";

const distDir = path.resolve("dist");
const htmlPath = path.join(distDir, "index.html");

if (!fs.existsSync(htmlPath)) {
  throw new Error("dist/index.html 이 없습니다. 먼저 npm run build 를 실행하세요.");
}

let html = fs.readFileSync(htmlPath, "utf8");

const jsMatch = html.match(/src="(\/?assets\/[^"]+\.js)"/) || html.match(/src="(\.\/assets\/[^"]+\.js)"/);
const cssMatch = html.match(/href="(\/?assets\/[^"]+\.css)"/) || html.match(/href="(\.\/assets\/[^"]+\.css)"/);
if (!jsMatch || !cssMatch) {
  throw new Error("built assets not found in dist/index.html");
}

const relJs = jsMatch[1].replace(/^\//, "").replace(/^\.\//, "");
const relCss = cssMatch[1].replace(/^\//, "").replace(/^\.\//, "");
const js = fs.readFileSync(path.join(distDir, relJs), "utf8");
const css = fs.readFileSync(path.join(distDir, relCss), "utf8");
const safeJs = js.replace(/<\/script/gi, "<\\/script");

const packed = `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>행정학과 경험정보 통합 플랫폼 | 가천대학교 P-실무프로젝트 7조</title>
    <style>${css}</style>
  </head>
  <body>
    <div id="root"></div>
    <script>
${safeJs}
    </script>
  </body>
</html>
`;

const siteDir = path.resolve("site");
fs.mkdirSync(siteDir, { recursive: true });
fs.writeFileSync(path.join(siteDir, "index.html"), packed);
fs.writeFileSync(path.resolve("index.html.html"), packed);
console.log("packed", path.join(siteDir, "index.html"), "and index.html.html");
