import {
  Component,
  ViewEncapsulation,
  computed,
  input,
  output,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { AtomAnimation } from './atom-animation/atom-animation.component';
import { ButtonTogglePrincipal } from './button-toggle-principal/button-toggle-principal.component';
import { toSignal } from '@angular/core/rxjs-interop';
import type { IElement } from '../../interfaces/IElement';
import { filter, startWith } from 'rxjs';

interface SearchPreview {
  fieldLabel: string | null;
  before: string;
  match: string;
  after: string;
  startsWithEllipsis: boolean;
  endsWithEllipsis: boolean;
}

@Component({
  selector: 'app-header',
  imports: [
    AtomAnimation,
    MatFormFieldModule,
    MatInputModule,
    MatAutocompleteModule,
    ReactiveFormsModule,
    ButtonTogglePrincipal,
  ],
  templateUrl: './header.html',
  styleUrl: './header.scss',
  encapsulation: ViewEncapsulation.None,
})
export class Header {
  readonly elements = input<IElement[]>([]);
  readonly myControl = new FormControl<string | IElement>('', {
    nonNullable: true,
  });
  private readonly searchValue = toSignal<string>(
    this.myControl.valueChanges.pipe(
      filter((value): value is string => typeof value === 'string'),
      startWith(''),
    ),
    { requireSync: true },
  );
  readonly filteredOptions = computed(() =>
    this.filterOptions(this.searchValue()),
  );

  viewChanged = output<'padrao' | 'graficos' | 'molecula'>();
  elementSelected = output<IElement>();

  readonly displayElement = (value: string | IElement | null): string =>
    typeof value === 'string'
      ? value
      : value
        ? this.getOptionPreview(value)?.match ?? ''
        : '';

  onOptionSelected(element: IElement): void {
    const matchedText = this.getOptionPreview(element)?.match ?? '';
    this.myControl.setValue(matchedText);
    this.elementSelected.emit(element);
  }

  getOptionPreview(element: IElement): SearchPreview | null {
    const query = this.searchValue().trim();
    const fields: { label: string | null; value: string }[] = [
      { label: null, value: element.simbolo },
      { label: null, value: element.nome },
      { label: 'Descobridor', value: element.descobridor },
      { label: 'Local de Descoberta', value: element.localDescoberta },
      { label: 'Número CAS', value: element.CAS },
      { label: null, value: element.descricao ?? '' },
      { label: 'Usos', value: element.usos },
      { label: 'Classe Geoquímica', value: element.classeGeoquimica },
      { label: 'Origem do nome', value: element.origemNome },
      { label: 'Fontes', value: element.fontes },
    ];
    const matchedField = fields
      .map((field) => ({
        ...field,
        range: this.findMatchRange(field.value, query),
      }))
      .find((field) => field.range !== null);
    if (!matchedField?.range) return null;

    const { value: text, range } = matchedField;
    const words = [...text.matchAll(/\S+/g)];
    const previousWord = words
      .filter((word) => (word.index ?? 0) + word[0].length <= range.start)
      .at(-1);
    const nextWord = words.find((word) => (word.index ?? 0) >= range.end);
    const start = previousWord?.index ?? range.start;
    const end = nextWord
      ? (nextWord.index ?? 0) + nextWord[0].length
      : range.end;

    return {
      fieldLabel: matchedField.label,
      before: text.slice(start, range.start),
      match: text.slice(range.start, range.end),
      after: text.slice(range.end, end),
      startsWithEllipsis: start > 0,
      endsWithEllipsis: end < text.length,
    };
  }

  private filterOptions(value: string | IElement): IElement[] {
    if (typeof value !== 'string' || !value.trim()) {
      return [];
    }

    const filterValue = this.normalize(value.trim());

    return this.elements()
      .filter(
        (element) =>
          element.numeroAtomico !== null &&
          (this.normalize(element.nome).includes(filterValue) ||
            this.normalize(element.simbolo).includes(filterValue) ||
            this.normalize(element.usos).includes(filterValue) ||
            this.normalize(element.descobridor).includes(filterValue) ||
            this.normalize(element.localDescoberta).includes(filterValue) ||
            this.normalize(element.classeGeoquimica).includes(filterValue) ||
            this.normalize(element.origemNome).includes(filterValue) ||
            this.normalize(element.fontes).includes(filterValue) ||
            this.normalize(element.CAS).includes(filterValue) ||
            this.normalize(element.descricao ?? '').includes(filterValue)),
      )
      .sort(
        (left, right) =>
          this.getMatchPriority(left, filterValue) -
          this.getMatchPriority(right, filterValue),
      );
  }

  private getMatchPriority(element: IElement, query: string): number {
    const symbol = this.normalize(element.simbolo);
    const name = this.normalize(element.nome);

    if (symbol === query) return 0;
    if (symbol.startsWith(query)) return 1;
    if (name === query) return 2;
    if (name.startsWith(query)) return 3;
    if (name.includes(query)) return 4;
    return 5;
  }

  private normalize(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  private findMatchRange(
    text: string,
    query: string,
  ): { start: number; end: number } | null {
    const normalizedQuery = this.normalize(query.trim());
    if (!normalizedQuery) {
      return null;
    }

    const matchStart = this.normalize(text).indexOf(normalizedQuery);
    if (matchStart < 0) {
      return null;
    }

    const matchEnd = matchStart + normalizedQuery.length;
    let normalizedOffset = 0;
    let originalStart = -1;
    let originalEnd = -1;
    let originalOffset = 0;

    for (const character of text) {
      const normalizedCharacter = this.normalize(character);
      const nextNormalizedOffset =
        normalizedOffset + normalizedCharacter.length;

      if (
        originalStart < 0 &&
        normalizedCharacter.length > 0 &&
        matchStart < nextNormalizedOffset
      ) {
        originalStart = originalOffset;
      }

      if (normalizedCharacter.length > 0 && matchEnd <= nextNormalizedOffset) {
        originalEnd = originalOffset + character.length;
        break;
      }

      normalizedOffset = nextNormalizedOffset;
      originalOffset += character.length;
    }

    return originalStart >= 0 && originalEnd >= originalStart
      ? { start: originalStart, end: originalEnd }
      : null;
  }

}
