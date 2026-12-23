"""Monge's theorem: a symbolic proof, and high-precision reference answers.

The website computes each dot with a formula in TypeScript. Here the dots are
found another way, by solving the tangency equations to 40 digits, so agreement
between the two means something.
"""

import json
import random
from pathlib import Path

import sympy as sp
from mpmath import mp, mpf, sqrt

FIXTURES = Path(__file__).resolve().parents[3] / "tests" / "fixtures" / "monge.json"


def dot(c1, r1, c2, r2):
    """Where the string over the tips (c1, r1) and (c2, r2) reaches the floor."""
    return (r1 * c2 - r2 * c1) / (r1 - r2)


def prove() -> dict[str, bool]:
    """Check each step with symbols, so it holds for every choice of circles."""
    ra, rb, rc = sp.symbols("r_A r_B r_C", positive=True)
    a, b, c = (sp.Matrix(sp.symbols(f"x_{n} y_{n}", real=True)) for n in "ABC")
    ab, bc, ca = dot(a, ra, b, rb), dot(b, rb, c, rc), dot(c, rc, a, ra)

    # Any line n.p = k touching both circles on the same side satisfies
    # n.A - k = r_A and n.B - k = r_B. Then n.AB - k must be zero.
    n = sp.Matrix(sp.symbols("n_x n_y", real=True))
    k = n.dot(a) - ra
    on_tangent = (n.dot(ab) - k).subs(rb, n.dot(b) - k)

    # These weights add up to zero and so do the weighted dots. That can only
    # happen when the three dots are in a row.
    wab, wbc, wca = 1 / ra - 1 / rb, 1 / rb - 1 / rc, 1 / rc - 1 / ra
    row = sp.Matrix([[ab[0], ab[1], 1], [bc[0], bc[1], 1], [ca[0], ca[1], 1]])

    return {
        "each dot lies on both tangent lines": sp.simplify(on_tangent) == 0,
        "the weights add up to zero": sp.simplify(wab + wbc + wca) == 0,
        "the weighted dots add up to zero": sp.simplify(wab * ab + wbc * bc + wca * ca) == sp.zeros(2, 1),
        "the triangle through the dots has zero area": sp.simplify(row.det()) == 0,
    }


def print_proof() -> None:
    results = prove()
    for claim, holds in results.items():
        print(f"{'proved' if holds else 'FAILED'}: {claim}")
    if not all(results.values()):
        raise SystemExit(1)


def crossing(c1, c2):
    """Cross the two outer tangents of circles (x, y, r), or None if parallel."""
    (x1, y1, r1), (x2, y2, r2) = c1, c2
    if r1 == r2:
        return None
    dx, dy, dr = x2 - x1, y2 - y1, r2 - r1
    d2 = dx * dx + dy * dy
    root = sqrt(d2 - dr * dr)
    # Unit normals (nx, ny) with nx*dx + ny*dy = dr, one for each tangent.
    lines = []
    for side in (1, -1):
        nx, ny = (dr * dx - side * dy * root) / d2, (dr * dy + side * dx * root) / d2
        lines.append((nx, ny, nx * x1 + ny * y1 - r1))
    (a1, b1, k1), (a2, b2, k2) = lines
    det = a1 * b2 - a2 * b1
    return (k1 * b2 - k2 * b1) / det, (a1 * k2 - a2 * k1) / det


def reference_cases(count: int = 200, seed: int = 1746) -> list[dict]:
    rng = random.Random(seed)
    cases = []
    with mp.workdps(40):
        while len(cases) < count:
            circles = [
                (rng.randint(-1000, 1000), rng.randint(-1000, 1000), 10 * rng.randint(5, 40)) for _ in range(3)
            ]
            if len(cases) % 10 == 0:  # Every tenth case has two circles of the same size.
                circles[1] = (*circles[1][:2], circles[0][2])
            exact = [tuple(mpf(v) / 100 for v in circle) for circle in circles]
            pairs = {"AB": (0, 1), "AC": (0, 2), "BC": (1, 2)}
            separate = all(
                (exact[i][0] - exact[j][0]) ** 2 + (exact[i][1] - exact[j][1]) ** 2 > (exact[i][2] - exact[j][2]) ** 2
                for i, j in pairs.values()
            )
            if not separate:
                continue
            dots = {name: crossing(exact[i], exact[j]) for name, (i, j) in pairs.items()}
            cases.append(
                {
                    "circles": {n: dict(zip("xyr", (v / 100 for v in c))) for n, c in zip("ABC", circles)},
                    "dots": {n: p and {"x": float(p[0]), "y": float(p[1])} for n, p in dots.items()},
                }
            )
    return cases


def write_fixtures() -> None:
    cases = reference_cases()
    FIXTURES.parent.mkdir(parents=True, exist_ok=True)
    FIXTURES.write_text("[\n" + ",\n".join(json.dumps(case) for case in cases) + "\n]\n")
    print(f"wrote {len(cases)} cases to {FIXTURES}")
