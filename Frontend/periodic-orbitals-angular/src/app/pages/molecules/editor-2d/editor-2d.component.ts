import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RAIO_ANEL_ABERTO, RAIO_BOLA, atomoDaCenaEm, construirCena2D } from '../desenho2d.logica';
import { ELEMENTOS, LISTA_ELEMENTOS, corTextoSobre, tonsDoElemento } from '../elementos-molecula';
import {
  ALTURA_TILE,
  LARGURA_TILE,
  caminhoDoTile,
  centroMaisProximo,
  estaNaGrade,
  verticeMaisProximo,
  vizinhosDoVertice,
} from '../grade-hexagonal';
import {
  COMPRIMENTO_LIGACAO_2D,
  COMPRIMENTO_LIGACAO_H_2D,
  adicionarAtomo,
  adicionarAtomoLigado,
  ligar,
  moverAtomo,
  obterAtomo,
  removerAtomo,
  removerLigacao,
  substituirElemento,
} from '../molecula.logica';
import {
  EstiloDesenho2D,
  Ferramenta,
  Molecula,
  OrdemLigacao,
  ResultadoEdicao,
  SimboloElemento,
} from '../molecula.models';
import {
  ModeloMolecular,
  calcularInsercao,
  direcaoDeSaida,
  inserirModelo,
  posicionarNoVazio,
} from '../modelos-molecula';

interface Ponto {
  readonly x: number;
  readonly y: number;
}

type Gesto =
  | { readonly tipo: 'ligar'; readonly origemId: number; readonly inicio: Ponto; readonly moveu: boolean }
  | { readonly tipo: 'mover'; readonly atomoId: number; readonly deslocamento: Ponto; readonly moveu: boolean }
  | {
      readonly tipo: 'mover-selecao';
      readonly atomoId: number;
      readonly inicio: Ponto;
      readonly origens: ReadonlyMap<number, Ponto>;
      readonly moveu: boolean;
    }
  | {
      readonly tipo: 'selecionar-area';
      readonly inicio: Ponto;
      readonly anteriores: ReadonlySet<number>;
      readonly moveu: boolean;
    }
  | { readonly tipo: 'selecionar-clique' }
  | { readonly tipo: 'vazio'; readonly inicio: Ponto; readonly moveu: boolean };

const TOLERANCIA_LIGACAO = 7;
const LIMIAR_ARRASTO = 5;
const PASSO_ANGULO = Math.PI / 6;

@Component({
  selector: 'app-editor-2d',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './editor-2d.component.html',
  styleUrl: './editor-2d.component.scss',
})
export class Editor2dComponent {
  readonly molecula = input.required<Molecula>();
  readonly ferramenta = input<Ferramenta>('desenhar');
  readonly elementoSelecionado = input<SimboloElemento>('C');
  readonly ordemSelecionada = input<OrdemLigacao>(1);
  readonly estilo = input<EstiloDesenho2D>('bolas');
  readonly mostrarSimbolosNasBolas = input(true);
  readonly mostrarGrade = input(false);
  readonly encaixarNaGrade = input(false);
  readonly modelo = input<ModeloMolecular | null>(null);

  /** Nova versão da molécula (emitida a cada alteração, inclusive durante o arrasto). */
  readonly moleculaChange = output<Molecula>();
  /** Emitido uma vez antes de cada edição, para o pai guardar o estado anterior no histórico. */
  readonly inicioEdicao = output<void>();
  readonly aviso = output<string>();

  private readonly svg = viewChild.required<ElementRef<SVGSVGElement>>('svg');
  private readonly gesto = signal<Gesto | null>(null);
  private readonly ponteiro = signal<Ponto | null>(null);
  protected readonly atomosSelecionados = signal<ReadonlySet<number>>(new Set());

  protected readonly raioBola = RAIO_BOLA;
  protected readonly raioAnelAberto = RAIO_ANEL_ABERTO;
  protected readonly larguraTile = LARGURA_TILE;
  protected readonly alturaTile = ALTURA_TILE;
  protected readonly caminhoTile = caminhoDoTile();

