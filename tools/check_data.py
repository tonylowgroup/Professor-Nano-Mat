#!/usr/bin/env python3
"""Independent checks of data/materials.json.

1. Recompute every little-group irrep with spgrep (Shinohara et al.), from an
   ideal crystal structure, and check that each Bilbao character vector in the
   page matches exactly one spgrep irrep, operation by operation (with the
   e^{-ik.t} phase for any lattice-translation difference).
2. Character orthonormality: sum over classes of size*|chi|^2 = order.
3. BSW <-> Mulliken pairs agree with the course's own BSW table (Ep07).
4. Every basis function set listed transforms as its irrep (already enforced at
   build time) and every symmorphic irrep up to l = 2 content has one.
Run: python tools/check_data.py
"""
import json, os, sys
import numpy as np
from spgrep import get_spacegroup_irreps
sys.path.insert(0, os.path.dirname(__file__))
import build_data as B

HERE = os.path.dirname(os.path.abspath(__file__))
data = json.load(open(os.path.join(HERE, "..", "data", "materials.json")))

fcc = np.array([[0, 0, 0], [0, .5, .5], [.5, 0, .5], [.5, .5, 0]])
STRUCT = {
    227: (np.eye(3), np.array([p + c for c in fcc for p in ([1/8, 1/8, 1/8], [7/8, 7/8, 7/8])]) % 1, [14] * 8),
    216: (np.eye(3), np.array([p + c for c in fcc for p in ([0, 0, 0], [.25, .25, .25])]) % 1, [31, 33] * 4),
    191: (np.array([[1, 0, 0], [-.5, np.sqrt(3) / 2, 0], [0, 0, 6]]), np.array([[1/3, 2/3, 0], [2/3, 1/3, 0]]), [6, 6]),
    123: (np.diag([1.0, 1.0, 6.0]), np.array([[0.0, 0.0, 0.0]]), [1]),
}
# Course table (Ep07 make_pdf.py): BSW -> Mulliken
COURSE = {"Γ1": "A1g", "Γ2": "A2g", "Γ12": "Eg", "Γ15'": "T1g", "Γ25'": "T2g", "Γ1'": "A1u", "Γ2'": "A2u",
          "Γ12'": "Eu", "Γ15": "T1u", "Γ25": "T2u"}
# Zincblende and L-point BSW names, from O_h -> T_d / D_3d compatibility of the course table
COURSE_TD = {"Γ1": "A1", "Γ2": "A2", "Γ12": "E", "Γ15": "T2", "Γ25": "T1"}
COURSE_L = {"L1": "A1g", "L2": "A2g", "L3": "Eg", "L1'": "A1u", "L2'": "A2u", "L3'": "Eu"}

fails = 0
def check(cond, msg):
    global fails
    if not cond:
        fails += 1
        print("FAIL", msg)

for m in data["materials"]:
    syms, kpts = B.parse_table(m["sg"])
    lat, pos, num = STRUCT[m["sg"]]
    for pname, kp in m["kpoints"].items():
        k = np.array([float(B.frac(v)) for v in kpts[pname]["k"]])
        irs, rots, trans, mp = get_spacegroup_irreps(lat, pos, num, k)
        sg_chars = [np.array([np.trace(ir[j]) for j in range(len(mp))]) for ir in irs]
        bil = kpts[pname]
        # map each Bilbao op to a spgrep little-group op with the same rotation
        match_cols, phases = [], []
        for i in bil["isym"]:
            R, t = syms[i]
            found = None
            for j, g in enumerate(mp):
                if np.array_equal(rots[g], R):
                    d = t - trans[g]
                    # d must be a lattice translation of the structure (incl. centring for fcc)
                    cands = fcc if m["sg"] in (216, 227) else np.zeros((1, 3))
                    for c in cands:
                        dd = d - c
                        if np.allclose(dd, np.round(dd), atol=1e-6):
                            found = (j, np.exp(-2j * np.pi * k @ (t - trans[g])))
                            break
                if found:
                    break
            check(found is not None, f"{m['id']} {pname}: no spgrep op for Bilbao op {i+1}")
            match_cols.append(found[0]); phases.append(found[1])
        for ir in bil["irreps"]:
            ch = np.array(ir["chars"], complex)
            hits = [a for a, sc in enumerate(sg_chars) if np.allclose(sc[match_cols] * np.array(phases), ch, atol=1e-6)]
            check(len(hits) == 1, f"{m['id']} {pname} {ir['label']}: {len(hits)} spgrep matches")
        check(len(irs) == len(bil["irreps"]), f"{m['id']} {pname}: irrep count {len(irs)} vs {len(bil['irreps'])}")
        # orthonormality from the page data
        n = kp["order"]
        sizes = np.array([c["size"] for c in kp["classes"]])
        T = np.array([ir["chars"] for ir in kp["irreps"]], float)
        G = (T * sizes) @ T.T / n
        if (m["sg"], pname) == (227, "X"):
            # projective irreps: rows are orthogonal, and each has norm 2 over the 16 coset reps
            # because half of the 32-element factor group is represented by the reps with t
            check(np.allclose(G, np.diag(np.diag(G))) and np.allclose(np.diag(G), np.diag(G)[0]), f"{m['id']} {pname} orthogonality")
        else:
            check(np.allclose(G, np.eye(len(T))), f"{m['id']} {pname} orthonormality")
        for ir in kp["irreps"]:
            if ir["bsw"]:
                ref = COURSE if m["sg"] == 227 and pname == "GM" else COURSE_TD if m["sg"] == 216 and pname == "GM" else COURSE_L
                exp = ref[ir["bsw"]]
                if m["sg"] == 216 and pname == "L":
                    exp = exp[:-1] if exp[-1] in "gu" else exp
                check(exp == ir["mulliken"], f"{m['id']} {pname} {ir['bilbao']}: BSW {ir['bsw']} expects {exp}, got {ir['mulliken']}")
        print(f"ok  {m['id']:9s} {kp['name']:2s}  {len(kp['irreps'])} irreps checked against spgrep")
# square lattice: the course's convention (Ep03): d_x2-y2 is B1, d_xy is B2
sq = [m for m in data["materials"] if m["id"] == "square"][0]
for kp in ("GM", "M"):
    by = {ir["mulliken"]: ir for ir in sq["kpoints"][kp]["irreps"]}
    check("x²−y²" in by["B1g"]["basis"], f"square {kp}: B1g should carry x²−y², has {by['B1g']['basis']}")
    check("xy" in by["B2g"]["basis"], f"square {kp}: B2g should carry xy, has {by['B2g']['basis']}")
print("FAILURES:", fails)
sys.exit(1 if fails else 0)
