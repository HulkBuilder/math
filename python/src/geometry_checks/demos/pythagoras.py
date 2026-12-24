"""Pythagoras' theorem: why the five pieces always fit, and where they go.

The website slides pieces with vectors. Here the cuts are found by crossing
lines, and the hole by walking along the edges, so agreement means something.
"""

import random

import sympy as sp
from mpmath import cos, mp, mpf, sin, sqrt

from ..base import DIGITS, crossing


def area(corners):
    """By the shoelace rule, which adds and multiplies but never measures a length."""
    turns = zip(corners, corners[1:] + corners[:1])
    found = sp.expand(sum(u[0] * v[1] - u[1] * v[0] for u, v in turns) / 2)
    # Going round the other way gives the same area with a minus.
    return found if found.subs({"a": 1, "b": 2}) > 0 else -found


def prove() -> dict[str, bool]:
    """Sides a < b meet at P = (0, 0) in a right angle. The long side runs from (b, 0) to (0, a).

    Lengths in coordinates are worked out with Pythagoras' theorem, so using them
    here would be going round in a circle. Everything is shown with directions
    and areas instead.
    """
    a, b = sp.symbols("a b")
    long_side = sp.Matrix([-b, a])
    across = sp.Matrix([a, b])  # the same, a quarter turn round

    # The larger square lies below side b. Follow each cut from its middle to the edges.
    corners = [sp.Matrix(v) for v in ([0, 0], [b, 0], [b, -b], [0, -b])]
    centre = sp.Matrix([b / 2, -b / 2])
    s = sp.symbols("s")

    def edge(way, axis, at):
        return (centre + way * sp.solve(centre[axis] + s * way[axis] - at, s)[0]).applyfunc(sp.expand)

    left, right = edge(long_side, 0, 0), edge(long_side, 0, b)
    top, bottom = edge(across, 1, 0), edge(across, 1, -b)
    four = [
        [centre, top, corners[1], right],
        [centre, right, corners[2], bottom],
        [centre, bottom, corners[3], left],
        [centre, left, corners[0], top],
    ]
    small = [sp.Matrix(v) for v in ([0, 0], [-a, 0], [-a, a], [0, a])]
    big = [sp.Matrix([b, 0]), sp.Matrix([0, a]), sp.Matrix([0, a]) + across, sp.Matrix([b, 0]) + across]
    long_edge, short_edge = top[0], b - top[0]

    # Any triangle, with the corner P at (0, 0).
    q, r = (sp.Matrix(sp.symbols(f"{n}_x {n}_y", real=True)) for n in "qr")
    spare = q.dot(q) + r.dot(r) - (q - r).dot(q - r)

    # P anywhere on a circle, with Q and R opposite each other on it.
    t, radius = sp.symbols("t rho", real=True)
    p = radius * sp.Matrix([sp.cos(t), sp.sin(t)])
    end = radius * sp.Matrix([1, 0])

    zero = sp.zeros(2, 1)
    return {
        "one cut is the long side, only moved": sp.expand(left - right - long_side) == zero,
        "the other cut is the long side, moved and turned": sp.expand(top - bottom - across) == zero,
        "the middle halves both cuts": sp.expand(left + right - 2 * centre) == zero
        and sp.expand(top + bottom - 2 * centre) == zero,
        "the hole is as wide as the shortest side": sp.expand(long_edge - short_edge - a) == 0,
        "the five pieces hold as much as the big square": sp.expand(sum(map(area, [*four, small])) - area(big)) == 0,
        "what is spare is zero exactly when the corner is right": sp.expand(spare - 2 * q.dot(r)) == 0,
        "a corner on the circle is always right": sp.simplify((end - p).dot(-end - p)) == 0,
    }


def line_through(point, way):
    """The line a*x + b*y = k through a point, running in this direction."""
    (x, y), (dx, dy) = point, way
    return -dy, dx, -dy * x + dx * y


def solve(angle, turn):
    """The long side has length 1 and its middle at (0, 0). y points down."""

    def place(x, y):
        return x * cos(turn) - y * sin(turn), x * sin(turn) + y * cos(turn)

    p, q, r = place(cos(angle) / 2, -sin(angle) / 2), place(mpf(-1) / 2, 0), place(mpf(1) / 2, 0)

    def minus(u, v):
        return u[0] - v[0], u[1] - v[1]

    def plus(u, v, k=1):
        return u[0] + k * v[0], u[1] + k * v[1]

    def size(v):
        return sqrt(v[0] ** 2 + v[1] ** 2)

    long_way = minus(r, q)
    big = [q, r, plus(r, place(0, 1)), plus(q, place(0, 1))]

    # The two short sides meet in a right angle, so the way out of one square is
    # straight on from the other side.
    ends = sorted((q, r), key=lambda end: size(minus(end, p)))
    short_way, side = minus(ends[0], p), minus(ends[1], p)
    out = tuple(-v * size(side) / size(short_way) for v in short_way)
    corners = [p, plus(p, side), plus(plus(p, side), out), plus(p, out)]
    centre = tuple(sum(v[i] for v in corners) / 4 for i in (0, 1))

    # Cross each cut with the two edges it reaches.
    cuts = []
    for way in (long_way, (-long_way[1], long_way[0])):
        hits = [
            crossing(line_through(centre, way), line_through(corners[i], minus(corners[(i + 1) % 4], corners[i])))
            for i in range(4)
        ]
        cuts += sorted((hit for hit in hits if hit), key=lambda hit: size(minus(hit, centre)))[:2]

    # The hole: walk from the middle of each edge of the big square, along the
    # directions of the short sides, and see where the walks cross.
    unit_short = tuple(v / size(short_way) for v in short_way)
    unit_side = tuple(v / size(side) for v in side)
    middle = tuple(sum(v[i] for v in big) / 4 for i in (0, 1))
    half = size(short_way) / 2
    hole = [plus(plus(middle, unit_short, s * half), unit_side, t * half) for s in (1, -1) for t in (1, -1)]
    return cuts, hole, big


def reference(count: int = 120, seed: int = 570) -> list[dict]:
    rng = random.Random(seed)

    def point(v):
        return {"x": float(v[0]), "y": float(v[1])}

    cases = []
    with mp.workdps(DIGITS):
        for _ in range(count):
            angle, turn = rng.randint(230, 2910), rng.randint(-3100, 3100)
            cuts, hole, big = solve(mpf(angle) / 1000, mpf(turn) / 1000)
            cases.append(
                {
                    "angle": angle / 1000,
                    "turn": turn / 1000,
                    "cuts": [point(v) for v in cuts],
                    "hole": [point(v) for v in hole],
                    "big": [point(v) for v in big],
                }
            )
    return cases
