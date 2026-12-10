import fs from "node:fs";
import path from "node:path";

const siteDir = path.resolve("site");
const htmlPath = path.join(siteDir, "index.html");
let html = fs.readFileSync(htmlPath, "utf8");

const jsMatch = html.match(/src="(\.\/assets\/[^"]+\.js)"/);
const cssMatch = html.match(/href="(\.\/assets\/[^"]+\.css)"/);
if (!jsMatch || !cssMatch) {
  throw new Error("built assets not found in site/index.html");
}

const js = fs.readFileSync(path.join(siteDir, jsMatch[1].replace("./", "")), "utf8");
const css = fs.readFileSync(path.join(siteDir, cssMatch[1].replace("./", "")), "utf8");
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

fs.writeFileSync(htmlPath, packed);
fs.writeFileSync(path.resolve("index.html.html"), packed);
console.log("packed", htmlPath, "and index.html.html");
