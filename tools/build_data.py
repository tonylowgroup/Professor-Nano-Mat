#!/usr/bin/env python3
"""Build data/materials.js for the Professor Nano band-label explorer.

Character tables come from the Bilbao Crystallographic Server, as packaged in
the open-source `irreptables` package (part of IrRep, GPLv3):
    pip install irreptables sympy numpy
Every character is used exactly as Bilbao lists it (same coset
representatives {R|v}, same e^{-ik.t} convention). This script adds:
  * classes: co-group elements grouped by conjugacy and identical characters
  * lowest-order basis functions, found by computing the characters of
    candidate function sets and matching them to the table (no lookup)
  * orbital content of each irrep, from Bilbao's elementary band
    representations (s and p orbitals on the occupied Wyckoff sites)
  * BSW and Mulliken names, curated in CURATED below and checked against the
    computed basis functions (see tools/check_data.py)

Run:  python tools/build_data.py   (writes data/materials.js and data/materials.json)
"""
import json, os, itertools
from fractions import Fraction
import numpy as np
import sympy as sp
import irreptables

TABLES = os.path.join(os.path.dirname(irreptables.__file__), "data")
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "data")

x, y, z = sp.symbols("x y z")

# ---------------------------------------------------------------- parsing
def parse_table(sg):
    lines = open(os.path.join(TABLES, "tables", f"irreps-SG={sg}-scal.dat")).read().splitlines()
    syms, kpts, i = [], {}, 0
    while not lines[i].startswith("symmetries="):
        i += 1
    i += 1
    while lines[i].strip():
        n = lines[i].split()
        syms.append((np.array(n[:9], int).reshape(3, 3), np.array(n[9:12], float)))
        i += 1
    cur = None
    for ln in lines[i:]:
        if ln.strip().startswith("kpoint"):
            a, b, c = ln.split(":")
            cur = a.split()[1]
            kpts[cur] = {"k": [float(v) for v in b.split()],
                         "isym": [int(v) - 1 for v in c.split()], "irreps": []}
        elif ln.strip() and cur:
            n = ln.split()
            nop = len(kpts[cur]["isym"])
            vals = [float(v) for v in n[2:]]
            if len(vals) == nop:
                ch = vals
            else:  # complex: |chi| then phase/pi
                ch = [complex(a * np.exp(1j * np.pi * p)) for a, p in zip(vals[:nop], vals[nop:2 * nop])]
            kpts[cur]["irreps"].append({"label": n[0], "dim": int(n[1]), "chars": ch})
    return syms, kpts


def parse_ebrs(bns):
    d = json.load(open(os.path.join(TABLES, "ebrs", f"{bns}_ebrs.json")))["single"]
    return d["ebrs"]

# ---------------------------------------------------------------- geometry
def frac(v, den=12):
    f = Fraction(v).limit_denominator(den)
    return f


def cart(R, M):
    return M @ R @ np.linalg.inv(M)


def op_info(R, t, M):
    """Seitz-type description of {R|t}. R acts on fractional coordinates."""
    Rc = cart(R, M)
    d = int(round(np.linalg.det(Rc)))
    P = Rc * d                      # proper part (Cartesian)
    Pf = R * d                      # proper part (fractional)
    tr = np.trace(P)
    order = {3: 1, -1: 2, 0: 3, 1: 4, 2: 6}[int(round(tr))]
    info = {"det": d, "order": order}
    if order == 1:
        info["sym"] = "1" if d == 1 else "-1"
        info["axis"] = None
        info["sense"] = ""
    else:
        w, v = np.linalg.eig(Pf.astype(float))
        a = np.real(v[:, np.argmin(abs(w - 1))])
        a = a / np.max(abs(a))
        # smallest integers
        for m in range(1, 7):
            if np.allclose(a * m, np.round(a * m), atol=1e-6):
                a = np.round(a * m).astype(int)
                break
        nz = [c for c in a if c != 0]
        if nz[0] < 0:
            a = -a
        n_c = M @ a
        n_c = n_c / np.linalg.norm(n_c)
        s = np.array([P[2, 1] - P[1, 2], P[0, 2] - P[2, 0], P[1, 0] - P[0, 1]]) / 2
        sense = "" if order == 2 else ("+" if s @ n_c > 0 else "-")
        sym = str(order)
        # improper element = -1 * (proper part): -1*2 = m, -1*3 = -3 (S6), -1*4 = -4 (S4), -1*6 = -6 (S3)
        if d == -1:
            sym = "m" if order == 2 else "-" + str(order)
        info.update(sym=sym, axis=[int(c) for c in a], sense=sense)
    info["t"] = [str(frac(v % 1)) for v in t]
    # Schoenflies-type class name
    if d == 1:
        info["sch"] = {1: "E", 2: "C2", 3: "C3", 4: "C4", 6: "C6"}[order]
    else:
        info["sch"] = {1: "i", 2: "σ", 3: "S6", 4: "S4", 6: "S3"}[order]
    return info

