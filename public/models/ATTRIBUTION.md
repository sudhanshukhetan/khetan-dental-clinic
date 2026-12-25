# 3D jaw model attribution

`jaw.glb.b64` (the jaw GLB model, base64-encoded as text;
decoded in the browser by `components/JawViewer.tsx`) is adapted from **BodyParts3D, © The Database Center for Life
Science, licensed under CC Attribution 4.0 International**
(https://creativecommons.org/licenses/by/4.0/).
Source: https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
(isa_BP3D_4.0_obj_99.zip — 28 permanent teeth plus upper/lower gingiva).

Changes made (see `scripts/build-jaw-model.py`): coordinate conversion,
vertex-colour enamel/gingiva shading, alveolar ridge volumes over the
roots, wisdom teeth (18/28/38/48) derived from the second molars, and
assembly into a single GLB with FDI-named nodes for the interactive viewer.
Regenerate with `python3 scripts/build-jaw-model.py <isa_BP3D_4.0_obj_99.zip>`
(writes `public/models/jaw.glb.b64`; pass a `.glb` output path for raw binary).