  /** Gradientes de esfera dos elementos da paleta; os demais usam cor sólida. */
  protected readonly gradientes = LISTA_ELEMENTOS.map((e) => ({
    simbolo: e.simbolo,
    base: e.cor,
    ...tonsDoElemento(e.cor),
  }));
  private readonly comGradiente = new Set<string>(LISTA_ELEMENTOS.map((e) => e.simbolo));

  protected readonly cena = computed(() =>
    construirCena2D(this.molecula(), this.estilo(), this.mostrarSimbolosNasBolas()),
  );
  protected readonly previaSelecao = computed(() => {
    const g = this.gesto();
    const p = this.ponteiro();
    if (!g || g.tipo !== 'selecionar-area' || !g.moveu || !p) return null;
    return {
      x: Math.min(g.inicio.x, p.x),
      y: Math.min(g.inicio.y, p.y),
      largura: Math.abs(p.x - g.inicio.x),
      altura: Math.abs(p.y - g.inicio.y),
    };
  });

  protected readonly atomoSobre = computed(() => {
    const p = this.ponteiro();
    return p ? (atomoDaCenaEm(this.cena(), p.x, p.y)?.id ?? null) : null;
  });

  /** Linha tracejada e átomo fantasma mostrados enquanto se arrasta a partir de um átomo. */
  protected readonly previa = computed(() => {
    const g = this.gesto();
    const p = this.ponteiro();
    if (!g || g.tipo !== 'ligar' || !g.moveu || !p) return null;
    const origem = obterAtomo(this.molecula(), g.origemId);
    if (!origem) return null;
    const alvo = atomoDaCenaEm(this.cena(), p.x, p.y, g.origemId);
    if (alvo) return { x1: origem.x, y1: origem.y, x2: alvo.x, y2: alvo.y, alvoId: alvo.id, novo: null };
    const pos = this.posicaoNovoAtomo(origem, p);
    const elemento = this.elementoSelecionado();
    const cor = ELEMENTOS[elemento]?.cor ?? '#8a90a8';
    return {
      x1: origem.x,
      y1: origem.y,
      x2: pos.x,
      y2: pos.y,
      alvoId: null,
      novo: { ...pos, simbolo: elemento, preenchimento: this.preenchimento(elemento, cor), corTexto: corTextoSobre(cor) },
    };
  });

  /** Pré-visualização do modelo (anel ou grupo) sob o cursor. */
  protected readonly previaModelo = computed(() => {
    const modelo = this.modelo();
    const p = this.ponteiro();
    if (this.ferramenta() !== 'modelo' || !modelo || !p) return null;
    const alvo = atomoDaCenaEm(this.cena(), p.x, p.y);
    let ins;
    if (alvo) {
      const atomo = obterAtomo(this.molecula(), alvo.id);
      if (!atomo) return null;
      const { angulo } = direcaoDeSaida(this.molecula(), atomo.id);
      ins = calcularInsercao(
        modelo,
        true,
        {
          x: atomo.x + Math.cos(angulo) * COMPRIMENTO_LIGACAO_2D,
          y: atomo.y + Math.sin(angulo) * COMPRIMENTO_LIGACAO_2D,
        },
        angulo,
      );
    } else {
      const posicao = posicionarNoVazio(modelo, this.pontoDoModelo(p, modelo));
      ins = posicao ? calcularInsercao(modelo, false, posicao.ancora, posicao.angulo) : null;
    }
    if (!ins) return null;
    const atomos = ins.atomos;
    return {
      atomos: atomos.map((a) => ({ x: a.x, y: a.y, hidrogenio: a.elemento === 'H' })),
      ligacoes: ins.ligacoes.map(([i, j]) => ({ x1: atomos[i].x, y1: atomos[i].y, x2: atomos[j].x, y2: atomos[j].y })),
    };
  });

