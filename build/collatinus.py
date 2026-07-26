"""Read Collatinus data files (lemmes.la, modeles.la).

Collatinus is GPL v2+. These files are BUILD-TIME INPUTS ONLY and are never
redistributed in the app. They supply an independent record of each lemma's
gender, genitive, principal parts, vowel quantities and LASLA frequency, used
to cross-check the DCC parse.

lemmes.la line format (pipe separated, '!' comments):
    lemma[=alt]|model|stem2|stem3|morph_info|lasla_count

    accĭpĭo=āccĭpĭo|capio|āccēp|āccēpt|is, ere, cepi, ceptum|1826
    ăcĭēs|dies|||ei, f.|654
    rex=rēx|miles|rēg||regis, m.|2196

Collatinus writes u for v and i for j (ciuis = cīvis), and marks BOTH macrons
(long) and breves (short). DCC marks only macrons. So joins are done on a
fully de-diacriticked, u/v- and i/j-folded key.
"""

import re
import unicodedata
from pathlib import Path

SOURCES = Path(__file__).parent / "sources"

# Long marks we keep; breves we discard when comparing to DCC, which does not use them.
BREVES = "ăĕĭŏŭў̆"
MACRONS = "āēīōūȳĀĒĪŌŪȲ"


def strip_all_diacritics(s: str) -> str:
    """Remove every combining mark. 'āccĭpĭo' -> 'accipio'."""
    return "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c))


def strip_breves_keep_macrons(s: str) -> str:
    """Drop short marks, keep long marks. 'āccĭpĭo' -> 'āccipio'.

    This is the form comparable with DCC's convention, which marks long vowels
    only and leaves short vowels bare.
    """
    out = []
    for ch in unicodedata.normalize("NFD", s):
        if unicodedata.combining(ch):
            # U+0304 combining macron is kept; U+0306 combining breve is dropped.
            if ch == "̄":
                out.append(ch)
            continue
        out.append(ch)
    return unicodedata.normalize("NFC", "".join(out))


def joinkey(s: str) -> str:
    """Normalised key for joining Collatinus to DCC.

    Strips all diacritics, lowercases, folds v->u and j->i, drops anything else.
    'cīvis' -> 'ciuis', Collatinus 'ciuis' -> 'ciuis'.
    """
    s = strip_all_diacritics(s).lower()
    s = s.replace("v", "u").replace("j", "i")
    return re.sub(r"[^a-z]", "", s)


def load_lemmes(path: Path | None = None) -> dict[str, list[dict]]:
    """Parse lemmes.la into {joinkey: [entry, ...]}.

    A key can hold several entries (adeo the verb and adeo the adverb), so the
    caller disambiguates using part of speech.
    """
    path = path or SOURCES / "lemmes.la"
    by_key: dict[str, list[dict]] = {}
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("!"):
            continue
        fields = line.split("|")
        if len(fields) < 6:
            continue
        lemma_field, model, stem2, stem3, morph, freq = fields[:6]
        # 'accĭpĭo=āccĭpĭo': the form before '=' carries vowel quantities, the
        # form after adds POSITIONAL (metrical) length, where a short vowel in a
        # closed syllable is written long. The two conventions disagree, so
        # neither is treated as an authority on macrons. DCC is the macron
        # authority for display; Collatinus is used for gender, genitive,
        # principal parts, inflection model and frequency, which are unambiguous.
        if "=" in lemma_field:
            plain, metrical = lemma_field.split("=", 1)
        else:
            plain = metrical = lemma_field
        try:
            lasla = int(freq)
        except ValueError:
            lasla = 0
        entry = {
            "lemma": plain,
            "metrical": metrical,
            "macronised": strip_breves_keep_macrons(plain),
            "model": model,
            "stem2": stem2,
            "stem3": stem3,
            "morph": morph.strip(),
            "lasla": lasla,
        }
        by_key.setdefault(joinkey(plain), []).append(entry)
    return by_key


# Collatinus morph_info tails that identify gender, e.g. 'ei, f.' / 'regis, m.'
_GENDER_RE = re.compile(r"\b([mfnc])\.")


def gender_of(entry: dict) -> str | None:
    m = _GENDER_RE.search(entry["morph"])
    return m.group(1) if m else None


def genitive_of(entry: dict) -> str | None:
    """First comma-separated token of morph_info, for nouns: 'ei, f.' -> 'ei'."""
    head = entry["morph"].split(",")[0].strip()
    if not head or _GENDER_RE.fullmatch(head + "."):
        return None
    return head or None


