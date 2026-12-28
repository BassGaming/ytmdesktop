import { app, Session, webContents } from "electron";
import log from "electron-log";
import path from "node:path";

const READY_TIMEOUT = 10_000;

/** Resolves once filtering is active. Never rejects, YouTube Music should still open if the ad blocker is broken. */
export async function loadUblockOrigin(session: Session) {
  try {
    const extension = await session.extensions.loadExtension(
      path.join(app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), ".ublock-origin"), "uBlock0.chromium")
    );

    const deadline = Date.now() + READY_TIMEOUT;
    while (Date.now() < deadline) {
      const background = webContents.getAllWebContents().find(contents => contents.getURL().startsWith(extension.url));
      // Rejects while the background page is still being created
      if (await background?.executeJavaScript("globalThis.µBlock?.readyToFilter === true").catch(() => false)) {
        log.info(`uBlock Origin ${extension.version} ready`);
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    // A partially started uBlock Origin can hold back every request
    session.extensions.removeExtension(extension.id);
    log.error("uBlock Origin did not become ready in time, ads will not be blocked");
  } catch (error) {
    log.error("uBlock Origin failed to load, ads will not be blocked", error);
  }
}