  /** Ponto central da área visível, para posicionar moléculas importadas. */
  centro(): Ponto {
    const caixa = this.svg().nativeElement.getBoundingClientRect();
    return { x: caixa.width / 2, y: caixa.height / 2 };
  }

  protected preenchimento(simbolo: string, cor: string): string {
    return this.comGradiente.has(simbolo) ? `url(#bola-${simbolo})` : cor;
  }

  // ------------------------------------------------------------ eventos

  protected aoPressionar(e: PointerEvent): void {
    const p = this.ponto(e);
    if (e.button === 2) {
      this.apagarEm(p);
      return;
    }
    if (e.button !== 0) return;

    const mol = this.molecula();
    const ferramenta = this.ferramenta();
    this.svg().nativeElement.setPointerCapture(e.pointerId);
    this.ponteiro.set(p);

    const atomo = atomoDaCenaEm(this.cena(), p.x, p.y);
    if (ferramenta === 'modelo') {
      this.inserirModeloEm(p, atomo?.id);
      return;
    }

    if (ferramenta === 'selecionar') {
      if (atomo) {
        const selecionados = new Set(this.atomosSelecionados());
        if (e.shiftKey) {
          if (selecionados.has(atomo.id)) selecionados.delete(atomo.id);
          else selecionados.add(atomo.id);
          this.atomosSelecionados.set(selecionados);
          this.gesto.set({ tipo: 'selecionar-clique' });
          return;
        }
        if (!selecionados.has(atomo.id)) {
          selecionados.clear();
          selecionados.add(atomo.id);
          this.atomosSelecionados.set(selecionados);
        }
        const origens = new Map<number, Ponto>();
        for (const id of selecionados) {
          const selecionado = mol.atomos.find((a) => a.id === id);
          if (selecionado) origens.set(id, { x: selecionado.x, y: selecionado.y });
        }
        this.gesto.set({ tipo: 'mover-selecao', atomoId: atomo.id, inicio: p, origens, moveu: false });
      } else {
        const anteriores = e.shiftKey ? new Set(this.atomosSelecionados()) : new Set<number>();
        if (!e.shiftKey) this.atomosSelecionados.set(anteriores);
        this.gesto.set({ tipo: 'selecionar-area', inicio: p, anteriores, moveu: false });
      }
      return;
    }

    if (atomo) {
      if (ferramenta === 'apagar') this.confirmar(removerAtomo(mol, atomo.id));
      else if (ferramenta === 'mover') {
        this.gesto.set({
          tipo: 'mover',
          atomoId: atomo.id,
          deslocamento: { x: p.x - atomo.x, y: p.y - atomo.y },
          moveu: false,
        });
      } else this.gesto.set({ tipo: 'ligar', origemId: atomo.id, inicio: p, moveu: false });
      return;
    }

    const ligacao = this.ligacaoEm(p);
    if (ligacao) {
      if (ferramenta === 'apagar') this.confirmar(removerLigacao(mol, ligacao.id));
      // clicar na ligação aplica a ordem escolhida (simples, dupla ou tripla)
      else if (ferramenta === 'desenhar') this.aplicar(ligar(mol, ligacao.a, ligacao.b, this.ordemSelecionada()));
      return;
    }

    if (ferramenta === 'desenhar') this.gesto.set({ tipo: 'vazio', inicio: p, moveu: false });
  }

