import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ISpectrum } from '../../../../interfaces/ISpectra';
import { getSpectralLinesUrl } from '../../../../core/api-urls';

@Injectable({ providedIn: 'root' })
export class DadosElementosService {
  constructor(private http: HttpClient) {}

  obterDadosEspectro(symbol: string): Observable<ISpectrum> {
    return this.http.get<ISpectrum>(getSpectralLinesUrl(symbol));
  }
}
