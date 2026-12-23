import json

import pytest

from geometry_checks.monge import FIXTURES, prove, reference_cases


@pytest.mark.parametrize(("claim", "holds"), prove().items())
def test_theorem_holds_symbolically(claim, holds):
    assert holds, claim


def test_reference_dots_are_in_a_row():
    for case in reference_cases():
        dots = [p for p in case["dots"].values() if p]
        if len(dots) < 3:
            continue
        a, b, c = dots
        area = (b["x"] - a["x"]) * (c["y"] - a["y"]) - (b["y"] - a["y"]) * (c["x"] - a["x"])
        size = max(abs(v) for p in dots for v in p.values())
        assert abs(area) < 1e-12 * max(1, size**2)


def test_saved_fixtures_are_current():
    assert json.loads(FIXTURES.read_text()) == reference_cases()
