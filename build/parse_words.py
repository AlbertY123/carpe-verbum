"""Parse the DCC Core Latin CSV into the app's words.json.

Source: Dickinson College Commentaries Latin Core Vocabulary, 997 lemmas,
CC BY-SA 3.0, compiled by Christopher Francese and Meghan Reedy from the
Diederich and LASLA data. https://dcc.dickinson.edu/latin-core-list.csv

The CSV packs several facts into one Headword string, so this module's job is
to take it apart and then prove it took it apart correctly.

On expanding abbreviated forms, and why this module does not:

DCC abbreviates with two incompatible conventions.

    prefix retention     accēdō -cēdere   ->  ac + cēdere   = accēdere
    ending substitution  adversus -a -um  ->  advers + a    = adversa

No single rule separates them, and guessing wrong silently produces a
plausible but non-existent Latin word, which is the exact failure this build
exists to prevent. Collatinus records full stems and principal parts for these
lemmas unambiguously, so expansion is deferred to the phase that loads the
Collatinus inflection models and is done from that source instead of being
reverse-engineered from an abbreviation.

So phase 1 stores abbreviated forms exactly as DCC wrote them, and verifies
what it can actually prove: that splitting the Headword loses nothing. The
seam is exact string reconstruction, and it is expected to reach zero flags.

Headword shapes, dispatched on the Part of Speech column:

    Verb        accipiō -cipere -cēpī -ceptum     principal parts, abbreviated
    Verb        absum abesse āfuī                 principal parts, written out
    Noun        aciēs -ēī f.                      genitive + gender
    Noun        vulgus -ī n. and m.               two genders
    Adjective   adversus -a -um                   1st/2nd declension
    Adjective   ācer ācris ācre                   3rd declension, three endings
    Adjective   praesēns -ntis                    3rd declension, one ending
    Particle    ā ab abs                          alternative forms
    Particle    ex, ē                             alternative forms, comma split
    Pronoun     quisquam quicquam/quidquam        slash variants
"""

import csv
import json
import re
import unicodedata
from pathlib import Path

import collatinus

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "build" / "sources"
REPORTS = ROOT / "reports"


def strip_macrons(s: str) -> str:
    """NFD decompose, drop combining marks, recompose.

    Replaces the previous app's hand-maintained 16-entry lookup table, which
    silently missed several characters.
    """
    return "".join(
        c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c)
    )


# ------------------------------------------------------------ part of speech

def classify(pos: str) -> tuple[str, str | None]:
    """'Verb: 3rd Conjugation -iō' -> ('verb', '3io'). Returns (class, subclass)."""
    head = pos.split(":")[0].strip().lower()
    tail = pos.split(":")[1].strip() if ":" in pos else ""
    if head == "noun":
        m = re.match(r"(\d)\w*\s+Declension", tail)
        if m:
            return "noun", m.group(1)
        return "noun", "indecl" if "Indeclinable" in tail else None
    if head == "verb":
        for marker, code in (("Irregular", "irreg"), ("Deponent", "dep"),
                             ("Impersonal", "impers")):
            if marker in tail:
                return "verb", code
        m = re.match(r"(\d)\w*\s+Conjugation", tail)
        if m:
            return "verb", m.group(1) + ("io" if "-iō" in tail else "")
        return "verb", None
    if head == "adjective":
        for marker, code in (("Numeral", "num"), ("Indeclinable", "indecl"),
                             ("3rd", "3")):
            if marker in tail:
                return "adj", code
        return "adj", "12"
    return head, None


# Collatinus POS char, for picking the right cross-check entry.
CL_POS = {"noun": "n", "verb": "v", "adj": "a", "adverb": "d", "pronoun": "p"}


# ------------------------------------------------------------- definitions

PAREN = re.compile(r"\(([^)]*)\)")          # '(+abl.)', '(adv.)'
XREF = re.compile(r"→\s*(\S+)")             # '; → atque'


# Register and grammar labels DCC drops inline, which are notes rather than
# part of any gloss: 'interr. how many times?', '(comp.) propior'.
LABELS = re.compile(
    r"\b(interr|rel|indef|demonstr|adv|prep|conj|comp|superl|pl|sg|abbrev)\.\s*",
    re.I,
)

# A gloss this long is a description of usage, not something a player could
# ever type as an answer.
MAX_ANSWER = 45


