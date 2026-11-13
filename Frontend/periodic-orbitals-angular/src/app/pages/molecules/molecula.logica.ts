import { ELEMENTOS } from './elementos-molecula';
import {
  Atomo,
  ItemComposicao,
  Ligacao,
  Molecula,
  OrdemLigacao,
  ResultadoEdicao,
  ResumoValencias,
  SimboloElemento,
} from './molecula.models';

/** Comprimento padrão de uma ligação no editor 2D (px). */
export const COMPRIMENTO_LIGACAO_2D = 60;
/** Ligações com hidrogênio são desenhadas mais curtas. */
export const COMPRIMENTO_LIGACAO_H_2D = 45;

// ---------------------------------------------------------------- consultas

export function criarMoleculaVazia(): Molecula {
  return { atomos: [], ligacoes: [], proximoId: 1 };
}

export function obterAtomo(mol: Molecula, id: number): Atomo | undefined {
  return mol.atomos.find((a) => a.id === id);
}

export function ligacoesDoAtomo(mol: Molecula, id: number): Ligacao[] {
  return mol.ligacoes.filter((l) => l.a === id || l.b === id);
}

export function buscarLigacao(mol: Molecula, idA: number, idB: number): Ligacao | undefined {
  return mol.ligacoes.find((l) => (l.a === idA && l.b === idB) || (l.a === idB && l.b === idA));
}

export function vizinhosDoAtomo(mol: Molecula, id: number): { atomo: Atomo; ligacao: Ligacao }[] {
  const resultado: { atomo: Atomo; ligacao: Ligacao }[] = [];
  for (const ligacao of ligacoesDoAtomo(mol, id)) {
    const atomo = obterAtomo(mol, ligacao.a === id ? ligacao.b : ligacao.a);
    if (atomo) resultado.push({ atomo, ligacao });
  }
  return resultado;
}

// ----------------------------------------------------------------- valência

export function valenciaMaxima(elemento: SimboloElemento): number {
  const v = ELEMENTOS[elemento].valencias;
  return v[v.length - 1];
}

/** Soma das ordens das ligações do átomo. */
export function valenciaUsada(mol: Molecula, id: number): number {
  return ligacoesDoAtomo(mol, id).reduce((soma, l) => soma + l.ordem, 0);
}

/** Quantas ligações ainda faltam para chegar à próxima valência permitida (0 = átomo completo). */
export function valenciaAberta(mol: Molecula, id: number): number {
  const atomo = obterAtomo(mol, id);
  if (!atomo) return 0;
  const usada = valenciaUsada(mol, id);
  const alvo = ELEMENTOS[atomo.elemento].valencias.find((v) => v >= usada);
  return alvo === undefined ? 0 : alvo - usada;
}

export function resumirValencias(mol: Molecula): ResumoValencias {
  let atomosComValenciaAberta = 0;
  let hidrogeniosFaltantes = 0;
  for (const a of mol.atomos) {
    const aberta = valenciaAberta(mol, a.id);
    if (aberta > 0) {
      atomosComValenciaAberta++;
      if (a.elemento !== 'H') hidrogeniosFaltantes += aberta;
    }
  }
  return { atomosComValenciaAberta, hidrogeniosFaltantes };
}

// ------------------------------------------------------------------ edição

function erro(mensagem: string): ResultadoEdicao {
  return { ok: false, erro: mensagem };
}

function mensagemValencia(elemento: SimboloElemento): string {
  const e = ELEMENTOS[elemento];
  const max = valenciaMaxima(elemento);
  return max === 1
    ? `${e.nome} (${elemento}) faz apenas 1 ligação.`
    : `${e.nome} (${elemento}) já atingiu a valência máxima de ${max} ligações.`;
}

export function adicionarAtomo(
  mol: Molecula,
  elemento: SimboloElemento,
  x: number,
  y: number,
): { molecula: Molecula; id: number } {
  const id = mol.proximoId;
  return {
    id,
    molecula: { ...mol, atomos: [...mol.atomos, { id, elemento, x, y }], proximoId: id + 1 },
  };
}

export function removerAtomo(mol: Molecula, id: number): Molecula {
  return {
    ...mol,
    atomos: mol.atomos.filter((a) => a.id !== id),
    ligacoes: mol.ligacoes.filter((l) => l.a !== id && l.b !== id),
  };
}

export function removerLigacao(mol: Molecula, id: number): Molecula {
  return { ...mol, ligacoes: mol.ligacoes.filter((l) => l.id !== id) };
}

