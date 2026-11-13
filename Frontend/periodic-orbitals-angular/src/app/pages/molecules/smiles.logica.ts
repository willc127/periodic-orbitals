import { ELEMENTOS, simboloValido } from './elementos-molecula';
import { organizar2D } from './layout2d.logica';
import { valenciaMaxima } from './molecula.logica';
import { Molecula, OrdemLigacao, SimboloElemento } from './molecula.models';

/** Átomos que podem aparecer sem colchetes em SMILES (com hidrogênios implícitos). */
const SUBCONJUNTO_ORGANICO = new Set(['B', 'C', 'N', 'O', 'P', 'S', 'F', 'Cl', 'Br', 'I']);
const AROMATICOS_SEM_COLCHETE = new Set(['b', 'c', 'n', 'o', 'p', 's']);
const AROMATICOS_COM_COLCHETE = new Set(['b', 'c', 'n', 'o', 'p', 's', 'se', 'as']);

export interface AtomoGrafo {
  elemento: SimboloElemento;
  aromatico: boolean;
  /** Hidrogênios (implícitos) ligados ao átomo. */
  hidrogenios: number;
}

export interface LigacaoGrafo {
  a: number;
  b: number;
  ordem: OrdemLigacao;
}

export interface GrafoMolecular {
  atomos: AtomoGrafo[];
  ligacoes: LigacaoGrafo[];
}

export type ResultadoSmiles =
  | { readonly ok: true; readonly molecula: Molecula }
  | { readonly ok: false; readonly erro: string };

type ResultadoGrafo = { ok: true; grafo: GrafoMolecular } | { ok: false; erro: string };

type OrdemBruta = 1 | 2 | 3 | 'arom';

interface AtomoBruto {
  elemento: SimboloElemento;
  aromatico: boolean;
  colchetes: boolean;
  hColchetes: number;
}

interface LigacaoBruta {
  a: number;
  b: number;
  ordem: OrdemBruta;
}

// ------------------------------------------------------------------ leitura

