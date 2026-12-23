from fractions import Fraction

from mpmath import sqrt

from geometry_checks.base import as_fraction, crossing, decimal, in_a_row


def test_crossing():
    assert crossing((1, 0, 2), (0, 1, 3)) == (2, 3)
    assert crossing((1, 1, 2), (2, 2, 5)) is None


def test_in_a_row():
    assert in_a_row([(0, 0), (1, 1), (5, 5)])
    assert not in_a_row([(0, 0), (1, 1), (5, 5.001)])


def test_decimal_rounds_half_up():
    assert decimal(Fraction(1, 3), 4) == "0.3333"
    assert decimal(Fraction(2, 3), 2) == "0.67"
    assert decimal(Fraction(1, 2), 0) == "1"
    assert decimal(as_fraction(lambda: sqrt(2), 50), 10) == "1.4142135624"