def split_definition(defn: str, headword: str, lemma: str
                     ) -> tuple[list[str], list[str], str | None]:
    """Split a DCC definition into (accepted answers, hints, cross reference).

    This is the single thing most likely to make the app mark a correct answer
    wrong, so it is deliberately conservative. Anything that is not plainly an
    English gloss becomes a HINT, shown to the player but never handed to the
    grader.

    Rejected as answers, each for a reason found in the real data:

      parentheticals      'from, by (+abl.)'      -> hint '+abl.'
      usage examples      'simul ac, as soon as'  -> hint, since simul ac is
                                                     Latin, not an English gloss
      Latin leakage       'prope ... (comp.) propior, (superl.) proximus'
                                                  -> propior and proximus are
                                                     Latin forms of the headword
      descriptions        'interrogative particle attached to the emphatic
                           word in a question'    -> too long to be an answer
      register labels     'interr. how many times?' -> label stripped

    Questions and exclamations are split on '?' and '!' as well as on ',' and
    ';', because DCC runs them together: 'how much? how greatly? as much as'.
    """
    hints: list[str] = []
    xref = None

    m = XREF.search(defn)
    if m:
        xref = m.group(1)
        defn = XREF.sub("", defn)

    def take_paren(match: re.Match) -> str:
        body = match.group(1).strip()
        if body:
            hints.append(body)
        return " "

    # '(comp.) propior' and '(superl.) proximus' introduce a LATIN form of the
    # headword. These are caught positionally, by the label that precedes them,
    # because there is no way to tell propior from an English word by shape.
    #
    # This must not be done by stem similarity. An earlier attempt rejected any
    # candidate sharing a four-letter stem with the headword, which threw away
    # the correct answer for colour, consul, fortune, nature, poet, victory,
    # legion, senate, move, human and parent. Cognates are the single most
    # common shape of a right answer in Latin, not a sign of contamination.
    def take_degree(match: re.Match) -> str:
        hints.append(f"{match.group(1).lower()}. {match.group(2).strip(',;')}")
        return " "

    defn = re.sub(r"\((comp|superl)\.\)\s*(\S+)", take_degree, defn)
    defn = PAREN.sub(take_paren, defn)

    # A Latin form of this very word must never become an English answer.
    latin = {strip_macrons(t).lower().strip("(),/.") for t in headword.split()}
    latin |= {strip_macrons(lemma).lower()}
    latin.discard("")

    def is_latin(candidate: str) -> bool:
        return strip_macrons(candidate).lower().strip() in latin

    answers: list[str] = []
    latin_rejects: list[str] = []
    for chunk in defn.split(";"):
        chunk = chunk.strip().strip(",").strip()
        if not chunk:
            continue
        # 'utrum ... an: whether ... or' and 'sīc ... ut: in the same way as'
        # are constructions, not glosses.
        if ":" in chunk or "..." in chunk:
            hints.append(collapse(chunk))
            continue
        # 'simul ac, as soon as' quotes the headword inside a phrase, so the
        # whole chunk is an example of usage.
        first = chunk.split(",")[0].strip()
        if " " in first and any(
            re.search(rf"\b{re.escape(w)}\b", strip_macrons(first).lower())
            for w in latin if len(w) > 1
        ):
            hints.append(collapse(chunk))
            continue

        for part in re.split(r"[,?!]", chunk):
            part = collapse(LABELS.sub("", part))
            if not part:
                continue
            if len(part) > MAX_ANSWER:
                hints.append(part)
                continue
            if is_latin(part):
                latin_rejects.append(part)
                continue
            answers.append(part)

    # Latin and English are sometimes the same string: color, honor, error.
    # The filter exists to stop 'prope' being an answer for prope when real
    # glosses exist alongside it, not to leave a word ungradeable, so a reject
    # is restored whenever it is all there is.
    if not answers and latin_rejects:
        answers = latin_rejects
    else:
        hints.extend(latin_rejects)

    seen, unique = set(), []
    for a in answers:
        k = a.lower()
        if k not in seen:
            seen.add(k)
            unique.append(a)
    return unique, hints, xref


def collapse(s: str) -> str:
    """Squeeze runs of whitespace, which paren removal leaves behind."""
    return re.sub(r"\s+", " ", s).strip().strip(",").strip()


# ------------------------------------------------------------- headword split