# ------------------------------------------------------- basis functions
def poly_char(funcs, Rc):
    """trace of the action f(r) -> f(R^-1 r) on span(funcs); None if not invariant"""
    Ri = np.linalg.inv(Rc)
    X = sp.Matrix([x, y, z])
    Rs = sp.Matrix(3, 3, lambda i, j: sp.nsimplify(round(Ri[i, j], 12), [sp.sqrt(3)]))
    new = Rs * X
    sub = {x: new[0], y: new[1], z: new[2]}
    polys = [sp.Poly(sp.expand(f), x, y, z) for f in funcs]
    tpolys = [sp.Poly(sp.expand(sp.sympify(f).xreplace(sub)), x, y, z) for f in funcs]
    mons = sorted(set(m for P in polys + tpolys for m in P.monoms()))
    A = sp.Matrix([[P.coeff_monomial(m) for P in polys] for m in mons])
    B = sp.Matrix([[P.coeff_monomial(m) for P in tpolys] for m in mons])
    D = (A.T * A).inv() * A.T * B
    if sp.simplify(A * D - B) != sp.zeros(*B.shape):
        return None
    return complex(sp.N(D.trace()))


def axial_char(idx, Rc):
    d = np.linalg.det(Rc)
    S = d * Rc
    other = [i for i in range(3) if i not in idx]
    if other and not np.allclose(S[np.ix_(other, idx)], 0, atol=1e-9):
        return None
    return float(np.trace(S[np.ix_(idx, idx)]))


def cyc(f):
    return [f.xreplace({x: a, y: b, z: c}) for a, b, c in ((x, y, z), (y, z, x), (z, x, y))]

S = sp.sympify
# (display html, list of sympy functions). Order = preference.
P2 = lambda a, b: f"{a}<sup>2</sup>"
CAND = []
def add(html, funcs, deg):
    CAND.append((deg, html, [S(f) for f in funcs]))
add("1 (s)", ["1"], 0)
for v in ["x", "y", "z"]:
    add(v, [v], 1)
add("(x, y)", ["x", "y"], 1); add("(y, z)", ["y", "z"], 1); add("(x, z)", ["x", "z"], 1)
add("(x, y, z) (p)", ["x", "y", "z"], 1)
for h, f in [("x²+y²", "x**2+y**2"), ("z²", "z**2"), ("x²", "x**2"), ("y²", "y**2"),
             ("xy", "x*y"), ("yz", "y*z"), ("xz", "x*z"),
             ("x²−y²", "x**2-y**2"), ("z²−x²", "z**2-x**2"), ("y²−z²", "y**2-z**2")]:
    add(h, [f], 2)
add("(xz, yz)", ["x*z", "y*z"], 2); add("(xy, yz)", ["x*y", "y*z"], 2); add("(xy, xz)", ["x*y", "x*z"], 2)
add("(x²−y², xy)", ["x**2-y**2", "x*y"], 2)
add("(x²−y², 2z²−x²−y²) (e<sub>g</sub>)", ["x**2-y**2", "2*z**2-x**2-y**2"], 2)
add("(xy, yz, zx) (t<sub>2g</sub>)", ["x*y", "y*z", "z*x"], 2)
for h, f in [("xyz", "x*y*z"), ("z(x²−y²)", "z*(x**2-y**2)"), ("y(z²−x²)", "y*(z**2-x**2)"), ("x(y²−z²)", "x*(y**2-z**2)"),
             ("x(x²−3y²)", "x*(x**2-3*y**2)"), ("y(3x²−y²)", "y*(3*x**2-y**2)")]:
    add(h, [f], 3)
add("(z(x²−y²), xyz)", ["z*(x**2-y**2)", "x*y*z"], 3)
add("(x(y²−z²), y(z²−x²), z(x²−y²))", ["x*(y**2-z**2)", "y*(z**2-x**2)", "z*(x**2-y**2)"], 3)
for h, f in [("xy(x²−y²)", "x*y*(x**2-y**2)"), ("yz(y²−z²)", "y*z*(y**2-z**2)"), ("zx(z²−x²)", "z*x*(z**2-x**2)"),
             ("xz(x²−3y²)", "x*z*(x**2-3*y**2)"), ("yz(3x²−y²)", "y*z*(3*x**2-y**2)")]:
    add(h, [f], 4)
