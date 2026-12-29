"""Run the Node parity test: JS scoring/data builder must equal Python output."""
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless(shutil.which("node"), "node is not installed")
class TestJsParity(unittest.TestCase):
    def test_js_parity(self):
        proc = subprocess.run(
            ["node", str(ROOT / "tests" / "test_js_parity.js")],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
            encoding="utf-8",
        )
        self.assertEqual(proc.returncode, 0, msg=proc.stdout + proc.stderr)
        self.assertIn("js parity OK", proc.stdout)


if __name__ == "__main__":
    unittest.main()