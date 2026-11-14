import { ELEMENTOS, corTextoSobre, misturar, tonsDoElemento } from './elementos-molecula';
import { hidrogenioTerminalDe, valenciaAberta, vizinhosDoAtomo } from './molecula.logica';
import { EstiloDesenho2D, Molecula, OrdemLigacao, SimboloElemento } from './molecula.models';

export interface Segmento {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/** Pedaço de texto de um rótulo (símbolo ou H com subscrito), posicionado em relação ao átomo. */
export interface ParteRotulo {
  readonly texto: string;
  readonly subscrito?: string;
  readonly dx: number;
  readonly ancora: 'middle' | 'start' | 'end';
}

export interface AtomoCena {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly elemento: SimboloElemento;
  readonly cor: string;
  readonly corTexto: string;
  /** bola: círculo colorido; rotulo: só o símbolo; vertice: carbono implícito (nada é desenhado). */
  readonly modo: 'bola' | 'rotulo' | 'vertice';
  readonly rotulo: readonly ParteRotulo[];
  readonly aberta: number;
  readonly raioClique: number;
  readonly dica: string;
}

export interface LigacaoCena {
  readonly id: number;
  readonly ordem: OrdemLigacao;
  readonly segmentos: readonly Segmento[];
  readonly alvo: Segmento;
}

export interface Cena2D {
  readonly atomos: readonly AtomoCena[];
  readonly ligacoes: readonly LigacaoCena[];
}

export const RAIO_BOLA = 16;
export const RAIO_ANEL_ABERTO = 21;
const LARGURA_CARACTERE = 9;
const ESPACO_LINHAS: Readonly<Record<OrdemLigacao, readonly number[]>> = {
  1: [0],
  2: [-3.5, 3.5],
  3: [-5.5, 0, 5.5],
};

/**
 * Monta o que deve ser desenhado. No estilo esquelético, carbonos viram vértices,
 * hidrogênios ligados a outros átomos somem (viram parte do rótulo, como em OH ou NH₂) e só
 * os demais elementos aparecem com o símbolo.
 */
export function construirCena2D(
  mol: Molecula,
  estilo: EstiloDesenho2D,
  mostrarSimbolosNasBolas = true,
): Cena2D {
  const esqueletico = estilo === 'esqueletico';
  const escondidos = new Set<number>();
  if (esqueletico) {
    for (const a of mol.atomos) if (a.elemento === 'H' && hidrogenioTerminalDe(mol, a.id)) escondidos.add(a.id);
  }

  const atomos: AtomoCena[] = [];
  for (const a of mol.atomos) {
    if (escondidos.has(a.id)) continue;
    const dados = ELEMENTOS[a.elemento];
    const aberta = valenciaAberta(mol, a.id);
    const vizinhos = vizinhosDoAtomo(mol, a.id);
    const pesados = vizinhos.filter((v) => !escondidos.has(v.atomo.id));
    const hEscondidos = vizinhos.length - pesados.length;
    const hTotal = hEscondidos + aberta;

    if (!esqueletico) {
      atomos.push({
        id: a.id,
        x: a.x,
        y: a.y,
        elemento: a.elemento,
        cor: dados.cor,
        corTexto: corTextoSobre(dados.cor),
        modo: 'bola',
        rotulo: mostrarSimbolosNasBolas ? [{ texto: a.elemento, dx: 0, ancora: 'middle' as const }] : [],
        aberta,
        raioClique: RAIO_BOLA,
        dica: aberta > 0 ? `${dados.nome}: faltam ${aberta} ligação(ões) para completar a valência.` : dados.nome,
      });
      continue;
    }

    const vertice = a.elemento === 'C' && pesados.length > 0;
    const rotulo: ParteRotulo[] = [];
    if (!vertice) {
      const larguraSimbolo = a.elemento.length * LARGURA_CARACTERE;
      const hAntes = pesados.length === 1 && pesados[0].atomo.x > a.x + 4;
      rotulo.push({ texto: a.elemento, dx: 0, ancora: 'middle' });
      if (hTotal > 0) {
        rotulo.push({
          texto: 'H',
          subscrito: hTotal > 1 ? String(hTotal) : undefined,
          dx: (hAntes ? -1 : 1) * (larguraSimbolo / 2 + 1),
          ancora: hAntes ? 'end' : 'start',
        });
      }
    }
    atomos.push({
      id: a.id,
      x: a.x,
      y: a.y,
      elemento: a.elemento,
      cor: dados.cor,
      corTexto: luminancia(dados.cor) < 0.3 ? misturar(dados.cor, '#FFFFFF', 0.7) : dados.cor,
      modo: vertice ? 'vertice' : 'rotulo',
      rotulo,
      aberta: 0,
      raioClique: vertice ? 9 : 13,
      dica: dados.nome,
    });
  }

  const porId = new Map(atomos.map((a) => [a.id, a]));
  const ligacoes: LigacaoCena[] = [];
  for (const l of mol.ligacoes) {
    const a = porId.get(l.a);
    const b = porId.get(l.b);
    if (!a || !b) continue;
    ligacoes.push({
      id: l.id,
      ordem: l.ordem,
      segmentos: segmentosDaLigacao(a, b, l.ordem),
      alvo: { x1: a.x, y1: a.y, x2: b.x, y2: b.y },
    });
  }
  return { atomos, ligacoes };
}

function recuo(a: AtomoCena): number {
  return a.modo === 'rotulo' ? (a.elemento.length > 1 ? 14 : 11) : 0;
}

function segmentosDaLigacao(a: AtomoCena, b: AtomoCena, ordem: OrdemLigacao): Segmento[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const comprimento = Math.hypot(dx, dy) || 1;
  const ux = dx / comprimento;
  const uy = dy / comprimento;
  const nx = -uy;
  const ny = ux;
  const ra = Math.min(recuo(a), comprimento / 2);
  const rb = Math.min(recuo(b), comprimento / 2);
  return ESPACO_LINHAS[ordem].map((d) => ({
    x1: a.x + ux * ra + nx * d,
    y1: a.y + uy * ra + ny * d,
    x2: b.x - ux * rb + nx * d,
    y2: b.y - uy * rb + ny * d,
  }));
}

// ------------------------------------------------------------------ SVG

export type FundoImagem = 'transparente' | 'branco' | 'escuro';

export interface ResultadoSvg {
  readonly svg: string;
  readonly largura: number;
  readonly altura: number;
}

function escapar(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function luminancia(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/** Garante contraste do rótulo com o fundo (H branco some sobre fundo branco, C cinza sobre escuro). */
function corLegivel(cor: string, fundo: FundoImagem): string {
  const l = luminancia(cor);
  if (fundo === 'escuro') return l < 0.28 ? misturar(cor, '#FFFFFF', 0.7) : cor;
  return l > 0.8 ? misturar(cor, '#000000', 0.55) : cor;
}

/** Gera um SVG autônomo (sem CSS externo) da cena, pronto para virar PNG ou ser salvo. */
export function cenaParaSvg(
  cena: Cena2D,
  opcoes: { fundo: FundoImagem; escala?: number; margem?: number } = { fundo: 'branco' },
): ResultadoSvg {
  const margem = opcoes.margem ?? 30;
  const escala = opcoes.escala ?? 1;
  const fundo = opcoes.fundo;
  const xs = cena.atomos.map((a) => a.x);
  const ys = cena.atomos.map((a) => a.y);
  const minX = xs.length ? Math.min(...xs) - margem - RAIO_BOLA : 0;
  const maxX = xs.length ? Math.max(...xs) + margem + RAIO_BOLA : 100;
  const minY = ys.length ? Math.min(...ys) - margem - RAIO_BOLA : 0;
  const maxY = ys.length ? Math.max(...ys) + margem + RAIO_BOLA : 100;
  const largura = Math.max(80, maxX - minX);
  const altura = Math.max(80, maxY - minY);

  const corLigacao = fundo === 'escuro' ? '#aeb6cc' : '#2b2f3a';
  const contorno = fundo === 'escuro' ? 'rgba(255,255,255,0.4)' : 'rgba(0,0,0,0.45)';
  const partes: string[] = [];

  const usados = [...new Set(cena.atomos.filter((a) => a.modo === 'bola').map((a) => a.elemento))];
  if (usados.length) {
    partes.push('<defs>');
    for (const simbolo of usados) {
      const cor = ELEMENTOS[simbolo].cor;
      const { claro, escuro } = tonsDoElemento(cor);
      partes.push(
        `<radialGradient id="bola-${simbolo}" cx="0.35" cy="0.3" r="0.8">` +
          `<stop offset="0" stop-color="${claro}"/><stop offset="0.55" stop-color="${cor}"/>` +
          `<stop offset="1" stop-color="${escuro}"/></radialGradient>`,
      );
    }
    partes.push('</defs>');
  }

  if (fundo !== 'transparente') {
    partes.push(`<rect x="${minX}" y="${minY}" width="${largura}" height="${altura}" fill="${fundo === 'escuro' ? '#0e111b' : '#ffffff'}"/>`);
  }

  for (const l of cena.ligacoes) {
    for (const s of l.segmentos) {
      partes.push(
        `<line x1="${s.x1.toFixed(2)}" y1="${s.y1.toFixed(2)}" x2="${s.x2.toFixed(2)}" y2="${s.y2.toFixed(2)}" ` +
          `stroke="${corLigacao}" stroke-width="2.6" stroke-linecap="round"/>`,
      );
    }
  }

  for (const a of cena.atomos) {
    if (a.modo === 'bola') {
      partes.push(
        `<circle cx="${a.x.toFixed(2)}" cy="${a.y.toFixed(2)}" r="${RAIO_BOLA}" fill="url(#bola-${a.elemento})" stroke="${contorno}" stroke-width="1.4"/>`,
      );
      partes.push(
        `<text x="${a.x.toFixed(2)}" y="${a.y.toFixed(2)}" fill="${a.corTexto}" text-anchor="middle" dominant-baseline="central" ` +
          `font-family="Inter, Arial, sans-serif" font-size="14" font-weight="600">${escapar(a.elemento)}</text>`,
      );
    } else if (a.modo === 'rotulo') {
      const cor = corLegivel(a.cor, fundo);
      for (const p of a.rotulo) {
        const sub = p.subscrito
          ? `<tspan dy="4" font-size="10">${escapar(p.subscrito)}</tspan>`
          : '';
        partes.push(
          `<text x="${(a.x + p.dx).toFixed(2)}" y="${a.y.toFixed(2)}" fill="${cor}" text-anchor="${p.ancora}" dominant-baseline="central" ` +
            `font-family="Inter, Arial, sans-serif" font-size="15" font-weight="600">${escapar(p.texto)}${sub}</text>`,
        );
      }
    }
  }

  const w = Math.round(largura * escala);
  const h = Math.round(altura * escala);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${minX} ${minY} ${largura} ${altura}">` +
    partes.join('') +
    '</svg>';
  return { svg, largura: w, altura: h };
}

/** Átomo da cena sob um ponto (o mais próximo dentro do raio de clique). */
export function atomoDaCenaEm(cena: Cena2D, x: number, y: number, ignorarId?: number): AtomoCena | undefined {
  let melhor: AtomoCena | undefined;
  let menor = Infinity;
  for (const a of cena.atomos) {
    if (a.id === ignorarId) continue;
    const d = Math.hypot(a.x - x, a.y - y);
    if (d <= a.raioClique + 4 && d < menor) {
      menor = d;
      melhor = a;
    }
  }
  return melhor;
}