add("(xy(x²−y²), yz(y²−z²), zx(z²−x²))", ["x*y*(x**2-y**2)", "y*z*(y**2-z**2)", "z*x*(z**2-x**2)"], 4)
for h, f in [("xyz(x²−y²)", "x*y*z*(x**2-y**2)"), ("xyz(z²−x²)", "x*y*z*(z**2-x**2)"), ("xyz(y²−z²)", "x*y*z*(y**2-z**2)")]:
    add(h, [f], 5)
add("(xyz(x²−y²), xyz(2z²−x²−y²))", ["x*y*z*(x**2-y**2)", "x*y*z*(2*z**2-x**2-y**2)"], 5)
add("x⁴(y²−z²) + cyclic", [sum(cyc(S("x**4*(y**2-z**2)")))], 6)
add("xy(3x²−y²)(x²−3y²)", ["x*y*(3*x**2-y**2)*(x**2-3*y**2)"], 6)
add("xyz(3x²−y²)(x²−3y²)", ["x*y*z*(3*x**2-y**2)*(x**2-3*y**2)"], 7)
add("z·xy(3x²−y²)(x²−3y²)", ["z*x*y*(3*x**2-y**2)*(x**2-3*y**2)"], 7)
add("xyz·[x⁴(y²−z²) + cyclic]", [S("x*y*z") * sum(cyc(S("x**4*(y**2-z**2)")))], 9)
AXIAL = [("R<sub>x</sub>", [0]), ("R<sub>y</sub>", [1]), ("R<sub>z</sub>", [2]),
         ("(R<sub>x</sub>, R<sub>y</sub>)", [0, 1]), ("(R<sub>y</sub>, R<sub>z</sub>)", [1, 2]), ("(R<sub>x</sub>, R<sub>z</sub>)", [0, 2]),
         ("(R<sub>x</sub>, R<sub>y</sub>, R<sub>z</sub>)", [0, 1, 2])]


def basis_for(kp_ops, irreps):
    """kp_ops: Cartesian rotation matrices of the little co-group, in table order."""
    cand_chars = []
    for deg, html, funcs in CAND:
        if len(funcs) > 3:
            continue
        chars = []
        for Rc in kp_ops:
            c = poly_char(funcs, Rc)
            if c is None:
                chars = None
                break
            chars.append(c)
        if chars is not None:
            cand_chars.append((deg, html, len(funcs), np.array(chars)))
    ax_chars = []
    for html, idx in AXIAL:
        chars = [axial_char(idx, Rc) for Rc in kp_ops]
        if None not in chars:
            ax_chars.append((html, len(idx), np.array(chars)))
    out = {}
    for ir in irreps:
        ch = np.array(ir["chars"], complex)
        hits = [(deg, html) for deg, html, n, c in cand_chars if n == ir["dim"] and np.allclose(c, ch, atol=1e-6)]
        res = []
        if hits:
            dmin = min(d for d, _ in hits)
            res = [h for d, h in hits if d == dmin][:2]
        res += [h for h, n, c in ax_chars if n == ir["dim"] and np.allclose(c, ch, atol=1e-6)][:1]
        out[ir["label"]] = res
    return out

# --------------------------------------------------------------- materials
CUBIC = np.eye(3)
HEX = np.array([[1, -0.5, 0], [0, np.sqrt(3) / 2, 0], [0, 0, 1]])  # columns a1,a2,a3 (c set to 1; only directions matter)

