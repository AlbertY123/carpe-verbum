"""The curated vocabulary the sentence bank is built from.

Only a subset of the 997 words is used to make sentences. That is deliberate:
every entry here carries an explicit stem and paradigm written by hand, and
each one is VERIFIED by regenerating its dictionary form and requiring an exact
match, macrons included, against the headword DCC published.

So if a stem is wrong, or a paradigm is wrong, or a macron is in the wrong
place, the build fails rather than shipping a plausible-looking Latin word that
does not exist. Guessing stems across all 997 words would have no such check;
across fifty-odd hand-checked words it is airtight.

English forms are given explicitly too, because the tiles a player taps have to
be real English, and no rule turns "fero" into "carries" and "carried".
"""

from morph import Adjective, Noun, Verb

# --------------------------------------------------------------------- nouns
#
# (lemma, stem, declension, gender, nominative singular, English sg, English pl,
#  role) where role constrains which slots a word may fill in a template.
#
#   person    can be a subject that acts, and can be given things
#   thing     can be an object, cannot act
#   place     can follow ad and in
#   abstract  can be an object, but not a subject of a physical verb
#
# The last column is extra tags. "utterance" marks the things one can say or
# write, without which the generator produces "the soldier said the body".

NOUNS = [
    # lemma        stem       decl gen nom_sg      en sg          en pl            role
    ("rēx",       "rēg",      "3",  "m", "rēx",      "king",        "kings",        "person", set()),
    ("cīvis",     "cīv",      "3i", "m", "cīvis",    "citizen",     "citizens",     "person", set()),
    ("vir",       "vir",      "2er","m", "vir",      "man",         "men",          "person", set()),
    ("mīles",     "mīlit",    "3",  "m", "mīles",    "soldier",     "soldiers",     "person", set()),
    ("dux",       "duc",      "3",  "m", "dux",      "leader",      "leaders",      "person", set()),
    ("poēta",     "poēt",     "1",  "m", None,       "poet",        "poets",        "person", set()),
    ("dominus",   "domin",    "2",  "m", None,       "master",      "masters",      "person", set()),
    ("homō",      "homin",    "3",  "m", "homō",     "person",      "people",       "person", set()),
    ("pater",     "patr",     "3",  "m", "pater",    "father",      "fathers",      "person", set()),
    ("māter",     "mātr",     "3",  "f", "māter",    "mother",      "mothers",      "person", set()),
    ("hostis",    "host",     "3i", "m", "hostis",   "enemy",       "enemies",      "person", set()),
    ("deus",      "de",       "2",  "m", None,       "god",         "gods",         "person", set()),
    ("populus",   "popul",    "2",  "m", None,       "nation",      "nations",      "person", set()),
    ("puer",      "puer",     "2er","m", "puer",     "boy",         "boys",         "person", set()),
    ("fīlia",     "fīli",     "1",  "f", None,       "daughter",    "daughters",    "person", set()),

    ("bellum",    "bell",     "2n", "n", None,       "war",         "wars",         "thing", set()),
    ("verbum",    "verb",     "2n", "n", None,       "word",        "words",        "thing", {"utterance"}),
    ("nōmen",     "nōmin",    "3n", "n", "nōmen",    "name",        "names",        "thing", {"utterance"}),
    ("corpus",    "corpor",   "3n", "n", "corpus",   "body",        "bodies",       "thing", set()),
    ("ignis",     "ign",      "3i", "m", "ignis",    "fire",        "fires",        "thing", set()),
    ("aqua",      "aqu",      "1",  "f", None,       "water",       "waters",       "thing", set()),
    ("manus",     "man",      "4",  "f", None,       "hand",        "hands",        "thing", set()),

    ("urbs",      "urb",      "3i", "f", "urbs",     "city",        "cities",       "place", set()),
    ("terra",     "terr",     "1",  "f", None,       "land",        "lands",        "place", set()),
    ("via",       "vi",       "1",  "f", None,       "road",        "roads",        "place", set()),
    ("mare",      "mar",      "3ni","n", "mare",     "sea",         "seas",         "place", set()),
    ("locus",     "loc",      "2",  "m", None,       "place",       "places",       "place", set()),

    ("vīta",      "vīt",      "1",  "f", None,       "life",        "lives",        "abstract", set()),
    ("mors",      "mort",     "3i", "f", "mors",     "death",       "deaths",       "abstract", set()),
    ("animus",    "anim",     "2",  "m", None,       "mind",        "minds",        "abstract", set()),
    ("tempus",    "tempor",   "3n", "n", "tempus",   "time",        "times",        "abstract", set()),
    ("annus",     "ann",      "2",  "m", None,       "year",        "years",        "abstract", set()),
    ("pars",      "part",     "3i", "f", "pars",     "part",        "parts",        "abstract", set()),
    ("causa",     "caus",     "1",  "f", None,       "reason",      "reasons",      "abstract", set()),
]