export function moverAtomo(mol: Molecula, id: number, x: number, y: number): Molecula {
  return { ...mol, atomos: mol.atomos.map((a) => (a.id === id ? { ...a, x, y } : a)) };
}

/**
 * Remove hidrogênios terminais do átomo para abrir espaço para outra ligação
 * (como o Avogadro faz ao aumentar a ordem de uma ligação).
 */
function liberarValencia(
  mol: Molecula,
  id: number,
  necessario: number,
  protegidos: ReadonlySet<number>,
): { molecula: Molecula; liberada: number } {
  let atual = mol;
  let liberada = 0;
  if (obterAtomo(mol, id)?.elemento === 'H') return { molecula: mol, liberada };
  for (const { atomo } of vizinhosDoAtomo(mol, id)) {
    if (liberada >= necessario) break;
    if (atomo.elemento !== 'H' || protegidos.has(atomo.id)) continue;
    if (ligacoesDoAtomo(atual, atomo.id).length !== 1) continue;
    atual = removerAtomo(atual, atomo.id);
    liberada++;
  }
  return { molecula: atual, liberada };
}

/** Cria a ligação entre dois átomos ou, se já existir, troca a ordem dela. */
export function ligar(mol: Molecula, idA: number, idB: number, ordem: OrdemLigacao): ResultadoEdicao {
  if (idA === idB) return erro('Não é possível ligar um átomo a ele mesmo.');
  if (!obterAtomo(mol, idA) || !obterAtomo(mol, idB)) return erro('Átomo não encontrado.');

  const existente = buscarLigacao(mol, idA, idB);
  if (existente?.ordem === ordem) return { ok: true, molecula: mol };
  const ordemAtual = existente?.ordem ?? 0;

  const protegidos = new Set([idA, idB]);
  let atual = mol;
  for (const id of [idA, idB]) {
    const elemento = obterAtomo(atual, id)!.elemento;
    const excesso = valenciaUsada(atual, id) - ordemAtual + ordem - valenciaMaxima(elemento);
    if (excesso <= 0) continue;
    const r = liberarValencia(atual, id, excesso, protegidos);
    if (r.liberada < excesso) return erro(mensagemValencia(elemento));
    atual = r.molecula;
  }

  if (existente) {
    return {
      ok: true,
      molecula: { ...atual, ligacoes: atual.ligacoes.map((l) => (l.id === existente.id ? { ...l, ordem } : l)) },
    };
  }
  const id = atual.proximoId;
  return {
    ok: true,
    idNovo: id,
    molecula: { ...atual, ligacoes: [...atual.ligacoes, { id, a: idA, b: idB, ordem }], proximoId: id + 1 },
  };
}

/** Cria um átomo novo já ligado a um átomo existente. Nada é alterado se a ligação for inválida. */
export function adicionarAtomoLigado(
  mol: Molecula,
  idOrigem: number,
  elemento: SimboloElemento,
  x: number,
  y: number,
  ordem: OrdemLigacao,
): ResultadoEdicao {
  const { molecula, id } = adicionarAtomo(mol, elemento, x, y);
  const r = ligar(molecula, idOrigem, id, ordem);
  return r.ok ? { ...r, idNovo: id } : r;
}

export function substituirElemento(mol: Molecula, id: number, novo: SimboloElemento): ResultadoEdicao {
  const atomo = obterAtomo(mol, id);
  if (!atomo) return erro('Átomo não encontrado.');
  if (atomo.elemento === novo) return { ok: true, molecula: mol };

  let atual = mol;
  const excesso = valenciaUsada(mol, id) - valenciaMaxima(novo);
  if (excesso > 0) {
    const r = liberarValencia(mol, id, excesso, new Set());
    if (r.liberada < excesso) {
      return erro(`Este átomo tem ligações demais para virar ${ELEMENTOS[novo].nome} (${novo}).`);
    }
    atual = r.molecula;
  }
  return {
    ok: true,
    molecula: { ...atual, atomos: atual.atomos.map((a) => (a.id === id ? { ...a, elemento: novo } : a)) },
  };
}

// --------------------------------------------------------------- hidrogênios

/**
 * Escolhe `n` ângulos (rad) nos maiores vãos entre os ângulos já ocupados, dividindo cada vão em
 * partes iguais (assim, vários hidrogênios no mesmo vão ficam igualmente espaçados).
 */
