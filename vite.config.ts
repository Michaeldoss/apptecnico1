import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { readdirSync, readFileSync } from "node:fs";
import { componentTagger } from "lovable-tagger";

const regions = path.resolve(__dirname, 'public/mapa');
const municipalities = Object.fromEntries(readdirSync(regions)
  .filter(name => /^[A-Z]{2}\.json$/.test(name))
  .map(name => [name.slice(0,2), JSON.parse(readFileSync(path.join(regions,name),'utf8'))]));
export default defineConfig(({ mode }) => ({
  define: { __INSTALEI_MUNICIPALITIES__: JSON.stringify(municipalities) },
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [
    react(),
    mode === 'development' &&
    componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
