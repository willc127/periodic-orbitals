import { COMPRIMENTO_LIGACAO_2D } from './molecula.logica';

export interface PontoGrade {
  readonly x: number;
  readonly y: number;
}

/**
 * Grade em favo de mel com hexágonos de vértice para cima e lado = comprimento padrão de ligação.
 * As arestas ficam a 90° e ±30°, que são os ângulos usados pelo desenho de cadeias em zigue-zague.
 */
export const LADO_HEXAGONO = COMPRIMENTO_LIGACAO_2D;
export const LARGURA_TILE = Math.sqrt(3) * LADO_HEXAGONO;
export const ALTURA_TILE = 3 * LADO_HEXAGONO;

/** Desenho de um bloco da grade, para usar em um <pattern> SVG (largura × altura do tile). */
export function caminhoDoTile(): string {
  const a = LADO_HEXAGONO;
  const w = LARGURA_TILE;
  const f = (n: number) => n.toFixed(3);
  return [
    `M${f(w / 2)} 0L0 ${f(a / 2)}`,
    `M${f(w / 2)} 0L${f(w)} ${f(a / 2)}`,
    `M0 ${f(a / 2)}L0 ${f(1.5 * a)}`,
    `M${f(w)} ${f(a / 2)}L${f(w)} ${f(1.5 * a)}`,
    `M0 ${f(1.5 * a)}L${f(w / 2)} ${f(2 * a)}`,
    `M${f(w)} ${f(1.5 * a)}L${f(w / 2)} ${f(2 * a)}`,
    `M${f(w / 2)} ${f(2 * a)}L${f(w / 2)} ${f(3 * a)}`,
  ].join('');
}

/** As quatro sub-redes de vértices do favo de mel: [deslocamento x, deslocamento y]. */
const SUBREDES_VERTICES: readonly (readonly [number, number])[] = [
  [LARGURA_TILE / 2, 0],
  [0, LADO_HEXAGONO / 2],
  [0, 1.5 * LADO_HEXAGONO],
  [LARGURA_TILE / 2, 2 * LADO_HEXAGONO],
];

/** Centros dos hexágonos: duas sub-redes. */
const SUBREDES_CENTROS: readonly (readonly [number, number])[] = [
  [LARGURA_TILE / 2, LADO_HEXAGONO],
  [0, 2.5 * LADO_HEXAGONO],
];

function maisProximo(p: PontoGrade, subredes: readonly (readonly [number, number])[]): PontoGrade {
  let melhor: PontoGrade = { x: p.x, y: p.y };
  let menor = Infinity;
  for (const [ox, oy] of subredes) {
    const x = ox + Math.round((p.x - ox) / LARGURA_TILE) * LARGURA_TILE;
    const y = oy + Math.round((p.y - oy) / ALTURA_TILE) * ALTURA_TILE;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < menor) {
      menor = d;
      melhor = { x, y };
    }
  }
  return melhor;
}

export function verticeMaisProximo(p: PontoGrade): PontoGrade {
  return maisProximo(p, SUBREDES_VERTICES);
}

export function centroMaisProximo(p: PontoGrade): PontoGrade {
  return maisProximo(p, SUBREDES_CENTROS);
}

/** Os três vértices vizinhos (a um lado de distância) de um vértice da grade. */
export function vizinhosDoVertice(v: PontoGrade): PontoGrade[] {
  const resultado: PontoGrade[] = [];
  for (const angulo of [-90, -30, 30, 90, 150, 210]) {
    const rad = (angulo * Math.PI) / 180;
    const candidato = { x: v.x + Math.cos(rad) * LADO_HEXAGONO, y: v.y + Math.sin(rad) * LADO_HEXAGONO };
    const encaixado = verticeMaisProximo(candidato);
    if (Math.hypot(encaixado.x - candidato.x, encaixado.y - candidato.y) < 0.5) resultado.push(encaixado);
  }
  return resultado;
}

/** O ponto `v` está sobre a grade (tolerância em px)? */
export function estaNaGrade(v: PontoGrade, tolerancia = 2): boolean {
  const p = verticeMaisProximo(v);
  return Math.hypot(p.x - v.x, p.y - v.y) <= tolerancia;
}