export function direcoesLivres(ocupados: readonly number[], n: number): number[] {
  const DOIS_PI = Math.PI * 2;
  if (n <= 0) return [];
  if (ocupados.length === 0) {
    return Array.from({ length: n }, (_, i) => -Math.PI / 2 + (i * DOIS_PI) / n);
  }
  const todos = ocupados.map((a) => ((a % DOIS_PI) + DOIS_PI) % DOIS_PI).sort((a, b) => a - b);
  const vaos = todos.map((inicio, i) => {
    const fim = i + 1 < todos.length ? todos[i + 1] : todos[0] + DOIS_PI;
    return { inicio, tamanho: fim - inicio, quantos: 0 };
  });
  for (let k = 0; k < n; k++) {
    let melhor = 0;
    for (let i = 1; i < vaos.length; i++) {
      const nota = vaos[i].tamanho / (vaos[i].quantos + 1);
      const notaMelhor = vaos[melhor].tamanho / (vaos[melhor].quantos + 1);
      // em caso de empate, o vão maior ganha (evita jogar hidrogênios para dentro de anéis)
      if (nota > notaMelhor + 1e-9 || (Math.abs(nota - notaMelhor) <= 1e-9 && vaos[i].tamanho > vaos[melhor].tamanho)) melhor = i;
    }
    vaos[melhor].quantos++;
  }
  const novos: number[] = [];
  for (const v of vaos) {
    for (let j = 1; j <= v.quantos; j++) {
      novos.push((v.inicio + (v.tamanho * j) / (v.quantos + 1)) % DOIS_PI);
    }
  }
  return novos;
}

/**
 * Ângulos (rad) para os hidrogênios novos de um átomo, pensando no desenho 2D:
 * espaça de forma uniforme quando há 0 ou 1 vizinho e usa os maiores vãos nos demais casos.
 * `linear` mantém o H oposto à ligação existente (usado após uma ligação tripla).
 */
export function direcoesParaHidrogenios(ocupados: readonly number[], n: number, linear = false): number[] {
  const GRAU = Math.PI / 180;
  const DOIS_PI = Math.PI * 2;
  if (ocupados.length === 0) {
    if (n === 1) return [-Math.PI / 2];
    if (n === 2) return [-90 * GRAU - 52.5 * GRAU, -90 * GRAU + 52.5 * GRAU];
    return Array.from({ length: n }, (_, i) => -Math.PI / 2 + (i * DOIS_PI) / n);
  }
  if (ocupados.length === 1) {
    const a0 = ocupados[0];
    if (n === 1) return [a0 + (linear ? Math.PI : 120 * GRAU)];
    return Array.from({ length: n }, (_, i) => a0 + ((i + 1) * DOIS_PI) / (n + 1));
  }
  return direcoesLivres(ocupados, n);
}

/**
 * Completa a valência de todos os átomos (exceto H) com hidrogênios explícitos.
 * `reservas` deixa N valências abertas em átomos específicos (ponto de encaixe dos modelos).
 */
export function completarHidrogenios(mol: Molecula, reservas?: ReadonlyMap<number, number>): Molecula {
  let atual = mol;
  for (const base of mol.atomos) {
    if (base.elemento === 'H') continue;
    const faltam = valenciaAberta(atual, base.id) - (reservas?.get(base.id) ?? 0);
    if (faltam <= 0) continue;
    const centro = obterAtomo(atual, base.id)!;
    const vizinhos = vizinhosDoAtomo(atual, base.id);
    const ocupados = vizinhos.map(({ atomo }) => Math.atan2(atomo.y - centro.y, atomo.x - centro.x));
    const linear = faltam === 1 && vizinhos.length === 1 && vizinhos[0].ligacao.ordem === 3;
    for (const angulo of direcoesParaHidrogenios(ocupados, faltam, linear)) {
      const { molecula, id } = adicionarAtomo(
        atual,
        'H',
        centro.x + Math.cos(angulo) * COMPRIMENTO_LIGACAO_H_2D,
        centro.y + Math.sin(angulo) * COMPRIMENTO_LIGACAO_H_2D,
      );
      const r = ligar(molecula, base.id, id, 1);
      if (r.ok) atual = r.molecula;
    }
  }
  return atual;
}

/** Remove os hidrogênios terminais ligados a átomos que não são H. */
export function removerHidrogenios(mol: Molecula): Molecula {
  let atual = mol;
  for (const a of mol.atomos) {
    if (a.elemento !== 'H') continue;
    const vizinhos = vizinhosDoAtomo(atual, a.id);
    if (vizinhos.length === 1 && vizinhos[0].atomo.elemento !== 'H') atual = removerAtomo(atual, a.id);
  }
  return atual;
}

// --------------------------------------------------------------- composição

