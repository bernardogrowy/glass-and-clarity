/**
 * Lista do Hi: gírias que faltam no dicionário e entradas em que a ordem ou a tradução dele atrapalha.
 * Cada item substitui as traduções do dicionário para aquela palavra (chave em minúsculas).
 */
export const OVERRIDES: Record<string, string[]> = {
  afford: ["ter dinheiro para", "conseguir pagar", "proporcionar"],
  "ain't": ["não é", "não está", "não tem"],
  awesome: ["incrível", "demais", "irado", "impressionante"],
  "carry on": ["continuar", "seguir em frente"],
  dull: ["chato", "entediante", "sem graça", "sem fio"],
  ghosting: ["sumiço sem explicação", "dar um gelo"],
  goal: ["objetivo", "meta", "gol"],
  gonna: ["vou", "vai", "vamos"],
  gotta: ["ter que", "precisar"],
  "hang in there": ["aguenta firme", "não desista"],
  kinda: ["meio que", "um pouco", "tipo"],
  "no big deal": ["nada de mais", "tranquilo", "sem problema"],
  parents: ["pais"],
  reliable: ["confiável", "de confiança"],
  suit: ["terno", "convir", "combinar com", "naipe"],
  wanna: ["querer", "quer", "quero"],
};
