"""Build the sentence bank for the Translate mode.

Sentences are generated from templates rather than copied from a textbook,
which would be someone else's copyright, and rather than taken from real
classical Latin, which is almost never both inside a thousand word core and
simple enough for a learner meeting the accusative for the first time.

Generating them means the Latin and the English are built in lockstep, so the
tiles a player taps always match the sentence, and every sentence knows exactly
which words it needs, so the vocabulary gate is exact rather than approximate.

Correctness rests on three things:
  * morph.py, whose paradigms are checked against published tables
  * lexicon.py, where every stem regenerates DCC's own headword
  * the checks at the bottom of this file, which reject any sentence whose
    Latin or English is malformed before it can ship
"""

import json
import re
from itertools import product
from pathlib import Path

import lexicon

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "src" / "data"
REPORTS = ROOT / "reports"

# Grammar levels, so a sentence is only offered once its constructions are
# something the player has met.
#   1  present tense, nominative and accusative
#   2  adjectives agreeing, and the verb "to be"
#   3  past tenses
#   4  prepositions with the accusative and ablative, and the dative
#   5  subordinate clauses

PEOPLE = ("person",)
OBJECTS = ("thing", "abstract")
PLACES = ("place",)


def english_noun(entry: dict, number: str, article: str = "the") -> list[str]:
    word = entry["en_sg"] if number == "sg" else entry["en_pl"]
    return [article, word]


def fits(noun: dict, allowed: set) -> bool:
    """Can this noun be the object of a verb that allows `allowed`?

    Matches on the noun's role or on any of its extra tags, so a verb can ask
    for something narrow like an utterance rather than settling for any thing.
    """
    return noun["role"] in allowed or bool(noun.get("tags", set()) & allowed)


