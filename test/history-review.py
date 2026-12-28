"""Safety properties of the offline history reviewer."""
import io
import runpy
import unittest
import zipfile
from pathlib import Path

Review = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'scripts/review-history.py'))['Review']


class HistoryTests(unittest.TestCase):
    def test_runner_exception_is_scoped(self):
        review = Review()
        directory = b'/home/dependabot/dependabot-updater/repo'
        review.check('dependabot run 1', directory)
        self.assertFalse(review.matches)
        review.check('run 2', directory)
        review.check('dependabot run 3', directory + b' /home/someone/work')
        review.check('artifact 4', directory)
        self.assertEqual(len(review.matches), 3)

    def test_nested_archives_are_scanned_without_extraction(self):
        def pack(name, data):
            result = io.BytesIO()
            with zipfile.ZipFile(result, 'w') as archive:
                archive.writestr(name, data)
            return result.getvalue()
        review = Review()
        review.archive('artifact 1', pack('build.vsix', pack('extension/.env', b'/Users/example/work')))
        self.assertEqual(review.matches, {('artifact 1', 'user-path'), ('artifact 1', 'sensitive-file')})

    def test_bot_payload_is_still_scanned_and_never_returned(self):
        review = Review()
        review.check('dependabot run 1', b'/home/dependabot/repo ghp_' + b'x' * 42)
        self.assertEqual(review.matches, {('dependabot run 1', 'token')})


if __name__ == '__main__':
    unittest.main()
