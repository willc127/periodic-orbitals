// dados.service.ts
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { IElement } from '../../interfaces/IElement';
import { getElementsDataUrl } from '../../core/api-urls';

@Injectable({ providedIn: 'root' })
export class DadosElementosService {

  constructor(private http: HttpClient) {}

  obterDados(): Observable<IElement[]> {
    return this.http.get<IElement[]>(getElementsDataUrl());
  }
}
