"""Paradigm tests for morph.py.

Every form here is checked against the standard paradigms as printed in Allen
and Greenough and in Kennedy. This is the file that has to be right: if a form
is wrong here, wrong Latin ships to a learner, which is worse than shipping
nothing.
"""

import unittest

from morph import Adjective, Noun, Verb


class TestNouns(unittest.TestCase):
    def check(self, noun, expected):
        for key, want in expected.items():
            case, number = key.split(".")
            got = noun.form(case, number)
            self.assertEqual(got, want, f"{noun.lemma} {key}: got {got}, want {want}")

    def test_first_declension(self):
        puella = Noun("puella", "puell", "1", "f")
        self.check(puella, {
            "nom.sg": "puella", "acc.sg": "puellam", "gen.sg": "puellae",
            "dat.sg": "puellae", "abl.sg": "puellā",
            "nom.pl": "puellae", "acc.pl": "puellās", "gen.pl": "puellārum",
            "dat.pl": "puellīs", "abl.pl": "puellīs",
        })

    def test_second_declension_masculine(self):
        servus = Noun("servus", "serv", "2", "m")
        self.check(servus, {
            "nom.sg": "servus", "acc.sg": "servum", "gen.sg": "servī",
            "dat.sg": "servō", "abl.sg": "servō",
            "nom.pl": "servī", "acc.pl": "servōs", "gen.pl": "servōrum",
            "dat.pl": "servīs", "abl.pl": "servīs",
        })

    def test_second_declension_neuter(self):
        bellum = Noun("bellum", "bell", "2n", "n")
        self.check(bellum, {
            "nom.sg": "bellum", "acc.sg": "bellum", "gen.sg": "bellī",
            "abl.sg": "bellō",
            "nom.pl": "bella", "acc.pl": "bella", "gen.pl": "bellōrum",
            "dat.pl": "bellīs", "abl.pl": "bellīs",
        })

    def test_second_declension_in_er(self):
        # puer keeps its -e-, the nominative is supplied rather than derived.
        puer = Noun("puer", "puer", "2er", "m", nom_sg="puer")
        self.check(puer, {
            "nom.sg": "puer", "acc.sg": "puerum", "gen.sg": "puerī",
            "nom.pl": "puerī", "acc.pl": "puerōs",
        })
        # ager drops it, which is exactly why the stem is given explicitly.
        ager = Noun("ager", "agr", "2er", "m", nom_sg="ager")
        self.check(ager, {
            "nom.sg": "ager", "acc.sg": "agrum", "gen.sg": "agrī",
            "nom.pl": "agrī", "abl.pl": "agrīs",
        })

    def test_third_declension_consonant_stem(self):
        rex = Noun("rēx", "rēg", "3", "m", nom_sg="rēx")
        self.check(rex, {
            "nom.sg": "rēx", "acc.sg": "rēgem", "gen.sg": "rēgis",
            "dat.sg": "rēgī", "abl.sg": "rēge",
            "nom.pl": "rēgēs", "acc.pl": "rēgēs", "gen.pl": "rēgum",
            "dat.pl": "rēgibus", "abl.pl": "rēgibus",
        })

    def test_third_declension_neuter(self):
        corpus = Noun("corpus", "corpor", "3n", "n", nom_sg="corpus")
        self.check(corpus, {
            "nom.sg": "corpus", "acc.sg": "corpus", "gen.sg": "corporis",
            "dat.sg": "corporī", "abl.sg": "corpore",
            "nom.pl": "corpora", "acc.pl": "corpora", "gen.pl": "corporum",
            "dat.pl": "corporibus",
        })

    def test_third_declension_i_stem(self):
        civis = Noun("cīvis", "cīv", "3i", "m", nom_sg="cīvis")
        self.check(civis, {
            "nom.sg": "cīvis", "acc.sg": "cīvem", "gen.sg": "cīvis",
            "nom.pl": "cīvēs", "gen.pl": "cīvium", "abl.pl": "cīvibus",
        })

    def test_fourth_declension(self):
        portus = Noun("portus", "port", "4", "m")
        self.check(portus, {
            "nom.sg": "portus", "acc.sg": "portum", "gen.sg": "portūs",
            "dat.sg": "portuī", "abl.sg": "portū",
            "nom.pl": "portūs", "gen.pl": "portuum", "dat.pl": "portibus",
        })

    def test_fifth_declension(self):
        res = Noun("rēs", "r", "5", "f")
        self.check(res, {
            "nom.sg": "rēs", "acc.sg": "rem", "gen.sg": "reī",
            "dat.sg": "reī", "abl.sg": "rē",
            "nom.pl": "rēs", "acc.pl": "rēs", "gen.pl": "rērum", "dat.pl": "rēbus",
        })

    def test_plural_only_noun_refuses_the_singular(self):
        arma = Noun("arma", "arm", "2n", "n", plural_only=True)
        self.assertEqual(arma.form("nom", "pl"), "arma")
        with self.assertRaises(Exception):
            arma.form("nom", "sg")


