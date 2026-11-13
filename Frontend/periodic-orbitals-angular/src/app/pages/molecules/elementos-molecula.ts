import { TABELA_PERIODICA } from './elementos-tabela';
import { DadosElemento, SimboloElemento } from './molecula.models';

/** Cores fixas dos elementos mais comuns em química orgânica. */
const CORES_BASE: Readonly<Record<string, string>> = {
  H: '#FFFFFF',
  C: '#444444',
  N: '#3050F8',
  O: '#E8161B',
  F: '#4FD1C5',
  P: '#FF8000',
  S: '#F2C500',
  Cl: '#1FC41F',
  Br: '#9C2A2A',
  I: '#7A1FA0',
};

/** O raio covalente de Cordero para C é o de sp2 (0,73 Å); usamos o de sp3, mais próximo de uma ligação simples. */
const RAIO_COVALENTE_BASE: Readonly<Record<string, number>> = { C: 0.76 };

/** Elementos mostrados direto na paleta, nesta ordem. */
export const SIMBOLOS_BASICOS: readonly SimboloElemento[] = ['H', 'C', 'N', 'O', 'F', 'P', 'S', 'Cl', 'Br', 'I'];

function hslParaHex(h: number, s: number, l: number): string {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const canal = (n: number) => {
    const k = (n + h / 30) % 12;
    const valor = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * valor)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${canal(0)}${canal(8)}${canal(4)}`.toUpperCase();
}

/** Cor "aleatória" porém estável para cada elemento: o ângulo áureo espalha os matizes. */
export function corDoElementoExtra(numeroAtomico: number): string {
  return hslParaHex((numeroAtomico * 137.508) % 360, 62, 52);
}

function montarElementos(): Record<string, DadosElemento> {
  const mapa: Record<string, DadosElemento> = {};
  for (const [z, simbolo, nome, massa, raioCov, raioVdw, coluna, linha, eletrons, valencias] of TABELA_PERIODICA) {
    mapa[simbolo] = {
      simbolo,
      nome,
      numeroAtomico: z,
      colunaTabela: coluna,
      linhaTabela: linha,
      massaAtomica: massa,
      cor: CORES_BASE[simbolo] ?? corDoElementoExtra(z),
      raioCovalente: RAIO_COVALENTE_BASE[simbolo] ?? raioCov,
      raioVdw,
      eletronsValencia: eletrons,
      valencias,
    };
  }
  return mapa;
}

/** Todos os 118 elementos, indexados pelo símbolo. */
export const ELEMENTOS: Readonly<Record<string, DadosElemento>> = montarElementos();

export const TODOS_ELEMENTOS: readonly DadosElemento[] = Object.values(ELEMENTOS).sort(
  (a, b) => a.numeroAtomico - b.numeroAtomico,
);

/** Elementos da paleta principal. */
export const LISTA_ELEMENTOS: readonly DadosElemento[] = SIMBOLOS_BASICOS.map((s) => ELEMENTOS[s]);

export function simboloValido(simbolo: string): boolean {
  return Object.prototype.hasOwnProperty.call(ELEMENTOS, simbolo);
}

/** Cor de texto legível sobre a cor do elemento (luminância relativa aproximada). */
export function corTextoSobre(corHex: string): string {
  const n = parseInt(corHex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const luminancia = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminancia > 0.6 ? '#111111' : '#FFFFFF';
}

/** Mistura duas cores hex (`t` = 0 devolve `corHex`, 1 devolve `alvoHex`). */
export function misturar(corHex: string, alvoHex: string, t: number): string {
  const a = parseInt(corHex.slice(1), 16);
  const b = parseInt(alvoHex.slice(1), 16);
  const canal = (deslocamento: number) => {
    const va = (a >> deslocamento) & 255;
    const vb = (b >> deslocamento) & 255;
    return Math.round(va + (vb - va) * t);
  };
  return `#${((canal(16) << 16) | (canal(8) << 8) | canal(0)).toString(16).padStart(6, '0')}`;
}

/** Tons de realce e sombra usados para dar volume de esfera aos átomos nas interfaces 2D. */
export function tonsDoElemento(cor: string): { claro: string; escuro: string } {
  return { claro: misturar(cor, '#FFFFFF', 0.45), escuro: misturar(cor, '#000000', 0.38) };
}

export function gradienteCss(cor: string): string {
  const { claro, escuro } = tonsDoElemento(cor);
  return `radial-gradient(circle at 35% 30%, ${claro} 0%, ${cor} 55%, ${escuro} 100%)`;
}