/** Lê um SMILES e devolve o grafo (átomos pesados + hidrogênios implícitos), sem coordenadas. */
export function analisarSmiles(entrada: string): ResultadoGrafo {
  const texto = entrada.trim();
  if (!texto) return { ok: false, erro: 'Digite um SMILES para importar.' };

  const atomos: AtomoBruto[] = [];
  const ligacoes: LigacaoBruta[] = [];
  const pilha: number[] = [];
  const aneisAbertos = new Map<number, { atomo: number; ordem: OrdemBruta | null }>();
  let anterior: number | null = null;
  let pendente: OrdemBruta | null = null;
  let i = 0;

  const adicionarAtomo = (a: AtomoBruto): void => {
    const id = atomos.length;
    atomos.push(a);
    if (anterior !== null) {
      const padrao: OrdemBruta = a.aromatico && atomos[anterior].aromatico ? 'arom' : 1;
      ligacoes.push({ a: anterior, b: id, ordem: pendente ?? padrao });
    }
    pendente = null;
    anterior = id;
  };

  while (i < texto.length) {
    const c = texto[i];

    if (c === '(') {
      if (anterior === null) return { ok: false, erro: 'Parêntese de ramificação sem átomo anterior.' };
      pilha.push(anterior);
      i++;
    } else if (c === ')') {
      const topo = pilha.pop();
      if (topo === undefined) return { ok: false, erro: 'Parêntese ")" sem "(" correspondente.' };
      anterior = topo;
      pendente = null;
      i++;
    } else if (c === '.') {
      anterior = null;
      pendente = null;
      i++;
    } else if (c === '-' || c === '/' || c === '\\') {
      pendente = 1;
      i++;
    } else if (c === '=') {
      pendente = 2;
      i++;
    } else if (c === '#') {
      pendente = 3;
      i++;
    } else if (c === ':') {
      pendente = 'arom';
      i++;
    } else if (c === '$') {
      return { ok: false, erro: 'Ligações quádruplas ($) não são suportadas.' };
    } else if (c === '*') {
      return { ok: false, erro: 'O curinga "*" não é suportado.' };
    } else if (/[0-9%]/.test(c)) {
      let numero: number;
      if (c === '%') {
        const m = /^%(\d{2})/.exec(texto.slice(i));
        if (!m) return { ok: false, erro: 'Número de fechamento de anel inválido após "%".' };
        numero = Number(m[1]);
        i += 3;
      } else {
        numero = Number(c);
        i++;
      }
      if (anterior === null) return { ok: false, erro: 'Fechamento de anel sem átomo anterior.' };
      const aberto = aneisAbertos.get(numero);
      if (aberto) {
        if (aberto.atomo === anterior) return { ok: false, erro: 'Um anel não pode fechar sobre o mesmo átomo.' };
        const padrao: OrdemBruta =
          atomos[anterior].aromatico && atomos[aberto.atomo].aromatico ? 'arom' : 1;
        ligacoes.push({ a: aberto.atomo, b: anterior, ordem: pendente ?? aberto.ordem ?? padrao });
        aneisAbertos.delete(numero);
      } else {
        aneisAbertos.set(numero, { atomo: anterior, ordem: pendente });
      }
      pendente = null;
    } else if (c === '[') {
      const fim = texto.indexOf(']', i);
      if (fim < 0) return { ok: false, erro: 'Colchete "[" sem "]" correspondente.' };
      const conteudo = texto.slice(i + 1, fim);
      const m = /^(\d+)?([A-Za-z][a-z]?)(@{1,2})?(?:H(\d*))?([+-]+\d*|[+-]\d+)?(?::\d+)?$/.exec(conteudo);
      if (!m) return { ok: false, erro: `Átomo entre colchetes não reconhecido: [${conteudo}].` };
      const [, , simboloBruto, , h, carga] = m;
      if (carga && carga !== '+0' && carga !== '-0') {
        return { ok: false, erro: `Cargas formais ainda não são suportadas ([${conteudo}]).` };
      }
      const aromatico = AROMATICOS_COM_COLCHETE.has(simboloBruto) && simboloBruto === simboloBruto.toLowerCase();
      const simbolo = aromatico ? simboloBruto[0].toUpperCase() + simboloBruto.slice(1) : simboloBruto;
      if (!simboloValido(simbolo)) return { ok: false, erro: `Elemento desconhecido: ${simboloBruto}.` };
      adicionarAtomo({
        elemento: simbolo,
        aromatico,
        colchetes: true,
        hColchetes: h === undefined ? 0 : h === '' ? 1 : Number(h),
      });
      i = fim + 1;
    } else {
      let simbolo: string | null = null;
      let aromatico = false;
      if (texto.startsWith('Cl', i)) simbolo = 'Cl';
      else if (texto.startsWith('Br', i)) simbolo = 'Br';
      else if (SUBCONJUNTO_ORGANICO.has(c)) simbolo = c;
      else if (AROMATICOS_SEM_COLCHETE.has(c)) {
        simbolo = c.toUpperCase();
        aromatico = true;
      }
      if (!simbolo) return { ok: false, erro: `Caractere inesperado no SMILES: "${c}" (posição ${i + 1}).` };
      adicionarAtomo({ elemento: simbolo, aromatico, colchetes: false, hColchetes: 0 });
      i += simbolo.length;
    }
  }

  if (pilha.length > 0) return { ok: false, erro: 'Parêntese "(" sem ")" correspondente.' };
  if (aneisAbertos.size > 0) return { ok: false, erro: 'Anel aberto: falta fechar um dígito de ligação.' };
  if (atomos.length === 0) return { ok: false, erro: 'Nenhum átomo encontrado no SMILES.' };

  return kekulizarEFechar(atomos, ligacoes);
}

