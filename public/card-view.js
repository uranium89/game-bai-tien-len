const SUIT_SYMBOLS = {
  S: "♠",
  C: "♣",
  D: "♦",
  H: "♥",
};

/**
 * Create a playing card DOM button/div element using safe textContent nodes.
 * @param {{ id: string }} card
 * @param {{ interactive?: boolean, selected?: boolean, onToggle?: (cardId: string) => void }} [options]
 */
export function createCardElement(card, options = {}) {
  const { interactive = false, selected = false, onToggle } = options;
  const suitCode = card.id.slice(-1);
  const rankLabel = card.id.slice(0, -1);
  const suitSymbol = SUIT_SYMBOLS[suitCode] || suitCode;
  const isRed = suitCode === "D" || suitCode === "H";

  const el = document.createElement(interactive ? "button" : "div");
  if (interactive) {
    el.type = "button";
    el.setAttribute("aria-pressed", String(selected));
    el.setAttribute("aria-label", `${rankLabel}${suitSymbol}`);
    el.addEventListener("click", () => onToggle?.(card.id));
  }

  el.className = `playing-card ${isRed ? "red" : "black"}${selected ? " selected" : ""}`;
  el.dataset.cardId = card.id;

  const topCorner = document.createElement("div");
  topCorner.className = "card-corner";
  const topRank = document.createElement("span");
  topRank.textContent = rankLabel;
  const topSuit = document.createElement("span");
  topSuit.textContent = suitSymbol;
  topCorner.append(topRank, topSuit);

  const center = document.createElement("div");
  center.className = "card-center";
  center.textContent = suitSymbol;

  const bottomCorner = document.createElement("div");
  bottomCorner.className = "card-corner card-corner-bottom";
  const botRank = document.createElement("span");
  botRank.textContent = rankLabel;
  const botSuit = document.createElement("span");
  botSuit.textContent = suitSymbol;
  bottomCorner.append(botRank, botSuit);

  el.append(topCorner, center, bottomCorner);
  return el;
}
