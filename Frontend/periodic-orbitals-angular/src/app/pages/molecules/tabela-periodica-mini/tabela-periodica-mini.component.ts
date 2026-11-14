import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  input,
  output,
  viewChild,
} from '@angular/core';
import { TODOS_ELEMENTOS, misturar } from '../elementos-molecula';
import { SimboloElemento } from '../molecula.models';

const CORES_FAMILIA: Readonly<Record<string, string>> = {
  hidrogenio: '#a8d8ea',
  gasNobre: '#ff00aa',
  metalAlcalino: '#ff6b35',
  metalAlcalinoTerroso: '#f4a900',
  metalTransicao: '#354782',
  metaloide: '#1d584f',
  ametal: '#6c6a27',
  metalPosTransicao: '#3aafa9',
  halogenio: '#553179',
  lantanideo: '#84562b',
  actinideo: '#8ef876',
};

const ELEMENTOS_POR_FAMILIA: Readonly<Record<string, ReadonlySet<number>>> = {
  gasNobre: new Set([2, 10, 18, 36, 54, 86, 118]),
  metalAlcalino: new Set([3, 11, 19, 37, 55, 87]),
  metalAlcalinoTerroso: new Set([4, 12, 20, 38, 56, 88]),
  metaloide: new Set([5, 14, 32, 33, 51, 52, 84]),
  ametal: new Set([6, 7, 8, 15, 16, 34]),
  halogenio: new Set([9, 17, 35, 53, 85, 117]),
  metalPosTransicao: new Set([13, 31, 49, 50, 81, 82, 83, 113, 114, 115, 116]),
  lantanideo: new Set(Array.from({ length: 15 }, (_, i) => i + 57)),
  actinideo: new Set(Array.from({ length: 15 }, (_, i) => i + 89)),
  metalTransicao: new Set([
    ...Array.from({ length: 10 }, (_, i) => i + 21),
    ...Array.from({ length: 10 }, (_, i) => i + 39),
    ...Array.from({ length: 9 }, (_, i) => i + 72),
    ...Array.from({ length: 9 }, (_, i) => i + 104),
  ]),
};

function corDaFamilia(numeroAtomico: number): string {
  if (numeroAtomico === 1) return CORES_FAMILIA['hidrogenio'];
  for (const [familia, elementos] of Object.entries(ELEMENTOS_POR_FAMILIA)) {
    if (elementos.has(numeroAtomico)) return CORES_FAMILIA[familia];
  }
  return '#84562b';
}

/** Mini tabela periódica para escolher qualquer um dos 118 elementos. */
@Component({
  selector: 'app-tabela-periodica-mini',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tabela-periodica-mini.component.html',
  styleUrl: './tabela-periodica-mini.component.scss',
  host: { '(document:keydown.escape)': 'fechar.emit()' },
})
export class TabelaPeriodicaMiniComponent {
  readonly selecionado = input<SimboloElemento | null>(null);
  /** Elementos que já estão na paleta (ficam com uma marca). */
  readonly naPaleta = input<readonly SimboloElemento[]>([]);

  readonly escolher = output<SimboloElemento>();
  readonly fechar = output<void>();

  private readonly painel = viewChild.required<ElementRef<HTMLElement>>('painel');

  protected readonly elementos = TODOS_ELEMENTOS.map((e) => {
    const cor = corDaFamilia(e.numeroAtomico);
    return {
      ...e,
      cor,
      fundo: misturar(cor, '#12131d', 0.62),
    };
  });

  constructor() {
    afterNextRender(() => this.painel().nativeElement.focus());
  }

  protected fecharPeloFundo(evento: MouseEvent): void {
    if (evento.target === evento.currentTarget) this.fechar.emit();
  }

  protected estaNaPaleta(simbolo: string): boolean {
    return this.naPaleta().includes(simbolo);
  }
}