function kekulizarEFechar(atomos: AtomoBruto[], brutas: LigacaoBruta[]): ResultadoGrafo {
  const n = atomos.length;
  const fixa = new Array<number>(n).fill(0);
  const aromaticas = new Array<number>(n).fill(0);
  for (const l of brutas) {
    if (l.ordem === 'arom') {
      aromaticas[l.a]++;
      aromaticas[l.b]++;
    } else {
      fixa[l.a] += l.ordem;
      fixa[l.b] += l.ordem;
    }
  }

  // ligações aromáticas só fazem sentido dentro de anéis
  for (const l of brutas) {
    if (l.ordem !== 'arom') continue;
    const alcance = new Set<number>([l.a]);
    const fila = [l.a];
    for (let k = 0; k < fila.length; k++) {
      for (const o of brutas) {
        if (o === l) continue;
        const prox = o.a === fila[k] ? o.b : o.b === fila[k] ? o.a : -1;
        if (prox >= 0 && !alcance.has(prox)) {
          alcance.add(prox);
          fila.push(prox);
        }
      }
    }
    if (!alcance.has(l.b)) return { ok: false, erro: 'Átomos aromáticos precisam estar em um anel.' };
  }

  // quais átomos aromáticos precisam de uma ligação dupla no anel
  const precisaDupla = atomos.map((a, k) => {
    if (!a.aromatico || aromaticas[k] === 0) return false;
    const alvo = ELEMENTOS[a.elemento].valencias[0];
    const soma = fixa[k] + aromaticas[k] + (a.colchetes ? a.hColchetes : 0);
    return soma < alvo;
  });

  const arestas = brutas.map((l, e) => ({ ...l, e })).filter((l) => l.ordem === 'arom');
  const dupla = new Set<number>();
  const casado = new Array<boolean>(n).fill(false);

  const casar = (): boolean => {
    const livre = precisaDupla.findIndex((p, k) => p && !casado[k]);
    if (livre < 0) return true;
    for (const ar of arestas) {
      if (dupla.has(ar.e)) continue;
      const outro = ar.a === livre ? ar.b : ar.b === livre ? ar.a : -1;
      if (outro < 0 || !precisaDupla[outro] || casado[outro]) continue;
      dupla.add(ar.e);
      casado[livre] = casado[outro] = true;
      if (casar()) return true;
      dupla.delete(ar.e);
      casado[livre] = casado[outro] = false;
    }
    return false;
  };
  if (!casar()) return { ok: false, erro: 'Não foi possível determinar as ligações duplas do sistema aromático.' };

  const ligacoes: LigacaoGrafo[] = brutas.map((l, e) => ({
    a: l.a,
    b: l.b,
    ordem: l.ordem === 'arom' ? (dupla.has(e) ? 2 : 1) : l.ordem,
  }));

  const soma = new Array<number>(n).fill(0);
  for (const l of ligacoes) {
    soma[l.a] += l.ordem;
    soma[l.b] += l.ordem;
  }

  const resultado: AtomoGrafo[] = [];
  for (let k = 0; k < n; k++) {
    const a = atomos[k];
    const dados = ELEMENTOS[a.elemento];
    let h: number;
    if (a.colchetes) {
      h = a.hColchetes;
      if (soma[k] + h > valenciaMaxima(a.elemento)) {
        return { ok: false, erro: `${dados.nome} (${a.elemento}) não aceita ${soma[k] + h} ligações.` };
      }
    } else {
      const alvo = dados.valencias.find((v) => v >= soma[k]);
      if (alvo === undefined) {
        return { ok: false, erro: `${dados.nome} (${a.elemento}) não aceita ${soma[k]} ligações.` };
      }
      h = alvo - soma[k];
    }
    resultado.push({ elemento: a.elemento, aromatico: a.aromatico, hidrogenios: h });
  }
  return { ok: true, grafo: { atomos: resultado, ligacoes } };
}

/**
 * Converte o grafo em molécula com hidrogênios explícitos e coordenadas 2D organizadas.
 * `reservas` mantém N hidrogênios a menos em átomos específicos (ponto de encaixe de modelos).
 */
export function moleculaDeGrafo(grafo: GrafoMolecular, reservas?: ReadonlyMap<number, number>): Molecula {
  let proximoId = 1;
  const ids: number[] = [];
  const atomos: Molecula['atomos'][number][] = [];
  const ligacoes: Molecula['ligacoes'][number][] = [];

  grafo.atomos.forEach((a) => {
    ids.push(proximoId);
    atomos.push({ id: proximoId++, elemento: a.elemento, x: 0, y: 0 });
  });
  for (const l of grafo.ligacoes) {
    ligacoes.push({ id: proximoId++, a: ids[l.a], b: ids[l.b], ordem: l.ordem });
  }
  grafo.atomos.forEach((a, k) => {
    const h = Math.max(0, a.hidrogenios - (reservas?.get(k) ?? 0));
    for (let m = 0; m < h; m++) {
      const idH = proximoId++;
      atomos.push({ id: idH, elemento: 'H', x: 0, y: 0 });
      ligacoes.push({ id: proximoId++, a: ids[k], b: idH, ordem: 1 });
    }
  });
  return organizar2D({ atomos, ligacoes, proximoId });
}

export function moleculaDeSmiles(smiles: string): ResultadoSmiles {
  const r = analisarSmiles(smiles);
  return r.ok ? { ok: true, molecula: moleculaDeGrafo(r.grafo) } : r;
}

// ------------------------------------------------------------------ escrita

/**
 * Gera um SMILES (forma de Kekulé, sem estereoquímica). Hidrogênios ligados a outros átomos
 * ficam implícitos; só aparecem colchetes quando a contagem de H foge da valência padrão.
 */
