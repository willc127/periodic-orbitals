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

  protected readonly elementos = TODOS_ELEMENTOS.map((e) => ({
    ...e,
    fundo: misturar(e.cor, '#12131d', 0.62),
  }));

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
