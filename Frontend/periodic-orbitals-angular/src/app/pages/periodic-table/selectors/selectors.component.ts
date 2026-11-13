import { Component, output } from '@angular/core';
import { TemperatureSelector } from './temperature-selector/temperature-selector.component';


@Component({
  selector: 'app-selectors',
  imports: [TemperatureSelector],
  templateUrl: './selectors.component.html',
  styleUrl: './selectors.component.scss',
})
export class SelectorsComponent {
  hoverCategoria = output<string | null>();

  listaEsquerda = [
    { tipo: 'Metal alcalino', cor: '#FF8439', classe: 'Alkali-Metal' },
    { tipo: 'Metal alcalino-terroso', cor: '#FFD400', classe: 'Alkaline-Earth-Metal' },
    { tipo: 'Metal de transição', cor: '#354782', classe: 'Transition-Metal' },
    { tipo: 'Lantanídeos', cor: '#AA6B30', classe: 'Lanthanide' },
    { tipo: 'Actinídeos', cor: '#ACFF8B', classe: 'Actinide' },
  ];
  
  listaDireita = [
    { tipo: 'Semimetal', cor: '#1F7063', classe: 'Metalloid' },
    { tipo: 'Metal de pós-transição', cor: '#3DDED6', classe: 'Poor-Metal' },
    { tipo: 'Não-metal', cor: '#888529', classe: 'Nonmetal' },
    { tipo: 'Halogênio', cor: '#6D3C9F', classe: 'Halogen' },
    { tipo: 'Gás nobre', cor: '#FF00AA', classe: 'Noble-Gas' },
  ];
}
