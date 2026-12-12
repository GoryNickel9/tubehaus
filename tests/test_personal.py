from test_formats import FormatTests as _Base
import json
import random
from pathlib import Path
import unittest
import time
from collections import Counter
from unittest.mock import patch


class PersonalTests(unittest.TestCase):
    setUp = _Base.setUp
    profile = _Base.profile
    signal = _Base.signal

    def action(self, op, **kw):
        return self.s.rec_set({"personal": dict(action=op, **kw)})

    def settings(self, **changes):
        return self.action("settings", settings=dict(self.s.PERSONAL_DEFAULTS, **changes))

    def stats(self):
        return self.s.rec_get()[1]["personal"]["stats"]

    def item(self, i=1, **kw):
        return dict(
            dict(
                id=str(i).zfill(11),
                authorId="UC" + str(i).zfill(22),
                title="Come fare la pasta",
                src="trend",
                published=0,
            ),
            **kw,
        )

    def test_audio_language_and_unknown(self):
        s = self.s
        d = self.profile("long")
        v = self.item(_audio=["en", "it"])
        self.assertEqual(s._personal_lang(v, d["_personal"]), "dub")
        self.assertEqual(self.settings(dub=False, unknown=False)[0], 200)
        d = self.profile("short")
        self.assertEqual(s._personal_lang(v, d["_personal"]), "other")
        self.assertEqual(s._personal_lang(self.item(), d["_personal"]), "text")
        self.assertEqual(s._personal_lang(self.item(title="How to build the lab"), d["_personal"]), "other")
        self.assertIsNone(s._personal_score(d, self.item(title="XQZ"), 2, time.time())[0])
        self.assertEqual(s._personal_audio(dict(audioTracks=[{"id": "it.4"}, {"lang": "en-US"}])), ["it", "en"])
        self.assertEqual(
            s._personal_lang(
                self.item(title="XQZ"), dict(d["_personal"], channels={self.item()["authorId"]: [3, 3]})
            ),
            "channel",
        )

    def test_strength_is_independent(self):
        self.assertEqual(self.settings(short=0, long=90)[0], 200)
        for k, boost in [("long", True), ("short", False)]:
            v = self.s._personal_score(self.profile(k), self.item(), 1, time.time())[1]
            self.assertEqual(v["recReason"]["boost"], boost)

    def test_exposure_grace_dedup_open_expiry(self):
        s = self.s
        now = int(time.time())
        p = s._personal_init({})
        x = {"event": "shown", "id": self.item()["id"], "ita": True, "channel": self.cid}
        for i in range(8):
            t = now + i * 1800
            s._personal_observe(p, [x, x], t)
            self.assertEqual(p["exposure"][x["id"]][0], i + 1)
        self.assertEqual(sum(v["shown"] for v in p["daily"].values()), 8)
        self.assertEqual(s._personal_lost(p, x["id"], t), 8)
        self.assertEqual(s._personal_lost(p, x["id"], t + 14 * 86400), 0)
        s._personal_observe(p, [dict(x, event="opened"), x], t + 4)
        self.assertEqual(s._personal_lost(p, x["id"], t + 4), 0)
        self.assertEqual(sum(v.get("opened", 0) for v in p["daily"].values()), 1)

    def test_penalty_applies_to_one_video(self):
        d = self.profile("long")
        t = int(time.time())
        for n, value in [(1, 10), (3, 8), (5, 5), (8, None)]:
            d["_personal"]["exposure"] = {self.item()["id"]: [n, t, False]}
            self.assertEqual(self.s._personal_score(d, self.item(title="ABC"), 10, t)[0], value)
            self.assertEqual(self.s._personal_score(d, self.item(2, title="ABC"), 10, t)[0], 10)

    def test_topics_controls_and_feedback(self):
        self.assertEqual(self.action("add", kind="long", word="Home Lab")[0], 200)
        self.assertIn("home lab", self.profile("long")["kw"])
        self.assertNotIn("home lab", self.profile("short")["kw"])
        self.assertNotIn("home lab", self.profile("long")["query_kw"])
        self.action("more", kind="long", word="home lab")
        self.assertEqual(self.profile("long")["kw"]["home lab"], 3)
        self.action("less", kind="long", word="home lab")
        self.assertEqual(self.profile("long")["kw"]["home lab"], 2)
        self.action("pause", kind="long", word="pasta")
        self.assertNotIn("pasta", self.profile("long")["kw"])
        self.action("resume", kind="long", word="pasta")
        self.assertIn("pasta", self.profile("long")["kw"])
        self.action("remove", kind="long", word="pasta")
        self.assertNotIn("pasta", self.profile("long")["kw"])

    def test_isolation_validation_reset(self):
        self.settings(ignore=True)
        s = self.s
        path = Path(s._shorts_file())
        raw = path.read_bytes()
        for bad in [True, {}, 106, -5, 32]:
            self.assertEqual(self.settings(long=bad)[0], 400)
        self.assertEqual(self.action("more", word="<b>", kind="short")[0], 400)
        self.assertEqual(
            self.action("observe", at=int(time.time()), rows=[{"event": "shown", "id": "bad"}])[0], 400
        )
        self.assertEqual(raw, path.read_bytes())
        self.action("observe", at=int(time.time()), rows=[{"event": "shown", "id": "1" * 11}])
        self.assertEqual(self.stats()["shown"], 1)
        s.rec_reset()
        self.assertNotIn("shown", self.stats())
        s.rec_set({"learn": False})
        self.assertTrue(self.action("observe", at=int(time.time()), rows=[])[1]["off"])
        s._req.user = "other"
        self.assertNotIn("personal", s.rec_get()[1])
        self.assertEqual(self.settings()[0], 409)

    def test_real_signals_not_prefetch(self):
        self.signal("long", 590)
        self.signal("long", 590)
        self.signal("short", 1, "2")
        self.signal("short", 65, "3")
        st = self.stats()
        self.assertEqual(
            (st["longViews"], st["longComplete"], st["shortViews"], st["swipes"], st["loops"]), (1, 1, 2, 1, 1)
        )
        self.settings(ignore=False)
        self.assertTrue(self.action("observe", at=int(time.time()), rows=[])[1]["off"])
        self.action("clear")
        self.assertEqual(self.stats(), {"channels": 0})

    def test_shorts_quota_and_diversity(self):
        s = self.s
        d = self.profile("short")
        rows = [
            self.item(i, src=("chan", "reel", "discover", "sub", "pop")[i % 5], title="XQZ", tags=[])
            for i in range(100)
        ]
        out = s.shorts_rank(
            d, rows + rows, 20, skip=[rows[4]["id"]], blocked=[rows[5]["authorId"]], rnd=random.Random(23)
        )
        self.assertEqual({k: v // 5 for k, v in s.PERSONAL_SHORT.items()}, Counter(x["mixSource"] for x in out))
        self.assertEqual(len({x["id"] for x in out}), 20)
        self.assertNotIn(rows[4]["id"], [v["id"] for v in out])
        self.assertNotIn(rows[5]["id"], [v["id"] for v in out])
        self.assertLessEqual(len(s.shorts_rank(d, [dict(r, authorId=self.cid) for r in rows], 20)), 2)

    def test_duplicate_reel_cannot_bypass_block(self):
        items = [self.item(9, src="reel", authorId=""), self.item(9, src="sub", authorId=self.cid)]
        self.assertEqual(self.s.shorts_rank(self.profile("short"), items, 20, blocked=[self.cid]), [])

    def test_italian_regression(self):
        self.assertEqual(self.s._personal_text("Come usare Docker sul server"), "it")
        self.assertEqual(self.s._personal_text("Docker 2026"), "unknown")

    def test_cache_isolation(self):
        s = self.s
        d = self.profile("short")
        items = [self.item(i, src="sub") for i in range(25)]
        before = json.dumps(items)
        with patch.object(s, "_sh_search", side_effect=AssertionError):
            s._personal_more(d, self.lib, items, [], "IT", 20)
        s.shorts_rank(d, items, 20)
        self.assertEqual(before, json.dumps(items))


del _Base
