"""Exporta dados estáticos do backend para uso standalone do frontend (ex.: GitHub Pages)."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import cast

from mendeleev import element as mendeleev_element

REPO_ROOT = Path(__file__).resolve().parent.parent
ELEMENTS_BACKEND_DIR = REPO_ROOT / "Backend" / "elements-data"
FRONTEND_DATA_DIR = (
    REPO_ROOT / "Frontend" / "periodic-orbitals-angular" / "src" / "assets" / "data"
)

if str(ELEMENTS_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(ELEMENTS_BACKEND_DIR))

from isotopos_mendeleev import converter_isotopos_elemento
from schemas_isotopos import DadosIsotoposElemento
from services.elements import load_elements
from services.spectra import get_spectral_lines


def export_elements(output_dir: Path) -> list[dict[str, object]]:
    """Exporta elements-data.json com caminhos relativos para assets."""
    raw_elements = load_elements()
    exported: list[dict[str, object]] = []
    for item in raw_elements:
        entry = dict(item)
        image_path = entry.get("link_image")
        if isinstance(image_path, str) and image_path.startswith("/"):
            entry["link_image"] = image_path.lstrip("/")
        exported.append(entry)

    (output_dir / "elements-data.json").write_text(
        json.dumps(exported, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    return exported


def export_spectra(output_dir: Path, elements: list[dict[str, object]]) -> int:
    """Exporta um JSON de linhas espectrais por símbolo de elemento."""
    spectra_dir = output_dir / "spectra"
    spectra_dir.mkdir(parents=True, exist_ok=True)
    count = 0
    for element in elements:
        symbol = str(element["symbol"])
        payload = {
            "symbol": symbol,
            "spectral_lines": get_spectral_lines(symbol),
        }
        (spectra_dir / f"{symbol}.json").write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )
        count += 1
    return count


def export_isotopes(output_dir: Path) -> int:
    """Exporta os isótopos relevantes dos elementos 1 a 118."""
    isotopes_dir = output_dir / "isotopos"
    isotopes_dir.mkdir(parents=True, exist_ok=True)
    count = 0
    for atomic_number in range(1, 119):
        el = mendeleev_element(atomic_number)
        symbol = cast(str, el.symbol)
        name = cast(str, el.name)
        isotopes = converter_isotopos_elemento(
            el.isotopes, symbol, apenas_relevantes=True
        )
        dados = DadosIsotoposElemento(
            numeroAtomico=cast(int, el.atomic_number),
            simboloElemento=symbol,
            nomeElemento=name,
            isotopos=isotopes,
        )
        (isotopes_dir / f"{atomic_number}.json").write_text(
            dados.model_dump_json(),
            encoding="utf-8",
        )
        count += 1
    return count


def main() -> None:
    FRONTEND_DATA_DIR.mkdir(parents=True, exist_ok=True)
    elements = export_elements(FRONTEND_DATA_DIR)
    spectra_count = export_spectra(FRONTEND_DATA_DIR, elements)
    isotopes_count = export_isotopes(FRONTEND_DATA_DIR)
    print(
        f"Exportados {len(elements)} elementos, "
        f"{spectra_count} espectros e {isotopes_count} conjuntos de isotopos "
        f"em {FRONTEND_DATA_DIR}"
    )


if __name__ == "__main__":
    main()