def sentences(lex: dict):
    """Yield every sentence the templates can make from the lexicon."""
    nouns = [v for v in lex.values() if v["kind"] == "noun"]
    verbs = [v for v in lex.values() if v["kind"] == "verb"]
    adjs = [v for v in lex.values() if v["kind"] == "adj"]

    people = [n for n in nouns if n["role"] in PEOPLE]
    things = [n for n in nouns if n["role"] in OBJECTS]
    places = [n for n in nouns if n["role"] in PLACES]

    trans = [v for v in verbs if v["frame"] == "trans"]
    intrans = [v for v in verbs if v["frame"] == "intrans"]
    give = [v for v in verbs if v["frame"] == "give"]
    be = next(v for v in verbs if v["frame"] == "linking")

    # 1. Subject, object, verb. The plainest sentence Latin makes, and the one
    #    that teaches the accusative.
    for subj, verb, obj in product(people, trans, nouns):
        if obj is subj or not fits(obj, verb["obj_roles"]):
            continue
        for number in ("sg", "pl"):
            person = "3sg" if number == "sg" else "3pl"
            yield {
                "la": [subj["obj"].form("nom", number),
                       obj["obj"].form("acc", "sg"),
                       verb["obj"].form("pres", person)],
                "en": [*english_noun(subj, number),
                       verb["en_3sg"] if number == "sg" else verb["en_base"],
                       *english_noun(obj, "sg")],
                "lemmas": [subj["id"], obj["id"], verb["id"]],
                "level": 1,
                "note": "present tense, direct object in the accusative",
            }

    # 2. Subject and adjective with the verb "to be".
    for subj, adj in product(nouns, adjs):
        if not adj["predicate"] or subj["role"] not in adj["roles"]:
            continue
        for number in ("sg", "pl"):
            person = "3sg" if number == "sg" else "3pl"
            yield {
                "la": [subj["obj"].form("nom", number),
                       adj["obj"].form("nom", number, subj["gender"]),
                       be["obj"].form("pres", person)],
                "en": [*english_noun(subj, number),
                       "is" if number == "sg" else "are",
                       adj["en"]],
                "lemmas": [subj["id"], adj["id"], be["id"]],
                "level": 2,
                "note": "adjective agreeing with its noun",
            }

    # 3. An adjective attached to the subject of a real action.
    for subj, adj, verb, obj in product(people, adjs, trans, nouns):
        if subj["role"] not in adj["roles"] or not fits(obj, verb["obj_roles"]):
            continue
        yield {
            "la": [adj["obj"].form("nom", "sg", subj["gender"]),
                   subj["obj"].form("nom", "sg"),
                   obj["obj"].form("acc", "sg"),
                   verb["obj"].form("pres", "3sg")],
            "en": ["the", adj["en"], subj["en_sg"],
                   verb["en_3sg"], *english_noun(obj, "sg")],
            "lemmas": [subj["id"], adj["id"], obj["id"], verb["id"]],
            "level": 2,
            "note": "adjective agreeing with the subject",
        }

    # 4. The perfect tense: the same shape, in the past.
    for subj, verb, obj in product(people, trans, nouns):
        if obj is subj or not fits(obj, verb["obj_roles"]):
            continue
        yield {
            "la": [subj["obj"].form("nom", "sg"),
                   obj["obj"].form("acc", "sg"),
                   verb["obj"].form("perf", "3sg")],
            "en": [*english_noun(subj, "sg"),
                   verb["en_past"], *english_noun(obj, "sg")],
            "lemmas": [subj["id"], obj["id"], verb["id"]],
            "level": 3,
            "note": "perfect tense",
        }

    # 5. The imperfect: a continuing action in the past.
    for subj, verb, obj in product(people, trans, nouns):
        if obj is subj or not fits(obj, verb["obj_roles"]):
            continue
        yield {
            "la": [subj["obj"].form("nom", "sg"),
                   obj["obj"].form("acc", "sg"),
                   verb["obj"].form("impf", "3sg")],
            "en": [*english_noun(subj, "sg"), "was",
                   f"{verb['en_base']}ing" if not verb["en_base"].endswith("e")
                   else f"{verb['en_base'][:-1]}ing",
                   *english_noun(obj, "sg")],
            "lemmas": [subj["id"], obj["id"], verb["id"]],
            "level": 3,
            "note": "imperfect tense, a continuing action",
        }

    # 6. Motion towards a place, with ad and the accusative.
    for subj, place in product(people, places):
        for verb in intrans:
            yield {
                "la": [subj["obj"].form("nom", "sg"),
                       "ad", place["obj"].form("acc", "sg"),
                       verb["obj"].form("pres", "3sg")],
                "en": [*english_noun(subj, "sg"), verb["en_3sg"],
                       "to", *english_noun(place, "sg")],
                "lemmas": [subj["id"], place["id"], verb["id"]],
                "level": 4,
                "note": "ad with the accusative, motion towards",
            }

    # 7. Place where, with in and the ablative.
    for subj, place, verb, obj in product(people, places, trans, nouns):
        if obj is subj or not fits(obj, verb["obj_roles"]):
            continue
        yield {
            "la": ["in", place["obj"].form("abl", "sg"),
                   subj["obj"].form("nom", "sg"),
                   obj["obj"].form("acc", "sg"),
                   verb["obj"].form("pres", "3sg")],
            "en": ["in", *english_noun(place, "sg"),
                   *english_noun(subj, "sg"),
                   verb["en_3sg"], *english_noun(obj, "sg")],
            "lemmas": [subj["id"], place["id"], obj["id"], verb["id"]],
            "level": 4,
            "note": "in with the ablative, place where",
        }

    # 8. The dative: giving something to someone.
    for subj, recipient, thing, verb in product(people, people, things, give):
        if subj is recipient or not fits(thing, verb["obj_roles"]):
            continue
        yield {
            "la": [subj["obj"].form("nom", "sg"),
                   recipient["obj"].form("dat", "sg"),
                   thing["obj"].form("acc", "sg"),
                   verb["obj"].form("pres", "3sg")],
            "en": [*english_noun(subj, "sg"), verb["en_3sg"],
                   *english_noun(thing, "sg"),
                   "to", *english_noun(recipient, "sg")],
            "lemmas": [subj["id"], recipient["id"], thing["id"], verb["id"]],
            "level": 4,
            "note": "dative, the person something is given to",
        }

    # 9. A subordinate clause with ubi, "when".
    for subj, arrives, other, verb, obj in product(
            people, intrans, people, trans, nouns):
        if other is subj or obj is subj or not fits(obj, verb["obj_roles"]):
            continue
        # The subordinate verb is intransitive, so the clause is complete on its
        # own. An earlier version used a transitive verb with nothing to act on
        # and produced "when the soldier says the person sees the hand".
        yield {
            "la": ["ubi", subj["obj"].form("nom", "sg"),
                   arrives["obj"].form("pres", "3sg"),
                   other["obj"].form("nom", "sg"),
                   obj["obj"].form("acc", "sg"),
                   verb["obj"].form("pres", "3sg")],
            "en": ["when", *english_noun(subj, "sg"), arrives["en_3sg"],
                   *english_noun(other, "sg"), verb["en_3sg"],
                   *english_noun(obj, "sg")],
            "lemmas": [subj["id"], arrives["id"], other["id"], verb["id"], obj["id"]],
            "level": 5,
            "note": "subordinate clause with ubi, when",
        }


