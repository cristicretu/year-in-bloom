import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Browsers may not read a GitHub profile page from another site, so it is passed on. worker/index.js does the same once deployed.
const proxy = { "/calendar": { target: "https://github.com", changeOrigin: true, rewrite: (p: string) => p.replace(/^\/calendar/, "/users") } };

export default defineConfig({ plugins: [react()], server: { proxy }, preview: { proxy } });
