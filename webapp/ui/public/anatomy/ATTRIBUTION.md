# Anatomical reference model

`brain.glb` and `manifest.json` in this folder are **not** derived from any
patient scan in this project. They are an educational anatomical mesh, used
here to show what the cerebral arteries look like and where they run.

## Source

Packaged by the Brain Project atlas — https://github.com/itayinbarr/brainproject
(`brain-atlas/models/brain.glb`, `brain-atlas/models/manifest.json`).

The anatomy itself is from **Z-Anatomy**, built on **BodyParts3D**,
© The Database Center for Life Science (DBCLS).

## Licence

**Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0)**
https://creativecommons.org/licenses/by-sa/4.0/

CC BY-SA is share-alike: a distributed modification of the model must stay
under CC BY-SA and keep this attribution. This notice travels with the
`.glb`; it is not relicensed by anything else in this repository.

The meshes here are used unmodified. Materials, lighting and framing are
applied at render time in `webapp/ui/src/three/AtlasScene.ts` and change
nothing in the file.

## Draco decoder

`draco/` is the Draco decoder vendored from the same project so the model
loads with no network access. Draco is © Google, Apache License 2.0 —
https://github.com/google/draco

## What it is not

This model is labelled "Anatomical reference" everywhere it appears. It is a
generic atlas: it is not a reconstruction of any participant's TOF-MRA
volume, and no measurement, result or figure in this dashboard is derived
from it. Patient-derived geometry appears only in the Scan Studio, which
renders voxels from the subject's own volume.