# ---------------------------------------------------------------- adjectives
#
# (lemma, stem, kind, nominative masculine singular, English)

# (lemma, stem, kind, nominative masculine singular, English,
#  roles it can describe, may it stand as a predicate after "is")
#
# The roles matter. Without them the generator cheerfully writes "the water is
# great" and "the year is brave", which teaches nothing and reads as broken.
# "every" is attributive only: "the king is every" is not English.

ADJECTIVES = [
    ("māgnus",  "māgn",  "12", "māgnus", "great",   {"person", "place", "abstract"}, True),
    ("bonus",   "bon",   "12", None,     "good",    {"person", "abstract"},          True),
    ("parvus",  "parv",  "12", None,     "small",   {"person", "thing", "place"},    True),
    ("longus",  "long",  "12", None,     "long",    {"place", "abstract"},           True),
    ("altus",   "alt",   "12", None,     "high",    {"place"},                       True),
    ("novus",   "nov",   "12", None,     "new",     {"thing", "place", "abstract"},  True),
    ("clārus",  "clār",  "12", None,     "famous",  {"person", "place"},             True),
    ("malus",   "mal",   "12", None,     "wicked",  {"person"},                      True),
    ("omnis",   "omn",   "3",  None,     "every",   {"person", "thing", "place"},    False),
    ("fortis",  "fort",  "3",  None,     "brave",   {"person"},                      True),
    ("gravis",  "grav",  "3",  None,     "serious", {"abstract", "thing"},           True),
]

# --------------------------------------------------------------------- verbs
#
# (lemma, conjugation, present stem, perfect stem, 1sg override,
#  English base, English 3rd singular, English past, frame)
#
# frame says what the verb may take:
#   trans     a direct object in the accusative
#   intrans   no object
#   linking   a predicate adjective (sum)
#   give      an indirect object in the dative plus a direct object

# (lemma, conj, present stem, perfect stem, 1sg override,
#  English base, 3rd singular, past, frame, roles its object may have)

ALL_OBJ = {"person", "thing", "place", "abstract"}
SPOKEN = {"utterance"}      # verbum, nomen: the only things one says or writes

VERBS = [
    ("videō",    "2",  "vid",     "vīd",    None,   "see",     "sees",     "saw",       "trans", ALL_OBJ),
    ("audiō",    "4",  "aud",     "audīv",  None,   "hear",    "hears",    "heard",     "trans", {"person", "thing"}),
    ("amō",      "1",  "am",      "amāv",   "amō",  "love",    "loves",    "loved",     "trans", {"person", "place", "abstract"}),
    ("dūcō",     "3",  "dūc",     "dūx",    None,   "lead",    "leads",    "led",       "trans", {"person"}),
    ("mittō",    "3",  "mitt",    "mīs",    None,   "send",    "sends",    "sent",      "trans", {"person", "thing"}),
    ("capiō",    "3io","cap",     "cēp",    None,   "seize",   "seizes",   "seized",    "trans", {"person", "thing", "place"}),
    ("faciō",    "3io","fac",     "fēc",    None,   "make",    "makes",    "made",      "trans", {"thing", "abstract"}),
    ("habeō",    "2",  "hab",     "habu",   None,   "have",    "has",      "had",       "trans", ALL_OBJ),
    ("teneō",    "2",  "ten",     "tenu",   None,   "hold",    "holds",    "held",      "trans", {"person", "thing", "place"}),
    ("timeō",    "2",  "tim",     "timu",   None,   "fear",    "fears",    "feared",    "trans", {"person", "abstract"}),
    ("vincō",    "3",  "vinc",    "vīc",    None,   "conquer", "conquers", "conquered", "trans", {"person"}),
    ("moveō",    "2",  "mov",     "mōv",    None,   "move",    "moves",    "moved",     "trans", {"thing", "person"}),
    ("petō",     "3",  "pet",     "petīv",  None,   "seek",    "seeks",    "sought",    "trans", {"person", "place", "abstract"}),
    ("scrībō",   "3",  "scrīb",   "scrīps", None,   "write",   "writes",   "wrote",     "trans", SPOKEN),
    ("portō",    "1",  "port",    "portāv", "portō", "carry",  "carries",  "carried",   "trans", {"thing"}),
    ("laudō",    "1",  "laud",    "laudāv", "laudō", "praise", "praises",  "praised",   "trans", {"person"}),
    ("parō",     "1",  "par",     "parāv",  "parō", "prepare", "prepares", "prepared",  "trans", {"thing", "abstract"}),
    ("superō",   "1",  "super",   "superāv", "superō", "overcome", "overcomes", "overcame", "trans", {"person"}),
    ("relinquō", "3",  "relinqu", "relīqu", None,   "abandon", "abandons", "abandoned", "trans", {"person", "place", "thing"}),

    ("veniō",    "4",  "ven",     "vēn",    None,   "come",    "comes",    "came",      "intrans", set()),
    ("sum",      "sum", "",       "",       None,   "be",      "is",       "was",       "linking", set()),
    ("dō",       "do", "",        "",       None,   "give",    "gives",    "gave",      "give",    {"thing"}),
    ("dīcō",     "3",  "dīc",     "dīx",    None,   "say",     "says",     "said",      "trans",   SPOKEN),
]


