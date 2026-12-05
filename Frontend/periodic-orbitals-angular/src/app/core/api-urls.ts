import { environment } from '../../environments/environment';

export function getElementsDataUrl(): string {
  return environment.useStaticData
    ? 'assets/data/elements-data.json'
    : `${environment.apiBaseUrl}/elements-data`;
}

export function getSpectralLinesUrl(symbol: string): string {
  const normalizedSymbol = symbol.trim();
  return environment.useStaticData
    ? `assets/data/spectra/${normalizedSymbol}.json`
    : `${environment.apiBaseUrl}/elements-data/${normalizedSymbol}/spectral_lines`;
}

export function getIsotopesUrl(atomicNumber: number): string {
  return environment.useStaticData
    ? `assets/data/isotopos/${atomicNumber}.json`
    : `${environment.apiBaseUrl}/api/elementos/${atomicNumber}/isotopos`;
}
