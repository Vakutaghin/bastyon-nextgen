"""Check what Linux binaries actually need, including libraries inside AppImage."""
import argparse
import os
from pathlib import Path
import re
import subprocess


def elf_files(root):
    for path in root.rglob('*') if root.is_dir() else [root]:
        if path.is_symlink() or not path.is_file():
            continue
        with path.open('rb') as f:
            if f.read(4) == b'\x7fELF':
                yield path


def requirements(root):
    files = list(elf_files(root))
    if not files:
        raise SystemExit(f'No ELF binaries in {root}')
    # Only undefined symbols are requirements. Libraries also export symbols
    # with version tags, which must not count towards the host requirement.
    output = subprocess.check_output(
        ['readelf', '--version-info', '--wide', *files],
        env={**os.environ, 'LC_ALL': 'C'}, text=True,
    )
    path = files[0]
    needs = False
    for line in output.splitlines():
        if line.startswith('File: '):
            path = Path(line[6:])
            needs = False
        elif line.startswith('Version '):
            needs = line.startswith('Version needs section')
        elif needs:
            match = re.search(r'Name: (GLIBC|GLIBCXX)_([0-9.]+)\b', line)
            if match:
                yield match[1], tuple(map(int, match[2].split('.'))), path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('paths', type=Path, nargs='+')
    parser.add_argument('--glibc')
    parser.add_argument('--glibcxx')
    args = parser.parse_args()
    failed = False
    for root in args.paths:
        required = list(requirements(root))
        if not any(name == 'GLIBC' for name, _, _ in required):
            raise SystemExit(f'Cannot determine glibc requirement for {root}')
        for name, limit in [('GLIBC', args.glibc), ('GLIBCXX', args.glibcxx)]:
            versions = [(v, p) for n, v, p in required if n == name]
            if not versions:
                continue
            version, path = max(versions)
            label = '.'.join(map(str, version))
            print(f'{root}: {name}_{label} ({path})')
            if limit and version > tuple(map(int, limit.split('.'))):
                print(f'::error::{path} requires {name}_{label}, maximum is {limit}')
                failed = True
    return int(failed)


if __name__ == '__main__':
    raise SystemExit(main())