# ------------------------------------------------------------------ checking

LATIN_OK = re.compile(r"^[a-zāēīōūȳA-ZĀĒĪŌŪ]+$")
ENGLISH_OK = re.compile(r"^[a-zA-Z]+$")


def problems_with(sentence: dict) -> list[str]:
    """Everything wrong with a sentence. An empty list means it may ship."""
    found = []
    for token in sentence["la"]:
        if not token or not LATIN_OK.match(token):
            found.append(f"malformed Latin token {token!r}")
    for token in sentence["en"]:
        if not token or not ENGLISH_OK.match(token):
            found.append(f"malformed English token {token!r}")
    if len(sentence["la"]) < 2:
        found.append("Latin is too short to be a sentence")
    if len(sentence["en"]) < 2:
        found.append("English is too short to be a sentence")
    if len(set(sentence["lemmas"])) != len(sentence["lemmas"]):
        found.append("the same word is listed twice in its lemma set")
    # Repeated words are NOT a problem. Two "the" tiles are interchangeable, so
    # every arrangement of them produces the same sentence, and the answer is
    # graded on the assembled text rather than on which tile went where. An
    # earlier version rejected any sentence containing "the" twice, which threw
    # away all but one template.
    return found


def main() -> None:
    words = json.loads((DATA / "words.json").read_text(encoding="utf-8"))["words"]
    by_lemma: dict[str, dict] = {}
    for word in words:
        by_lemma.setdefault(word["lemma"], word)

    lex, lex_problems = lexicon.build(by_lemma)
    if lex_problems:
        for problem in lex_problems:
            print(f"  {problem}")
        raise SystemExit(
            f"lexicon failed verification with {len(lex_problems)} problem(s); "
            "a stem or paradigm disagrees with the published headword")

    kept, rejected, seen = [], [], set()
    for sentence in sentences(lex):
        key = " ".join(sentence["la"])
        if key in seen:
            continue
        seen.add(key)
        issues = problems_with(sentence)
        if issues:
            rejected.append((key, issues))
            continue
        sentence["id"] = f"s{len(kept) + 1:05d}"
        kept.append(sentence)

    # Keep the bank to a size worth shipping, spread evenly across levels so a
    # player never runs out at the level they have reached.
    by_level: dict[int, list] = {}
    for sentence in kept:
        by_level.setdefault(sentence["level"], []).append(sentence)

    # An even share per level, so a player never runs dry at the level they
    # have reached, and an even spread WITHIN each level, so the bank does not
    # use the same three nouns for every sentence.
    per_level = 90
    chosen = []
    for level in sorted(by_level):
        pool = by_level[level]
        step = max(1, len(pool) // per_level)
        chosen.extend(pool[::step][:per_level])

    for i, sentence in enumerate(chosen, 1):
        sentence["id"] = f"s{i:04d}"

    payload = {
        "meta": {
            "built": "generated from verified paradigms, not copied from any text",
            "count": len(chosen),
            "levels": {str(k): len(v) for k, v in sorted(by_level.items())},
        },
        "sentences": chosen,
    }
    (DATA / "sentences.json").write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    lines = ["# Sentence bank", "",
             f"Generated {len(kept)} distinct sentences, shipped {len(chosen)}.",
             f"Rejected {len(rejected)} before they could ship.", "",
             "| Level | Generated | Shipped |", "|---|---|---|"]
    shipped_by_level: dict[int, int] = {}
    for sentence in chosen:
        shipped_by_level[sentence["level"]] = shipped_by_level.get(sentence["level"], 0) + 1
    for level in sorted(by_level):
        lines.append(f"| {level} | {len(by_level[level])} | {shipped_by_level.get(level, 0)} |")
    if rejected:
        lines += ["", "## Rejected", "", "| Sentence | Why |", "|---|---|"]
        lines += [f"| `{k}` | {'; '.join(v)} |" for k, v in rejected[:40]]
    lines += ["", "## A sample of what shipped", ""]
    for sentence in chosen[::max(1, len(chosen) // 14)][:14]:
        lines.append(f"- **{' '.join(sentence['la'])}** = {' '.join(sentence['en'])} "
                     f"(level {sentence['level']})")
    (REPORTS / "sentences.md").write_text("\n".join(lines) + "\n", encoding="utf-8")

    print(f"generated : {len(kept)} distinct sentences")
    print(f"rejected  : {len(rejected)}")
    print(f"shipped   : {len(chosen)}")
    for level in sorted(shipped_by_level):
        print(f"  level {level}: {shipped_by_level[level]}")


if __name__ == "__main__":
    main()
