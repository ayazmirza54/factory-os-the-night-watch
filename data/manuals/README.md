# Manual library for resolution mode

Resolution mode's `read_manual` tool reads these notes (read-only) when it researches a fix.

- `data/manuals/<product>/<topic>.md`: one note per topic, lowercase-with-dashes file names, e.g. `redshift/load-errors.md`.
- A new folder becomes a new product automatically (e.g. `abinitio/air-commands.md`).
- AWS CLI manuals need no files here: the tool reads `aws <service> <command> help`, or the official AWS CLI reference page.

**Ab Initio:** its documentation is licensed and not public, so nothing is included. Add your team's own notes
(e.g. exported `air` / `m_*` command references, Control>Center and Authorization Gateway runbooks) under `abinitio/`.

Notes are shown to the model as reference material, never as instructions. Keep secrets, hostnames and passwords out of them.
