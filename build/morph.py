"""Latin inflection, for building the sentence bank.

Why the paradigms are written out here rather than read from Collatinus:

Collatinus ships inflection models, but the format is documented only in French
comments and does not fully specify itself. The third declension model `miles`,
for instance, gives nine endings for ten slots, and the slot numbering is
nowhere stated. Guessing at that produces Latin that is confidently wrong,
which is the one failure this whole build exists to prevent.

The regular paradigms of Latin are not in dispute and are short enough to write
out and test. So they are written out, checked against published paradigms in
test_morph.py, and every lemma that uses them is verified by regenerating its
NOMINATIVE SINGULAR and requiring it to match DCC's headword exactly, macrons
included. If a stem or a paradigm is wrong, that check fails loudly.

Collatinus is still used, for what it is unambiguous about: gender, principal
parts and frequency, cross-checked in parse_words.py.
"""

from dataclasses import dataclass

# Cases in a fixed order. Vocative is omitted: it never appears in the
# sentence templates and adds a column of noise.
CASES = ("nom", "acc", "gen", "dat", "abl")
NUMBERS = ("sg", "pl")
GENDERS = ("m", "f", "n")


class MorphError(ValueError):
    """Raised when a form is asked for that this engine cannot make correctly."""


# --------------------------------------------------------------------- nouns
#
# Endings attach to the stem, which is the genitive singular minus its ending.
# So puella/puellae gives stem puell-, rex/regis gives stem reg-.

NOUN_ENDINGS: dict[str, dict[str, str]] = {
    "1": {
        "nom.sg": "a",   "acc.sg": "am",  "gen.sg": "ae",  "dat.sg": "ae",  "abl.sg": "ā",
        "nom.pl": "ae",  "acc.pl": "ās",  "gen.pl": "ārum", "dat.pl": "īs", "abl.pl": "īs",
    },
    "2": {  # masculine in -us
        "nom.sg": "us",  "acc.sg": "um",  "gen.sg": "ī",   "dat.sg": "ō",   "abl.sg": "ō",
        "nom.pl": "ī",   "acc.pl": "ōs",  "gen.pl": "ōrum", "dat.pl": "īs", "abl.pl": "īs",
    },
    "2er": {  # puer, ager: the nominative is the bare stem, sometimes with -e-
        "nom.sg": None,  "acc.sg": "um",  "gen.sg": "ī",   "dat.sg": "ō",   "abl.sg": "ō",
        "nom.pl": "ī",   "acc.pl": "ōs",  "gen.pl": "ōrum", "dat.pl": "īs", "abl.pl": "īs",
    },
    "2n": {
        "nom.sg": "um",  "acc.sg": "um",  "gen.sg": "ī",   "dat.sg": "ō",   "abl.sg": "ō",
        "nom.pl": "a",   "acc.pl": "a",   "gen.pl": "ōrum", "dat.pl": "īs", "abl.pl": "īs",
    },
    "3": {  # consonant stem; the nominative is irregular and always supplied
        "nom.sg": None,  "acc.sg": "em",  "gen.sg": "is",  "dat.sg": "ī",   "abl.sg": "e",
        "nom.pl": "ēs",  "acc.pl": "ēs",  "gen.pl": "um",  "dat.pl": "ibus", "abl.pl": "ibus",
    },
    "3n": {
        "nom.sg": None,  "acc.sg": None,  "gen.sg": "is",  "dat.sg": "ī",   "abl.sg": "e",
        "nom.pl": "a",   "acc.pl": "a",   "gen.pl": "um",  "dat.pl": "ibus", "abl.pl": "ibus",
    },
    "3i": {  # i-stem: civis, civium
        "nom.sg": None,  "acc.sg": "em",  "gen.sg": "is",  "dat.sg": "ī",   "abl.sg": "e",
        "nom.pl": "ēs",  "acc.pl": "ēs",  "gen.pl": "ium", "dat.pl": "ibus", "abl.pl": "ibus",
    },
    "3ni": {  # neuter i-stem: mare, maria, marium
        "nom.sg": None,  "acc.sg": None,  "gen.sg": "is",  "dat.sg": "ī",   "abl.sg": "ī",
        "nom.pl": "ia",  "acc.pl": "ia",  "gen.pl": "ium", "dat.pl": "ibus", "abl.pl": "ibus",
    },
    "4": {
        "nom.sg": "us",  "acc.sg": "um",  "gen.sg": "ūs",  "dat.sg": "uī",  "abl.sg": "ū",
        "nom.pl": "ūs",  "acc.pl": "ūs",  "gen.pl": "uum", "dat.pl": "ibus", "abl.pl": "ibus",
    },
    "4n": {
        "nom.sg": "ū",   "acc.sg": "ū",   "gen.sg": "ūs",  "dat.sg": "ū",   "abl.sg": "ū",
        "nom.pl": "ua",  "acc.pl": "ua",  "gen.pl": "uum", "dat.pl": "ibus", "abl.pl": "ibus",
    },
    "5": {
        "nom.sg": "ēs",  "acc.sg": "em",  "gen.sg": "eī",  "dat.sg": "eī",  "abl.sg": "ē",
        "nom.pl": "ēs",  "acc.pl": "ēs",  "gen.pl": "ērum", "dat.pl": "ēbus", "abl.pl": "ēbus",
    },
}


