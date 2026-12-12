import os
import tempfile
import unittest
from unittest.mock import patch

from test_server import ts


class SharedPreferences(unittest.TestCase):
    def setUp(self):
        state = tempfile.TemporaryDirectory()
        self.addCleanup(state.cleanup)
        config = patch.multiple(ts, STATE=state.name, ACCOUNTS=True, PUBLIC_MODE=False)
        config.start()
        self.addCleanup(config.stop)
        user = patch.object(ts._req, "user", "alice", create=True)
        user.start()
        self.addCleanup(user.stop)

    def exchange(self, **params):
        status, response = ts.sync_preferences({"account": ts._req.user, **params})
        self.assertEqual(status, 200)
        return response["values"]

    def test_seed_does_not_replace_existing_settings(self):
        self.exchange(seed={"autoplay": False, "quality": "720"})
        self.exchange(seed={"autoplay": True, "dearrow": True})
        self.exchange(changes={"dearrow": False})
        self.assertEqual(self.exchange(changes={"quality": "1080"}), {
            "autoplay": False, "dearrow": False, "quality": "1080"})
        ts._req.user = "bob"
        self.assertEqual(self.exchange(), {})
        self.assertEqual(ts.sync_preferences({"account": "alice"})[0], 403)

    def test_private_accounts_only(self):
        for ts.ACCOUNTS, ts.PUBLIC_MODE, ts._req.user in (
                (True, True, "alice"), (False, False, None), (True, False, None)):
            self.assertEqual(ts.sync_preferences({"account": ts._req.user})[0], 403)
        self.assertEqual(os.listdir(ts.STATE), [])

    def test_reject_invalid_settings_atomically(self):
        for key, value in [("serverToken", "secret"), ("daDataServer", "https://example.com"),
                           ("daPrivateVotes", True), ("daLines", 10), ("daSaturation", True),
                           ("capSize", -5), ("daThresholds", {"funny": 101}), ("speed", float("nan")),
                           ("fx", {"eq": True}), ("autoplay", 1), ("sponsorCats", ["x"])]:
            with self.subTest(key=key):
                self.assertEqual(ts.sync_preferences({
                    "account": "alice", "changes": {"smart": False, key: value}})[0], 400)
                self.assertEqual(self.exchange(), {})
