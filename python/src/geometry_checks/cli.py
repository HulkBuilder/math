"""Prove every demo's claims, and write the answers the website is tested against."""

import json
import sys
from importlib import import_module
from pathlib import Path
from pkgutil import iter_modules

from . import demos

SITE = Path(__file__).resolve().parents[3] / "src" / "demos"


def names() -> list[str]:
    return [module.name for module in iter_modules(demos.__path__)]


def load(name: str):
    return import_module(f"{demos.__name__}.{name}")


def reference_path(name: str) -> Path:
    return SITE / name / "reference.json"


def chosen() -> list[str]:
    """The demos named on the command line, or all of them."""
    wanted = sys.argv[1:] or names()
    unknown = set(wanted) - set(names())
    if unknown:
        raise SystemExit(f"No checks for {', '.join(sorted(unknown))}. There are: {', '.join(names())}")
    return wanted


def prove() -> None:
    failed = False
    for name in chosen():
        print(name)
        for claim, holds in load(name).prove().items():
            failed |= not holds
            print(f"  {'proved' if holds else 'FAILED'}: {claim}")
    if failed:
        raise SystemExit(1)


def write_reference() -> None:
    for name in chosen():
        demo = load(name)
        if not hasattr(demo, "reference"):
            continue
        rows = demo.reference()
        path = reference_path(name)
        path.write_text("[\n" + ",\n".join(json.dumps(row) for row in rows) + "\n]\n")
        print(f"{name}: wrote {len(rows)} answers to {path.relative_to(SITE.parents[1])}")