MATERIALS = [
    {
        "id": "mp-149", "formula": "Si", "name": "Silicon (diamond structure)",
        "sg": 227, "sg_symbol": "Fd-3m", "sg_html": "Fd3̄m", "pointgroup": "O<sub>h</sub> (m3̄m)",
        "symmorphic": False, "lattice": "face-centred cubic", "bz": "fcc", "bns": "227.129",
        "origin": "Origin choice 2 (inversion centre at the origin), as in Bilbao's tables. Si atoms at 8a: (1/8, 1/8, 1/8) and (7/8, 7/8, 7/8) + fcc translations.",
        "sites": [{"el": "Si", "wyckoff": "8a", "site_sym": "T<sub>d</sub> (4̄3m)"}],
        "orbitals": [("Si", "8a", "A1", "s"), ("Si", "8a", "T2", "p")],
        "points": ["GM", "X", "L"], "inactive": ["W", "K", "U"],
        "summary": "Nonsymmorphic: the diamond glide and screw operations carry a quarter-cell translation. They do nothing at Γ, but at X they force every band to be twofold degenerate.",
        "mp_note": "",
    },
    {
        "id": "mp-2534", "formula": "GaAs", "name": "Gallium arsenide (zincblende structure)",
        "sg": 216, "sg_symbol": "F-43m", "sg_html": "F4̄3m", "pointgroup": "T<sub>d</sub> (4̄3m)",
        "symmorphic": True, "lattice": "face-centred cubic", "bz": "fcc", "bns": "216.75",
        "origin": "Ga at 4a (0, 0, 0), As at 4c (1/4, 1/4, 1/4) + fcc translations. Swapping which atom sits at the origin relabels the X states (X₁ ↔ X₃, X₂ ↔ X₄): s on Ga gives X₁ here, s on As gives X₃. Check the setting before comparing with a book.",
        "sites": [{"el": "Ga", "wyckoff": "4a", "site_sym": "T<sub>d</sub> (4̄3m)"}, {"el": "As", "wyckoff": "4c", "site_sym": "T<sub>d</sub> (4̄3m)"}],
        "orbitals": [("Ga", "4a", "A1", "s"), ("Ga", "4a", "T2", "p"), ("As", "4c", "A1", "s"), ("As", "4c", "T2", "p")],
        "points": ["GM", "X", "L"], "inactive": ["W", "K", "U"],
        "summary": "Symmorphic. Like silicon, but the two atoms differ, so inversion is lost: no g/u parity labels. At X only the X₅ states come in pairs, instead of every band as in silicon.",
        "mp_note": "",
    },
    {
        "id": "graphene", "formula": "C", "name": "Graphene (single layer)",
        "sg": 191, "sg_symbol": "P6/mmm", "sg_html": "P6/mmm", "pointgroup": "D<sub>6h</sub> (6/mmm)",
        "symmorphic": True, "lattice": "hexagonal (2D)", "bz": "hex", "bns": "191.234",
        "origin": "Layer group p6/mmm (No. 80); for k in the plane its labels are those of space group P6/mmm (No. 191), which are shown here. C atoms at 2c: (1/3, 2/3, 0) and (2/3, 1/3, 0).",
        "sites": [{"el": "C", "wyckoff": "2c", "site_sym": "D<sub>3h</sub> (6̄m2)"}],
        "orbitals": [("C", "2c", "A1'", "s"), ("C", "2c", "E'", "p<sub>x</sub>, p<sub>y</sub>"), ("C", "2c", "A2''", "p<sub>z</sub>")],
        "points": ["GM", "K", "M"], "inactive": [],
        "summary": "Symmorphic, with a sixfold axis. The two p<sub>z</sub> bands must touch at K: they form one twofold irrep there, which is the Dirac point.",
        "mp_note": "The Materials Project indexes bulk crystals, so there is no verified mp-ID for a single graphene layer here. Its parent crystal is graphite, mp-48.",
        "parent": "mp-48",
    },
]

MATERIALS.append({
    "id": "square", "formula": "Square lattice", "name": "Course model: one atom per cell, flat square layer",
    "aliases": ["square", "square lattice", "p4m", "p4/mmm"],
    "sg": 123, "sg_symbol": "P4/mmm", "sg_html": "P4/mmm", "pointgroup": "D<sub>4h</sub> (4/mmm)",
    "symmorphic": True, "lattice": "square (2D)", "bz": "square", "bns": "123.340",
    "origin": "Layer group p4/mmm (No. 61); for k in the plane its labels are those of space group P4/mmm (No. 123), which are shown here. One atom at 1a (0, 0, 0). Seen from above, with the z → −z operations dropped, its symmetry is the C<sub>4v</sub> (p4m) of the course's plaquette.",
    "sites": [{"el": "atom", "wyckoff": "1a", "site_sym": "D<sub>4h</sub> (4/mmm)"}],
    "orbitals": [("atom", "1a", "A1g", "s"), ("atom", "1a", "Eu", "p<sub>x</sub>, p<sub>y</sub>"), ("atom", "1a", "A2u", "p<sub>z</sub>"),
                 ("atom", "1a", "A1g", "d<sub>z²</sub>"), ("atom", "1a", "B1g", "d<sub>x²−y²</sub>"), ("atom", "1a", "B2g", "d<sub>xy</sub>"),
                 ("atom", "1a", "Eg", "d<sub>xz</sub>, d<sub>yz</sub>")],
    "points": ["GM", "X", "M"], "inactive": [],
    "summary": "The course's square-lattice model. Symmorphic, so every table is a point-group table: D<sub>4h</sub> at Γ and M, D<sub>2h</sub> at X.",
    "mp_note": "A model, not a material, so it has no Materials Project ID.",
})
for m in MATERIALS:
    m.setdefault("aliases", [])
