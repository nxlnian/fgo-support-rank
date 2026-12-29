"""Run the Node-based pure-logic tests for src/app.js."""
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless(shutil.which("node"), "node is not installed")
class TestAppLogic(unittest.TestCase):
    def test_app_logic_js(self):
        proc = subprocess.run(
            ["node", str(ROOT / "tests" / "test_app_logic.js")],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
            encoding="utf-8",
        )
        self.assertEqual(proc.returncode, 0, msg=proc.stdout + proc.stderr)


if __name__ == "__main__":
    unittest.main()