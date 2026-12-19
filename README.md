# Professor Nano · Tools for Symmetry Made Visible

The front page lists the tools: the **Band Label Explorer** (below) and **Band structure and
orbital projections** (DFT bands with orbital character) and **Shape of responses** (symmetry-allowed
entries of response tensors); the last two are in construction and show a placeholder.

## Band Label Explorer

A static web page for the YouTube course *Symmetry Made Visible: From Orbitals to Electronic Bands*.
Type a formula or a Materials Project ID, pick the crystal, click a high-symmetry point in its
Brillouin zone, and read the band labels there in three notations side by side:
**BSW** (Bouckaert, Smoluchowski & Wigner 1936), **Mulliken**, and **Bilbao / Koster**.

Prototype scope: silicon (mp-149: Γ, X, L), GaAs (mp-2534: Γ, X, L), graphene / honeycomb (Γ, K, M)
and the course's square-lattice model (P4/mmm with one atom per cell: Γ, X, M).
The flow is drawn in [docs/user_flow.md](docs/user_flow.md).

## Run it

It is plain HTML, CSS and JavaScript with no build step. Open `index.html` in a browser, or serve
the folder (`python -m http.server`). On GitHub Pages, publish the repository root.

## Where the numbers come from

* **Characters** are Bilbao Crystallographic Server tables (REPRES), as packaged in the
  `irreptables` data of [IrRep](https://github.com/stepan-tsirkin/irrep) (GPLv3). They are used as
  Bilbao gives them: same coset representatives {R|v}, origin choice 2 for Fd-3m, and the
  e<sup>−ik·t</sup> phase convention.
* **Classes** group the little co-group by conjugacy, split further wherever Bilbao's characters
  differ (this happens at silicon's X, where glides and screws carry a ¼-cell translation).
* **Basis functions** are computed, not copied: candidate polynomials are transformed by every
  operation, and the lowest-order sets whose characters match a row are kept.
* **"Built from"** comes from Bilbao's elementary band representations (s and p orbitals on the
  occupied Wyckoff sites).
* **Mulliken names** are derived from the characters by stated rules (see `mulliken()` in
  `tools/build_data.py`); the axis conventions are printed on the page where they matter.
* **BSW names** are curated for silicon and GaAs at Γ and L, from the course's own Ep07 table.
  BSW did not treat nonsymmorphic points, zincblende X or hexagonal lattices, so those cells are
  left blank on purpose.

## Checks

`tools/check_data.py` recomputes every little-group irrep independently with
[spgrep](https://github.com/spglib/spgrep) from an ideal crystal structure and checks that each
character vector on the page matches exactly one of them, operation by operation. It also checks
orthonormality, and that every BSW name sits on the Mulliken irrep the course table gives it.

```
pip install -r tools/requirements.txt
python tools/build_data.py     # writes data/materials.json and data/materials.js
python tools/check_data.py     # expects "FAILURES: 0"
```

## Adding a material

Add an entry to `MATERIALS` in `tools/build_data.py` (space group number, Wyckoff sites and their
s/p site irreps, the points to show), its BSW names if they exist, and its notes; then rebuild and
run the checks. The page needs no change.

## Known limits

* No live Materials Project lookup (its API needs a key); the material list is curated.
* The square lattice is a model, so it has no mp-ID; search "square".
* Graphene has no verified single-layer mp-ID, so it is listed under formula C, with graphite
  (mp-48) as its parent crystal.
* Herring's (1942) X₁–X₄ names for diamond are not matched to Bilbao's yet.
* Coming later: compatibility relations along lines, spin–orbit (double-group) labels, more
  points (W, K, U on the fcc zone).