MATERIALS[2]["aliases"] = ["honeycomb", "graphene"]

# Formula search: other polymorphs we list but have not curated yet.
POLYMORPHS = {
    "Si": [],
    "GaAs": [{"id": "mp-8883", "name": "GaAs, wurtzite (P6₃mc, No. 186)"}],
    "C": [{"id": "mp-48", "name": "Graphite (P6₃/mmc, No. 194)"}, {"id": "mp-47", "name": "Lonsdaleite, hexagonal diamond (P6₃/mmc, No. 194)"}],
}

POINT_COORDS = {  # conventional reciprocal coordinates, for drawing only
    "fcc": {"GM": [0, 0, 0], "X": [0, 1, 0], "L": [.5, .5, .5], "W": [.5, 1, 0], "K": [.75, .75, 0], "U": [.25, 1, .25]},
    "hex": {"GM": [0, 0, 0], "K": [1 / 3, 1 / 3, 0], "M": [.5, 0, 0]},
    "square": {"GM": [0, 0, 0], "X": [0, .5, 0], "M": [.5, .5, 0]},
}
DISPLAY = {"GM": "Γ"}

# Curated BSW names, keyed by Bilbao label (from the course's Ep07 BSW table).
# Mulliken names are NOT curated: mulliken() derives them from the characters
# with the rules stated in its docstring, and tools/check_data.py checks that
# each BSW name sits on the Mulliken irrep the course's table gives it.
BSW = {
    (227, "GM"): {"GM1+": "Γ1", "GM2+": "Γ2", "GM3+": "Γ12", "GM4+": "Γ15'", "GM5+": "Γ25'",
                  "GM1-": "Γ1'", "GM2-": "Γ2'", "GM3-": "Γ12'", "GM4-": "Γ15", "GM5-": "Γ25"},
    (227, "L"): {"L1+": "L1", "L2+": "L2", "L3+": "L3", "L1-": "L1'", "L2-": "L2'", "L3-": "L3'"},
    (216, "GM"): {"GM1": "Γ1", "GM2": "Γ2", "GM3": "Γ12", "GM4": "Γ15", "GM5": "Γ25"},
    (216, "L"): {"L1": "L1", "L2": "L2", "L3": "L3"},
}
# Point groups whose irreps have no Mulliken name here (nonsymmorphic, projective irreps)
NO_MULLIKEN = {(227, "X")}

# Basis-function frame per point: rows are the x, y, z used for basis functions and
# Mulliken subscripts, in the Cartesian axes of the crystal. Default: crystal axes.
def _frame_M():
    xk = np.array([np.sqrt(3) / 2, 0.5, 0.0])      # along b1, i.e. along Gamma-M
    return np.array([xk, np.cross([0, 0, 1], xk), [0, 0, 1]])
FRAME = {(191, "M"): _frame_M()}
FRAME_NOTE = {(191, "M"): "For basis functions and Mulliken names at M: x along Γ→M, y in the plane perpendicular to it, z normal to the layer."}

