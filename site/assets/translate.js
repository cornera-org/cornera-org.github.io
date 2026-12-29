// The pages that exist once, for all languages: the text of the visitor's own.
(() => {
  try {
    const map = JSON.parse(document.getElementById("i18n").textContent);
    const fromPath = location.pathname.match(/^\/(fr|de|it|es)(?:\/|$)/);
    let stored = null;
    try { stored = localStorage.getItem("lang"); } catch {}
    const nav = (navigator.languages || [navigator.language || ""]).map((l) => l.slice(0, 2).toLowerCase());
    const code = (fromPath && fromPath[1]) || (stored && map[stored] ? stored : nav.find((l) => l === "en" || map[l]));
    const entry = code && map[code];
    if (!entry) return;
    document.documentElement.lang = code;
    for (const [key, text] of Object.entries(entry)) document.getElementById(`t-${key}`).textContent = text;
    for (const link of document.querySelectorAll('a[href="/"]')) link.href = `/${code}/`;
  } catch {}
})();
