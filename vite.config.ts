import { defineConfig } from "vite";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const soundtrackDirectory = fileURLToPath(new URL("./public/soundtracks/", import.meta.url));
const soundtrackFiles = readdirSync(soundtrackDirectory)
  .filter((filename) => /\.mp3$/i.test(filename))
  .sort((left, right) => left.localeCompare(right));

const repositoryName = process.env.GITHUB_REPOSITORY?.split("/")[1];
const base =
  process.env.GITHUB_ACTIONS === "true" &&
  repositoryName &&
  !repositoryName.toLowerCase().endsWith(".github.io")
    ? `/${repositoryName}/`
    : "/";

export default defineConfig({
  base,
  define: {
    __SOUNDTRACK_FILES__: JSON.stringify(soundtrackFiles),
  },
  server: {
    open: true,
  },
});
