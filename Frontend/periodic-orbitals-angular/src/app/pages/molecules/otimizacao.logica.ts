import { ELEMENTOS } from './elementos-molecula';
import { anguloIdeal, comprimentoLigacao } from './geometria3d.logica';
import { Geometria3D, Molecula, Vetor3 } from './molecula.models';

export interface ResultadoOtimizacao {
  readonly geometria: Geometria3D;
  /** Energia do campo de força simplificado (kcal/mol, valor relativo). */
  readonly energiaInicial: number;
  readonly energiaFinal: number;
  readonly iteracoes: number;
  readonly convergiu: boolean;
}

const K_LIGACAO = 350;
const K_ANGULO = 70;
const EPSILON_VDW = 0.06;
const FATOR_RM = 1.12;
const CORTE_VDW = 8;
const BARREIRA_SP3 = 1.2;
const BARREIRA_DUPLA = 15;
const LIMITE_ATOMOS_TORSAO = 120;

interface Termo2 {
  i: number;
  j: number;
  alvo: number;
}
interface Par {
  i: number;
  j: number;
  rm: number;
  eps: number;
}
interface Torsao {
  i: number;
  j: number;
  k: number;
  l: number;
  tipo: 'sp3' | 'dupla';
  v: number;
}

/** Pseudo-aleatório determinístico em [-0.5, 0.5). */
function ruido(i: number): number {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s) - 0.5;
}

/**
 * Minimiza uma energia simplificada (ligações, ângulos VSEPR, van der Waals e torções) a partir da
 * geometria dada. Serve para aliviar choques estéricos e favorecer conformações alternadas; não
 * substitui um campo de força completo como UFF ou MMFF94 (use o Avogadro para isso).
 */