function ordenarHill(contagem: ReadonlyMap<SimboloElemento, number>): ItemComposicao[] {
  const simbolos = [...contagem.keys()].sort((a, b) => a.localeCompare(b));
  const ordenados = contagem.has('C')
    ? [
        ...simbolos.filter((s) => s === 'C'),
        ...simbolos.filter((s) => s === 'H'),
        ...simbolos.filter((s) => s !== 'C' && s !== 'H'),
      ]
    : simbolos;
  return ordenados.map((simbolo) => ({ simbolo, quantidade: contagem.get(simbolo)! }));
}

/** Composição na ordem de Hill: C, H e depois os demais em ordem alfabética (sem C, tudo em ordem alfabética). */
export function composicaoMolecular(mol: Molecula): ItemComposicao[] {
  const contagem = new Map<SimboloElemento, number>();
  for (const a of mol.atomos) contagem.set(a.elemento, (contagem.get(a.elemento) ?? 0) + 1);
  return ordenarHill(contagem);
}

export function formulaEmTexto(mol: Molecula): string {
  return composicaoMolecular(mol)
    .map((i) => (i.quantidade > 1 ? `${i.simbolo}${i.quantidade}` : i.simbolo))
    .join('');
}

/** g/mol */
export function massaMolar(mol: Molecula): number {
  return mol.atomos.reduce((soma, a) => soma + ELEMENTOS[a.elemento].massaAtomica, 0);
}

/** Fórmula contando também os H que faltam para completar as valências (hidrogênios implícitos). */
export function composicaoComHImplicitos(mol: Molecula): ItemComposicao[] {
  const faltantes = resumirValencias(mol).hidrogeniosFaltantes;
  if (faltantes === 0) return composicaoMolecular(mol);
  const contagem = new Map(composicaoMolecular(mol).map((i) => [i.simbolo, i.quantidade]));
  contagem.set('H', (contagem.get('H') ?? 0) + faltantes);
  return ordenarHill(contagem);
}

export function formulaComHImplicitos(mol: Molecula): string {
  return composicaoComHImplicitos(mol)
    .map((i) => (i.quantidade > 1 ? `${i.simbolo}${i.quantidade}` : i.simbolo))
    .join('');
}

/** Massa molar contando os H implícitos. */
export function massaMolarComHImplicitos(mol: Molecula): number {
  return massaMolar(mol) + resumirValencias(mol).hidrogeniosFaltantes * ELEMENTOS['H'].massaAtomica;
}

/** Texto que identifica a topologia (elementos e ligações); ignora posições 2D. */
export function assinaturaTopologia(mol: Molecula): string {
  const atomos = [...mol.atomos].sort((a, b) => a.id - b.id).map((a) => `${a.id}${a.elemento}`);
  const ligacoes = [...mol.ligacoes]
    .map((l) => `${Math.min(l.a, l.b)}-${Math.max(l.a, l.b)}:${l.ordem}`)
    .sort();
  return `${atomos.join(',')}|${ligacoes.join(',')}`;
}

/** Hidrogênios terminais ligados a átomos que não são H (os que a notação esquelética esconde). */
export function hidrogenioTerminalDe(mol: Molecula, idH: number): Atomo | undefined {
  const viz = vizinhosDoAtomo(mol, idH);
  return viz.length === 1 && viz[0].atomo.elemento !== 'H' ? viz[0].atomo : undefined;
}

/**
 * Anéis da molécula: para cada ligação, o menor ciclo que a contém (busca em largura).
 * Cada anel vem como lista ordenada de ids de átomos.
 */
export function encontrarAneis(mol: Molecula): number[][] {
  const adj = new Map<number, number[]>();
  for (const a of mol.atomos) adj.set(a.id, []);
  for (const l of mol.ligacoes) {
    adj.get(l.a)?.push(l.b);
    adj.get(l.b)?.push(l.a);
  }
  const vistos = new Set<string>();
  const aneis: number[][] = [];
  for (const l of mol.ligacoes) {
    // menor caminho de l.a até l.b sem usar a própria ligação
    const pai = new Map<number, number>([[l.a, -1]]);
    const fila = [l.a];
    let achou = false;
    for (let k = 0; k < fila.length && !achou; k++) {
      const u = fila[k];
      for (const v of adj.get(u) ?? []) {
        if (u === l.a && v === l.b) continue;
        if (pai.has(v)) continue;
        pai.set(v, u);
        if (v === l.b) {
          achou = true;
          break;
        }
        fila.push(v);
      }
    }
    if (!achou) continue;
    const caminho: number[] = [];
    for (let v = l.b; v !== -1; v = pai.get(v)!) caminho.push(v);
    const chave = [...caminho].sort((x, y) => x - y).join(',');
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    aneis.push(caminho);
  }
  return aneis;
}
