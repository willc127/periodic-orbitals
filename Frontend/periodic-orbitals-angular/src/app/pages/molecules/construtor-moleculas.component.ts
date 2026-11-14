import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { FundoImagem, cenaParaSvg, construirCena2D } from './desenho2d.logica';
import { baixarBlob, baixarTexto, svgParaPng } from './download.util';
import { Editor2dComponent } from './editor-2d/editor-2d.component';
import { ELEMENTOS, LISTA_ELEMENTOS, SIMBOLOS_BASICOS, corTextoSobre, gradienteCss } from './elementos-molecula';
import { molDeMolecula, moleculaDeXyz, pdbDeMolecula, xyzDeMolecula } from './formatos.logica';
import { gerarGeometria3D } from './geometria3d.logica';
import { organizar2D as calcularLayout2D } from './layout2d.logica';
import {
  assinaturaTopologia,
  completarHidrogenios,
  composicaoComHImplicitos,
  criarMoleculaVazia,
  formulaComHImplicitos,
  massaMolarComHImplicitos,
  removerHidrogenios,
  resumirValencias,
} from './molecula.logica';
import {
  EstiloDesenho2D,
  EstiloMolecular,
  Ferramenta,
  Geometria3D,
  Molecula,
  ModoVisualizacao,
  OrdemLigacao,
  SimboloElemento,
} from './molecula.models';
import { MODELOS, ModeloMolecular } from './modelos-molecula';
import { otimizarGeometria } from './otimizacao.logica';
import { moleculaDeSmiles, smilesDeMolecula } from './smiles.logica';
import { TabelaPeriodicaMiniComponent } from './tabela-periodica-mini/tabela-periodica-mini.component';
import { Visualizador3dComponent } from './visualizador-3d/visualizador-3d.component';

const TECLAS_ELEMENTO: Readonly<Record<string, SimboloElemento>> = {
  h: 'H', c: 'C', n: 'N', o: 'O', f: 'F', p: 'P', s: 'S', l: 'Cl', b: 'Br', i: 'I',
};
const TECLAS_FERRAMENTA: Readonly<Record<string, Ferramenta>> = {
  d: 'desenhar',
  v: 'selecionar',
  m: 'mover',
  e: 'apagar',
};
const LIMITE_HISTORICO = 100;
const DURACAO_AVISO_MS = 4500;
const LIMITE_EXTRAS = 8;
const ATOMOS_PESADOS_COMPLEXA = 30;
const URL_PUBCHEM = 'https://pubchem.ncbi.nlm.nih.gov/#query=';

interface GeometriaManual {
  readonly assinatura: string;
  readonly geometria: Geometria3D;
}