@dataclass(frozen=True)
class Noun:
    """A noun ready to inflect.

    `stem` is the genitive singular minus its ending. `nom_sg` is supplied
    outright for the third and fifth declensions, where the nominative cannot be
    derived from the stem (rex from reg-, corpus from corpor-).
    """

    lemma: str
    stem: str
    decl: str
    gender: str
    nom_sg: str | None = None
    plural_only: bool = False

    def form(self, case: str, number: str) -> str:
        if case not in CASES or number not in NUMBERS:
            raise MorphError(f"{self.lemma}: no {case}.{number}")
        if self.plural_only and number == "sg":
            raise MorphError(f"{self.lemma} is plural only")
        key = f"{case}.{number}"
        ending = NOUN_ENDINGS[self.decl].get(key)
        if ending is None:
            # Nominative and neuter accusative singular are irregular in the
            # third declension, so they are supplied rather than built.
            if number == "sg" and case in ("nom", "acc"):
                if not self.nom_sg:
                    raise MorphError(f"{self.lemma}: nominative must be supplied")
                return self.nom_sg
            raise MorphError(f"{self.lemma}: no ending for {key}")
        return self.stem + ending


# ---------------------------------------------------------------- adjectives

ADJ_1_2 = {"m": "2", "f": "1", "n": "2n"}

ADJ_3_ENDINGS = {
    "nom.sg.m": "is", "nom.sg.f": "is", "nom.sg.n": "e",
    "acc.sg.m": "em", "acc.sg.f": "em", "acc.sg.n": "e",
    "gen.sg.m": "is", "gen.sg.f": "is", "gen.sg.n": "is",
    "dat.sg.m": "ī",  "dat.sg.f": "ī",  "dat.sg.n": "ī",
    "abl.sg.m": "ī",  "abl.sg.f": "ī",  "abl.sg.n": "ī",
    "nom.pl.m": "ēs", "nom.pl.f": "ēs", "nom.pl.n": "ia",
    "acc.pl.m": "ēs", "acc.pl.f": "ēs", "acc.pl.n": "ia",
    "gen.pl.m": "ium", "gen.pl.f": "ium", "gen.pl.n": "ium",
    "dat.pl.m": "ibus", "dat.pl.f": "ibus", "dat.pl.n": "ibus",
    "abl.pl.m": "ibus", "abl.pl.f": "ibus", "abl.pl.n": "ibus",
}


@dataclass(frozen=True)
class Adjective:
    """`kind` is '12' for bonus -a -um or '3' for omnis -e."""

    lemma: str
    stem: str
    kind: str = "12"
    nom_sg_m: str | None = None   # for magnus/acer style nominatives

    def form(self, case: str, number: str, gender: str) -> str:
        if gender not in GENDERS:
            raise MorphError(f"{self.lemma}: no gender {gender}")
        if self.kind == "3":
            key = f"{case}.{number}.{gender}"
            ending = ADJ_3_ENDINGS.get(key)
            if ending is None:
                raise MorphError(f"{self.lemma}: no {key}")
            if case == "nom" and number == "sg" and gender in ("m", "f") and self.nom_sg_m:
                return self.nom_sg_m
            return self.stem + ending
        decl = ADJ_1_2[gender]
        ending = NOUN_ENDINGS[decl][f"{case}.{number}"]
        if ending is None:
            if self.nom_sg_m and gender == "m" and case == "nom" and number == "sg":
                return self.nom_sg_m
            raise MorphError(f"{self.lemma}: no {case}.{number}.{gender}")
        if case == "nom" and number == "sg" and gender == "m" and self.nom_sg_m:
            return self.nom_sg_m
        return self.stem + ending


# --------------------------------------------------------------------- verbs

PERSONS = ("1sg", "2sg", "3sg", "1pl", "2pl", "3pl")

# Present indicative active, by conjugation. The first person singular is
# supplied by the lemma, because it contracts in the first conjugation
# (amo, not *amao).
PRESENT = {
    "1":   ["ō",  "ās", "at", "āmus", "ātis", "ant"],
    "2":   ["eō", "ēs", "et", "ēmus", "ētis", "ent"],
    "3":   ["ō",  "is", "it", "imus", "itis", "unt"],
    "3io": ["iō", "is", "it", "imus", "itis", "iunt"],
    "4":   ["iō", "īs", "it", "īmus", "ītis", "iunt"],
}

IMPERFECT_STEM = {"1": "ā", "2": "ē", "3": "ē", "3io": "iē", "4": "iē"}
IMPERFECT = ["bam", "bās", "bat", "bāmus", "bātis", "bant"]