POINT_NOTES = {
    (123, "GM"): ["Little co-group D<sub>4h</sub>: the plain point-group table of a flat square. Drop the operations that flip z and what is left is the C<sub>4v</sub> table of episodes 1–3.",
                  "Same B₁/B₂ convention as the course: B₁ is +1 on the twofold axes and mirrors along x and y, so d<sub>x²−y²</sub> is B<sub>1g</sub> and d<sub>xy</sub> is B<sub>2g</sub>.",
                  "Watch the numbering: Bilbao follows Koster's D<sub>4h</sub> order, so Γ₂ is B₁, Γ₃ is A₂ and Γ₄ is B₂, not the Mulliken order."],
    (123, "X"): ["Little co-group D<sub>2h</sub>, with k along y. All irreps are one-dimensional, so nothing forces bands to meet at X.",
                 "Mulliken B₁, B₂, B₃ are symmetric under the twofold rotation about z, y and x."],
    (123, "M"): ["Little co-group D<sub>4h</sub> again, the same table as at Γ. With the atom at the origin every orbital keeps the same number at M as at Γ.",
                 "Move the s orbital to the centre of the square (Wyckoff 1c) and it appears as M₄⁺ here and X₄⁻ at X, instead of M₁⁺ and X₁⁺: where the orbital sits changes the labels (Bilbao BANDREP)."],
    (227, "GM"): ["At Γ every translation phase is 1, so the table is the plain O<sub>h</sub> point-group table, even though diamond is nonsymmorphic.",
                  "BSW names as in Bouckaert, Smoluchowski and Wigner (1936). Bilbao's numbers follow Koster's point-group tables, with + and − for parity."],
    (227, "X"): ["<b>Nonsymmorphic point.</b> The little co-group is D<sub>4h</sub>, but its 16 operations include glides and screws with a ¼-cell translation. The only allowed irreps are four twofold ones, so every band at X is (at least) doubly degenerate: band sticking.",
                 "Do not use the symmorphic D<sub>4h</sub> table (X₁…X₅′) here. Those labels belong to a simple fcc crystal such as copper, not diamond.",
                 "BSW (1936) treated symmorphic cubic lattices only. Textbooks use Herring's (1942) names X₁–X₄ for diamond; check that their numbering matches Bilbao's before mixing them.",
                 "Characters depend on the chosen coset representative {R|v}: adding a lattice translation t multiplies χ by e<sup>−ik·t</sup>. The representatives shown are Bilbao's."],
    (227, "L"): ["At L the 12 operations that survive have no fractional translation in this setting, so the table is the D<sub>3d</sub> point-group table along the [111] axis.",
                 "BSW-style names L₁…L₃′ as used for silicon in the course (valence top L₃′)."],
    (216, "GM"): ["T<sub>d</sub> has no inversion, so there are no g/u (or ′) parity labels.",
                  "Watch the numbering: Bilbao calls the p-like triplet (x, y, z) GM4, while some textbooks number T<sub>2</sub> as Γ<sub>5</sub>. The characters and basis functions settle it."],
    (216, "X"): ["Little co-group D<sub>2d</sub>, with its principal axis along k (the y axis in this setting). Symmorphic, so there is no forced degeneracy beyond the twofold X5.",
                 "Mulliken B₁/B₂ depend on which twofold axes are called C₂′; here they follow the basis functions shown.",
                 "BSW-style X labels for zincblende depend on which atom is at the origin, so only Bilbao's are shown."],
    (216, "L"): ["Little co-group C<sub>3v</sub>, axis along [111]."],
    (191, "GM"): ["BSW (1936) treated cubic lattices only, so there are no BSW names for graphene.",
                  "Mulliken B₁/B₂ for D<sub>6h</sub> depend on which mirrors are called σ<sub>v</sub>; here they follow the basis functions shown, with x along a₁."],
    (191, "K"): ["Little co-group D<sub>3h</sub>. The p<sub>z</sub> orbitals on the two C atoms give K6, a twofold irrep: the π and π* bands must meet here. That is the Dirac point.",
                 "Mulliken subscripts depend on axis choice; they follow the basis functions shown."],
    (191, "M"): ["Little co-group D<sub>2h</sub>. All irreps are one-dimensional, so nothing forces bands to meet at M.",
                 "B₁/B₂/B₃ subscripts depend on which axis is called x, y, z; here they follow the basis functions shown."],
}


