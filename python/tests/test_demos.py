"""Checks that hold for every demo, found by themselves."""

import json

import pytest

from geometry_checks.cli import load, names, reference_path

CLAIMS = [(name, claim, holds) for name in names() for claim, holds in load(name).prove().items()]


@pytest.mark.parametrize(("name", "claim", "holds"), CLAIMS, ids=[f"{name}: {claim}" for name, claim, _ in CLAIMS])
def test_claim_is_proved(name, claim, holds):
    assert holds, claim


@pytest.mark.parametrize("name", [name for name in names() if hasattr(load(name), "reference")])
def test_saved_answers_are_current(name):
    assert json.loads(reference_path(name).read_text()) == load(name).reference(), f"run: npm run reference {name}"
