"""Génère app/public/data/foods.json à partir de la table CIQUAL (ANSES).

Usage (depuis n'importe quel dossier) :
    python data-pipeline/build_ciqual.py            # télécharge si absent, puis convertit
    python data-pipeline/build_ciqual.py --force    # retélécharge

Dépendance : openpyxl (pip install openpyxl).
Le fichier brut est placé dans data-pipeline/raw/ (données externes : jamais exécutées).

Format de sortie (compact) :
{
  "version": "CIQUAL 2025 (2025-11-03)",
  "source": "...",
  "license": "...",
  "groups": ["...", ...],
  "fields": ["code","name","group","kcal","protein","carbs","sugars","fat","satFat","fiber","salt"],
  "foods": [[code, name, groupIndex, kcal, protein, carbs, sugars, fat, satFat, fiber, salt], ...]
}
Valeurs pour 100 g ; null = donnée absente ("-"). Décodeur : app/src/data/ciqual.ts.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import unicodedata
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW_DIR = HERE / "raw"
OUT = HERE.parent / "app" / "public" / "data" / "foods.json"

# Page officielle : https://ciqual.anses.fr/#/cms/telechargement/node/20
CIQUAL_URL = (
    "https://ciqual.anses.fr/assets/cms-files/aa2f9d380409ae5a/"
    "Table_Ciqual_2025_FR_2025_11_03.xlsx"
)
CIQUAL_FILE = RAW_DIR / "Table_Ciqual_2025_FR_2025_11_03.xlsx"
VERSION = "CIQUAL 2025 (2025-11-03)"
SOURCE = (
    "Anses. 2025. Table de composition nutritionnelle des aliments Ciqual. "
    "https://ciqual.anses.fr/ (doi:10.57745/RDMHWY)"
)
LICENSE = "Licence Ouverte / Open Licence (Etalab) v2.0"

FIELDS = ["code", "name", "group", "kcal", "protein", "carbs", "sugars",
          "fat", "satFat", "fiber", "salt"]


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", s).strip().lower()


def download(force: bool) -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    if CIQUAL_FILE.exists() and not force:
        print(f"Déjà présent : {CIQUAL_FILE.name}")
        return
    print(f"Téléchargement {CIQUAL_URL}")
    req = urllib.request.Request(CIQUAL_URL, headers={"User-Agent": "DietAppli-data-pipeline/1.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        data = r.read()
    if not data.startswith(b"PK"):
        sys.exit("Erreur : le fichier téléchargé n'est pas un XLSX.")
    CIQUAL_FILE.write_bytes(data)
    print(f"  {len(data) / 1e6:.1f} Mo")


def parse_value(raw) -> float | None:
    """'12,3' -> 12.3 ; 'traces' / '< 0,5' -> 0 ; '-' / '' -> None."""
    if raw is None:
        return None
    if isinstance(raw, (int, float)):
        return round(float(raw), 1)
    s = str(raw).strip().lower().replace(" ", " ")
    if s in ("", "-", "nd", "n.d."):
        return None
    if s.startswith("trace") or s.startswith("<"):
        return 0.0
    s = s.replace(",", ".").replace(" ", "")
    try:
        return round(float(s), 1)
    except ValueError:
        return None


def find_col(headers: list[str], *needles: str) -> int:
    """Première colonne dont l'en-tête normalisé contient toutes les sous-chaînes."""
    for i, h in enumerate(headers):
        nh = norm(h)
        if all(n in nh for n in needles):
            return i
    raise KeyError(f"Colonne introuvable : {needles}")


def clean_num(v: float | None):
    if v is None:
        return None
    return int(v) if v == int(v) else v


def build() -> None:
    import openpyxl  # import tardif pour un message d'erreur clair

    wb = openpyxl.load_workbook(CIQUAL_FILE, read_only=True)
    ws = wb.worksheets[0]
    rows = ws.iter_rows(values_only=True)
    headers = [str(h or "") for h in next(rows)]

    c_grp = find_col(headers, "alim_grp_nom_fr")
    c_ssgrp = find_col(headers, "alim_ssgrp_nom_fr")
    c_code = headers.index("alim_code")
    c_name = headers.index("alim_nom_fr")
    c_kcal = find_col(headers, "1169", "kcal")
    c_prot = find_col(headers, "proteines", "6.25")
    c_prot_alt = find_col(headers, "proteines", "jones")
    c_carbs = find_col(headers, "glucides")
    c_fat = find_col(headers, "lipides")
    c_sugars = find_col(headers, "sucres")
    c_satfat = find_col(headers, "ag", "satures")
    c_fiber = find_col(headers, "fibres alimentaires")
    c_salt = find_col(headers, "sel")

    groups: list[str] = []
    gidx: dict[str, int] = {}
    foods = []
    skipped = 0
    for r in rows:
        code = str(r[c_code] or "").strip()
        name = str(r[c_name] or "").strip()
        kcal = parse_value(r[c_kcal])
        if not code or not name or kcal is None:
            skipped += 1
            continue
        ssgrp = str(r[c_ssgrp] or "").strip()
        grp = str(r[c_grp] or "").strip()
        group = ssgrp if ssgrp and ssgrp != "-" else (grp if grp and grp != "-" else "")
        if group:
            group = group[0].upper() + group[1:]
        if group not in gidx:
            gidx[group] = len(groups)
            groups.append(group)
        prot = parse_value(r[c_prot])
        if prot is None:
            prot = parse_value(r[c_prot_alt])
        foods.append([
            int(code) if code.isdigit() else code,
            name,
            gidx[group],
            clean_num(kcal),
            clean_num(prot),
            clean_num(parse_value(r[c_carbs])),
            clean_num(parse_value(r[c_sugars])),
            clean_num(parse_value(r[c_fat])),
            clean_num(parse_value(r[c_satfat])),
            clean_num(parse_value(r[c_fiber])),
            clean_num(parse_value(r[c_salt])),
        ])

    foods.sort(key=lambda f: norm(f[1]))
    out = {
        "version": VERSION,
        "source": SOURCE,
        "license": LICENSE,
        "groups": groups,
        "fields": FIELDS,
        "foods": foods,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    # une ligne par aliment : diff lisible, taille quasi identique
    text = text.replace(",[", ",\n[")
    OUT.write_text(text, encoding="utf-8")
    print(f"{len(foods)} aliments ({skipped} ignorés sans kcal), "
          f"{len(groups)} groupes -> {OUT} ({OUT.stat().st_size / 1024:.0f} Ko)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true", help="retélécharger le fichier brut")
    args = ap.parse_args()
    download(args.force)
    build()
