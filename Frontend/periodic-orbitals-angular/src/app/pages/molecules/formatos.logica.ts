import { ELEMENTOS, TODOS_ELEMENTOS, simboloValido } from './elementos-molecula';
import { organizar2D } from './layout2d.logica';
import { formulaEmTexto, valenciaUsada } from './molecula.logica';
import { Atomo, Geometria3D, Ligacao, Molecula, OrdemLigacao, Vetor3 } from './molecula.models';

export type ResultadoImportacao =
  | { readonly ok: true; readonly molecula: Molecula; readonly geometria: Geometria3D; readonly avisos: string[] }
  | { readonly ok: false; readonly erro: string };

const TOLERANCIA_LIGACAO = 0.4;

// ---------------------------------------------------------------- XYZ

function normalizarSimbolo(bruto: string): string | null {
  if (/^\d+$/.test(bruto)) {
    return TODOS_ELEMENTOS.find((e) => e.numeroAtomico === Number(bruto))?.simbolo ?? null;
  }
  const s = bruto.charAt(0).toUpperCase() + bruto.slice(1).toLowerCase();
  return simboloValido(s) ? s : null;
}

/** Lê um arquivo XYZ, deduz as ligações pelas distâncias e as ordens pelas valências. */
export function moleculaDeXyz(texto: string): ResultadoImportacao {
  const linhas = texto
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trimEnd());
  while (linhas.length && linhas[0].trim() === '') linhas.shift();
  const total = Number(linhas[0]?.trim());
  if (!Number.isInteger(total) || total <= 0) {
    return { ok: false, erro: 'Arquivo XYZ inválido: a primeira linha deve ter o número de átomos.' };
  }
  const corpo = linhas.slice(2, 2 + total);
  if (corpo.length < total) {
    return { ok: false, erro: `Arquivo XYZ incompleto: esperados ${total} átomos, encontrados ${corpo.length}.` };
  }

  const elementos: string[] = [];
  const coords: Vetor3[] = [];
  for (let k = 0; k < corpo.length; k++) {
    const partes = corpo[k].trim().split(/\s+/);
    if (partes.length < 4) return { ok: false, erro: `Linha ${k + 3} do XYZ não tem símbolo e três coordenadas.` };
    const simbolo = normalizarSimbolo(partes[0]);
    if (!simbolo) return { ok: false, erro: `Elemento desconhecido na linha ${k + 3}: ${partes[0]}.` };
    const [x, y, z] = partes.slice(1, 4).map(Number);
    if (![x, y, z].every(Number.isFinite)) return { ok: false, erro: `Coordenadas inválidas na linha ${k + 3}.` };
    elementos.push(simbolo);
    coords.push({ x, y, z });
  }

  const n = total;
  const ordens = new Map<string, OrdemLigacao>();
  const chave = (i: number, j: number) => `${Math.min(i, j)}-${Math.max(i, j)}`;
  const distancia = (i: number, j: number) =>
    Math.hypot(coords[i].x - coords[j].x, coords[i].y - coords[j].y, coords[i].z - coords[j].z);
  const raios = elementos.map((e) => ELEMENTOS[e].raioCovalente);

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = distancia(i, j);
      if (d < 0.3 || d > raios[i] + raios[j] + TOLERANCIA_LIGACAO) continue;
      if (elementos[i] === 'H' && elementos[j] === 'H' && d > 0.95) continue;
      ordens.set(chave(i, j), 1);
    }
  }

  // sobe a ordem das ligações entre átomos que ainda têm valência aberta, das mais curtas para as mais longas
  const usada = new Array<number>(n).fill(0);
  const recalcular = () => {
    usada.fill(0);
    ordens.forEach((o, k) => {
      const [a, b] = k.split('-').map(Number);
      usada[a] += o;
      usada[b] += o;
    });
  };
  const faltam = (i: number) => {
    const alvo = ELEMENTOS[elementos[i]].valencias.find((v) => v >= usada[i]);
    return alvo === undefined ? 0 : alvo - usada[i];
  };
  recalcular();
  for (let rodada = 0; rodada < 20; rodada++) {
    const candidatas = [...ordens.entries()]
      .map(([k, o]) => {
        const [a, b] = k.split('-').map(Number);
        return { k, a, b, o, razao: distancia(a, b) / (raios[a] + raios[b]) };
      })
      .filter((c) => c.o < 3 && faltam(c.a) > 0 && faltam(c.b) > 0)
      .sort((x, y) => x.razao - y.razao);
    if (candidatas.length === 0) break;
    const c = candidatas[0];
    ordens.set(c.k, (c.o + 1) as OrdemLigacao);
    recalcular();
  }

  const atomos: Atomo[] = elementos.map((elemento, i) => ({ id: i + 1, elemento, x: 0, y: 0 }));
  let proximoId = n + 1;
  const ligacoes: Ligacao[] = [...ordens.entries()].map(([k, ordem]) => {
    const [a, b] = k.split('-').map(Number);
    return { id: proximoId++, a: a + 1, b: b + 1, ordem };
  });
  const molecula = organizar2D({ atomos, ligacoes, proximoId });

  // centraliza a geometria original na origem
  const cx = coords.reduce((s, p) => s + p.x, 0) / n;
  const cy = coords.reduce((s, p) => s + p.y, 0) / n;
  const cz = coords.reduce((s, p) => s + p.z, 0) / n;
  const geometria = new Map<number, Vetor3>(
    coords.map((p, i) => [i + 1, { x: p.x - cx, y: p.y - cy, z: p.z - cz }]),
  );

  const avisos: string[] = [];
  const excedidos = molecula.atomos.filter(
    (a) => valenciaUsada(molecula, a.id) > Math.max(...ELEMENTOS[a.elemento].valencias),
  ).length;
  if (excedidos > 0) {
    avisos.push(`${excedidos} átomo(s) têm mais ligações do que a valência permite (ligações deduzidas pelas distâncias).`);
  }
  return { ok: true, molecula, geometria, avisos };
}

