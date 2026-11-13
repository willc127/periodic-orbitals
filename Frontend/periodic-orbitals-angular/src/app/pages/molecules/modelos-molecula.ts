import {
  COMPRIMENTO_LIGACAO_2D,
  adicionarAtomo,
  direcoesLivres,
  ligar,
  obterAtomo,
  removerAtomo,
  valenciaAberta,
  vizinhosDoAtomo,
} from './molecula.logica';
import { Molecula, OrdemLigacao, ResultadoEdicao, SimboloElemento } from './molecula.models';
import { girarHidrogenios } from './layout2d.logica';
import { analisarSmiles, moleculaDeGrafo } from './smiles.logica';

export interface ModeloMolecular {
  readonly id: string;
  readonly nome: string;
  /** Texto curto do botão. */
  readonly rotulo: string;
  readonly categoria: 'aneis' | 'grupos';
  /** SMILES; o primeiro átomo é o ponto de ligação com a molécula existente. */
  readonly smiles: string;
}

export const MODELOS: readonly ModeloMolecular[] = [
  { id: 'benzeno', nome: 'Benzeno (fenil ao ligar)', rotulo: 'Benzeno', categoria: 'aneis', smiles: 'c1ccccc1' },
  { id: 'ciclopropano', nome: 'Ciclopropano (triângulo)', rotulo: '3', categoria: 'aneis', smiles: 'C1CC1' },
  { id: 'ciclobutano', nome: 'Ciclobutano (quadrado)', rotulo: '4', categoria: 'aneis', smiles: 'C1CCC1' },
  { id: 'ciclopentano', nome: 'Ciclopentano (pentágono)', rotulo: '5', categoria: 'aneis', smiles: 'C1CCCC1' },
  { id: 'ciclohexano', nome: 'Ciclo-hexano (hexágono)', rotulo: '6', categoria: 'aneis', smiles: 'C1CCCCC1' },
  { id: 'ciclo-heptano', nome: 'Ciclo-heptano (heptágono)', rotulo: '7', categoria: 'aneis', smiles: 'C1CCCCCC1' },
  { id: 'ciclo-octano', nome: 'Ciclo-octano (octógono)', rotulo: '8', categoria: 'aneis', smiles: 'C1CCCCCCC1' },
  { id: 'naftaleno', nome: 'Naftaleno', rotulo: 'Naft.', categoria: 'aneis', smiles: 'c1ccc2ccccc2c1' },
  { id: 'piridina', nome: 'Piridina', rotulo: 'Pirid.', categoria: 'aneis', smiles: 'c1ccncc1' },
  { id: 'pirrol', nome: 'Pirrol', rotulo: 'Pirrol', categoria: 'aneis', smiles: 'c1cc[nH]c1' },
  { id: 'furano', nome: 'Furano', rotulo: 'Furano', categoria: 'aneis', smiles: 'c1ccoc1' },
  { id: 'tiofeno', nome: 'Tiofeno', rotulo: 'Tiof.', categoria: 'aneis', smiles: 'c1ccsc1' },

  { id: 'metil', nome: 'Metil (–CH₃)', rotulo: 'Metil', categoria: 'grupos', smiles: 'C' },
  { id: 'etil', nome: 'Etil (–CH₂CH₃)', rotulo: 'Etil', categoria: 'grupos', smiles: 'CC' },
  { id: 'isopropil', nome: 'Isopropil (–CH(CH₃)₂)', rotulo: 'i-Pr', categoria: 'grupos', smiles: 'C(C)C' },
  { id: 'terc-butil', nome: 'terc-Butil (–C(CH₃)₃)', rotulo: 't-Bu', categoria: 'grupos', smiles: 'C(C)(C)C' },
  { id: 'alcool', nome: 'Álcool / hidroxila (–OH)', rotulo: 'Álcool', categoria: 'grupos', smiles: 'O' },
  { id: 'eter', nome: 'Éter (–O–CH₃)', rotulo: 'Éter', categoria: 'grupos', smiles: 'OC' },
  { id: 'aldeido', nome: 'Aldeído (–CHO)', rotulo: 'Aldeído', categoria: 'grupos', smiles: 'C=O' },
  { id: 'cetona', nome: 'Cetona (acetil, –C(=O)CH₃)', rotulo: 'Cetona', categoria: 'grupos', smiles: 'C(=O)C' },
  { id: 'acido', nome: 'Ácido carboxílico (–COOH)', rotulo: 'Ácido', categoria: 'grupos', smiles: 'C(=O)O' },
  { id: 'ester', nome: 'Éster (–COOCH₃)', rotulo: 'Éster', categoria: 'grupos', smiles: 'C(=O)OC' },
  { id: 'amina', nome: 'Amina (–NH₂)', rotulo: 'Amina', categoria: 'grupos', smiles: 'N' },
  { id: 'amida', nome: 'Amida (–CONH₂)', rotulo: 'Amida', categoria: 'grupos', smiles: 'C(=O)N' },
  { id: 'nitrila', nome: 'Nitrila (–C≡N)', rotulo: 'Nitrila', categoria: 'grupos', smiles: 'C#N' },
  { id: 'tiol', nome: 'Tiol (–SH)', rotulo: 'Tiol', categoria: 'grupos', smiles: 'S' },
];