def mulliken(classes, irreps, Rcs_frame):
    """Mulliken names from characters, with these conventions (state them on screen):
    cubic groups (O_h, T_d): A/T subscript 1 if chi(C4) = +1 (O_h) or chi(S4) = +1 (T_d).
    D_2h: B1, B2, B3 symmetric under C2 about z, y, x of the frame.
    Otherwise: principal axis = axis of the highest-order proper rotation (S4 for D_2d);
    A if chi(principal rotation) = +1; subscript 1 if chi(C2') = +1, where C2' is the
    perpendicular twofold class that contains a lattice direction [100]-type axis
    (first such class), else chi(sigma_v) = +1; E1/E2 from chi(C6) or chi(C4) sign;
    g/u from inversion; prime/double prime from sigma_h when there is no inversion."""
    def col(pred):
        return [i for i, c in enumerate(classes) if pred(c)]
    sch = [c["sch"] for c in classes]
    ax = [c["axis_f"] for c in classes]
    nC3 = sum(c["size"] for c in classes if c["sch"] == "C3")
    inv = col(lambda c: c["sch"] == "i")
    names = []
    if nC3 == 8:  # cubic
        key = col(lambda c: c["sch"] == "C4") or col(lambda c: c["sch"] == "S4")
        for ir in irreps:
            ch = ir["chars"]; d = ir["dim"]
            L = {1: "A", 2: "E", 3: "T"}[d]
            if d != 2:
                L += "1" if ch[key[0]] > 0 else "2"
            if inv:
                L += "g" if ch[inv[0]] > 0 else "u"
            names.append(L)
        return names
    proper = [(c["order"], i) for i, c in enumerate(classes) if c["det"] == 1 and c["sch"] != "E"]
    nmax = max(o for o, i in proper) if proper else 1
    c2s = col(lambda c: c["sch"] == "C2")
    if nmax == 2 and not col(lambda c: c["sch"] == "S4") and len(c2s) == 3:  # D2 / D2h
        lab = {}
        for i in c2s:
            lab["xyz"[int(np.argmax(np.abs(ax[i])))]] = i
        for ir in irreps:
            ch = ir["chars"]
            if all(ch[i] > 0 for i in c2s):
                L = "A"
            else:
                L = "B" + {"z": "1", "y": "2", "x": "3"}[[k for k, i in lab.items() if ch[i] > 0][0]]
            if inv:
                L += "g" if ch[inv[0]] > 0 else "u"
            names.append(L)
        return names
    s4 = col(lambda c: c["sch"] == "S4")
    if nmax == 2 and s4:
        pcol = s4[0]
    else:
        pcol = [i for o, i in proper if o == nmax][0]
    pax = ax[pcol]
    perp = lambda a: abs(a @ pax) < 1e-6
    par = lambda a: np.linalg.norm(np.cross(a, pax)) < 1e-6
    c2p = [i for i in c2s if perp(ax[i])]
    # prefer the class whose representative axis is a [100]-type lattice direction
    c2p.sort(key=lambda i: (classes[i]["lattice_axis_rank"], i))
    sv = [i for i in col(lambda c: c["sch"] == "σ") if perp(ax[i])]   # sigma_v: normal perpendicular to principal axis
    sv.sort(key=lambda i: (classes[i]["lattice_axis_rank"], i))
    sh = [i for i in col(lambda c: c["sch"] == "σ") if par(ax[i])]
    for ir in irreps:
        ch = ir["chars"]; d = ir["dim"]
        if d == 1:
            L = "A" if ch[pcol] > 0 else "B"
            ref = c2p or sv
            if ref and (len(c2p) + len(sv)) > 0 and not (nmax == 3 and not c2p and not sv):
                L += "1" if ch[ref[0]] > 0 else "2"
        else:
            L = "E"
            if nmax == 6:
                L += "1" if ch[pcol] > 0 else "2"
        if inv:
            L += "g" if ch[inv[0]] > 0 else "u"
        elif sh:
            L += "'" if ch[sh[0]] > 0 else "''"
        names.append(L)
    return names


_NOBSW_HEX = "BSW (1936) treated cubic lattices only (simple cubic, bcc, fcc), so there are no BSW names on a hexagonal zone. Graphene papers mostly use the Koster-style (Bilbao) names."
_NOBSW_SQ = "BSW (1936) treated cubic lattices only (simple cubic, bcc, fcc), so there are no BSW names on the square lattice."
for _k in [(191, "K"), (191, "M")]:
    POINT_NOTES[_k].append(_NOBSW_HEX)
for _k in [(123, "GM"), (123, "X"), (123, "M")]:
    POINT_NOTES[_k].append(_NOBSW_SQ)


