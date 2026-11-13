import {
  COMPRIMENTO_LIGACAO_2D,
  COMPRIMENTO_LIGACAO_H_2D,
  direcoesLivres,
  encontrarAneis,
} from './molecula.logica';
import { Molecula, OrdemLigacao } from './molecula.models';

interface Ponto {
  x: number;
  y: number;
}

const GRAU = Math.PI / 180;
const DOIS_PI = Math.PI * 2;
const L = COMPRIMENTO_LIGACAO_2D;

/**
 * Calcula posições 2D limpas para todos os átomos (útil após importar SMILES/XYZ ou inserir modelos):
 * anéis viram polígonos regulares, anéis fundidos compartilham a aresta, cadeias saem em zigue-zague
 * e ligações triplas ou cumuladas ficam em linha reta. Um refinamento final ajusta comprimentos e ângulos.
 * As coordenadas devolvidas ficam centradas na origem.
 */
export function organizar2D(mol: Molecula): Molecula {
  const n = mol.atomos.length;
  if (n === 0) return mol;

  const idx = new Map<number, number>(mol.atomos.map((a, i) => [a.id, i]));
  const adj: { j: number; ordem: OrdemLigacao }[][] = mol.atomos.map(() => []);
  for (const l of mol.ligacoes) {
    const i = idx.get(l.a)!;
    const j = idx.get(l.b)!;
    adj[i].push({ j, ordem: l.ordem });
    adj[j].push({ j: i, ordem: l.ordem });
  }
  const ehH = mol.atomos.map((a) => a.elemento === 'H');
  const comprimento = (i: number, j: number) => (ehH[i] || ehH[j] ? COMPRIMENTO_LIGACAO_H_2D : L);
  const aneis = encontrarAneis(mol).map((r) => r.map((id) => idx.get(id)!));
  const aneisDoAtomo: number[][] = mol.atomos.map(() => []);
  aneis.forEach((r, ri) => r.forEach((i) => aneisDoAtomo[i].push(ri)));

  const pos: (Ponto | undefined)[] = new Array(n).fill(undefined);
  const giro = new Map<number, number>();

  // ---------------------------------------------------------- componentes
  const componente = new Array<number>(n).fill(-1);
  const componentes: number[][] = [];
  for (let s = 0; s < n; s++) {
    if (componente[s] !== -1) continue;
    const lista = [s];
    componente[s] = componentes.length;
    for (let k = 0; k < lista.length; k++) {
      for (const { j } of adj[lista[k]]) {
        if (componente[j] === -1) {
          componente[j] = componentes.length;
          lista.push(j);
        }
      }
    }
    componentes.push(lista);
  }

  // ---------------------------------------------------------- anéis
  const raioAnel = (tamanho: number) => L / (2 * Math.sin(Math.PI / tamanho));

  /** Polígono regular com o átomo `ring[inicio]` em `ancora` e o centro na direção `anguloCentro`. */
  const colocarAnelPorAncora = (ring: number[], inicio: number, ancora: Ponto, anguloCentro: number): void => {
    const t = ring.length;
    const R = raioAnel(t);
    const centro = { x: ancora.x + Math.cos(anguloCentro) * R, y: ancora.y + Math.sin(anguloCentro) * R };
    const fase = anguloCentro + Math.PI;
    for (let k = 0; k < t; k++) {
      const i = ring[(inicio + k) % t];
      if (pos[i]) continue;
      const a = fase + (k * DOIS_PI) / t;
      pos[i] = { x: centro.x + Math.cos(a) * R, y: centro.y + Math.sin(a) * R };
    }
  };

  /** Anel que compartilha a aresta ring[i]–ring[i+1] (já posicionada) com um anel vizinho. */
  const colocarAnelFundido = (ring: number[], i: number): void => {
    const t = ring.length;
    const u = pos[ring[i]]!;
    const v = pos[ring[(i + 1) % t]]!;
    const R = raioAnel(t);
    const apotema = L / (2 * Math.tan(Math.PI / t));
    const meio = { x: (u.x + v.x) / 2, y: (u.y + v.y) / 2 };
    const dx = v.x - u.x;
    const dy = v.y - u.y;
    const norma = Math.hypot(dx, dy) || 1;
    const nx = -dy / norma;
    const ny = dx / norma;
    const candidatos = [
      { x: meio.x + nx * apotema, y: meio.y + ny * apotema },
      { x: meio.x - nx * apotema, y: meio.y - ny * apotema },
    ];
    // escolhe o lado mais distante dos átomos já colocados
    const folga = (c: Ponto) => {
      let menor = Infinity;
      pos.forEach((p, k) => {
        if (!p || k === ring[i] || k === ring[(i + 1) % t]) return;
        menor = Math.min(menor, Math.hypot(p.x - c.x, p.y - c.y));
      });
      return menor;
    };
    const centro = folga(candidatos[0]) >= folga(candidatos[1]) ? candidatos[0] : candidatos[1];
    const au = Math.atan2(u.y - centro.y, u.x - centro.x);
    const av = Math.atan2(v.y - centro.y, v.x - centro.x);
    let delta = av - au;
    while (delta > Math.PI) delta -= DOIS_PI;
    while (delta < -Math.PI) delta += DOIS_PI;
    const sentido = delta >= 0 ? 1 : -1;
    for (let k = 2; k < t; k++) {
      const atomo = ring[(i + k) % t];
      if (pos[atomo]) continue;
      const a = au + (sentido * k * DOIS_PI) / t;
      pos[atomo] = { x: centro.x + Math.cos(a) * R, y: centro.y + Math.sin(a) * R };
    }
  };

  // ---------------------------------------------------------- colocação por componente
  const deslocamentoInicial = { x: 0, y: 0 };
  for (const membros of componentes) {
    const fila: number[] = [];
    const naFila = new Set<number>();
    const empilhar = (i: number) => {
      if (!naFila.has(i)) {
        naFila.add(i);
        fila.push(i);
      }
    };
    const aneisDoComp = [...new Set(membros.flatMap((i) => aneisDoAtomo[i]))];

    if (aneisDoComp.length > 0) {
      const primeiro = aneis[aneisDoComp[0]];
      const t = primeiro.length;
      const R = raioAnel(t);
      primeiro.forEach((i, k) => {
        const a = -Math.PI / 2 + (k * DOIS_PI) / t;
        pos[i] = { x: Math.cos(a) * R, y: Math.sin(a) * R };
      });
      let mudou = true;
      while (mudou) {
        mudou = false;
        for (const ri of aneisDoComp) {
          const ring = aneis[ri];
          if (ring.every((i) => pos[i])) continue;
          for (let i = 0; i < ring.length; i++) {
            if (pos[ring[i]] && pos[ring[(i + 1) % ring.length]]) {
              colocarAnelFundido(ring, i);
              mudou = true;
              break;
            }
          }
        }
      }
      membros.filter((i) => pos[i]).forEach(empilhar);
    } else {
      const folhas = membros.filter((i) => adj[i].length <= 1);
      const raiz = folhas.length ? folhas[0] : membros[0];
      pos[raiz] = { ...deslocamentoInicial };
      empilhar(raiz);
    }

    for (let k = 0; k < fila.length; k++) {
      const A = fila[k];
      const pa = pos[A]!;
      const colocados = adj[A].filter(({ j }) => pos[j]);
      const novosTodos = adj[A].filter(({ j }) => !pos[j]);
      if (novosTodos.length === 0) continue;
      // primeiro as ligações pesadas (definem a cadeia); os H ocupam depois os maiores vãos
      const pesados = novosTodos.filter(({ j }) => !ehH[j]);
      const hidrogenios = novosTodos.filter(({ j }) => ehH[j]);
      const ocupados = colocados.map(({ j }) => Math.atan2(pos[j]!.y - pa.y, pos[j]!.x - pa.x));
      const q = pesados.length;
      let angulos: number[] = [];

      if (q > 0) {
        if (colocados.length === 0) {
          if (q === 1) angulos = [0];
          else if (q === 2) angulos = [-60 * GRAU, 60 * GRAU];
          else if (q === 3) angulos = [-90 * GRAU, 30 * GRAU, 150 * GRAU];
          else angulos = Array.from({ length: q }, (_, m) => (m * DOIS_PI) / q);
        } else if (colocados.length === 1) {
          const viagem = ocupados[0] + Math.PI;
          const ordemPai = colocados[0].ordem;
          if (q === 1) {
            const reta = ordemPai === 3 || pesados[0].ordem === 3 || (ordemPai === 2 && pesados[0].ordem === 2);
            if (reta) angulos = [viagem];
            else {
              const s = -(giro.get(A) ?? -1);
              giro.set(pesados[0].j, s);
              angulos = [viagem + s * 60 * GRAU];
            }
          } else if (q === 2) angulos = [viagem + 60 * GRAU, viagem - 60 * GRAU];
          else if (q === 3) angulos = [viagem - 90 * GRAU, viagem, viagem + 90 * GRAU];
          else angulos = Array.from({ length: q }, (_, m) => ocupados[0] + ((m + 1) * DOIS_PI) / (q + 1));
        } else {
          angulos = direcoesLivres(ocupados, q);
        }
      }
      const angulosH = hidrogenios.length
        ? direcoesLivres([...ocupados, ...angulos], hidrogenios.length)
        : [];
      const novos = [...pesados, ...hidrogenios];
      angulos = [...angulos, ...angulosH];

      novos.forEach(({ j }, m) => {
        if (pos[j]) return;
        const a = angulos[m];
        const len = comprimento(A, j);
        const p = { x: pa.x + Math.cos(a) * len, y: pa.y + Math.sin(a) * len };
        const anelLivre = aneisDoAtomo[j]
          .map((ri) => aneis[ri])
          .find((r) => r.every((x) => x === j || !pos[x]));
        if (anelLivre) {
          pos[j] = p;
          colocarAnelPorAncora(anelLivre, anelLivre.indexOf(j), p, a);
          anelLivre.forEach(empilhar);
        } else {
          pos[j] = p;
          empilhar(j);
        }
      });
    }

    // posiciona cada componente ao lado do anterior
    const colocadosDoComp = membros.filter((i) => pos[i]);
    const minX = Math.min(...colocadosDoComp.map((i) => pos[i]!.x));
    const maxX = Math.max(...colocadosDoComp.map((i) => pos[i]!.x));
    const dx = deslocamentoInicial.x - minX;
    colocadosDoComp.forEach((i) => {
      pos[i] = { x: pos[i]!.x + dx, y: pos[i]!.y };
    });
    deslocamentoInicial.x = maxX + dx + L * 3;
  }
  // átomos que escaparam (ex.: sistemas em ponte)
  mol.atomos.forEach((_, i) => {
    if (!pos[i]) pos[i] = { x: (i % 5) * 10, y: Math.floor(i / 5) * 10 };
  });

  refinar(mol, pos as Ponto[], adj, aneis, comprimento);

  // ---------------------------------------------------------- centraliza
  let cx = 0;
  let cy = 0;
  (pos as Ponto[]).forEach((p) => {
    cx += p.x;
    cy += p.y;
  });
  cx /= n;
  cy /= n;
  return {
    ...mol,
    atomos: mol.atomos.map((a, i) => ({ ...a, x: (pos[i] as Ponto).x - cx, y: (pos[i] as Ponto).y - cy })),
  };
}