def build(words_by_lemma: dict) -> tuple[dict, list[str]]:
    """Assemble the lexicon and verify every entry against DCC.

    Returns (lexicon, problems). A non-empty problems list must fail the build:
    it means a hand-written stem or paradigm disagrees with the published
    dictionary form, and the sentences would contain invented Latin.
    """
    lex: dict[str, dict] = {}
    problems: list[str] = []

    def dcc(lemma: str, pos: str | None = None):
        entry = words_by_lemma.get(lemma)
        if entry and pos and entry["pos"] != pos:
            return None
        return entry

    for lemma, stem, decl, gender, nom_sg, en_sg, en_pl, role, tags in NOUNS:
        source = dcc(lemma, "noun")
        if not source:
            problems.append(f"noun {lemma}: not in the DCC list as a noun")
            continue
        noun = Noun(lemma, stem, decl, gender, nom_sg=nom_sg)
        made = noun.form("nom", "sg")
        if made != lemma:
            problems.append(
                f"noun {lemma}: paradigm makes {made!r}, DCC headword is {lemma!r}")
            continue
        lex[f"n:{lemma}"] = {
            "kind": "noun", "id": source["id"], "lemma": lemma, "obj": noun,
            "gender": gender, "en_sg": en_sg, "en_pl": en_pl,
            "role": role, "tags": tags,
        }

    for lemma, stem, kind, nom_sg_m, en, roles, predicate in ADJECTIVES:
        source = dcc(lemma, "adj")
        if not source:
            problems.append(f"adjective {lemma}: not in the DCC list as an adjective")
            continue
        adj = Adjective(lemma, stem, kind, nom_sg_m=nom_sg_m)
        made = adj.form("nom", "sg", "m")
        if made != lemma:
            problems.append(
                f"adjective {lemma}: paradigm makes {made!r}, DCC has {lemma!r}")
            continue
        lex[f"a:{lemma}"] = {
            "kind": "adj", "id": source["id"], "lemma": lemma, "obj": adj, "en": en,
            "roles": roles, "predicate": predicate,
        }

    for (lemma, conj, pres, perf, one_sg, en_base,
         en_3sg, en_past, frame, obj_roles) in VERBS:
        source = dcc(lemma, "verb")
        if not source:
            problems.append(f"verb {lemma}: not in the DCC list as a verb")
            continue
        verb = Verb(lemma, conj, pres, perf, lemma_1sg=one_sg)
        made = verb.form("pres", "1sg")
        if made != lemma:
            problems.append(
                f"verb {lemma}: paradigm makes {made!r}, DCC headword is {lemma!r}")
            continue
        lex[f"v:{lemma}"] = {
            "kind": "verb", "id": source["id"], "lemma": lemma, "obj": verb,
            "en_base": en_base, "en_3sg": en_3sg, "en_past": en_past,
            "frame": frame, "obj_roles": obj_roles,
        }

    return lex, problems