def load_modeles(path: Path | None = None) -> dict[str, dict]:
    """Parse modeles.la into {model_name: {...}}.

    Grammar (see the file's own header):
        modele:<name>
        pos:<one of n a m p d v>
        R:<n>:<chars_to_drop>,<chars_to_add>   stem construction
        R:<n>:K                                stem == canonical form
        R:<n>:-                                stem only if given in lemmes.la
        des:<slot_range>:<stem_no>:<endings>   ';'-separated, ','-separated variants
        pere:<name>                            inherit from another model
        abs:<slots>                            slots that do not exist

    Endings carry full vowel quantities: 'āmŭs', 'ābāmŭs', 'ērūnt'.
    """
    path = path or SOURCES / "modeles.la"
    models: dict[str, dict] = {}
    cur: dict | None = None
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("!"):
            continue
        key, _, val = line.partition(":")
        key = key.strip()
        if key == "modele":
            cur = {"name": val.strip(), "pos": None, "R": {}, "des": [],
                   "pere": None, "abs": [], "suf": [], "sufd": []}
            models[val.strip()] = cur
            continue
        if cur is None:
            continue
        if key == "pos":
            cur["pos"] = val.strip()
        elif key == "pere":
            cur["pere"] = val.strip()
        elif key == "R":
            num, _, spec = val.partition(":")
            cur["R"][num.strip()] = spec.strip()
        elif key == "des":
            rng, _, rest = val.partition(":")
            stem_no, _, endings = rest.partition(":")
            cur["des"].append({
                "range": rng.strip(),
                "stem": stem_no.strip(),
                "endings": endings.strip(),
            })
        elif key == "abs":
            cur["abs"].append(val.strip())
        elif key in ("suf", "sufd"):
            cur[key].append(val.strip())
    return models


# Latin prefixes assimilate to the following consonant. DCC writes the
# assimilated form (afferō, afficiō), Collatinus the unassimilated one
# (adfero, adficio), so joins try to undo the assimilation.
ASSIMILATIONS = [
    ("acc", "adc"), ("aff", "adf"), ("agg", "adg"), ("all", "adl"),
    ("ann", "adn"), ("app", "adp"), ("arr", "adr"), ("ass", "ads"),
    ("att", "adt"), ("coll", "conl"), ("comm", "conm"), ("corr", "conr"),
    ("eff", "exf"), ("ill", "inl"), ("imm", "inm"), ("imp", "inp"),
    ("irr", "inr"), ("occ", "obc"), ("off", "obf"), ("opp", "obp"),
    ("succ", "subc"), ("suff", "subf"), ("sugg", "subg"), ("supp", "subp"),
    ("summ", "subm"), ("surr", "subr"),
]

# A few lemmas are simply cited under a different head form. Each is checked
# by hand rather than inferred, since a wrong guess here silently attaches the
# morphology of an unrelated word.
ALIASES = {
    "oportet": "oporteo",   # Collatinus heads defective verbs at the 1sg
    "coepi": "coepio",      # likewise, though only perfect forms exist
}


def join_candidates(lemma: str) -> list[str]:
    """Every key worth trying when joining a DCC lemma to Collatinus."""
    base = joinkey(lemma)
    out = [base]
    if base in ALIASES:
        out.append(ALIASES[base])
    for assimilated, plain in ASSIMILATIONS:
        if base.startswith(assimilated):
            out.append(plain + base[len(assimilated):])
    return out


def model_pos(models: dict[str, dict], name: str, _depth: int = 0) -> str | None:
    """POS char of a model, following 'pere' inheritance."""
    m = models.get(name)
    if not m or _depth > 8:
        return None
    if m["pos"]:
        return m["pos"]
    return model_pos(models, m["pere"], _depth + 1) if m["pere"] else None


def pick(entries: list[dict], models: dict[str, dict], want_pos: str | None) -> dict | None:
    """Choose the best Collatinus entry for a DCC word.

    Prefers a matching part of speech, then a common noun over a proper one
    (Collatinus lists 'Rex' the name beside 'rex' the noun), then the highest
    LASLA count, which is the entry a learner will actually meet.
    """
    if not entries:
        return None
    cands = entries
    if want_pos:
        typed = [e for e in cands if model_pos(models, e["model"]) == want_pos]
        if typed:
            cands = typed
    common = [e for e in cands if not e["lemma"][:1].isupper()]
    if common:
        cands = common
    return max(cands, key=lambda e: e["lasla"])


if __name__ == "__main__":
    lem = load_lemmes()
    mod = load_modeles()
    print(f"lemmes.la : {sum(len(v) for v in lem.values())} entries, {len(lem)} join keys")
    print(f"modeles.la: {len(mod)} models")
    for probe in ("accipio", "acies", "rex", "ciuis", "bellum"):
        entries = lem.get(probe, [])
        for e in entries:
            print(f"  {probe:10s} -> {e['macronised']:14s} model={e['model']:10s} "
                  f"morph={e['morph']!r:24s} lasla={e['lasla']}")
