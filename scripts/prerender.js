/**
 * ビルド後の build/index.html に、React で描画したページ内容を書き込む(プリレンダリング)。
 *
 * Create React App のままだと index.html の本文は空の <div id="root"></div> だけで、
 * 名前やプロジェクト一覧は JavaScript を実行するまで現れない。検索エンジンが HTML を
 * 取得した時点で内容を読めるよう、ビルド時に App を HTML にして埋め込む。
 * ブラウザでは src/index.js の hydrateRoot がこの HTML をそのまま引き継ぐ。
 */
const fs = require("fs");
const path = require("path");
const Module = require("module");

// src/ はテスト(Jest)と同じく、babel-preset-react-app の test 設定で Node 向けに変換して読み込む
process.env.BABEL_ENV = "test";
process.env.NODE_ENV = "test";

const rootDir = path.resolve(__dirname, "..");
const srcDir = path.join(rootDir, "src");
const buildDir = path.join(rootDir, "build");

// Babel は react-scripts の依存として入っているものを使う
const reactScriptsDir = path.dirname(require.resolve("react-scripts/package.json"));
const resolveFromReactScripts = (id) => require.resolve(id, { paths: [reactScriptsDir] });
const babel = require(resolveFromReactScripts("@babel/core"));
const babelPresetReactApp = resolveFromReactScripts("babel-preset-react-app");

const manifest = JSON.parse(
  fs.readFileSync(path.join(buildDir, "asset-manifest.json"), "utf8")
);

const IMAGE_MIME_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
};

/**
 * webpack がバンドルに入れたものと同じ画像 URL を返す。
 * 小さい画像(既定 10,000 バイト以下)は data URL として埋め込まれ、asset-manifest.json に載らない。
 */
const imageUrl = (filename) => {
  const manifestKey = `static/media/${path.basename(filename)}`;
  if (manifest.files[manifestKey]) {
    return manifest.files[manifestKey];
  }

  const inlineSizeLimit = Number(process.env.IMAGE_INLINE_SIZE_LIMIT || 10000);
  const data = fs.readFileSync(filename);
  if (data.length > inlineSizeLimit) {
    throw new Error(`${manifestKey} が build/asset-manifest.json にありません`);
  }
  const mimeType = IMAGE_MIME_TYPES[path.extname(filename).toLowerCase()];
  return `data:${mimeType};base64,${data.toString("base64")}`;
};

const loadJs = Module._extensions[".js"];
Module._extensions[".js"] = (module, filename) => {
  if (!filename.startsWith(srcDir + path.sep)) {
    return loadJs(module, filename);
  }
  const { code } = babel.transformFileSync(filename, {
    babelrc: false,
    configFile: false,
    presets: [[babelPresetReactApp, { runtime: "automatic" }]],
  });
  module._compile(code, filename);
};
// CSS はビルド済みの <link> で読み込まれるので、ここでは何もしない
Module._extensions[".css"] = () => {};
for (const extension of Object.keys(IMAGE_MIME_TYPES)) {
  Module._extensions[extension] = (module, filename) => {
    module.exports = imageUrl(filename);
  };
}

const React = require("react");
const { renderToString } = require("react-dom/server");
const App = require(path.join(srcDir, "App.js")).default;

const indexPath = path.join(buildDir, "index.html");
const indexHtml = fs.readFileSync(indexPath, "utf8");
const emptyRoot = '<div id="root"></div>';
if (!indexHtml.includes(emptyRoot)) {
  throw new Error(`build/index.html に ${emptyRoot} が見つかりません`);
}

const appHtml = renderToString(React.createElement(App));
fs.writeFileSync(
  indexPath,
  indexHtml.replace(emptyRoot, () => `<div id="root">${appHtml}</div>`)
);
console.log("Prerendered build/index.html");
