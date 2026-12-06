import unittest
from backend.app.drafts import catalogue_reply


class DraftTests(unittest.TestCase):
    product = {"name": "Lawn kurta", "price": "1220.50"}

    def test_bilingual_price_uses_catalogue_value(self):
        for language in ("English", "Roman Urdu"):
            self.assertIn("Lawn kurta", catalogue_reply("price", language, self.product))
            self.assertIn("PKR 1,220.50", catalogue_reply("price", language, self.product))

    def test_unexpected_model_output_falls_back_to_manual_confirmation(self):
        self.assertEqual(catalogue_reply("Free delivery tomorrow", "English", self.product),
                         catalogue_reply("other", "English", self.product))