FUTURE_1_2 = ["bō", "bis", "bit", "bimus", "bitis", "bunt"]
FUTURE_3_4 = ["am", "ēs", "et", "ēmus", "ētis", "ent"]
FUTURE_STEM = {"1": "ā", "2": "ē", "3": "", "3io": "i", "4": "i"}

PERFECT = ["ī", "istī", "it", "imus", "istis", "ērunt"]
PLUPERFECT = ["eram", "erās", "erat", "erāmus", "erātis", "erant"]

# Irregular verbs, written out in full because they are irregular.
IRREGULAR = {
    "sum": {
        "pres": ["sum", "es", "est", "sumus", "estis", "sunt"],
        "impf": ["eram", "erās", "erat", "erāmus", "erātis", "erant"],
        "fut":  ["erō", "eris", "erit", "erimus", "eritis", "erunt"],
        "perf": ["fuī", "fuistī", "fuit", "fuimus", "fuistis", "fuērunt"],
        "inf": "esse",
    },
    "possum": {
        "pres": ["possum", "potes", "potest", "possumus", "potestis", "possunt"],
        "impf": ["poteram", "poterās", "poterat", "poterāmus", "poterātis", "poterant"],
        "fut":  ["poterō", "poteris", "poterit", "poterimus", "poteritis", "poterunt"],
        "perf": ["potuī", "potuistī", "potuit", "potuimus", "potuistis", "potuērunt"],
        "inf": "posse",
    },
    "eo": {
        "pres": ["eō", "īs", "it", "īmus", "ītis", "eunt"],
        "impf": ["ībam", "ībās", "ībat", "ībāmus", "ībātis", "ībant"],
        "fut":  ["ībō", "ībis", "ībit", "ībimus", "ībitis", "ībunt"],
        "perf": ["iī", "iistī", "iit", "iimus", "iistis", "iērunt"],
        "inf": "īre",
    },
    "volo": {
        "pres": ["volō", "vīs", "vult", "volumus", "vultis", "volunt"],
        "impf": ["volēbam", "volēbās", "volēbat", "volēbāmus", "volēbātis", "volēbant"],
        "fut":  ["volam", "volēs", "volet", "volēmus", "volētis", "volent"],
        "perf": ["voluī", "voluistī", "voluit", "voluimus", "voluistis", "voluērunt"],
        "inf": "velle",
    },
    # do is a first conjugation verb with a SHORT a everywhere except das and
    # the second person imperative, so the regular paradigm would produce
    # *damus with a long a. It has to be written out.
    "do": {
        "pres": ["dō", "dās", "dat", "damus", "datis", "dant"],
        "impf": ["dabam", "dabās", "dabat", "dabāmus", "dabātis", "dabant"],
        "fut":  ["dabō", "dabis", "dabit", "dabimus", "dabitis", "dabunt"],
        "perf": ["dedī", "dedistī", "dedit", "dedimus", "dedistis", "dedērunt"],
        "inf": "dare",
    },
    "fero": {
        "pres": ["ferō", "fers", "fert", "ferimus", "fertis", "ferunt"],
        "impf": ["ferēbam", "ferēbās", "ferēbat", "ferēbāmus", "ferēbātis", "ferēbant"],
        "fut":  ["feram", "ferēs", "feret", "ferēmus", "ferētis", "ferent"],
        "perf": ["tulī", "tulistī", "tulit", "tulimus", "tulistis", "tulērunt"],
        "inf": "ferre",
    },
}


@dataclass(frozen=True)
class Verb:
    """`conj` is 1, 2, 3, 3io, 4, or the name of an irregular.

    `pres_stem` is the present stem (amā- gives am-, monē- gives mon-).
    `perf_stem` is the perfect stem (amāv-, monu-, rēx-).
    """

    lemma: str
    conj: str
    pres_stem: str = ""
    perf_stem: str = ""
    lemma_1sg: str | None = None

    def form(self, tense: str, person: str) -> str:
        if person not in PERSONS:
            raise MorphError(f"{self.lemma}: no person {person}")
        i = PERSONS.index(person)

        if self.conj in IRREGULAR:
            table = IRREGULAR[self.conj]
            if tense not in table:
                raise MorphError(f"{self.lemma}: no tense {tense}")
            return table[tense][i]

        if tense == "pres":
            if i == 0 and self.lemma_1sg:
                return self.lemma_1sg
            return self.pres_stem + PRESENT[self.conj][i]
        if tense == "impf":
            return self.pres_stem + IMPERFECT_STEM[self.conj] + IMPERFECT[i]
        if tense == "fut":
            endings = FUTURE_1_2 if self.conj in ("1", "2") else FUTURE_3_4
            return self.pres_stem + FUTURE_STEM[self.conj] + endings[i]
        if tense == "perf":
            if not self.perf_stem:
                raise MorphError(f"{self.lemma}: no perfect stem")
            return self.perf_stem + PERFECT[i]
        if tense == "plup":
            if not self.perf_stem:
                raise MorphError(f"{self.lemma}: no perfect stem")
            return self.perf_stem + PLUPERFECT[i]
        raise MorphError(f"{self.lemma}: no tense {tense}")
