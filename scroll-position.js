(() => {
  const storageKey = "awards-scroll:" + location.pathname + location.search;
  let savedPosition = null;

  try {
    if (performance.getEntriesByType("navigation")[0]?.type === "reload") {
      savedPosition = JSON.parse(sessionStorage.getItem(storageKey) || "null");
    }
  } catch {
    // Keep the browser's standard behavior when session storage is unavailable.
  }

  if (savedPosition?.hash === location.hash && Number.isFinite(savedPosition.y)) {
    window.addEventListener("load", () => {
      window.scrollTo({ top: savedPosition.y, behavior: "instant" });
    }, { once: true });
  }

  window.addEventListener("pagehide", () => {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ hash: location.hash, y: window.scrollY }));
    } catch {
      // Session storage may be disabled in the preview.
    }
  });
})();
