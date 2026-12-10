/**
 * Thin auto-reconnecting WebSocket client wrapper.
 */
export class GameSocketClient {
  /**
   * @param {{
   *   onOpen: () => void,
   *   onClose: () => void,
   *   onMessage: (msg: any) => void,
   * }} handlers
   */
  constructor(handlers) {
    this.handlers = handlers;
    this.ws = null;
    this.reconnectDelay = 1200;
  }

  connect() {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${window.location.host}/api/ws`;
    this.ws = new WebSocket(url);

    this.ws.addEventListener("open", () => {
      this.handlers.onOpen();
    });

    this.ws.addEventListener("message", (event) => {
      try {
        const msg = JSON.parse(event.data);
        this.handlers.onMessage(msg);
      } catch {
        // Ignore malformed payloads
      }
    });

    this.ws.addEventListener("close", () => {
      this.handlers.onClose();
      setTimeout(() => this.connect(), this.reconnectDelay);
    });
  }

  send(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }
}
