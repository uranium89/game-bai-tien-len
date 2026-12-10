import { createAppServer } from "../src/main.js";

const globalKey = Symbol.for("tienlen.appServer");
const app = globalThis[globalKey] || (globalThis[globalKey] = createAppServer());

export default app.httpServer;
