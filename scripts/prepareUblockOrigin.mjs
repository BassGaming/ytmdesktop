// Downloads uBlock Origin and patches it to work in Electron (see src/ublock-origin)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

// Update both together, the hash is listed on https://github.com/gorhill/uBlock/releases
const VERSION = "1.78.2";
const SHA256 = "2473a5c2dea1258df5e509a0ae952d605c970ceaa22170e9e6e3e01fd97a8863";

const root = path.join(import.meta.dirname, "..");
const workDir = path.join(root, ".ublock-origin");
const extensionDir = path.join(workDir, "uBlock0.chromium");
const zipPath = path.join(workDir, `${VERSION}.zip`);

export default async function prepareUblockOrigin() {
  await fs.mkdir(workDir, { recursive: true });

  let zip = await fs.readFile(zipPath).catch(() => null);
  if (!zip) {
    const response = await fetch(`https://github.com/gorhill/uBlock/releases/download/${VERSION}/uBlock0_${VERSION}.chromium.zip`);
    assert(response.ok, `Downloading uBlock Origin failed: ${response.status}`);
    zip = Buffer.from(await response.arrayBuffer());
  }
  assert.equal(createHash("sha256").update(zip).digest("hex"), SHA256, `uBlock Origin ${VERSION} does not match its expected hash`);
  await fs.writeFile(zipPath, zip);

  await fs.rm(extensionDir, { recursive: true, force: true });
  if (process.platform === "win32") execFileSync(path.join(process.env.SystemRoot, "System32", "tar.exe"), ["-xf", zipPath, "-C", workDir]);
  else execFileSync("unzip", ["-q", zipPath, "-d", workDir]);

  for (const file of ["ytmd-background.js", "ytmd-content.js"]) {
    await fs.copyFile(path.join(root, "src/ublock-origin", file), path.join(extensionDir, "js", file));
  }

  const backgroundPath = path.join(extensionDir, "background.html");
  const background = await fs.readFile(backgroundPath, "utf-8");
  const patched = background.replace("<body>", '<body>\n<script src="js/ytmd-background.js"></script>');
  assert.notEqual(patched, background, "Could not patch uBlock Origin's background page");
  await fs.writeFile(backgroundPath, patched);

  const manifestPath = path.join(extensionDir, "manifest.json");
  const manifest = JSON.parse(await fs.readFile(manifestPath, "utf-8"));
  assert(manifest.content_scripts[0].all_frames && manifest.content_scripts[0].run_at === "document_start", "Unexpected uBlock Origin manifest");
  manifest.content_scripts[0].js.unshift("/js/ytmd-content.js");
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
}