function fmt(valor: number, casas: number, largura = 0): string {
  return valor.toFixed(casas).padStart(largura);
}

export function xyzDeMolecula(mol: Molecula, geo: Geometria3D, titulo?: string): string {
  const linhas = [String(mol.atomos.length), titulo ?? formulaEmTexto(mol)];
  for (const a of mol.atomos) {
    const p = geo.get(a.id) ?? { x: 0, y: 0, z: 0 };
    linhas.push(`${a.elemento.padEnd(3)} ${fmt(p.x, 6, 12)} ${fmt(p.y, 6, 12)} ${fmt(p.z, 6, 12)}`);
  }
  return linhas.join('\n') + '\n';
}

// ---------------------------------------------------------------- MOL (V2000)

export function molDeMolecula(mol: Molecula, geo: Geometria3D, nome?: string): string {
  const indice = new Map(mol.atomos.map((a, i) => [a.id, i + 1]));
  const linhas = [
    nome ?? formulaEmTexto(mol),
    '  Periodic Orbitals 3D',
    '',
    `${String(mol.atomos.length).padStart(3)}${String(mol.ligacoes.length).padStart(3)}  0  0  0  0  0  0  0  0999 V2000`,
  ];
  for (const a of mol.atomos) {
    const p = geo.get(a.id) ?? { x: 0, y: 0, z: 0 };
    linhas.push(
      `${fmt(p.x, 4, 10)}${fmt(p.y, 4, 10)}${fmt(p.z, 4, 10)} ${a.elemento.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`,
    );
  }
  for (const l of mol.ligacoes) {
    linhas.push(`${String(indice.get(l.a)).padStart(3)}${String(indice.get(l.b)).padStart(3)}${String(l.ordem).padStart(3)}  0  0  0  0`);
  }
  linhas.push('M  END');
  return linhas.join('\n') + '\n';
}

// ---------------------------------------------------------------- PDB (aberto pelo QuteMol)

/**
 * PDB com registros HETATM e CONECT. O QuteMol lê PDB; as ligações duplas e triplas são
 * representadas repetindo o átomo no CONECT, como o formato prevê.
 */
export function pdbDeMolecula(mol: Molecula, geo: Geometria3D, nome?: string): string {
  const serial = new Map(mol.atomos.map((a, i) => [a.id, i + 1]));
  const linhas = [`COMPND    ${(nome ?? formulaEmTexto(mol)).slice(0, 60)}`, 'REMARK   1 CRIADO NO CONSTRUTOR DE MOLECULAS (PERIODIC ORBITALS)'];
  const contagem = new Map<string, number>();

  for (const a of mol.atomos) {
    const p = geo.get(a.id) ?? { x: 0, y: 0, z: 0 };
    const simbolo = a.elemento.toUpperCase();
    const k = (contagem.get(simbolo) ?? 0) + 1;
    contagem.set(simbolo, k);
    const rotulo = `${simbolo}${k}`.slice(0, 4);
    const nomeAtomo = simbolo.length === 1 ? ` ${rotulo.padEnd(3)}` : rotulo.padEnd(4);
    linhas.push(
      `HETATM${String(serial.get(a.id)).padStart(5)} ${nomeAtomo} MOL A${String(1).padStart(4)}    ` +
        `${fmt(p.x, 3, 8)}${fmt(p.y, 3, 8)}${fmt(p.z, 3, 8)}${fmt(1, 2, 6)}${fmt(0, 2, 6)}          ${simbolo.padStart(2)}  `,
    );
  }

  const vizinhos = new Map<number, number[]>();
  for (const l of mol.ligacoes) {
    for (let r = 0; r < l.ordem; r++) {
      (vizinhos.get(l.a) ?? vizinhos.set(l.a, []).get(l.a)!).push(serial.get(l.b)!);
      (vizinhos.get(l.b) ?? vizinhos.set(l.b, []).get(l.b)!).push(serial.get(l.a)!);
    }
  }
  for (const a of mol.atomos) {
    const lista = vizinhos.get(a.id);
    if (!lista) continue;
    for (let i = 0; i < lista.length; i += 4) {
      linhas.push(
        `CONECT${String(serial.get(a.id)).padStart(5)}${lista
          .slice(i, i + 4)
          .map((s) => String(s).padStart(5))
          .join('')}`,
      );
    }
  }
  linhas.push('END');
  return linhas.join('\n') + '\n';
}