# Gender tails come in several shapes, and the trailing matter after them
# varies too, so the pattern captures the separator and any suffix in order to
# put back exactly what DCC wrote.
#
#     aciēs -ēī f.                genitive + gender
#     canis -is m./f.             two genders, slash separated
#     vulgus -ī n. and m.         two genders, spelled out
#     arma -ōrum n. pl.           plural-only noun
#     nefās n. indecl.            indeclinable
#     fluctus -ūs m               DCC typo: no full stop after the gender
#     initium -ī n.:              DCC typo: stray trailing colon
GENDER_TAIL = re.compile(
    r"\s*\b([mfnc])\.?"                       # first gender, full stop optional
    r"(?:(\s*/\s*|\s+and\s+)([mfnc])\.?)?"    # optional second gender
    r"(\s+pl\.|\s+indecl\.)?"                 # optional number/declinability note
    r"(:)?\s*$"                               # optional stray colon
)

# Corrections applied on top of the source, each with its reason. DCC is
# hand-curated and reliable, so this stays short and every entry is justified.
OVERRIDES: dict[str, dict] = {
    # DCC ships this row with an empty Definition column, so it is ungradeable
    # as supplied. fore is the future infinitive of sum, standard in indirect
    # statement. Gloss follows Lewis and Short and Allen and Greenough 164.
    # An enclitic question particle has no English word to translate it by;
    # DCC's cell is a description of usage. Marked so the app quizzes it by
    # recognition only and never asks the player to type a gloss.
    "ne": {
        "en": ["question particle"],
        "hints": ["attached to the emphatic word to turn a statement "
                  "into a yes/no question"],
        "why": "DCC gives a usage description, not a translatable gloss",
    },
    # Like -ne, a particle with no English word to translate it by. num asks a
    # question expecting the answer "no"; DCC's cell describes that rather than
    # glossing it.
    "num": {
        "en": ["surely not?"],
        "hints": ["introduces a question expecting the answer no"],
        "why": "DCC gives a usage description, not a translatable gloss",
    },
    "fore": {
        "en": ["to be about to be", "will be", "would be"],
        "hints": ["future infinitive of sum, common in indirect statement"],
        "why": "DCC Definition column is empty for this row",
    },
}


def parse_headword(headword: str, cls: str) -> dict:
    """Split a DCC Headword into its parts, keeping every token verbatim.

    Nothing is expanded or rewritten, so the pieces can be reassembled into the
    original string exactly. `tail` holds the morphology tokens as written,
    including their leading hyphens.
    """
    out: dict = {"display": headword, "gender": "", "genderRaw": "",
                 "plural": False, "paired": None}
    hw = headword.strip()

    # A few rows carry two related lemmas: 'deus -ī m.; dea -ae f.'. The first
    # is the primary entry, the second is kept so the card can show both.
    if ";" in hw and cls in ("noun", "adj"):
        primary, _, secondary = hw.partition(";")
        hw = primary.strip()
        out["paired"] = secondary.strip()

    if cls == "noun":
        gm = GENDER_TAIL.search(hw)
        if gm:
            first, _sep, second, number, _colon = gm.groups()
            out["gender"] = first + (second or "")
            # The literal matched text is kept so the round trip can put back
            # exactly what DCC wrote, including its typos.
            out["genderRaw"] = hw[gm.start():]
            out["plural"] = bool(number and "pl" in number)
            hw = hw[: gm.start()].strip()

    # Function words carry alternative spellings rather than morphology.
    if cls in ("preposition", "conjunction", "adverb", "pronoun", "interjection"):
        variants: list[str] = []
        for token in re.split(r"[,\s]+", hw):
            if token:
                variants.extend(p for p in token.split("/") if p)
        out["lemma"] = variants[0] if variants else hw
        out["variants"] = variants
        out["tail"] = []
        return out

    tokens = hw.split()
    out["lemma"] = tokens[0] if tokens else hw
    out["tail"] = tokens[1:]
    return out


def rebuild_headword(parsed: dict, cls: str) -> str | None:
    """Reassemble the source Headword from the parsed pieces.

    This is the verification seam. If this does not reproduce the DCC string
    byte for byte, the split dropped or mangled something.
    """
    if cls in ("preposition", "conjunction", "adverb", "pronoun", "interjection"):
        return None  # variants are re-split on both ',' and '/', not reversible

    text = " ".join([parsed["lemma"], *parsed["tail"]]) + parsed["genderRaw"]
    if parsed["paired"]:
        text += "; " + parsed["paired"]
    return text


# ------------------------------------------------------------- cross-checking

# Lemmas Collatinus does not list, each checked and expected. None of them
# needs Collatinus data: enclitics and defective forms carry no paradigm, and
# the reflexive is handled as an irregular.
EXPECTED_ABSENT = {
    "fore": "future infinitive of sum, not a separate lemma",
    "que": "enclitic conjunction, never a standalone headword",
    "ve": "enclitic conjunction, never a standalone headword",
    "sui": "reflexive pronoun, listed by Collatinus under se",
}

