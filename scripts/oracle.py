"""Member checks by eurocodepy (Paulo Cachim, MIT), an independent EC5
implementation, written to test/fixtures/oracle/eurocodepy-members.json.
test/oracle.test.ts compares this tool against it.

Run with a Python that has eurocodepy at the pinned commit (numpy is its only
import-time need):
    python3.12 -m venv ../oracle-venv
    ../oracle-venv/bin/pip install --no-deps numpy "git+https://github.com/pcachim/eurocodepy.git@a768cdf95f94836ab6c847cef966e785fc9ffdcd"
    ../oracle-venv/bin/python -I scripts/oracle.py

Cases avoid its known differences: C30 (its stiffness row is C27's), tension
members under 150 mm (it applies no kh to tension), and the squared shear sum
of its torsion check (the plain shear checks are compared).
"""
import json
import pathlib
import sys

from eurocodepy.ec5.materials import LoadDuration, ServiceClass, SolidTimber
from eurocodepy.ec5.uls.bending import calc_k_c, calc_k_m, check_bending_with_normal
from eurocodepy.ec5.uls.shear import check_shear_with_torsion
from eurocodepy.utils import RectangularCrossSection

COMMIT = "a768cdf95f94836ab6c847cef966e785fc9ffdcd"
DURATION = {"permanent": "Permanent", "long-term": "LongDuration", "medium-term": "MediumDuration",
            "short-term": "ShortDuration", "instantaneous": "Instantaneous"}

# grade, service class, duration, b, h (mm), N (kN, tension +), My, Mz (kNm), Vz, Vy (kN), lef y, z, lateral (mm)
CASES = [
    ("C24", 1, "medium-term", 50, 150, 25, 1.2, 0, 0, 0, 2400, 2400, 600),
    ("C24", 2, "short-term", 50, 200, 40, 2.0, 0.1, 0, 0, 3000, 1000, 1000),
    ("C18", 1, "permanent", 50, 150, 10, 0.5, 0, 0, 0, 3000, 3000, 3000),
    ("C16", 3, "medium-term", 75, 225, 30, 4.0, 0, 0, 0, 3000, 1200, 1200),
    ("C24", 1, "medium-term", 50, 150, -29.44, 0.928, 0, 0, 0, 2019, 600, 600),
    ("C24", 1, "medium-term", 50, 150, -29.44, 1.228, 0, 0, 0, 1514, 600, 600),
    ("C18", 1, "medium-term", 50, 50, -6.39, 0, 0, 0, 0, 1117, 1117, 1117),
    ("C18", 2, "short-term", 50, 100, -12, 0, 0, 0, 0, 2000, 2000, 2000),
    ("C24", 1, "short-term", 45, 195, -20, 1.5, 0, 0, 0, 2500, 2500, 2500),
    ("C16", 1, "permanent", 50, 150, -8, 0.3, 0, 0, 0, 1200, 1200, 1200),
    ("C24", 3, "medium-term", 100, 200, -150, 0, 0, 0, 0, 300, 300, 300),
    ("C24", 1, "instantaneous", 50, 150, 0, 2.0, 0, 0, 0, 1000, 1000, 1000),
    ("C18", 2, "medium-term", 63, 175, 0, 3.0, 0.2, 0, 0, 4000, 4000, 4000),
    ("C24", 1, "medium-term", 50, 150, 0, 0, 0, 5, 0, 1000, 1000, 1000),
    ("C18", 3, "short-term", 50, 100, 0, 0, 0, 3, 0.5, 1000, 1000, 1000),
    ("C24", 2, "long-term", 75, 200, -60, 2.0, 0, 0, 0, 3000, 1500, 1500),
    ("C16", 1, "medium-term", 50, 150, 15, 0.8, 0.05, 0, 0, 2000, 2000, 2000),
    ("C24", 1, "medium-term", 50, 75, -3, 0.1, 0, 0, 0, 900, 900, 900),
    ("C18", 1, "medium-term", 38, 140, -5, 0.4, 0, 0, 0, 2400, 600, 600),
    ("C24", 1, "short-term", 50, 150, 5, 1.5, 0, 0, 0, 2500, 2500, 2500),
]

# The worked example's governing stations under ULS 1.35 G + 1.5 S, from designTruss
# (test/fixtures/fink-truss): test/golden-design.test.ts checks the design still gives them.
EXAMPLE = {
    "top chord 1-2": ("C24", 1, "medium-term", 50, 150, -40.66336946620686, 1.5982015004085817, 0, 0, 0, 2523.509338171841, 600, 600),
    "bottom chord 1-7": ("C24", 1, "medium-term", 50, 150, 39.91490082756923, 0.514564510166899, 0, 0, 0, 3200, 3200, 3200),
    "web 7-2": ("C18", 1, "medium-term", 50, 50, -9.07966776037864, 0, 0, 0, 0, 1117.1836822297773, 1117.1836822297773, 1117.1836822297773),
}

out = []
for i, (grade, sc, duration, b, h, N, My, Mz, Vz, Vy, ly, lz, lm) in [*enumerate(CASES, 1), *EXAMPLE.items()]:
    timber = SolidTimber(grade)
    section = RectangularCrossSection(b / 1e3, h / 1e3)
    sc_, d_ = ServiceClass[f"SC{sc}"], LoadDuration[DURATION[duration]]
    bend = check_bending_with_normal(N, My, Mz, section, timber, ly, lz, lm, sc_, d_)
    shear = check_shear_with_torsion(Vy, Vz, 0, section, timber, sc_, d_)
    kc = calc_k_c(ly, lz, section, timber)
    out.append({
        "id": i,
        "input": {"grade": grade, "serviceClass": sc, "duration": duration, "b": b, "h": h,
                  "N": N, "My": My, "Mz": Mz, "Vz": Vz, "Vy": Vy, "lef": {"y": ly, "z": lz, "lateral": lm}},
        "result": {**bend["checks"], "kcy": kc[0], "kcz": kc[1], "kcrit": calc_k_m(lm, section, timber),
                   "shearZ": shear["checks"]["check_vz"], "shearY": shear["checks"]["check_vy"]},
    })

path = pathlib.Path(__file__).parent.parent / "test/fixtures/oracle/eurocodepy-members.json"
path.write_text(json.dumps({
    "oracle": f"eurocodepy {COMMIT} (EN 1995-1-1:2004 uls.bending.check_bending_with_normal, uls.shear.check_shear_with_torsion)",
    "python": sys.version.split()[0],
    "checks": "check1/check2: eqs (6.17)/(6.18) in tension or (6.19)/(6.20) in compression; check3: max of (6.23)/(6.24); check4: (6.33) or (6.35)",
    "cases": out,
}, indent=1) + "\n")
print(f"wrote {len(out)} cases to {path}")