export function modeloPorId(id: string): ModeloMolecular | undefined {
  return MODELOS.find((m) => m.id === id);
}

interface Ponto {
  x: number;
  y: number;
}

interface BaseModelo {
  /** Átomos com o ponto de ligação na origem e o "lado de fora" apontando para +x. */
  readonly atomos: readonly { elemento: SimboloElemento; x: number; y: number }[];
  readonly ligacoes: readonly (readonly [number, number, OrdemLigacao])[];
  /** Centro dos átomos pesados (para centrar anéis ao colocar no espaço vazio). */
  readonly centro: Ponto;
  readonly tamanhoAnel: number;
}

const cache = new Map<string, BaseModelo | null>();

function baseDoModelo(modelo: ModeloMolecular, comAncora: boolean): BaseModelo | null {
  const chave = `${modelo.id}:${comAncora}`;
  if (cache.has(chave)) return cache.get(chave)!;
  const g = analisarSmiles(modelo.smiles);
  if (!g.ok) {
    cache.set(chave, null);
    return null;
  }
  // layout completo (com todos os H). Um dos H do ponto de ligação funciona de "reserva":
  // sua posição é por onde a ligação com a molécula existente vai chegar.
  const mol = moleculaDeGrafo(g.grafo);
  const ancora = mol.atomos[0];
  const vizinhos = vizinhosDoAtomo(mol, ancora.id);
  const reserva = vizinhos.find((v) => v.atomo.elemento === 'H')?.atomo;

  let livre: number;
  if (reserva) {
    livre = Math.atan2(reserva.y - ancora.y, reserva.x - ancora.x);
  } else {
    const pesados = vizinhos.filter((v) => v.atomo.elemento !== 'H');
    const angulos = pesados.map((v) => Math.atan2(v.atomo.y - ancora.y, v.atomo.x - ancora.x));
    livre = angulos.length === 0 ? Math.PI : angulos.length === 1 ? angulos[0] + Math.PI : direcoesLivres(angulos, 1)[0];
  }

  // gira para que a direção da ligação com o alvo aponte para -x (o grupo cresce para +x)
  const rot = Math.PI - livre;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const remover = comAncora && reserva ? reserva.id : -1;
  const mantidos = mol.atomos.filter((a) => a.id !== remover);
  const atomos: { elemento: SimboloElemento; x: number; y: number }[] = mantidos.map((a) => {
    const rx = a.x - ancora.x;
    const ry = a.y - ancora.y;
    return { elemento: a.elemento, x: rx * c - ry * s, y: rx * s + ry * c };
  });
  const indice = new Map(mantidos.map((a, i) => [a.id, i]));
  const ligacoes: [number, number, OrdemLigacao][] = mol.ligacoes
    .filter((l) => l.a !== remover && l.b !== remover)
    .map((l) => [indice.get(l.a)!, indice.get(l.b)!, l.ordem]);

  const pesados = atomos.filter((a) => a.elemento !== 'H');
  const centro = {
    x: pesados.reduce((sum, a) => sum + a.x, 0) / pesados.length,
    y: pesados.reduce((sum, a) => sum + a.y, 0) / pesados.length,
  };
  const base: BaseModelo = { atomos, ligacoes, centro, tamanhoAnel: modelo.categoria === 'aneis' ? pesados.length : 0 };
  cache.set(chave, base);
  return base;
}

export interface InsercaoCalculada {
  readonly atomos: readonly { elemento: SimboloElemento; x: number; y: number }[];
  readonly ligacoes: readonly (readonly [number, number, OrdemLigacao])[];
}

/** Posições do modelo depois de girar `angulo` e colocar o ponto de ligação em `ancora`. */
export function calcularInsercao(
  modelo: ModeloMolecular,
  comAncora: boolean,
  ancora: Ponto,
  angulo: number,
): InsercaoCalculada | null {
  const base = baseDoModelo(modelo, comAncora);
  if (!base) return null;
  const c = Math.cos(angulo);
  const s = Math.sin(angulo);
  return {
    atomos: base.atomos.map((a) => ({
      elemento: a.elemento,
      x: ancora.x + a.x * c - a.y * s,
      y: ancora.y + a.x * s + a.y * c,
    })),
    ligacoes: base.ligacoes,
  };
}