@Component({
  selector: 'app-construtor-moleculas',
  standalone: true,
  imports: [Editor2dComponent, Visualizador3dComponent, TabelaPeriodicaMiniComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './construtor-moleculas.component.html',
  styleUrl: './construtor-moleculas.component.scss',
  host: { '(window:keydown)': 'aoTeclar($event)' },
})
export class ConstrutorMoleculasComponent {
  protected readonly elementosBasicos = LISTA_ELEMENTOS;
  protected readonly modelosAneis = MODELOS.filter((m) => m.categoria === 'aneis');
  protected readonly modelosGrupos = MODELOS.filter((m) => m.categoria === 'grupos');
  protected readonly gradienteCss = gradienteCss;
  protected readonly corTextoSobre = corTextoSobre;
  protected readonly dadosElemento = ELEMENTOS;

  // ---- estado do desenho
  protected readonly modo = signal<ModoVisualizacao>('2d');
  protected readonly molecula = signal<Molecula>(criarMoleculaVazia());
  protected readonly elementoSelecionado = signal<SimboloElemento>('C');
  protected readonly elementosExtras = signal<readonly SimboloElemento[]>([]);
  protected readonly tabelaAberta = signal(false);
  protected readonly ordemSelecionada = signal<OrdemLigacao>(1);
  protected readonly ferramenta = signal<Ferramenta>('desenhar');
  protected readonly estilo2d = signal<EstiloDesenho2D>('bolas');
  protected readonly mostrarSimbolosNasBolas = signal(true);
  protected readonly mostrarGrade = signal(false);
  protected readonly encaixarNaGrade = signal(false);
  protected readonly modeloSelecionado = signal<ModeloMolecular | null>(null);
  protected readonly tipoBuscaPubChem = signal<'formula' | 'smiles'>('formula');

  // ---- estado do 3D
  protected readonly estilo = signal<EstiloMolecular>('bola-e-vareta');
  protected readonly mostrarHidrogenios = signal(true);
  private readonly geometriaManual = signal<GeometriaManual | null>(null);
  protected readonly mensagemOtimizacao = signal<string | null>(null);
  protected readonly otimizandoGeometria = signal(false);

  // ---- importação e exportação
  protected readonly smilesEntrada = signal('');
  protected readonly erroImportacao = signal<string | null>(null);
  protected readonly fundoImagem = signal<FundoImagem>('branco');
  protected readonly escalaImagem = signal(2);
  protected readonly gerandoImagem = signal(false);
  protected readonly aviso = signal<string | null>(null);

  private readonly passado = signal<readonly Molecula[]>([]);
  private readonly futuro = signal<readonly Molecula[]>([]);
  protected readonly podeDesfazer = computed(() => this.passado().length > 0);
  protected readonly podeRefazer = computed(() => this.futuro().length > 0);

  protected readonly vazia = computed(() => this.molecula().atomos.length === 0);
  protected readonly resumo = computed(() => resumirValencias(this.molecula()));
  protected readonly composicao = computed(() => composicaoComHImplicitos(this.molecula()));
  protected readonly formula = computed(() => formulaComHImplicitos(this.molecula()));
  protected readonly massa = computed(() => massaMolarComHImplicitos(this.molecula()));
  protected readonly smiles = computed(() => smilesDeMolecula(this.molecula()));
  protected readonly nomeElemento = computed(() => ELEMENTOS[this.elementoSelecionado()]?.nome ?? '');
  protected readonly paleta = computed<readonly SimboloElemento[]>(() => [
    ...SIMBOLOS_BASICOS,
    ...this.elementosExtras(),
  ]);
  protected readonly atomosPesados = computed(() => this.molecula().atomos.filter((a) => a.elemento !== 'H').length);
  protected readonly moleculaComplexa = computed(() => this.atomosPesados() > ATOMOS_PESADOS_COMPLEXA);

  /** Link de busca no PubChem pela fórmula ou pelo SMILES da molécula. */
  protected readonly urlPubChem = computed(() =>
    this.vazia()
      ? null
      : `${URL_PUBCHEM}${encodeURIComponent(this.tipoBuscaPubChem() === 'formula' ? this.formula() : this.smiles())}`,
  );

  /** No 3D e nas exportações, valências abertas são completadas com hidrogênios. */
  private readonly moleculaCompleta = computed(() => completarHidrogenios(this.molecula()));

  protected readonly geometria = computed<Geometria3D>(() => {
    if (this.modo() !== '3d') return new Map();
    const mol = this.moleculaCompleta();
    const manual = this.geometriaManual();
    return manual && manual.assinatura === assinaturaTopologia(mol) ? manual.geometria : gerarGeometria3D(mol);
  });
  protected readonly moleculaDoVisualizador = computed(() => (this.modo() === '3d' ? this.moleculaCompleta() : this.molecula()));
  protected readonly temGeometriaManual = computed(
    () => !!this.geometriaManual() && this.geometriaManual()!.assinatura === assinaturaTopologia(this.moleculaCompleta()),
  );

  protected readonly estilos: readonly { valor: EstiloMolecular; rotulo: string }[] = [
    { valor: 'bola-e-vareta', rotulo: 'Bola e vareta' },
    { valor: 'vareta', rotulo: 'Vareta' },
    { valor: 'espaco-preenchido', rotulo: 'Espaço preenchido' },
  ];
  protected readonly ordens: readonly { valor: OrdemLigacao; rotulo: string }[] = [
    { valor: 1, rotulo: 'Simples' },
    { valor: 2, rotulo: 'Dupla' },
    { valor: 3, rotulo: 'Tripla' },
  ];
  protected readonly ferramentas: readonly { valor: Ferramenta; rotulo: string; tecla: string }[] = [
    { valor: 'desenhar', rotulo: 'Desenhar', tecla: 'D' },
    { valor: 'selecionar', rotulo: 'Selecionar', tecla: 'V' },
    { valor: 'mover', rotulo: 'Mover', tecla: 'M' },
    { valor: 'apagar', rotulo: 'Apagar', tecla: 'E' },
  ];
  protected readonly fundos: readonly { valor: FundoImagem; rotulo: string }[] = [
    { valor: 'branco', rotulo: 'Branco' },
    { valor: 'escuro', rotulo: 'Escuro' },
    { valor: 'transparente', rotulo: 'Transparente' },
  ];
  protected readonly escalas: readonly number[] = [1, 2, 3, 4];

  private readonly visualizador = viewChild(Visualizador3dComponent);
  private readonly editor = viewChild(Editor2dComponent);
  private temporizadorAviso?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.temporizadorAviso));
  }

  // ------------------------------------------------------------ elementos e modelos

  protected escolherElemento(simbolo: SimboloElemento): void {
    this.elementoSelecionado.set(simbolo);
    if (this.ferramenta() === 'modelo') this.ferramenta.set('desenhar');
  }

  /** Elemento escolhido na mini tabela: entra na paleta (se for novo) e fica selecionado. */
  protected adicionarElementoExtra(simbolo: SimboloElemento): void {
    if (!SIMBOLOS_BASICOS.includes(simbolo) && !this.elementosExtras().includes(simbolo)) {
      this.elementosExtras.update((lista) => [...lista.slice(-(LIMITE_EXTRAS - 1)), simbolo]);
    }
    this.escolherElemento(simbolo);
    this.tabelaAberta.set(false);
  }

  protected escolherModelo(modelo: ModeloMolecular): void {
    this.modeloSelecionado.set(modelo);
    this.ferramenta.set('modelo');
    this.modo.set('2d');
  }

  protected escolherFerramenta(ferramenta: Ferramenta): void {
    this.ferramenta.set(ferramenta);
  }

  // ------------------------------------------------------------ edição

  /** Chamado pelo editor antes de cada alteração: guarda o estado atual para desfazer. */
  protected registrarHistorico(): void {
    this.passado.update((p) => [...p.slice(-(LIMITE_HISTORICO - 1)), this.molecula()]);
    this.futuro.set([]);
  }

  protected aoAlterar(nova: Molecula): void {
    this.molecula.set(nova);
    this.limparAviso();
  }

  protected desfazer(): void {
    const p = this.passado();
    if (p.length === 0) return;
    this.futuro.update((f) => [...f, this.molecula()]);
    this.molecula.set(p[p.length - 1]);
    this.passado.set(p.slice(0, -1));
  }

  protected refazer(): void {
    const f = this.futuro();
    if (f.length === 0) return;
    this.passado.update((p) => [...p, this.molecula()]);
    this.molecula.set(f[f.length - 1]);
    this.futuro.set(f.slice(0, -1));
  }

  protected completarH(): void {
    this.transformar(completarHidrogenios);
  }

  protected removerH(): void {
    this.transformar(removerHidrogenios);
  }

  protected organizarDesenho2D(): void {
    const atual = this.molecula();
    if (atual.atomos.length === 0) return;

    const centro = atual.atomos.reduce(
      (p, atomo) => ({ x: p.x + atomo.x / atual.atomos.length, y: p.y + atomo.y / atual.atomos.length }),
      { x: 0, y: 0 },
    );
    const organizada = calcularLayout2D(atual);
    this.transformar(() => ({
      ...organizada,
      atomos: organizada.atomos.map((atomo) => ({
        ...atomo,
        x: atomo.x + centro.x,
        y: atomo.y + centro.y,
      })),
    }));
  }

  protected limpar(): void {
    this.transformar(() => criarMoleculaVazia());
    this.geometriaManual.set(null);
  }

  protected enquadrar(): void {
    this.visualizador()?.enquadrar();
  }

  protected avisar(mensagem: string): void {
    clearTimeout(this.temporizadorAviso);
    this.aviso.set(mensagem);
    this.temporizadorAviso = setTimeout(() => this.aviso.set(null), DURACAO_AVISO_MS);
  }

  private limparAviso(): void {
    clearTimeout(this.temporizadorAviso);
    this.aviso.set(null);
  }

  private transformar(fn: (m: Molecula) => Molecula): void {
    const atual = this.molecula();
    const nova = fn(atual);
    if (nova === atual) return;
    this.registrarHistorico();
    this.aoAlterar(nova);
  }

  // ------------------------------------------------------------ geometria 3D

  protected async otimizar(): Promise<void> {
    const mol = this.moleculaCompleta();
    if (mol.atomos.length === 0 || this.otimizandoGeometria()) return;

    this.otimizandoGeometria.set(true);
    try {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      const resultado = otimizarGeometria(mol, this.geometria());
      this.geometriaManual.set({ assinatura: assinaturaTopologia(mol), geometria: resultado.geometria });
      const a = resultado.energiaInicial.toFixed(1);
      const b = resultado.energiaFinal.toFixed(1);
      this.mensagemOtimizacao.set(
        `Energia relativa ${a} → ${b} kcal/mol (campo de força simplificado, ${resultado.iteracoes} passos).`,
      );
    } finally {
      this.otimizandoGeometria.set(false);
    }
  }

  protected restaurarGeometria(): void {
    this.geometriaManual.set(null);
    this.mensagemOtimizacao.set(null);
  }

  // ------------------------------------------------------------ importação

  protected importarSmiles(): void {
    const r = moleculaDeSmiles(this.smilesEntrada());
    if (!r.ok) {
      this.erroImportacao.set(r.erro);
      return;
    }
    this.erroImportacao.set(null);
    this.substituirMolecula(r.molecula);
    this.geometriaManual.set(null);
    this.mensagemOtimizacao.set(null);
    this.modo.set('2d');
  }

  protected async importarArquivo(evento: Event): Promise<void> {
    const campo = evento.target as HTMLInputElement;
    const arquivo = campo.files?.[0];
    campo.value = '';
    if (!arquivo) return;
    const r = moleculaDeXyz(await arquivo.text());
    if (!r.ok) {
      this.erroImportacao.set(r.erro);
      return;
    }
    this.erroImportacao.set(null);
    this.substituirMolecula(r.molecula);
    const completa = completarHidrogenios(r.molecula);
    if (completa === r.molecula) {
      this.geometriaManual.set({ assinatura: assinaturaTopologia(completa), geometria: r.geometria });
    } else {
      this.geometriaManual.set(null);
    }
    this.mensagemOtimizacao.set(null);
    this.modo.set('2d');
    if (r.avisos.length) this.avisar(r.avisos.join(' '));
  }

  /** Troca a molécula inteira, centralizando-a na área de desenho. */
  private substituirMolecula(nova: Molecula): void {
    const centro = this.editor()?.centro() ?? { x: 420, y: 300 };
    this.registrarHistorico();
    this.aoAlterar({
      ...nova,
      atomos: nova.atomos.map((a) => ({ ...a, x: a.x + centro.x, y: a.y + centro.y })),
    });
  }

  protected aoEditarSmiles(evento: Event): void {
    this.smilesEntrada.set((evento.target as HTMLInputElement).value);
    this.erroImportacao.set(null);
  }

  // ------------------------------------------------------------ exportação

  private nomeBase(): string {
    return `molecula-${this.formula() || 'vazia'}`;
  }

  private geometriaParaExportar(): { molecula: Molecula; geometria: Geometria3D } {
    const molecula = this.moleculaCompleta();
    const manual = this.geometriaManual();
    const geometria =
      manual && manual.assinatura === assinaturaTopologia(molecula) ? manual.geometria : gerarGeometria3D(molecula);
    return { molecula, geometria };
  }

  protected baixarPdb(): void {
    const { molecula, geometria } = this.geometriaParaExportar();
    baixarTexto(`${this.nomeBase()}.pdb`, pdbDeMolecula(molecula, geometria, this.formula()), 'chemical/x-pdb');
    this.avisar('PDB salvo: abra o arquivo no QuteMol.');
  }

  protected baixarXyz(): void {
    const { molecula, geometria } = this.geometriaParaExportar();
    baixarTexto(`${this.nomeBase()}.xyz`, xyzDeMolecula(molecula, geometria, this.formula()), 'chemical/x-xyz');
  }

  protected baixarMol(): void {
    const { molecula, geometria } = this.geometriaParaExportar();
    baixarTexto(`${this.nomeBase()}.mol`, molDeMolecula(molecula, geometria, this.formula()), 'chemical/x-mdl-molfile');
  }

  protected baixarSmiles(): void {
    baixarTexto(`${this.nomeBase()}.smi`, `${this.smiles()}\n`);
  }

  protected async copiarSmiles(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.smiles());
      this.avisar('SMILES copiado.');
    } catch {
      this.avisar('Não foi possível copiar automaticamente. Selecione o texto e copie.');
    }
  }

  protected async baixarPng(): Promise<void> {
    if (this.vazia() || this.gerandoImagem()) return;
    this.gerandoImagem.set(true);
    try {
      let blob: Blob | null;
      if (this.modo() === '3d') {
        blob = (await this.visualizador()?.capturarPng(this.escalaImagem(), this.fundoImagem())) ?? null;
      } else {
        const { svg, largura, altura } = cenaParaSvg(
          construirCena2D(this.molecula(), this.estilo2d(), this.mostrarSimbolosNasBolas()),
          { fundo: this.fundoImagem(), escala: this.escalaImagem() },
        );
        blob = await svgParaPng(svg, largura, altura);
      }
      if (!blob) throw new Error('Imagem vazia.');
      baixarBlob(`${this.nomeBase()}-${this.modo()}.png`, blob);
    } catch {
      this.avisar('Não foi possível gerar o PNG.');
    } finally {
      this.gerandoImagem.set(false);
    }
  }

  // ------------------------------------------------------------ teclado

  protected aoTeclar(e: KeyboardEvent): void {
    const alvo = e.target as HTMLElement | null;
    if (alvo && (alvo.tagName === 'INPUT' || alvo.tagName === 'TEXTAREA' || alvo.isContentEditable)) return;
    if (this.tabelaAberta()) return;

    const tecla = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && tecla === 'z') {
      e.preventDefault();
      if (e.shiftKey) this.refazer();
      else this.desfazer();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && tecla === 'y') {
      e.preventDefault();
      this.refazer();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || this.modo() !== '2d') return;

    if (e.key === 'Escape') {
      this.ferramenta.set('desenhar');
      return;
    }
    const elemento = TECLAS_ELEMENTO[tecla];
    if (elemento) {
      this.escolherElemento(elemento);
      return;
    }
    const ferramenta = TECLAS_FERRAMENTA[tecla];
    if (ferramenta) {
      this.ferramenta.set(ferramenta);
      return;
    }
    if (tecla === '1' || tecla === '2' || tecla === '3') this.ordemSelecionada.set(Number(tecla) as OrdemLigacao);
  }

  protected modeloAtualId(): string | null {
    return this.ferramenta() === 'modelo' ? (this.modeloSelecionado()?.id ?? null) : null;
  }

}