  protected aoMover(e: PointerEvent): void {
    const p = this.ponto(e);
    this.ponteiro.set(p);
    const g = this.gesto();
    if (!g) return;
    if (g.tipo === 'selecionar-clique') return;

    if (g.tipo === 'selecionar-area') {
      const moveu = g.moveu || Math.hypot(p.x - g.inicio.x, p.y - g.inicio.y) > LIMIAR_ARRASTO;
      if (moveu) {
        const x1 = Math.min(g.inicio.x, p.x);
        const x2 = Math.max(g.inicio.x, p.x);
        const y1 = Math.min(g.inicio.y, p.y);
        const y2 = Math.max(g.inicio.y, p.y);
        const selecionados = new Set(g.anteriores);
        for (const a of this.cena().atomos) {
          if (a.x >= x1 && a.x <= x2 && a.y >= y1 && a.y <= y2) selecionados.add(a.id);
        }
        this.atomosSelecionados.set(selecionados);
        if (!g.moveu) this.gesto.set({ ...g, moveu: true });
      }
      return;
    }

    if (g.tipo === 'mover-selecao') {
      const moveu = g.moveu || Math.hypot(p.x - g.inicio.x, p.y - g.inicio.y) > LIMIAR_ARRASTO;
      if (!moveu) return;
      if (!g.moveu) {
        this.inicioEdicao.emit();
        this.gesto.set({ ...g, moveu: true });
      }
      const origem = g.origens.get(g.atomoId);
      if (!origem) return;
      let dx = p.x - g.inicio.x;
      let dy = p.y - g.inicio.y;
      if (this.encaixarNaGrade()) {
        const alvo = verticeMaisProximo({ x: origem.x + dx, y: origem.y + dy });
        dx = alvo.x - origem.x;
        dy = alvo.y - origem.y;
      }
      const origens = g.origens;
      const mol = this.molecula();
      this.moleculaChange.emit({
        ...mol,
        atomos: mol.atomos.map((a) => {
          const inicial = origens.get(a.id);
          return inicial ? { ...a, x: inicial.x + dx, y: inicial.y + dy } : a;
        }),
      });
      return;
    }

    if (g.tipo === 'mover') {
      if (!g.moveu) {
        this.inicioEdicao.emit();
        this.gesto.set({ ...g, moveu: true });
      }
      const livre = { x: p.x - g.deslocamento.x, y: p.y - g.deslocamento.y };
      const alvo = this.encaixarNaGrade() ? verticeMaisProximo(livre) : livre;
      this.moleculaChange.emit(moverAtomo(this.molecula(), g.atomoId, alvo.x, alvo.y));
      return;
    }
    if (!g.moveu && Math.hypot(p.x - g.inicio.x, p.y - g.inicio.y) > LIMIAR_ARRASTO) {
      this.gesto.set({ ...g, moveu: true });
    }
  }

  protected aoSoltar(e: PointerEvent): void {
    const gesto = this.gesto();
    if (gesto?.tipo === 'selecionar-area' || gesto?.tipo === 'mover-selecao') this.aoMover(e);
    const g = this.gesto();
    this.gesto.set(null);
    if (g?.tipo === 'selecionar-clique' || g?.tipo === 'mover-selecao' || g?.tipo === 'selecionar-area') return;
    if (!g || g.tipo === 'mover') return;
    const p = this.ponto(e);
    const mol = this.molecula();

    if (g.tipo === 'vazio') {
      if (g.moveu) return;
      const onde = this.encaixarNaGrade() ? verticeMaisProximo(p) : p;
      this.confirmar(adicionarAtomo(mol, this.elementoSelecionado(), onde.x, onde.y).molecula);
      return;
    }

    const origem = obterAtomo(mol, g.origemId);
    if (!origem) return;

    if (!g.moveu) {
      this.aplicar(substituirElemento(mol, origem.id, this.elementoSelecionado()));
      return;
    }
    const alvo = atomoDaCenaEm(this.cena(), p.x, p.y, origem.id);
    if (alvo) {
      this.aplicar(ligar(mol, origem.id, alvo.id, this.ordemSelecionada()));
      return;
    }
    const pos = this.posicaoNovoAtomo(origem, p);
    const resultado = adicionarAtomoLigado(
      mol,
      origem.id,
      this.elementoSelecionado(),
      pos.x,
      pos.y,
      this.ordemSelecionada(),
    );
    this.aplicar(resultado);
    if (resultado.ok && this.estilo() === 'esqueletico' && this.elementoSelecionado() === 'H') {
      this.aviso.emit('No estilo esquelético os hidrogênios ligados ficam implícitos: aparecem no rótulo (OH, NH₂…).');
    }
  }

  protected aoCancelar(): void {
    this.gesto.set(null);
  }