export function smilesDeMolecula(mol: Molecula): string {
  if (mol.atomos.length === 0) return '';

  const porId = new Map(mol.atomos.map((a) => [a.id, a]));
  const grau = new Map<number, number>();
  for (const l of mol.ligacoes) {
    grau.set(l.a, (grau.get(l.a) ?? 0) + 1);
    grau.set(l.b, (grau.get(l.b) ?? 0) + 1);
  }
  const hTerminal = (id: number): number | undefined => {
    const a = porId.get(id)!;
    if (a.elemento !== 'H' || grau.get(id) !== 1) return undefined;
    const l = mol.ligacoes.find((x) => x.a === id || x.b === id)!;
    const outro = porId.get(l.a === id ? l.b : l.a)!;
    return outro.elemento === 'H' ? undefined : outro.id;
  };

  const hContagem = new Map<number, number>();
  const escondidos = new Set<number>();
  for (const a of mol.atomos) {
    const dono = hTerminal(a.id);
    if (dono !== undefined) {
      escondidos.add(a.id);
      hContagem.set(dono, (hContagem.get(dono) ?? 0) + 1);
    }
  }

  const visiveis = mol.atomos.filter((a) => !escondidos.has(a.id));
  const adj = new Map<number, { viz: number; lig: number; ordem: OrdemLigacao }[]>();
  visiveis.forEach((a) => adj.set(a.id, []));
  for (const l of mol.ligacoes) {
    if (escondidos.has(l.a) || escondidos.has(l.b)) continue;
    adj.get(l.a)!.push({ viz: l.b, lig: l.id, ordem: l.ordem });
    adj.get(l.b)!.push({ viz: l.a, lig: l.id, ordem: l.ordem });
  }

  const textoAtomo = (id: number): string => {
    const a = porId.get(id)!;
    const h = hContagem.get(id) ?? 0;
    const soma = adj.get(id)!.reduce((s, x) => s + x.ordem, 0);
    if (SUBCONJUNTO_ORGANICO.has(a.elemento)) {
      // valências abertas contam como hidrogênios implícitos; só usa colchetes se os H explícitos pedem outra valência
      const valencias = ELEMENTOS[a.elemento].valencias;
      const semH = valencias.find((v) => v >= soma);
      const comH = valencias.find((v) => v >= soma + h);
      if (semH !== undefined && semH === comH) return a.elemento;
    }
    return `[${a.elemento}${h === 0 ? '' : h === 1 ? 'H' : `H${h}`}]`;
  };

  // 1) busca em profundidade: árvore e ligações de fechamento de anel
  const visitado = new Set<number>();
  const filhos = new Map<number, { viz: number; ordem: OrdemLigacao }[]>();
  const fechamentos: { de: number; para: number; ordem: OrdemLigacao; lig: number }[] = [];
  const usadas = new Set<number>();
  const tamanho = new Map<number, number>();

  const buscar = (u: number): number => {
    visitado.add(u);
    filhos.set(u, []);
    let total = 1;
    for (const { viz, lig, ordem } of adj.get(u)!) {
      if (usadas.has(lig)) continue;
      usadas.add(lig);
      if (visitado.has(viz)) {
        fechamentos.push({ de: u, para: viz, ordem, lig });
      } else {
        filhos.get(u)!.push({ viz, ordem });
        total += buscar(viz);
      }
    }
    tamanho.set(u, total);
    return total;
  };

  const raizes: number[] = [];
  for (const a of visiveis) {
    if (!visitado.has(a.id)) {
      raizes.push(a.id);
      buscar(a.id);
    }
  }

  // 2) escrita: o átomo mais fundo da árvore (descendente) fecha o anel aberto pelo ancestral
  const aberturas = new Map<number, { para: number; ordem: OrdemLigacao }[]>();
  const fechos = new Map<number, number[]>();
  fechamentos.forEach((f, k) => {
    // `de` é descendente de `para` (aresta de retorno) — `para` abre, `de` fecha
    if (!aberturas.has(f.para)) aberturas.set(f.para, []);
    aberturas.get(f.para)!.push({ para: f.de, ordem: f.ordem });
    if (!fechos.has(f.de)) fechos.set(f.de, []);
    fechos.get(f.de)!.push(k);
  });

  const livres: number[] = [];
  let proximoNumero = 1;
  const numeroDoFecho = new Map<number, number>();
  const marca = (num: number) => (num < 10 ? String(num) : `%${num}`);
  const simboloLigacao = (o: OrdemLigacao) => (o === 2 ? '=' : o === 3 ? '#' : '');

  const escrever = (u: number): string => {
    let s = textoAtomo(u);
    // fecha anéis que terminam aqui
    for (const k of fechos.get(u) ?? []) {
      const num = numeroDoFecho.get(k)!;
      s += marca(num);
      livres.push(num);
      livres.sort((a, b) => a - b);
    }
    // abre anéis que começam aqui
    for (const f of fechamentos.map((fe, k) => ({ fe, k })).filter(({ fe }) => fe.para === u)) {
      const num = livres.length ? livres.shift()! : proximoNumero++;
      numeroDoFecho.set(f.k, num);
      s += simboloLigacao(f.fe.ordem) + marca(num);
    }
    const lista = [...filhos.get(u)!].sort((a, b) => tamanho.get(a.viz)! - tamanho.get(b.viz)!);
    lista.forEach((f, k) => {
      const ramo = simboloLigacao(f.ordem) + escrever(f.viz);
      s += k < lista.length - 1 ? `(${ramo})` : ramo;
    });
    return s;
  };

  return raizes.map(escrever).join('.');
}
