from dataclasses import dataclass

@dataclass(frozen=True)
class Variant:
    sku: str
    stock: int
    customer: int
    reseller: int
    retailer: int
    wholesale: int

variants = (
    Variant("DEMO-R-X", 4, 49900, 39900, 36900, 34900),
    Variant("DEMO-R-XXL", 3, 51900, 41900, 38900, 36900),
    Variant("DEMO-G-S", 6, 48900, 38900, 35900, 33900),
    Variant("DEMO-G-X", 1, 49900, 39900, 36900, 34900),
    Variant("DEMO-G-XXL", 8, 50900, 40900, 37900, 35900),
)

def complete_set(role: str, sets: int) -> tuple[int, int]:
    if type(sets) is not int or sets <= 0:
        raise ValueError("positive integer set count required")
    if role not in {"retailer", "wholesale"}:
        raise ValueError("fixture role not eligible for set")
    if any(v.stock < sets for v in variants):
        raise ValueError("incomplete assortment stock")
    total = sum(getattr(v, role) * sets for v in variants)
    return len(variants) * sets, total

assert next(v for v in variants if v.sku == "DEMO-G-S").customer * 2 == 97800
assert complete_set("wholesale", 1) == (5, 176500)
assert complete_set("retailer", 1) == (5, 186500)
try:
    complete_set("wholesale", 2)
except ValueError as error:
    assert str(error) == "incomplete assortment stock"
else:
    raise AssertionError("insufficient component stock must block entire set")
assert 30000 + 70000 == 100000
print("V13 synthetic arithmetic reference checks passed.")
