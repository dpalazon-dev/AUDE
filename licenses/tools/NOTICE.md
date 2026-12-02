# uv and MinGit: third-party components

HarnessAcademico ships, in `resources/tools`, two programs so that whoever installs the app does not have to install anything by hand. They are downloaded when the installer is built, by `scripts/tools-fetch.mjs`, pinned by SHA-256, and distributed unmodified.

## uv (`tools/uv/uv.exe`)

[uv](https://github.com/astral-sh/uv) 0.13.9, by Astral Software Inc. Dual-licensed, at your option: MIT (`uv-LICENSE-MIT.txt`) or Apache-2.0 (`uv-LICENSE-APACHE.txt`). The app uses it to set up KBOL and, if the person asks for it, PDF reading (Docling).

## MinGit (`tools/git/`)

[MinGit](https://github.com/git-for-windows/git/releases/tag/v2.56.1.windows.1) 2.56.1, the minimal distribution of [Git for Windows](https://gitforwindows.org/). It includes Git (GNU General Public License, version 2) and, alongside it, the `sh` interpreter and the MSYS2 POSIX utilities (`usr/bin`: `grep`, `head`, `tr`, `mktemp`…), each under its own license (GPL, LGPL, MIT, BSD and others). The license texts of each package are inside the folder itself (`tools/git/LICENSE.txt` and `tools/git/*/share/licenses`).

The app uses this Git only if the computer has no other one on the PATH, and its `sh` to run the knowledge base's `pre-commit` hook.

**Source code.** The source of Git for Windows is at <https://github.com/git-for-windows/git> (tag `v2.56.1.windows.1`), and that of the accompanying MSYS2 packages at <https://github.com/msys2> (the list of packages and versions is `tools/git/etc/package-versions.txt`). Anyone who wants the source of what this installer ships and cannot obtain it there can ask for it in the repository's [issues](https://github.com/dpalazon-dev/harness-academico/issues).