  protected aoSair(): void {
    if (!this.gesto()) this.ponteiro.set(null);
  }

  // ------------------------------------------------------------ auxiliares

  private ponto(e: PointerEvent): Ponto {
    const caixa = this.svg().nativeElement.getBoundingClientRect();
    return { x: e.clientX - caixa.left, y: e.clientY - caixa.top };
  }

  private confirmar(nova: Molecula): void {
    this.inicioEdicao.emit();
    this.moleculaChange.emit(nova);
  }

  private aplicar(resultado: ResultadoEdicao): void {
    if (!resultado.ok) {
      this.aviso.emit(resultado.erro);
      return;
    }
    if (resultado.molecula !== this.molecula()) this.confirmar(resultado.molecula);
  }

  private apagarEm(p: Ponto): void {
    const atomo = atomoDaCenaEm(this.cena(), p.x, p.y);
    if (atomo) {
      this.confirmar(removerAtomo(this.molecula(), atomo.id));
      return;
    }
    const ligacao = this.ligacaoEm(p);
    if (ligacao) this.confirmar(removerLigacao(this.molecula(), ligacao.id));
  }

  private inserirModeloEm(p: Ponto, atomoId?: number): void {
    const modelo = this.modelo();
    if (!modelo) {
      this.aviso.emit('Escolha um anel ou grupo funcional na lista de atalhos.');
      return;
    }
    const destino = atomoId !== undefined ? { alvoId: atomoId } : { ponto: this.pontoDoModelo(p, modelo) };
    this.aplicar(inserirModelo(this.molecula(), modelo, destino));
  }

  /** Com a grade ligada, hexágonos ficam centrados em um hexágono da grade e grupos em um vértice. */
  private pontoDoModelo(p: Ponto, modelo: ModeloMolecular): Ponto {
    if (!this.encaixarNaGrade()) return p;
    const hexagono = modelo.id === 'benzeno' || modelo.id === 'ciclohexano';
    return hexagono ? centroMaisProximo(p) : verticeMaisProximo(p);
  }

  private ligacaoEm(p: Ponto): { id: number; a: number; b: number } | undefined {
    const mol = this.molecula();
    let melhor: { id: number; a: number; b: number } | undefined;
    let menor = TOLERANCIA_LIGACAO;
    for (const l of this.cena().ligacoes) {
      const { x1, y1, x2, y2 } = l.alvo;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const quadrado = dx * dx + dy * dy;
      const t = quadrado === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / quadrado));
      const d = Math.hypot(p.x - (x1 + t * dx), p.y - (y1 + t * dy));
      if (d <= menor) {
        const dados = mol.ligacoes.find((m) => m.id === l.id);
        if (dados) {
          menor = d;
          melhor = { id: l.id, a: dados.a, b: dados.b };
        }
      }
    }
    return melhor;
  }

  /** Posição do átomo novo: vizinho da grade ou ângulo em múltiplos de 30° com o comprimento padrão. */
  private posicaoNovoAtomo(origem: { x: number; y: number; elemento: string }, p: Ponto): Ponto {
    if (this.encaixarNaGrade() && estaNaGrade(origem)) {
      const vizinhos = vizinhosDoVertice(verticeMaisProximo(origem));
      if (vizinhos.length) {
        return vizinhos.reduce((melhor, v) =>
          Math.hypot(v.x - p.x, v.y - p.y) < Math.hypot(melhor.x - p.x, melhor.y - p.y) ? v : melhor,
        );
      }
    }
    const angulo = Math.round(Math.atan2(p.y - origem.y, p.x - origem.x) / PASSO_ANGULO) * PASSO_ANGULO;
    const comprimento =
      origem.elemento === 'H' || this.elementoSelecionado() === 'H'
        ? COMPRIMENTO_LIGACAO_H_2D
        : COMPRIMENTO_LIGACAO_2D;
    return { x: origem.x + Math.cos(angulo) * comprimento, y: origem.y + Math.sin(angulo) * comprimento };
  }
}
