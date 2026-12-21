"""Run ERICBOOK regression suites in sequence from a Git checkout."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
TESTS = Path("05_Перевірки")
COMMANDS = {
    ".js": ["node"],
    ".py": [sys.executable, "-I"],
    ".ps1": ["pwsh", "-NoLogo", "-NoProfile", "-NonInteractive", "-File"],
}


def main():
    # Include new tests before staging, but never silently lose a suite from HEAD.
    tracked = subprocess.check_output(
        ["git", "ls-tree", "-rz", "--name-only", "HEAD", "--", str(TESTS)], cwd=ROOT
    )
    paths = {ROOT / name.decode() for name in tracked.split(b"\0") if name}
    paths.update((ROOT / TESTS).glob("*"))
    suites = sorted(p for p in paths if p.suffix in COMMANDS)
    if not suites:
        sys.exit("Не знайдено перевірок у 05_Перевірки")
    failures = []
    documents = sorted(ROOT.glob("0[123]_*/*.json"))
    for path in documents:
        try:
            json.loads(path.read_text(encoding="utf-8-sig"))
        except (OSError, ValueError) as error:
            print(path.name, error, file=sys.stderr)
            failures.append(path.name)

    with tempfile.TemporaryDirectory() as home:
        # Cloud can mount the default PowerShell cache read-only.
        env = dict(os.environ, HOME=home, POWERSHELL_TELEMETRY_OPTOUT="1")
        for path in suites:
            cmd = COMMANDS[path.suffix]
            print(f"\n>>> {path.name}", flush=True)
            if not path.is_file():
                print("Файл відсутній", file=sys.stderr)
            elif not shutil.which(cmd[0]):
                print(f"Не знайдено {cmd[0]} у PATH", file=sys.stderr)
            else:
                result = subprocess.run([*cmd, str(path)], cwd=ROOT, env=env)
                if result.returncode == 0:
                    continue
            failures.append(path.name)

    print(f"JSON: {len(documents)} | Набори: {len(suites)} | Помилки: {len(failures)}")
    if failures:
        sys.exit("Не пройдено або не запущено:\n" + "\n".join(failures))


if __name__ == "__main__":
    main()