class TestAdjectives(unittest.TestCase):
    def test_first_second_declension(self):
        bonus = Adjective("bonus", "bon", "12")
        self.assertEqual(bonus.form("nom", "sg", "m"), "bonus")
        self.assertEqual(bonus.form("nom", "sg", "f"), "bona")
        self.assertEqual(bonus.form("nom", "sg", "n"), "bonum")
        self.assertEqual(bonus.form("acc", "sg", "f"), "bonam")
        self.assertEqual(bonus.form("abl", "sg", "f"), "bonā")
        self.assertEqual(bonus.form("gen", "pl", "m"), "bonōrum")
        self.assertEqual(bonus.form("nom", "pl", "n"), "bona")

    def test_third_declension(self):
        omnis = Adjective("omnis", "omn", "3")
        self.assertEqual(omnis.form("nom", "sg", "m"), "omnis")
        self.assertEqual(omnis.form("nom", "sg", "n"), "omne")
        self.assertEqual(omnis.form("acc", "sg", "m"), "omnem")
        self.assertEqual(omnis.form("abl", "sg", "f"), "omnī")
        self.assertEqual(omnis.form("nom", "pl", "n"), "omnia")
        self.assertEqual(omnis.form("gen", "pl", "m"), "omnium")

    def test_agreement_drives_the_ending_not_the_noun_declension(self):
        # A first/second declension adjective with a third declension noun:
        # magnus rex, magni regis. The adjective keeps its own endings.
        magnus = Adjective("magnus", "magn", "12", nom_sg_m="magnus")
        self.assertEqual(magnus.form("nom", "sg", "m"), "magnus")
        self.assertEqual(magnus.form("gen", "sg", "m"), "magnī")
        self.assertEqual(magnus.form("dat", "pl", "f"), "magnīs")


class TestVerbs(unittest.TestCase):
    def check(self, verb, tense, expected):
        persons = ("1sg", "2sg", "3sg", "1pl", "2pl", "3pl")
        got = [verb.form(tense, p) for p in persons]
        self.assertEqual(got, expected, f"{verb.lemma} {tense}")

    def test_first_conjugation(self):
        amo = Verb("amō", "1", "am", "amāv", lemma_1sg="amō")
        self.check(amo, "pres", ["amō", "amās", "amat", "amāmus", "amātis", "amant"])
        self.check(amo, "impf",
                   ["amābam", "amābās", "amābat", "amābāmus", "amābātis", "amābant"])
        self.check(amo, "fut",
                   ["amābō", "amābis", "amābit", "amābimus", "amābitis", "amābunt"])
        self.check(amo, "perf",
                   ["amāvī", "amāvistī", "amāvit", "amāvimus", "amāvistis", "amāvērunt"])

    def test_second_conjugation(self):
        moneo = Verb("moneō", "2", "mon", "monu")
        self.check(moneo, "pres",
                   ["moneō", "monēs", "monet", "monēmus", "monētis", "monent"])
        self.check(moneo, "impf",
                   ["monēbam", "monēbās", "monēbat", "monēbāmus", "monēbātis", "monēbant"])
        self.check(moneo, "perf",
                   ["monuī", "monuistī", "monuit", "monuimus", "monuistis", "monuērunt"])

    def test_third_conjugation(self):
        rego = Verb("regō", "3", "reg", "rēx")
        self.check(rego, "pres", ["regō", "regis", "regit", "regimus", "regitis", "regunt"])
        self.check(rego, "impf",
                   ["regēbam", "regēbās", "regēbat", "regēbāmus", "regēbātis", "regēbant"])
        self.check(rego, "fut",
                   ["regam", "regēs", "reget", "regēmus", "regētis", "regent"])
        self.check(rego, "perf",
                   ["rēxī", "rēxistī", "rēxit", "rēximus", "rēxistis", "rēxērunt"])

    def test_third_io_conjugation(self):
        capio = Verb("capiō", "3io", "cap", "cēp")
        self.check(capio, "pres",
                   ["capiō", "capis", "capit", "capimus", "capitis", "capiunt"])
        self.check(capio, "impf",
                   ["capiēbam", "capiēbās", "capiēbat",
                    "capiēbāmus", "capiēbātis", "capiēbant"])

    def test_fourth_conjugation(self):
        audio = Verb("audiō", "4", "aud", "audīv")
        self.check(audio, "pres",
                   ["audiō", "audīs", "audit", "audīmus", "audītis", "audiunt"])
        self.check(audio, "impf",
                   ["audiēbam", "audiēbās", "audiēbat",
                    "audiēbāmus", "audiēbātis", "audiēbant"])

    def test_sum(self):
        sum_ = Verb("sum", "sum")
        self.check(sum_, "pres", ["sum", "es", "est", "sumus", "estis", "sunt"])
        self.check(sum_, "impf", ["eram", "erās", "erat", "erāmus", "erātis", "erant"])
        self.check(sum_, "fut", ["erō", "eris", "erit", "erimus", "eritis", "erunt"])
        self.check(sum_, "perf", ["fuī", "fuistī", "fuit", "fuimus", "fuistis", "fuērunt"])

    def test_possum_and_eo(self):
        possum = Verb("possum", "possum")
        self.check(possum, "pres",
                   ["possum", "potes", "potest", "possumus", "potestis", "possunt"])
        eo = Verb("eō", "eo")
        self.check(eo, "pres", ["eō", "īs", "it", "īmus", "ītis", "eunt"])
        self.check(eo, "impf", ["ībam", "ībās", "ībat", "ībāmus", "ībātis", "ībant"])

    def test_missing_perfect_stem_raises_rather_than_inventing_one(self):
        v = Verb("feriō", "4", "fer")
        with self.assertRaises(Exception):
            v.form("perf", "3sg")


if __name__ == "__main__":
    unittest.main(verbosity=2)
