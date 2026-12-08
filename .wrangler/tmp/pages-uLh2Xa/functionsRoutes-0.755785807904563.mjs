import { onRequestGet as __yuinet_api_ask_js_onRequestGet } from "/home/claude/jin-pages/functions/yuinet/api/ask.js"
import { onRequestPost as __yuinet_api_ask_js_onRequestPost } from "/home/claude/jin-pages/functions/yuinet/api/ask.js"

export const routes = [
    {
      routePath: "/yuinet/api/ask",
      mountPath: "/yuinet/api",
      method: "GET",
      middlewares: [],
      modules: [__yuinet_api_ask_js_onRequestGet],
    },
  {
      routePath: "/yuinet/api/ask",
      mountPath: "/yuinet/api",
      method: "POST",
      middlewares: [],
      modules: [__yuinet_api_ask_js_onRequestPost],
    },
  ]