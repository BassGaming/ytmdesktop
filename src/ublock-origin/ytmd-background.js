// Fills in the chrome.* APIs which uBlock Origin needs and Electron lacks. Must load before uBlock Origin's own scripts.
{
  const noop = () => {};
  const callbackNoop = (...args) => args.at(-1)?.();
  const createEvent = () => {
    const listeners = new Set();
    return {
      addListener: listener => listeners.add(listener),
      removeListener: listener => listeners.delete(listener),
      dispatch: details => listeners.forEach(listener => listener({ ...details }))
    };
  };
  // uBlock Origin's vapi.js replaces `chrome` with `browser` when both exist, so that is the object to extend
  const api = globalThis.browser ?? chrome;

  const setting = { get: callbackNoop, set: callbackNoop, clear: callbackNoop };
  api.browserAction = { setBadgeBackgroundColor: noop, setBadgeText: noop, setBadgeTextColor: noop, setIcon: noop, setTitle: noop, onClicked: createEvent() };

  // Used by cosmetic filters
  // shortcut: hidden elements can't be shown again without a reload, implement removeCSS if uBlock Origin's UI is ever exposed
  api.tabs.removeCSS = callbackNoop;
  api.tabs.insertCSS = (tabId, { code, frameId, matchAboutBlank, runAt }, callback) =>
    api.tabs.executeScript(
      tabId,
      {
        frameId,
        matchAboutBlank,
        runAt,
        code: `{ const sheet = new CSSStyleSheet(); sheet.replaceSync(${JSON.stringify(code)}); document.adoptedStyleSheets.push(sheet); }`
      },
      callback
    );

  api.commands = { onCommand: createEvent() };
  api.contextMenus = { create: noop, remove: callbackNoop, removeAll: callbackNoop, onClicked: createEvent() };
  api.privacy = {
    network: { networkPredictionEnabled: setting, webRTCIPHandlingPolicy: setting },
    websites: { hyperlinkAuditingEnabled: setting }
  };
  api.windows = { WINDOW_ID_NONE: -1, get: callbackNoop, create: callbackNoop, update: callbackNoop };

  const onBeforeNavigate = createEvent();
  const onCommitted = createEvent();
  api.webNavigation = {
    onBeforeNavigate,
    onCommitted,
    onCreatedNavigationTarget: createEvent(),
    getFrame: callbackNoop,
    getAllFrames: callbackNoop
  };
  api.webRequest.onBeforeRequest.addListener(details => onBeforeNavigate.dispatch(details), {
    urls: ["http://*/*", "https://*/*"],
    types: ["main_frame", "sub_frame"]
  });
  // Sent by ytmd-content.js as soon as a document exists
  api.runtime.onMessage.addListener((message, sender) => {
    if (message !== "ytmd:committed" || !sender.tab) return;
    onCommitted.dispatch({ tabId: sender.tab.id, frameId: sender.frameId, parentFrameId: sender.frameId === 0 ? -1 : 0, url: sender.url });
  });
}
