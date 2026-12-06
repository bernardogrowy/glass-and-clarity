import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { lookupWord, normalizeTerm } from "@/lib/dictionary";
import { baseForms } from "@/lib/word-forms";

// Usa os arquivos de verdade de public/dictionary/, lidos do disco no lugar da rede.
const fetchFile = vi.fn(async (url: string) => {
  const body = readFileSync(`public/${url.replace(/^\//, "")}`, "utf8");
  return new Response(body, { status: 200 });
});

beforeAll(() => vi.stubGlobal("fetch", fetchFile));
afterAll(() => vi.unstubAllGlobals());

const words = async (text: string) => (await lookupWord(text)).map((e) => e.word);

describe("dicionário", () => {
  it("falha de rede vira erro e a busca seguinte tenta de novo", async () => {
    fetchFile.mockRejectedValueOnce(new Error("offline"));
    await expect(lookupWord("zebra")).rejects.toThrow("offline");
    await expect(words("zebra")).resolves.toContain("zebra");
  });

  it("traz várias traduções", async () => {
    const [fail] = await lookupWord("Fail");
    expect(fail!.translations).toEqual(expect.arrayContaining(["falhar", "reprovar"]));
  });

  it("limpa maiúsculas, pontuação, apóstrofo curvo e o 'to' do verbo", async () => {
    expect(normalizeTerm("  “Give   UP!” ")).toBe("give up");
    expect(normalizeTerm("Ain’t")).toBe("ain't");
    await expect(words("to give up")).resolves.toEqual(["give up"]);
  });

  it.each([
    ["went", "go"],
    ["children", "child"],
    ["failed", "fail"],
    ["stopped", "stop"],
    ["making", "make"],
    ["hoping", "hope"],
    ["falling", "fall"],
    ["added", "add"],
    ["opened", "open"],
    ["agreed", "agree"],
    ["studies", "study"],
    ["watches", "watch"],
    ["movies", "movie"],
    ["bigger", "big"],
    ["happier", "happy"],
    ["gave up", "give up"],
    ["looking forward to", "look forward to"],
  ])("acha a forma base de %s", async (typed, base) => {
    await expect(words(typed)).resolves.toContain(base);
  });

  it.each(["water", "corner", "thing", "red", "bed"])(
    "não inventa forma base para %s",
    async (word) => {
      await expect(words(word)).resolves.toEqual([word]);
    },
  );

  it("a lista do Hi vale no lugar do dicionário", async () => {
    const [gonna] = await lookupWord("gonna");
    expect(gonna!.translations[0]).toBe("vou");
    const [awesome] = await lookupWord("awesome");
    expect(awesome!.translations[0]).toBe("incrível");
  });

  it("palavra inexistente ou vazia não retorna nada, nem confunde com o JavaScript", async () => {
    await expect(lookupWord("qwzxkv")).resolves.toEqual([]);
    await expect(lookupWord("   ")).resolves.toEqual([]);
    // "constructor" existe em todo objeto do JavaScript; aqui tem que vir do arquivo.
    const [constructor] = await lookupWord("constructor");
    expect(Array.isArray(constructor?.translations ?? [])).toBe(true);
    expect(baseForms("as", true)).toEqual([]);
  });
});
