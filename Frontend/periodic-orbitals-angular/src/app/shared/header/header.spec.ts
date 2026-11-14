import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Header } from './header.component';
import type { IElement } from '../../interfaces/IElement';

describe('Header', () => {
  let component: Header;
  let fixture: ComponentFixture<Header>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Header],
    }).compileComponents();

    fixture = TestBed.createComponent(Header);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('filters suggestions by element description', () => {
    const oxygen = createElement({
      nome: 'Oxigênio',
      simbolo: 'O',
      descricao: 'Essencial para a respiração.',
    });
    fixture.componentRef.setInput('elements', [
      oxygen,
      createElement({
        nome: 'Hidrogênio',
        simbolo: 'H',
        descricao: 'Elemento mais abundante do universo.',
      }),
    ]);
    fixture.detectChanges();

    component.myControl.setValue('RESPIRACAO');

    expect(component.filteredOptions()).toEqual([oxygen]);
  });

  it('shows only the matched description text and emits the selected element', () => {
    const oxygen = createElement({
      nome: 'Oxigênio',
      simbolo: 'O',
      descricao: 'Essencial para a respiração celular.',
    });
    let selected: IElement | undefined;
    component.elementSelected.subscribe((element) => (selected = element));
    component.myControl.setValue('RESPIRACAO');

    component.onOptionSelected(oxygen);

    expect(component.myControl.value).toBe('respiração');
    expect(selected).toBe(oxygen);
  });

  it('filters by element name and displays only the matched name', () => {
    const oxygen = createElement({ nome: 'Oxigênio', simbolo: 'O' });
    fixture.componentRef.setInput('elements', [oxygen]);
    fixture.detectChanges();
    component.myControl.setValue('OXIG');

    expect(component.filteredOptions()).toEqual([oxygen]);

    component.onOptionSelected(oxygen);

    expect(component.myControl.value).toBe('Oxig');
  });

  it('shows the matching word with one neighboring word on each side', () => {
    const hydrogen = createElement({
      nome: 'Hydrogen',
      simbolo: 'H',
      descricao: 'Colourless odourless gaseous chemical element. Present in water and organic compounds.',
    });
    fixture.componentRef.setInput('elements', [hydrogen]);
    fixture.detectChanges();
    component.myControl.setValue('water');

    expect(component.getOptionPreview(hydrogen)).toEqual({
      before: ' in ',
      match: 'water',
      after: ' and',
      startsWithEllipsis: true,
      endsWithEllipsis: true,
    });
  });
});

function createElement(overrides: Partial<IElement> = {}): IElement {
  return {
    simbolo: '',
    nome: '',
    numeroAtomico: 1,
    massaAtomica: 1,
    grupo: 1,
    serie: '',
    periodo: 1,
    configuracaoEletronica: '',
    abundanciaCrosta: 0,
    abundanciaMar: 0,
    densidade: 0,
    raioAtomico: 0,
    usos: '',
    eletronegatividade: 0,
    condutividadeTermica: 0,
    capacidadeCalorifica: 0,
    capacidadeCalorificaMolar: 0,
    radioativo: false,
    classeGeoquimica: '',
    calorEvaporacao: 0,
    calorFusao: 0,
    CAS: '',
    temperaturaFusao: 0,
    temperaturaEbulicao: 0,
    temperaturaCritica: 0,
    pressaoCritica: 0,
    fontes: '',
    descobridor: '',
    localDescoberta: '',
    anoDescoberta: 0,
    origemNome: '',
    tipo: '',
    protons: 0,
    neutrons: 0,
    ...overrides,
  };
}
