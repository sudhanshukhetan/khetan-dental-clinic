# 3D jaw model attribution

`jaw.glb.b64` (base64-encoded GLB, decoded in the browser by
`components/JawViewer.tsx`) is adapted from **"Dental Jaw Model" by
vinish.dev (https://vinish.dev/free-3d-models/), licensed under
CC Attribution 4.0 International**
(https://creativecommons.org/licenses/by/4.0/).
Source: https://vinish.dev/free-3d-models/dentist

Changes made (see `scripts/build-jaw-model-v17.py`): plaster bases and
hinge removed; 28 teeth split into FDI-named nodes; wisdom teeth
(18/28/38/48) derived from the second molars; gums cropped to the
alveolar band, tapered, smoothed and recoloured with stipple vertex
colours; arches seated at the bite plane. Pulp/label overlays in
Inspect and X-Ray views are drawn by the viewer for education.

Earlier versions (v6-v16) used BodyParts3D, (c) The Database Center
for Life Science, CC BY 4.0; that geometry is no longer shipped.
