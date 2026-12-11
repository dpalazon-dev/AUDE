# Contributing to Aude

Bug reports, focused fixes, documentation, translations, reviews and testing are welcome. Aude is maintained by one person, David Palazón, with a deliberate teaching method: the tutor critiques what the learner produces instead of producing it. Issues and discussions can be in English or Spanish. Commit messages, pull request titles and descriptions, and public documentation are in English; interface text is in Spanish from Spain.

## Where to start

- **Issues** labelled [`good first issue`](https://github.com/dpalazon-dev/AUDE/labels/good%20first%20issue) are small and self-contained.
- **[Discussions](https://github.com/dpalazon-dev/AUDE/discussions)** are for questions, ideas and design proposals.
- **[Issues](https://github.com/dpalazon-dev/AUDE/issues)** are for concrete bugs and agreed work.

Discuss changes to the study method, the tutor's behaviour, the data format or the core architecture **before** implementing them. A fix restores intended behaviour; changing what the intended behaviour is counts as a design proposal. If you are unsure which one you have, ask in Discussions first.

## Setting up

Requires Node 24, npm and Git. Windows is the tested platform. In PowerShell:

```powershell
npm ci
npm run dev                                          # terminal 1
$env:LH_DEV_URL="http://localhost:3000"; npx electron .   # terminal 2
```

In development, usage data goes to `data/` in the checkout unless `LH_DATA_DIR` is set. The knowledge base defaults to `%USERPROFILE%\Learning` and imported PDFs to `%USERPROFILE%\.kbol\learning\almacen`; point `ESTUDIO_KB_DIR` and `KBOL_ALMACEN` at test folders in terminal 1 to keep them apart from any real data.

Alternatively, `scripts/windows/arrancar.ps1 -Datos <dir> -Conocimiento <dir> -Almacen <dir>` opens the managed development window in one step (Electron starts and stops its own Next server). Keep the three data folders outside the checkout.

To build the Windows installer, check out the commit or tag you want and run `scripts/windows/compilar.ps1 -SoloCompilar`. It builds in the clone itself (it refuses uncommitted changes, so the recorded commit is exact), runs `npm ci` and leaves `Aude-<version>-x64-setup.exe` in the git-ignored `dist\`. Without `-SoloCompilar` it also installs the result and warms up the first launch with a temporary profile (`-SinPrecalentar` skips that last step).

(`npm run desktop:dev` uses POSIX environment syntax and only works in a POSIX shell.) To stop the dev server completely on Windows, close every `node.exe` started from your checkout; see "Arranque en Windows" in [divergencias.md](docs/sistema-comun/divergencias.md).

Before opening a pull request, run the local CI (typecheck, lint and the whole test suite):

```sh
npm run ci
```

`npm run ci -- --full` adds the standalone build and its smoke tests. On Windows a few tests fail for reasons of the platform; `scripts/ci-known-failures.win32.txt` lists them and the run tolerates only those. To make git run the same checks before anything is pushed to `main`, enable the hook once per clone: `git config core.hooksPath .githooks`.

Where things are:

- `src/estudio`: spaces, plans, units, practice, library, notebooks and knowledge base.
- `electron/`: the desktop shell (startup, paths, first run, data lock).
- `app/`, `components/`: the Next.js interface.
- `GLOSSARY.md`: the domain vocabulary (Spanish). Use these terms in code and interface text.
- `docs/sistema-comun/divergencias.md`: what differs from LearnHarness and why.

## Releases

Releases are cut by the maintainer: bump the version in `package.json` and `package-lock.json` and add the CHANGELOG entry in a pull request; once merged, push the tag `vX.Y.Z`. The Desktop release workflow then creates a draft release with the installer, its `.sha256`, its `.blockmap` and `latest.yml`; a human publishes it. Details in [Desktop builds and releases](docs/desktop-release.md).

## Pull requests

There is no hosted CI on pull requests: the maintainer runs the local CI (`npm run ci`) on a contributor's branch before merging it, and a contributor is expected to have run it too. The maintainer commits straight to `main` after the same local CI, enforced by the `pre-push` hook; `main` itself cannot be force-pushed or deleted and release tags cannot be moved or deleted. The "CI" workflow can still be run by hand from the Actions tab for a clean pass on macOS, Windows and Linux.

Keep each pull request focused on one problem, with the tests and documentation that change needs. Leave unrelated refactors, formatting and dependency updates for separate pull requests.

In the description, explain:

- the problem, linking the issue or discussion if there is one;
- what changed and why it solves the problem;
- how you verified it, including what you did not test (for example, whether you used a real model or mocked responses).

Interface text is in Spanish from Spain. Write it plainly, without jargon.

AI-assisted and hand-written contributions follow the same standards; you are responsible for the accuracy of the code, tests and description.

## Bug reports

Include the app version, Windows version, what you did, what you expected and what happened. A log excerpt from `%APPDATA%\Aude\logs\main.log` helps. Never publish credentials, `auth.json`, private study records or course materials you cannot share; use synthetic examples instead.

## Review

The maintainer decides what is accepted. Review may ask for changes, a narrower scope, more discussion or a decision not to proceed. Passing tests do not by themselves show that a behaviour belongs in the product. Parts of a pull request may be adopted with finishing changes, keeping authorship and credit.

## Licence

By contributing, you agree that your contribution is licensed under [AGPL-3.0-only](LICENSE), like the rest of the project.
