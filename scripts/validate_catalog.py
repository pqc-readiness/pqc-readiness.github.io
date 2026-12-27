"""Validate every service record. Exits 1 and lists each problem when validation fails."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from catalog_lib import CATALOG_DIR, load_and_validate


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, default=CATALOG_DIR, help="directory of YAML records")
    args = parser.parse_args(argv)

    result = load_and_validate(args.catalog)
    if result.issues:
        for issue in result.issues:
            print(f"ERROR {issue}", file=sys.stderr)
        print(f"\nValidation failed: {len(result.issues)} problem(s).", file=sys.stderr)
        return 1
    print(f"Validation passed: {len(result.records)} service records.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
