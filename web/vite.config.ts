import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5190,
    host: "127.0.0.1",
    headers: {
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Resource-Policy": "same-origin"
    },
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8002",
        changeOrigin: true,
        headers: { origin: "http://127.0.0.1:5190" }
      },
      "/uploads": {
        target: "http://127.0.0.1:8002",
        changeOrigin: true
      },
      "/ws": {
        target: "ws://127.0.0.1:8002",
        ws: true,
        changeOrigin: true
      }
    }
  }
});
