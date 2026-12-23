"""On the dot: which points a decimal can hit, and which it never can."""

from fractions import Fraction

import sympy as sp
from mpmath import sqrt

from ..base import as_fraction, decimal

DEEPEST = 101


def prove() -> dict[str, bool]:
    n, a, b, c, k = sp.symbols("n a b c k", integer=True, positive=True)

    # From one power of ten to the next you add 9 * 10**n, which 3 divides. So
    # the remainder never changes, and for 10 it is 1.
    growth = sp.simplify(10 ** (n + 1) - 10**n - 3 * (3 * 10**n)) == 0

    # The square of an odd number is odd, so an even square has an even root.
    odd_square = sp.expand((2 * k + 1) ** 2 - 2 * (2 * k**2 + 2 * k)) == 1
    halved = sp.expand((a**2 - 2 * b**2).subs(a, 2 * c) / 2) == 2 * c**2 - b**2

    return {
        "one half is a decimal: 5 tenths": Fraction(5, 10) == Fraction(1, 2),
        "10, 100, 1000 and so on always leave 1 when divided by 3": growth and 10 % 3 == 1,
        "an even square has an even root": odd_square,
        "if a = 2c, then a² = 2b² turns into b² = 2c²": halved,
        "the diagonal of a square with sides of 1 is √2": sp.Point(0, 0).distance(sp.Point(1, 1)) == sp.sqrt(2),
    }


def reference() -> list[dict]:
    """The best decimal of each length for ½, ⅓ and √2."""
    points = {"half": Fraction(1, 2), "third": Fraction(1, 3), "root": as_fraction(lambda: sqrt(2), 160)}
    lengths = [*range(1, 21), 33, 50, 77, 100, DEEPEST]
    return [
        {"target": name, "digits": digits, "nearest": decimal(value, digits)}
        for name, value in points.items()
        for digits in lengths
    ]