# Disagreements settled by hand, so they stop being re-reported. Each records
# which source won and why.
RESOLVED = {
    # hiems, hiemis is feminine (Lewis and Short s.v.; standard in every
    # grammar). Collatinus records it as masculine, which is an error in that
    # file. DCC is correct and is kept.
    "hiems": "Collatinus says m, but hiems is feminine. DCC correct, kept.",
}


def crosscheck(parsed: dict, cls: str, entry: dict) -> str | None:
    """Compare the parse against Collatinus. Returns a note when they disagree.

    Only gender is compared. Principal-part COUNTS are deliberately not
    compared: the two sources count differently and always will. DCC cites
    regular verbs with two parts (dormiō -īre) where Collatinus lists four, and
    counts deponents as four (cōnor cōnārī cōnātus sum) where Collatinus lists
    two. Flagging that produced fifteen false positives and found no real
    error, so the check was measuring a convention rather than correctness.
    """
    if parsed["lemma"] in RESOLVED:
        return None
    if cls == "noun":
        theirs = collatinus.gender_of(entry)
        mine = parsed.get("gender") or ""
        if theirs and mine and theirs not in mine:
            return f"gender {mine} vs Collatinus {theirs}"
        if theirs and not mine:
            return f"no gender in DCC, Collatinus says {theirs}"
    return None


# ---------------------------------------------------------------------- main

def build() -> None:
    REPORTS.mkdir(exist_ok=True)
    rows = list(csv.DictReader((SOURCES / "dcc.csv").open(encoding="utf-8")))
    lemmes = collatinus.load_lemmes()
    models = collatinus.load_modeles()

    words: list[dict] = []
    roundtrip_flags: list[dict] = []
    crosscheck_flags: list[dict] = []
    no_answer_flags: list[dict] = []
    overrides_applied: list[dict] = []

    for i, row in enumerate(rows):
        headword = row["Headword"].strip()
        pos_raw = row["Part of Speech"].strip()
        cls, sub = classify(pos_raw)
        parsed = parse_headword(headword, cls)
        answers, hints, xref = split_definition(
            row["Definition"].strip(), headword, parsed["lemma"])
        override = OVERRIDES.get(parsed["lemma"])
        if override:
            answers = override["en"]
            hints = override["hints"] + hints
            overrides_applied.append({"lemma": parsed["lemma"], "why": override["why"]})

        rebuilt = rebuild_headword(parsed, cls)
        if rebuilt is not None and rebuilt != headword:
            roundtrip_flags.append(
                {"id": i, "headword": headword, "rebuilt": rebuilt, "pos": pos_raw}
            )

        if not answers:
            no_answer_flags.append(
                {"id": i, "headword": headword, "defn": row["Definition"].strip()}
            )

        entry = None
        for key in collatinus.join_candidates(parsed["lemma"]):
            entry = collatinus.pick(lemmes.get(key, []), models, CL_POS.get(cls))
            if entry:
                break
        if entry is None:
            note = None if parsed["lemma"] in EXPECTED_ABSENT else "no Collatinus entry"
        else:
            note = crosscheck(parsed, cls, entry)
        if note:
            crosscheck_flags.append({
                "id": i, "headword": headword, "pos": pos_raw, "note": note,
                "collatinus": entry["morph"] if entry else "",
            })

        words.append({
            "id": f"w{i + 1:03d}",
            "lemma": parsed["lemma"],
            "display": headword,
            "pos": cls,
            "sub": sub,
            "posLabel": pos_raw,
            "en": answers,
            "hints": hints,
            "xref": xref,
            "sem": row["Semantic Group"].strip(),
            "rank": int(row["Frequency Rank"]),
            "lasla": entry["lasla"] if entry else 0,
            "gender": parsed.get("gender", ""),
            "plural": parsed.get("plural", False),
            "paired": parsed.get("paired"),
            "tail": parsed["tail"],
            "variants": parsed.get("variants"),
            "model": entry["model"] if entry else None,
            "stem2": entry["stem2"] if entry else None,
            "stem3": entry["stem3"] if entry else None,
        })

    assign_intro_order(words)

    (ROOT / "src" / "data").mkdir(parents=True, exist_ok=True)
    payload = {
        "meta": {
            "source": "Dickinson College Commentaries Latin Core Vocabulary",
            "sourceUrl": "https://dcc.dickinson.edu/latin-core-list.csv",
            "compilers": "Christopher Francese, Meghan Reedy, Dickinson College",
            "frequencyData": "LASLA, Universite de Liege; Diederich (1939)",
            "licence": "CC BY-SA 3.0",
            "crossCheck": "Collatinus (Yves Ouvrard, Biblissima), GPL v2+, "
                          "build-time verification only, not redistributed",
            "count": len(words),
        },
        "words": words,
    }
    (ROOT / "src" / "data" / "words.json").write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )

    write_reports(roundtrip_flags, crosscheck_flags, no_answer_flags, words,
                  overrides_applied)
    print(f"words.json        : {len(words)} words")
    print(f"round-trip flags  : {len(roundtrip_flags)}")
    print(f"cross-check flags : {len(crosscheck_flags)}")
    print(f"no-answer flags   : {len(no_answer_flags)}")
    print(f"corrections       : {len(overrides_applied)}")
    matched = sum(1 for w in words if w["model"])
    print(f"Collatinus matched: {matched}/{len(words)} ({matched / len(words):.1%})")


