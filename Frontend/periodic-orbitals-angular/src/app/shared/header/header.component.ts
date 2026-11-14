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
        ? this.findElementMatch(value, this.searchValue())
        : '';

  onOptionSelected(element: IElement): void {
    const matchedText = this.findElementMatch(element, this.searchValue());
    this.myControl.setValue(matchedText);
    this.elementSelected.emit(element);
  }

  getOptionPreview(element: IElement): SearchPreview | null {
    const query = this.searchValue().trim();
    const description = element.descricao ?? '';
    const descriptionRange = this.findMatchRange(description, query);
    const text = descriptionRange ? description : element.nome;
    const range = descriptionRange ?? this.findMatchRange(element.nome, query);

    if (!range) {
      return null;
    }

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

    return this.elements().filter(
      (element) =>
        element.numeroAtomico !== null &&
        (this.normalize(element.nome).includes(filterValue) ||
          this.normalize(element.descricao ?? '').includes(filterValue)),
    );
  }

  private normalize(value: string): string {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  private findMatch(description: string, query: string): string {
    const range = this.findMatchRange(description, query);
    return range ? description.slice(range.start, range.end) : '';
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

      if (
        normalizedCharacter.length > 0 &&
        matchEnd <= nextNormalizedOffset
      ) {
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

  private findElementMatch(element: IElement, query: string): string {
    return (
      this.findMatch(element.nome, query) ||
      this.findMatch(element.descricao ?? '', query)
    );
  }
}
