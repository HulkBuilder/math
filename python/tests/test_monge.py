from geometry_checks.base import in_a_row
from geometry_checks.demos.monge import reference


def test_reference_dots_are_in_a_row():
    for case in reference():
        dots = [(p["x"], p["y"]) for p in case["dots"].values() if p]
        assert len(dots) < 3 or in_a_row(dots, tolerance=1e-12)
