// Сборка для хостинга (Vercel и др.): копирует файлы сайта в dist/.
// Никаких зависимостей, только Node.js.
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";

const OUT = "dist";
const FILES = ["index.html", "styles.css", "app.js", "demo.js", "motion.js", "assets"];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);

for (const f of FILES) {
  if (!existsSync(f)) {
    console.error(`Нет файла: ${f}`);
    process.exit(1);
  }
  cpSync(f, `${OUT}/${f}`, { recursive: true });
}

console.log(`Готово: ${FILES.length} элементов скопировано в ${OUT}/`);