// -------------------------------------------------------------- refinamento

function refinar(
  mol: Molecula,
  pos: Ponto[],
  adj: { j: number; ordem: OrdemLigacao }[][],
  aneis: number[][],
  comprimento: (i: number, j: number) => number,
): void {
  const n = pos.length;
  const chave = (i: number, j: number) => (i < j ? i * n + j : j * n + i);
  const restricoes: { i: number; j: number; d: number; rigidez: number; soMenor: boolean }[] = [];
  const excluidos = new Set<number>();

  for (const l of mol.ligacoes) {
    const i = mol.atomos.findIndex((a) => a.id === l.a);
    const j = mol.atomos.findIndex((a) => a.id === l.b);
    restricoes.push({ i, j, d: comprimento(i, j), rigidez: 1, soMenor: false });
    excluidos.add(chave(i, j));
  }

  /** Ângulo interior do menor anel que contém i–c–j consecutivos, se existir. */
  const anguloDeAnel = (c: number, i: number, j: number): number | null => {
    let melhor: number | null = null;
    let tamanho = Infinity;
    for (const r of aneis) {
      const t = r.length;
      const p = r.indexOf(c);
      if (p < 0 || t >= tamanho) continue;
      const a = r[(p + 1) % t];
      const b = r[(p - 1 + t) % t];
      if ((a === i && b === j) || (a === j && b === i)) {
        melhor = ((t - 2) * Math.PI) / t;
        tamanho = t;
      }
    }
    return melhor;
  };

  for (let c = 0; c < n; c++) {
    const vs = adj[c];
    if (vs.length < 2) continue;
    for (let p = 0; p < vs.length; p++) {
      for (let q = p + 1; q < vs.length; q++) {
        const i = vs[p].j;
        const j = vs[q].j;
        excluidos.add(chave(i, j));
        let alvo: number | null = anguloDeAnel(c, i, j);
        if (alvo === null) {
          if (vs.length === 2) {
            const reta = vs[0].ordem + vs[1].ordem >= 4 && (vs[0].ordem === 3 || vs[1].ordem === 3 || (vs[0].ordem === 2 && vs[1].ordem === 2));
            alvo = reta ? Math.PI : (2 * Math.PI) / 3;
          } else if (vs.length === 3) {
            const pares = [
              [vs[0].j, vs[1].j],
              [vs[0].j, vs[2].j],
              [vs[1].j, vs[2].j],
            ];
            const doAnel = pares.map(([a, b]) => anguloDeAnel(c, a, b));
            const conhecidos = doAnel.filter((v): v is number => v !== null);
            alvo = conhecidos.length === 1 ? (2 * Math.PI - conhecidos[0]) / 2 : (2 * Math.PI) / 3;
          } else continue;
        }
        const a = comprimento(c, i);
        const b = comprimento(c, j);
        restricoes.push({
          i,
          j,
          d: Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(alvo)),
          rigidez: 0.5,
          soMenor: false,
        });
      }
    }
  }

  const repulsoes: { i: number; j: number }[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) if (!excluidos.has(chave(i, j))) repulsoes.push({ i, j });
  }
  const dMin = COMPRIMENTO_LIGACAO_2D * 0.9;

  const resolver = (i: number, j: number, d0: number, rigidez: number, soMenor: boolean) => {
    const dx = pos[j].x - pos[i].x;
    const dy = pos[j].y - pos[i].y;
    let d = Math.hypot(dx, dy);
    if (soMenor && d >= d0) return;
    if (d < 1e-9) d = 1e-9;
    const f = ((d - d0) / d) * 0.5 * rigidez;
    pos[i].x += dx * f;
    pos[i].y += dy * f;
    pos[j].x -= dx * f;
    pos[j].y -= dy * f;
  };

  const angulosEBases = restricoes.filter((r) => r.rigidez < 1);
  const ligacoes = restricoes.filter((r) => r.rigidez >= 1);
  for (let it = 0; it < 150; it++) {
    for (const r of angulosEBases) resolver(r.i, r.j, r.d, r.rigidez, false);
    for (const r of repulsoes) resolver(r.i, r.j, dMin, 0.4, true);
    for (const r of ligacoes) resolver(r.i, r.j, r.d, 1, false);
  }
}

