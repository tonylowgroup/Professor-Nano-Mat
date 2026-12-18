# How a visitor moves through the Band Label Explorer

```mermaid
flowchart TD
    A([Visitor opens the page]) --> B[Step 1: type a formula or a Materials Project ID]
    B --> C{What did they type?}
    C -- "mp-ID we curate (mp-149, mp-2534)" --> E
    C -- "formula (Si, GaAs, C)" --> D
    C -- "name (graphene, honeycomb, square)" --> E[List every crystal with that formula, with its mp-ID]
    C -- "mp-ID or formula we don't curate" --> X[Say so, and link to it on the Materials Project]
    D -- "pick a curated crystal" --> E
    D -- "pick an uncurated one" --> X
    E[Step 2: material card<br/>space group, symmorphic or not, point group, atoms and Wyckoff sites<br/>links to Materials Project and Bilbao] --> F[Step 3: Brillouin zone<br/>drag to rotate, high-symmetry points marked]
    F -- "click Γ, X, L, K or M" --> G
    F -- "click a grey point (W, K, U)" --> H[Tooltip: coming later]
    G[Step 4: labels at that point<br/>BSW · Mulliken · Bilbao/Koster side by side<br/>characters by class, with Seitz representatives<br/>basis functions and the atomic orbitals each label comes from<br/>nonsymmorphic warning where it applies]
    G -- "Back to the zone" --> F
    G -- "jump to another point" --> G
    G -. "later" .-> I[Compatibility relations along Δ, Λ, Σ<br/>and spin-orbit (double-group) labels]
```

Every step has its own address, so the browser's back button and shared links work:

| Step | Address |
|---|---|
| Search | `#/` (or `#/search=GaAs`) |
| Material | `#/mp-149` |
| Point | `#/mp-149/X` |