/** Âncora e ângulo para colocar o modelo no espaço vazio com o ponto de referência em `ponto`. */
export function posicionarNoVazio(
  modelo: ModeloMolecular,
  ponto: Ponto,
): { ancora: Ponto; angulo: number } | null {
  const base = baseDoModelo(modelo, false);
  if (!base) return null;
  if (modelo.categoria === 'grupos') return { ancora: ponto, angulo: 0 };
  const angulo = base.tamanhoAnel % 2 === 0 ? -Math.PI / 2 : Math.PI / 2;
  const c = Math.cos(angulo);
  const s = Math.sin(angulo);
  return {
    angulo,
    ancora: {
      x: ponto.x - (base.centro.x * c - base.centro.y * s),
      y: ponto.y - (base.centro.x * s + base.centro.y * c),
    },
  };
}

/**
 * Escolhe de onde o modelo sai a partir de um átomo existente. Se o átomo não tem valência livre
 * mas tem um H terminal, o grupo toma o lugar desse H (que é removido).
 */
export function direcaoDeSaida(mol: Molecula, idAlvo: number): { angulo: number; moleculaBase: Molecula } {
  const alvo = obterAtomo(mol, idAlvo)!;
  const vizinhos = vizinhosDoAtomo(mol, idAlvo);
  const angulos = (lista: typeof vizinhos) => lista.map((v) => Math.atan2(v.atomo.y - alvo.y, v.atomo.x - alvo.x));

  if (valenciaAberta(mol, idAlvo) === 0) {
    const h = vizinhos.find((v) => v.atomo.elemento === 'H' && vizinhosDoAtomo(mol, v.atomo.id).length === 1);
    if (h) {
      return {
        angulo: Math.atan2(h.atomo.y - alvo.y, h.atomo.x - alvo.x),
        moleculaBase: removerAtomo(mol, h.atomo.id),
      };
    }
  }
  const livres = direcoesLivres(angulos(vizinhos), 1);
  return { angulo: livres[0] ?? 0, moleculaBase: mol };
}

function anexar(mol: Molecula, ins: InsercaoCalculada): { molecula: Molecula; ids: number[] } {
  let atual = mol;
  const ids: number[] = [];
  for (const a of ins.atomos) {
    const r = adicionarAtomo(atual, a.elemento, a.x, a.y);
    atual = r.molecula;
    ids.push(r.id);
  }
  let proximoId = atual.proximoId;
  const ligacoes = [...atual.ligacoes];
  for (const [i, j, ordem] of ins.ligacoes) ligacoes.push({ id: proximoId++, a: ids[i], b: ids[j], ordem });
  return { molecula: { ...atual, ligacoes, proximoId }, ids };
}

/** Insere o modelo: ligado a um átomo (`alvoId`) ou solto no ponto indicado. */
export function inserirModelo(
  mol: Molecula,
  modelo: ModeloMolecular,
  destino: { alvoId: number } | { ponto: Ponto },
): ResultadoEdicao {
  if ('alvoId' in destino) {
    const alvo = obterAtomo(mol, destino.alvoId);
    if (!alvo) return { ok: false, erro: 'Átomo não encontrado.' };
    const { angulo, moleculaBase } = direcaoDeSaida(mol, alvo.id);
    const ancora = {
      x: alvo.x + Math.cos(angulo) * COMPRIMENTO_LIGACAO_2D,
      y: alvo.y + Math.sin(angulo) * COMPRIMENTO_LIGACAO_2D,
    };
    const ins = calcularInsercao(modelo, true, ancora, angulo);
    if (!ins) return { ok: false, erro: 'Modelo inválido.' };
    const { molecula, ids } = anexar(moleculaBase, ins);
    const r = ligar(molecula, alvo.id, ids[0], 1);
    if (!r.ok) return r;
    // hidrogênios do alvo e do grupo novo podem ter ficado em cima um do outro
    const pais = new Set<number>([alvo.id, ...ids, ...vizinhosDoAtomo(r.molecula, alvo.id).map((v) => v.atomo.id)]);
    return { ok: true, molecula: girarHidrogenios(r.molecula, pais), idNovo: ids[0] };
  }

  const posicao = posicionarNoVazio(modelo, destino.ponto);
  if (!posicao) return { ok: false, erro: 'Modelo inválido.' };
  const ins = calcularInsercao(modelo, false, posicao.ancora, posicao.angulo);
  if (!ins) return { ok: false, erro: 'Modelo inválido.' };
  const { molecula, ids } = anexar(mol, ins);
  return { ok: true, molecula, idNovo: ids[0] };
}