def assign_intro_order(words: list[dict]) -> None:
    """Set `order`, the sequence new words are introduced in.

    Frequency leads, because the words that do the most work in real Latin
    should arrive first, and DCC's rank is exactly that. But a run drawn purely
    from the top of the list is mostly conjunctions and prepositions, which is
    dull and teaches little, so each block of ten is required to contain at
    least six content words. Function words that get displaced simply wait for
    the next block.

    DCC rank has a gap at 12 and a tie at 280, so LASLA counts break ties and
    fill the gap. Words Collatinus does not list keep their DCC rank alone.
    """
    CONTENT = {"noun", "verb", "adj"}
    pool = sorted(words, key=lambda w: (w["rank"], -w["lasla"]))

    content = [w for w in pool if w["pos"] in CONTENT]
    function = [w for w in pool if w["pos"] not in CONTENT]
    ci = fi = 0
    ordered: list[dict] = []
    while ci < len(content) or fi < len(function):
        block = []
        for _ in range(6):
            if ci < len(content):
                block.append(content[ci]); ci += 1
        for _ in range(4):
            if fi < len(function):
                block.append(function[fi]); fi += 1
            elif ci < len(content):
                block.append(content[ci]); ci += 1
        if not block:
            break
        block.sort(key=lambda w: (w["rank"], -w["lasla"]))
        ordered.extend(block)
    for i, w in enumerate(ordered):
        w["order"] = i


def write_reports(rt: list, cc: list, na: list, words: list, ov: list) -> None:
    n = len(words)

    lines = ["# Round-trip review", "",
             "Every parsed Headword reassembled and compared with the DCC source.",
             "A row here means the split dropped or mangled something.", "",
             f"**{len(rt)} of {n} flagged.**", ""]
    if rt:
        lines += ["| # | Part of speech | DCC source | Rebuilt |", "|---|---|---|---|"]
        lines += [f"| {f['id']} | {f['pos']} | `{f['headword']}` | `{f['rebuilt']}` |"
                  for f in rt]
    (REPORTS / "roundtrip.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    lines = ["# Cross-check review", "",
             "DCC parse compared against Collatinus, an independently compiled source.",
             "", f"**{len(cc)} of {n} flagged.**", ""]
    if cc:
        lines += ["| # | Part of speech | Headword | Note | Collatinus |",
                  "|---|---|---|---|---|"]
        lines += [f"| {f['id']} | {f['pos']} | `{f['headword']}` | {f['note']} | "
                  f"`{f['collatinus']}` |" for f in cc]
    (REPORTS / "crosscheck.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    lines = ["# Words with no accepted answer", "",
             "A word here cannot be graded at all, so this must reach zero.", "",
             f"**{len(na)} of {n} flagged.**", ""]
    if na:
        lines += ["| # | Headword | Definition |", "|---|---|---|"]
        lines += [f"| {f['id']} | `{f['headword']}` | {f['defn']} |" for f in na]
    (REPORTS / "no-answer.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    lines = ["# Local corrections to the source", "",
             "Changes applied on top of DCC, each with its reason.", "",
             f"**{len(ov)} applied.**", ""]
    if ov:
        lines += ["| Lemma | Reason |", "|---|---|"]
        lines += [f"| `{f['lemma']}` | {f['why']} |" for f in ov]
    (REPORTS / "corrections.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


if __name__ == "__main__":
    build()
