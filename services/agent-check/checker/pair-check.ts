// Сверка по журналам после отчёта. Итог не считает и не меняет: читает то, что записал verdict-run.ts.
// Запуск из папки задачи: bun docs/tools/pair-check.ts "<ожидаемый SHA-256 или пусто>"
// По каждому журналу пишет в docs/out/<журнал>/: outcome.txt — поле outcome из verdict.json (разбор JSON);
// expected_sha256.txt — ожидаемый хэш: journalSha256 из verdict-*.json той же пары, иначе со входа, иначе пусто.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";

const SRC = "client";
const HEX = /^[0-9a-f]{64}$/;
const arg = (process.argv[2] ?? "").trim().toLowerCase();
const given = HEX.test(arg) ? arg : "";
const uploaded = existsSync(`${SRC}/input`) && [...new Bun.Glob(`${SRC}/input/*`).scanSync(".")].length > 0;
const mask = uploaded ? `${SRC}/input/*.jsonl` : `${SRC}/*.jsonl`;
const OUTCOME: Record<string, string> = { pass: "прошёл", fail: "не прошёл", insufficient_data: "недостаточно данных" };
const readJson = (p: string): any => {
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
};

const list = [...new Bun.Glob(mask).scanSync(".")].filter((p) => !p.startsWith("docs/")).sort();
if (!list.length) console.log(`Журналов по маске ${mask} нет`);
for (const p of list) {
  const dir = `docs/out/${basename(p)}`;
  mkdirSync(dir, { recursive: true });
  const log: string[] = [`Журнал: ${p}`];

  // Итог: verdict.json разбирается как JSON, берётся поле outcome.
  const v = readJson(`${dir}/verdict.json`);
  const outcome = v && typeof v.outcome === "string" ? v.outcome : "";
  writeFileSync(`${dir}/outcome.txt`, outcome);
  log.push(`CHECK outcome-parsed: ${outcome ? "OK — outcome " + outcome : "FAIL — verdict.json нет, он не разбирается как JSON или в нём нет поля outcome"}`);

  // Ожидаемый хэш: journalSha256 из verdict-*.json той же пары (journal-X.jsonl → verdict-X.json), иначе со входа.
  const pairPath = `${dirname(p)}/${basename(p).replace(/^journal-/, "verdict-").replace(/\.jsonl$/, ".json")}`;
  const pair = basename(p).startsWith("journal-") && existsSync(pairPath) ? readJson(pairPath) : null;
  const fromPair = String(pair?.journalSha256 ?? "").trim().toLowerCase();
  // Хэш со входа — только для журнала, загруженного со страницы сервиса (SRC/input/), не для образцов.
  const givenHere = p.startsWith(`${SRC}/input/`) ? given : "";
  const expected = HEX.test(fromPair) ? fromPair : givenHere;
  const source = HEX.test(fromPair) ? `journalSha256 из ${pairPath}` : givenHere ? "ожидаемым хэшем со входа" : "";
  writeFileSync(`${dir}/expected_sha256.txt`, expected);
  const sha = String(v?.journalSha256 ?? "");
  const hashText = expected
    ? sha === expected
      ? `совпал с ${source}`
      : `не совпал с ${source} (${expected})`
    : "хэш не с чем сверить: ожидаемого хэша нет ни в паре verdict-*.json, ни во входе";
  log.push(`CHECK hash-expected: ${expected ? (sha === expected ? "OK" : "MISMATCH") : "NONE"} — ${hashText}`);

  // Отчёт: строка о хэше — по найденному ожидаемому хэшу; расхождение текста с итогом кода — прямо в отчёте.
  const rp = `${dir}/report.md`;
  if (existsSync(rp)) {
    let r = readFileSync(rp, "utf8");
    r = r.replace(/^Журнал: SHA-256 .*$/m, `Журнал: SHA-256 ${sha} — посчитан по исходным байтам файла; ${hashText}.`);
    const want = outcome ? `**Итог: ${OUTCOME[outcome] ?? outcome}.**` : "";
    const same = !!want && r.includes(want);
    if (!same) {
      const note = `**Текст отчёта расходится с итогом кода:** в verdict.json ${outcome ? `outcome «${outcome}»` : "итога нет"}, а в тексте отчёта этого итога нет.`;
      r = r.includes("\n---\n") ? r.replace("\n---\n", `\n${note}\n\n---\n`) : `${r}\n${note}\n`;
    }
    writeFileSync(rp, r);
    log.push(`CHECK report-outcome: ${same ? "OK — итог в отчёте совпадает с verdict.json" : "FAIL — текст отчёта расходится с итогом кода, пометка добавлена в отчёт"}`);
  } else log.push("CHECK report-outcome: FAIL — report.md нет");

  writeFileSync(`${dir}/pair.txt`, log.join("\n") + "\n");
  // Те же файлы — и по пути журнала в папке задачи (docs/out/client/…): проверки найдут их при любом виде имени файла.
  if (p !== basename(p)) {
    const mirror = `docs/out/${p}`;
    mkdirSync(mirror, { recursive: true });
    for (const f of ["verdict.json", "checks.txt", "report.md", "outcome.txt", "expected_sha256.txt", "pair.txt"])
      if (existsSync(`${dir}/${f}`)) copyFileSync(`${dir}/${f}`, `${mirror}/${f}`);
  }
  console.log(log.join("\n"));
}