export function otimizarGeometria(
  mol: Molecula,
  inicial: Geometria3D,
  passosMaximos = 600,
  tentativas = 6,
): ResultadoOtimizacao {
  const n = mol.atomos.length;
  const indice = new Map(mol.atomos.map((a, i) => [a.id, i]));
  const x = new Float64Array(n * 3);
  mol.atomos.forEach((a, i) => {
    const p = inicial.get(a.id) ?? { x: i * 0.01, y: 0, z: 0 };
    x[i * 3] = p.x;
    x[i * 3 + 1] = p.y;
    x[i * 3 + 2] = p.z;
  });

  // ---- topologia
  const adj: { j: number; ordem: number }[][] = mol.atomos.map(() => []);
  for (const l of mol.ligacoes) {
    const i = indice.get(l.a)!;
    const j = indice.get(l.b)!;
    adj[i].push({ j, ordem: l.ordem });
    adj[j].push({ j: i, ordem: l.ordem });
  }
  const hibridacao = mol.atomos.map((a, i) => {
    const soma = adj[i].reduce((s, v) => s + v.ordem, 0);
    return adj[i].length < 2 ? 0 : anguloIdeal(a.elemento, adj[i].length, soma);
  });

  const ligacoes: Termo2[] = mol.ligacoes.map((l) => {
    const i = indice.get(l.a)!;
    const j = indice.get(l.b)!;
    return { i, j, alvo: comprimentoLigacao(mol.atomos[i].elemento, mol.atomos[j].elemento, l.ordem) };
  });

  const angulos: Termo2[] = [];
  const distanciaTopologica = new Map<number, number>();
  const chave = (i: number, j: number) => (i < j ? i * n + j : j * n + i);
  for (const t of ligacoes) distanciaTopologica.set(chave(t.i, t.j), 1);
  for (let c = 0; c < n; c++) {
    const vs = adj[c];
    if (vs.length < 2) continue;
    const graus = hibridacao[c];
    const cos = Math.cos((graus * Math.PI) / 180);
    for (let p = 0; p < vs.length; p++) {
      for (let q = p + 1; q < vs.length; q++) {
        const a = comprimentoLigacao(mol.atomos[c].elemento, mol.atomos[vs[p].j].elemento, vs[p].ordem as 1);
        const b = comprimentoLigacao(mol.atomos[c].elemento, mol.atomos[vs[q].j].elemento, vs[q].ordem as 1);
        const k = chave(vs[p].j, vs[q].j);
        if (!distanciaTopologica.has(k)) {
          distanciaTopologica.set(k, 2);
          angulos.push({ i: vs[p].j, j: vs[q].j, alvo: Math.sqrt(a * a + b * b - 2 * a * b * cos) });
        }
      }
    }
  }

  // torções: ligação j–k com substituintes i em j e l em k
  const torsoes: Torsao[] = [];
  if (n <= LIMITE_ATOMOS_TORSAO) {
    for (const l of mol.ligacoes) {
      const j = indice.get(l.a)!;
      const k = indice.get(l.b)!;
      const sp3 = (a: number) => hibridacao[a] > 100 && hibridacao[a] < 110;
      let tipo: 'sp3' | 'dupla' | null = null;
      if (l.ordem === 1 && sp3(j) && sp3(k)) tipo = 'sp3';
      else if (l.ordem === 2 && adj[j].length >= 2 && adj[k].length >= 2) tipo = 'dupla';
      if (!tipo) continue;
      const lados: [number, number][] = [];
      for (const a of adj[j]) {
        if (a.j === k) continue;
        for (const b of adj[k]) {
          if (b.j === j || b.j === a.j) continue;
          lados.push([a.j, b.j]);
        }
      }
      const v = (tipo === 'sp3' ? BARREIRA_SP3 : BARREIRA_DUPLA) / Math.max(1, lados.length);
      for (const [i, m] of lados) torsoes.push({ i, j, k, l: m, tipo, v });
    }
  }

  // pares não ligados (a partir de 3 ligações de distância)
  const pares: Par[] = [];
  const vizinhanca3 = new Set<number>();
  for (let i = 0; i < n; i++) {
    // BFS até profundidade 3
    const prof = new Map<number, number>([[i, 0]]);
    const fila = [i];
    for (let f = 0; f < fila.length; f++) {
      const u = fila[f];
      if (prof.get(u)! >= 3) continue;
      for (const { j } of adj[u]) {
        if (!prof.has(j)) {
          prof.set(j, prof.get(u)! + 1);
          fila.push(j);
        }
      }
    }
    prof.forEach((d, j) => {
      if (j > i && d <= 3) vizinhanca3.add(chave(i, j));
      if (j > i && d === 3) {
        const vdw = ELEMENTOS[mol.atomos[i].elemento].raioVdw + ELEMENTOS[mol.atomos[j].elemento].raioVdw;
        pares.push({ i, j, rm: FATOR_RM * vdw, eps: EPSILON_VDW * 0.5 });
      }
    });
  }
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (vizinhanca3.has(chave(i, j))) continue;
      const vdw = ELEMENTOS[mol.atomos[i].elemento].raioVdw + ELEMENTOS[mol.atomos[j].elemento].raioVdw;
      pares.push({ i, j, rm: FATOR_RM * vdw, eps: EPSILON_VDW });
    }
  }

  // ---- energia e gradiente
  const diedro = (p: Float64Array, t: Torsao): number => {
    const b1 = [p[t.j * 3] - p[t.i * 3], p[t.j * 3 + 1] - p[t.i * 3 + 1], p[t.j * 3 + 2] - p[t.i * 3 + 2]];
    const b2 = [p[t.k * 3] - p[t.j * 3], p[t.k * 3 + 1] - p[t.j * 3 + 1], p[t.k * 3 + 2] - p[t.j * 3 + 2]];
    const b3 = [p[t.l * 3] - p[t.k * 3], p[t.l * 3 + 1] - p[t.k * 3 + 1], p[t.l * 3 + 2] - p[t.k * 3 + 2]];
    const cruz = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const n1 = cruz(b1, b2);
    const n2 = cruz(b2, b3);
    const m1 = cruz(n1, b2.map((v) => v / (Math.hypot(b2[0], b2[1], b2[2]) || 1)));
    const xx = n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2];
    const yy = m1[0] * n2[0] + m1[1] * n2[1] + m1[2] * n2[2];
    return Math.atan2(yy, xx);
  };
  const energiaTorsao = (p: Float64Array, t: Torsao): number => {
    const phi = diedro(p, t);
    return t.tipo === 'sp3' ? 0.5 * t.v * (1 + Math.cos(3 * phi)) : 0.5 * t.v * (1 - Math.cos(2 * phi));
  };

  const energia = (p: Float64Array, g?: Float64Array): number => {
    let e = 0;
    const termoDistancia = (i: number, j: number, alvo: number, k: number) => {
      const dx = p[j * 3] - p[i * 3];
      const dy = p[j * 3 + 1] - p[i * 3 + 1];
      const dz = p[j * 3 + 2] - p[i * 3 + 2];
      const r = Math.hypot(dx, dy, dz) || 1e-9;
      e += 0.5 * k * (r - alvo) * (r - alvo);
      if (g) {
        const f = (k * (r - alvo)) / r;
        g[i * 3] -= f * dx;
        g[i * 3 + 1] -= f * dy;
        g[i * 3 + 2] -= f * dz;
        g[j * 3] += f * dx;
        g[j * 3 + 1] += f * dy;
        g[j * 3 + 2] += f * dz;
      }
    };
    for (const t of ligacoes) termoDistancia(t.i, t.j, t.alvo, K_LIGACAO);
    for (const t of angulos) termoDistancia(t.i, t.j, t.alvo, K_ANGULO);

    for (const q of pares) {
      const dx = p[q.j * 3] - p[q.i * 3];
      const dy = p[q.j * 3 + 1] - p[q.i * 3 + 1];
      const dz = p[q.j * 3 + 2] - p[q.i * 3 + 2];
      const r = Math.max(0.6, Math.hypot(dx, dy, dz));
      if (r > CORTE_VDW) continue;
      const s6 = Math.pow(q.rm / r, 6);
      e += q.eps * (s6 * s6 - 2 * s6);
      if (g) {
        const dEdr = (q.eps * (-12 * s6 * s6 + 12 * s6)) / r;
        const f = dEdr / r;
        g[q.i * 3] -= f * dx;
        g[q.i * 3 + 1] -= f * dy;
        g[q.i * 3 + 2] -= f * dz;
        g[q.j * 3] += f * dx;
        g[q.j * 3 + 1] += f * dy;
        g[q.j * 3 + 2] += f * dz;
      }
    }

    for (const t of torsoes) {
      e += energiaTorsao(p, t);
      if (g) {
        const H = 1e-4;
        for (const atomo of [t.i, t.j, t.k, t.l]) {
          for (let c = 0; c < 3; c++) {
            const pos = atomo * 3 + c;
            const original = p[pos];
            p[pos] = original + H;
            const mais = energiaTorsao(p, t);
            p[pos] = original - H;
            const menos = energiaTorsao(p, t);
            p[pos] = original;
            g[pos] += (mais - menos) / (2 * H);
          }
        }
      }
    }
    return e;
  };

  const energiaInicial = energia(x);

  // ---- minimização FIRE
  const g = new Float64Array(n * 3);
  const v = new Float64Array(n * 3);
  const passoMaximo = 0.1;

  const minimizar = (p: Float64Array): { iteracoes: number; convergiu: boolean } => {
    v.fill(0);
    let dt = 0.01;
    const dtMax = 0.05;
    let alfa = 0.1;
    let positivos = 0;
    let iteracoes = 0;
    let convergiu = false;
    for (; iteracoes < passosMaximos; iteracoes++) {
      g.fill(0);
      energia(p, g);
      let fMax = 0;
      for (let k = 0; k < g.length; k++) fMax = Math.max(fMax, Math.abs(g[k]));
      if (fMax < 0.05) {
        convergiu = true;
        break;
      }
      let potencia = 0;
      let normaF = 0;
      let normaV = 0;
      for (let k = 0; k < g.length; k++) {
        potencia += -g[k] * v[k];
        normaF += g[k] * g[k];
        normaV += v[k] * v[k];
      }
      normaF = Math.sqrt(normaF) || 1e-12;
      normaV = Math.sqrt(normaV);
      if (potencia > 0) {
        for (let k = 0; k < g.length; k++) v[k] = (1 - alfa) * v[k] + alfa * normaV * (-g[k] / normaF);
        if (++positivos > 5) {
          dt = Math.min(dt * 1.1, dtMax);
          alfa *= 0.99;
        }
      } else {
        v.fill(0);
        positivos = 0;
        dt *= 0.5;
        alfa = 0.1;
      }
      for (let k = 0; k < g.length; k++) v[k] += dt * -g[k];
      for (let a = 0; a < n; a++) {
        let dx = dt * v[a * 3];
        let dy = dt * v[a * 3 + 1];
        let dz = dt * v[a * 3 + 2];
        const tamanho = Math.hypot(dx, dy, dz);
        if (tamanho > passoMaximo) {
          const f = passoMaximo / tamanho;
          dx *= f;
          dy *= f;
          dz *= f;
        }
        p[a * 3] += dx;
        p[a * 3 + 1] += dy;
        p[a * 3 + 2] += dz;
      }
    }
    return { iteracoes, convergiu };
  };

  // a primeira tentativa parte da geometria dada; as outras sacodem os átomos para escapar de mínimos ruins
  let melhor = new Float64Array(x);
  let melhorEnergia = Infinity;
  let iteracoes = 0;
  let convergiu = false;
  for (let t = 0; t < tentativas; t++) {
    const p = new Float64Array(x);
    if (t > 0) {
      for (let k = 0; k < p.length; k++) p[k] += ruido(k + t * 977) * 0.9;
    }
    const r = minimizar(p);
    const e = energia(p);
    iteracoes += r.iteracoes;
    if (e < melhorEnergia) {
      melhorEnergia = e;
      melhor = p;
      convergiu = r.convergiu;
    }
  }
  x.set(melhor);

  const energiaFinal = energia(x);
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < n; i++) {
    cx += x[i * 3];
    cy += x[i * 3 + 1];
    cz += x[i * 3 + 2];
  }
  cx /= n;
  cy /= n;
  cz /= n;
  const geometria = new Map<number, Vetor3>(
    mol.atomos.map((a, i) => [a.id, { x: x[i * 3] - cx, y: x[i * 3 + 1] - cy, z: x[i * 3 + 2] - cz }]),
  );
  return { geometria, energiaInicial, energiaFinal, iteracoes, convergiu };
}