def build():
    data = {"materials": [], "polymorphs": POLYMORPHS, "source": {
        "tables": "Bilbao Crystallographic Server (REPRES), via the irreptables package of IrRep (GPLv3)",
        "built_with": "tools/build_data.py"}}
    for m in MATERIALS:
        M = HEX if m["bz"] == "hex" else CUBIC
        syms, kpts = parse_table(m["sg"])
        ebrs = parse_ebrs(m["bns"])
        mat = {k: v for k, v in m.items() if k not in ("orbitals",)}
        mat["kpoints"] = {}
        for pname in m["points"]:
            kp = kpts[pname]
            ops = [syms[i] for i in kp["isym"]]
            Rcs = [cart(R, M) for R, t in ops]
            for Rc in Rcs:
                assert np.allclose(Rc @ Rc.T, np.eye(3), atol=1e-9), "not orthogonal: convention error"
            Q = FRAME.get((m["sg"], pname), np.eye(3))
            Rfs = [Q @ Rc @ Q.T for Rc in Rcs]          # in the basis-function frame
            infos = [op_info(R, t, M) for R, t in ops]
            n = len(ops)
            # conjugacy classes of rotation parts within the co-group
            cls_of = [-1] * n
            ncls = 0
            for i in range(n):
                if cls_of[i] >= 0:
                    continue
                for j in range(n):
                    if any(np.allclose(S_ @ Rcs[i] @ S_.T, Rcs[j], atol=1e-9) for S_ in Rcs):
                        cls_of[j] = ncls
                ncls += 1
            # split a class further when Bilbao's characters differ inside it
            cols = {}
            for i in range(n):
                key = (cls_of[i],) + tuple(np.round(np.array([ir["chars"][i] for ir in kp["irreps"]], complex), 6))
                cols.setdefault(key, []).append(i)
            ORD = {1: 0, 6: 1, 3: 2, 4: 3, 2: 4}
            colist = sorted(cols.values(), key=lambda idx: (infos[idx[0]]["det"] < 0 and infos[idx[0]]["sch"] != "E",
                                                            ORD[infos[idx[0]]["order"]], len(idx), min(idx)))
            classes = []
            for idx in colist:
                rep = min(idx, key=lambda i: (np.linalg.norm(ops[i][1] % 1), infos[i]["sense"] == "-", i))
                inf = infos[rep]
                # axis of the proper part, in the basis-function frame
                Pf = Rfs[rep] * inf["det"]
                if inf["order"] > 1:
                    w, v = np.linalg.eig(Pf)
                    axf = np.real(v[:, np.argmin(abs(w - 1))]); axf = axf / np.linalg.norm(axf)
                else:
                    axf = np.zeros(3)
                rank = min(sum(1 for c in (infos[i]["axis"] or [0, 0, 0]) if c != 0) for i in idx)
                classes.append({"size": len(idx), "rep": inf, "ops": idx, "sch": inf["sch"], "det": inf["det"],
                                "order": inf["order"], "axis_f": axf, "lattice_axis_rank": rank})
            basis = basis_for(Rfs, kp["irreps"])
            # orbital content from EBRs
            orb = {ir["label"]: [] for ir in kp["irreps"]}
            for el, wy, site_ir, oname in m["orbitals"]:
                e = [e for e in ebrs if e["wyckoff_position"].startswith(wy + "(") and e["ebr_name"].split("↑")[0] == site_ir]
                assert len(e) == 1, (m["id"], wy, site_ir)
                for lab in e[0]["irrep_list"]:
                    if lab in orb:
                        orb[lab].append(f"{oname} on {el} ({wy})")
            bsw = BSW.get((m["sg"], pname), {})
            irreps = []
            import re as _re
            def _order(ir):
                mm = _re.match(r"^\D+(\d+)([+-]?)$", ir["label"])
                return (mm.group(2) == "-", int(mm.group(1)))
            for ir in sorted(kp["irreps"], key=_order):
                ch = [complex(c) for c in ir["chars"]]
                assert all(abs(c.imag) < 1e-9 for c in ch), "complex characters not handled in the page yet"
                irreps.append({"bilbao": ir["label"], "bsw": bsw.get(ir["label"]), "dim": ir["dim"],
                               "chars": [round(ch[cl["ops"][0]].real, 4) for cl in classes],
                               "basis": basis[ir["label"]], "orbitals": orb[ir["label"]]})
            if (m["sg"], pname) in NO_MULLIKEN:
                for ir in irreps:
                    ir["mulliken"] = None
            else:
                for ir, name in zip(irreps, mulliken(classes, irreps, Rfs)):
                    ir["mulliken"] = name
            # little co-group order check
            assert sum(ir["dim"] ** 2 for ir in kp["irreps"]) in (n, 2 * n, 4 * n), "dimension sum check"
            mat["kpoints"][pname] = {
                "name": DISPLAY.get(pname, pname), "bilbao": pname, "k": [str(frac(v)) for v in kp["k"]],
                "draw": POINT_COORDS[m["bz"]][pname], "order": n,
                "classes": [{"size": c["size"], "rep": c["rep"], "sch": c["sch"]} for c in classes],
                "irreps": irreps, "notes": POINT_NOTES[(m["sg"], pname)] + ([FRAME_NOTE[(m["sg"], pname)]] if (m["sg"], pname) in FRAME_NOTE else []),
            }
        mat["inactive"] = [{"name": p, "draw": POINT_COORDS[m["bz"]][p]} for p in m["inactive"]]
        data["materials"].append(mat)
    os.makedirs(OUT, exist_ok=True)
    js = json.dumps(data, ensure_ascii=False, indent=1)
    open(os.path.join(OUT, "materials.json"), "w").write(js + "\n")
    open(os.path.join(OUT, "materials.js"), "w").write("// generated by tools/build_data.py; do not edit by hand\nwindow.PNM_DATA = " + js + ";\n")
    return data


if __name__ == "__main__":
    d = build()
    for m in d["materials"]:
        for p, kp in m["kpoints"].items():
            print(m["id"], p, "classes:", ["%d%s{%s%s%s|%s}" % (c["size"], c["sch"], c["rep"]["sym"], c["rep"]["sense"], c["rep"]["axis"] or "", ",".join(c["rep"]["t"])) for c in kp["classes"]])
            for ir in kp["irreps"]:
                print("   ", ir["bilbao"], ir["bsw"], ir["mulliken"], ir["chars"], ir["basis"], ir["orbitals"])
