import statistics
import unittest

from benchmark_models import percentile, spot_check_terms


class BenchmarkContractTests(unittest.TestCase):
    def test_percentile_is_nearest_rank(self):
        values = [10, 20, 30, 40, 50]
        self.assertEqual(percentile(values, 50), 30)
        self.assertEqual(percentile(values, 95), 50)

    def test_spot_check_terms_are_literal(self):
        pairs = [("§ 823 BGB", "Section 823 BGB")]
        report = spot_check_terms(pairs)
        self.assertEqual(report["checked"], 1)
        self.assertIn("§", report["terms"][0]["source"])
