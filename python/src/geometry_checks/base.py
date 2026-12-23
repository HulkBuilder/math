"""Tools that any demo's checks can use.

Everything here is worked out in a different way from the TypeScript in
src/base, so when the two agree it means something.
"""

from fractions import Fraction

from mpmath import mp, mpf

DIGITS = 40
"""Working precision for reference answers. The website has about 16."""


def crossing(line1, line2):
    """Where two lines a*x + b*y = k cross, each given as (a, b, k). None if parallel."""
    (a1, b1, k1), (a2, b2, k2) = line1, line2
    det = a1 * b2 - a2 * b1
    if det == 0:
        return None
    return (k1 * b2 - k2 * b1) / det, (a1 * k2 - a2 * k1) / det


def in_a_row(points, tolerance=mpf("1e-25")) -> bool:
    """Whether three points lie on one line, allowing for the last few digits."""
    (ax, ay), (bx, by), (cx, cy) = points
    area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    size = max(1, *(abs(v) for point in points for v in point))
    return abs(area) < tolerance * size**2


def decimal(value: Fraction, digits: int) -> str:
    """A positive fraction, rounded half up to this many digits and written out."""
    steps = (2 * value.numerator * 10**digits + value.denominator) // (2 * value.denominator)
    whole, rest = divmod(steps, 10**digits)
    return f"{whole}.{rest:0{digits}d}" if digits else str(whole)


def as_fraction(value, digits: int) -> Fraction:
    """A computed number, such as a root, as a fraction that is right to this many digits."""
    with mp.workdps(digits + 20):
        return Fraction(int(mp.nint(value() * mpf(10) ** digits)), 10**digits)