/**
 * Gira hidrogênios terminais em torno do átomo a que estão ligados, escolhendo o ângulo em que
 * ficam mais longe dos demais átomos (desfaz sobreposições depois de inserir grupos).
 */
export function girarHidrogenios(mol: Molecula, idsPais: ReadonlySet<number>, passadas = 3): Molecula {
  let atual = mol;
  for (let p = 0; p < passadas; p++) {
    let mudou = false;
    for (const h of atual.atomos) {
      if (h.elemento !== 'H') continue;
      const ligacoes = atual.ligacoes.filter((l) => l.a === h.id || l.b === h.id);
      if (ligacoes.length !== 1) continue;
      const paiId = ligacoes[0].a === h.id ? ligacoes[0].b : ligacoes[0].a;
      if (!idsPais.has(paiId)) continue;
      const pai = atual.atomos.find((a) => a.id === paiId)!;
      const folga = (x: number, y: number) => {
        let menor = Infinity;
        for (const o of atual.atomos) {
          if (o.id === h.id || o.id === paiId) continue;
          menor = Math.min(menor, Math.hypot(o.x - x, o.y - y));
        }
        return menor;
      };
      let melhor = { x: h.x, y: h.y };
      let melhorFolga = folga(h.x, h.y);
      for (let k = 0; k < 24; k++) {
        const a = (k * Math.PI * 2) / 24;
        const x = pai.x + Math.cos(a) * COMPRIMENTO_LIGACAO_H_2D;
        const y = pai.y + Math.sin(a) * COMPRIMENTO_LIGACAO_H_2D;
        const f = folga(x, y);
        if (f > melhorFolga + 1) {
          melhorFolga = f;
          melhor = { x, y };
        }
      }
      if (melhor.x !== h.x || melhor.y !== h.y) {
        atual = { ...atual, atomos: atual.atomos.map((a) => (a.id === h.id ? { ...a, x: melhor.x, y: melhor.y } : a)) };
        mudou = true;
      }
    }
    if (!mudou) break;
  }
  return atual;
}
