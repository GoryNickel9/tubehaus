export function setupSettingsNav(page) {
  const { history, location } = window;
  const nav = page.querySelector(".sx-nav nav");
  const cards = [...page.querySelectorAll(".sx-card")];
  // Keep the controls mounted so switching categories preserves edits and async account data.
  function selectCategory(id) {
    const current = cards.find((card) => card.dataset.sx === id) || cards[0];
    for (const card of cards) card.hidden = card !== current;
    for (const button of nav.children) {
      const active = button.dataset.go === current.dataset.sx;
      button.classList.toggle("on", active);
      button.setAttribute("aria-pressed", String(active));
      if (active) button.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }
  nav.onclick = (event) => {
    const button = event.target.closest("[data-go]");
    if (!button) return;
    const id = button.dataset.go;
    selectCategory(id);
    // Back still leaves settings in one step. Restore this category on reload or return.
    history.replaceState({ ...history.state, settingsCategory: id }, "");
    window.scrollTo(0, 0);
  };
  const linked = location.hash.startsWith("#sx-") ? location.hash.slice(4) : null;
  selectCategory(history.state?.settingsCategory || linked);
}
