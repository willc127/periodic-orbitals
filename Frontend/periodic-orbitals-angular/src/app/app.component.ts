import { Component, signal } from '@angular/core';
import { Header } from './shared/header/header.component';
import { Footer } from './shared/footer/footer.component';
import { PeriodicTable } from './pages/periodic-table/periodic-table.component';
import { GraphicsComponent } from './pages/graphics/graphics.component';
import { ConstrutorMoleculasComponent } from './pages/molecules/construtor-moleculas.component';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import type { IElement } from './interfaces/IElement';
import { ModalPeriodicTable } from './pages/periodic-table/modal-periodic-table/modal-periodic-table.component';
@Component({
  selector: 'app-root',
  imports: [
    Header,
    Footer,
    PeriodicTable,
    GraphicsComponent,
    ConstrutorMoleculasComponent,
    MatDialogModule,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class AppComponent {
  protected readonly title = signal('periodic-orbitals-angular');
  protected readonly activeView = signal<
    'padrao' | 'graficos' | 'molecula'
  >('padrao');
  readonly elements = signal<IElement[]>([]);

  constructor(private readonly dialog: MatDialog) {}

  onViewChange(view: 'padrao' | 'graficos' | 'molecula'): void {
    this.activeView.set(view);
  }

  onElementSelected(element: IElement): void {
    this.dialog.open(ModalPeriodicTable, {
      data: element,
      panelClass: 'modal-periodic-table-panel',
      width: '1500px',
      height: '1000px',
      maxWidth: '90vw',
      maxHeight: '90vh',
    });
  }
}
