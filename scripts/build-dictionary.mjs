// Converte o WikDict (inglês → português) nos arquivos de public/dictionary/, um por letra inicial.
// Uso (Node 24+):
//   1. baixe https://download.wikdict.com/dictionaries/sqlite/2/en-pt.sqlite3 para fora do projeto
//   2. node scripts/build-dictionary.mjs caminho/para/en-pt.sqlite3 AAAA-MM-DD   (data do arquivo)
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const MAX_TRANSLATIONS = 8;
const [source, sourceDate] = process.argv.slice(2);
if (!source || !sourceDate) {
  console.error("Uso: node scripts/build-dictionary.mjs <en-pt.sqlite3> <AAAA-MM-DD>");
  process.exit(1);
}

/** Tira a marcação de wiki que sobra em algumas traduções: [[a|b]] vira b, ''x'' vira x. */
const clean = (text) =>
  text
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\{\{[^}]*\}\}|\[\[|\]\]|''+/g, "")
    .replace(/\s+/g, " ")
    .trim();

const db = new DatabaseSync(source, { readOnly: true });
const rows = db.prepare("select written_rep, trans_list from simple_translation").all();
// Grafias que só diferem em maiúsculas viram uma entrada; a minúscula vem primeiro.
rows.sort(
  (a, b) =>
    Number(a.written_rep !== a.written_rep?.toLowerCase()) -
    Number(b.written_rep !== b.written_rep?.toLowerCase()),
);

const words = new Map();
for (const row of rows) {
  if (!row.written_rep || !row.trans_list) continue;
  const key = row.written_rep.toLowerCase().replace(/[’‘]/g, "'").trim();
  const translations = row.trans_list.split(" | ").map(clean).filter(Boolean);
  const merged = [...new Set([...(words.get(key) ?? []), ...translations])];
  if (key && merged.length) words.set(key, merged.slice(0, MAX_TRANSLATIONS));
}

const shards = new Map([..."abcdefghijklmnopqrstuvwxyz_"].map((letter) => [letter, []]));
for (const [key, translations] of [...words].sort(([a], [b]) => (a < b ? -1 : 1))) {
  shards.get(/^[a-z]/.test(key) ? key[0] : "_").push([key, translations]);
}

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/dictionary");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const [letter, entries] of shards) {
  writeFileSync(path.join(out, `${letter}.json`), JSON.stringify(Object.fromEntries(entries)));
}
writeFileSync(
  path.join(out, "LICENSE.txt"),
  `Dicionário inglês → português derivado do WikDict (https://www.wikdict.com/), com dados do
Wiktionary (https://www.wiktionary.org/) extraídos pelo DBnary.

Licença: Creative Commons Atribuição-CompartilhaIgual 4.0 (CC BY-SA 4.0)
https://creativecommons.org/licenses/by-sa/4.0/

Arquivo de origem: en-pt.sqlite3, de ${sourceDate}.
Alterações: somente as colunas de palavra e tradução; grafias unificadas em minúsculas;
marcação de wiki removida; no máximo ${MAX_TRANSLATIONS} traduções por entrada; um arquivo JSON por letra.
Estes arquivos são distribuídos sob a mesma licença.
`,
);
console.log(`${words.size} entradas em ${out}`);
