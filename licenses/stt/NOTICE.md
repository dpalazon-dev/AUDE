# Local dictation: third-party components

HarnessAcademico ships, in `resources/stt`, a speech recognition engine that works offline. The speech model is not part of the installer: the app downloads it from Hugging Face only when the person using it asks for it.

## whisper.cpp (`bin/`)

The `parakeet-cli` program and the `parakeet` and `ggml` libraries, from [whisper.cpp](https://github.com/ggml-org/whisper.cpp), version `b5907`.
Copyright (c) 2023-2026 The ggml authors. MIT License: see `whisper.cpp-LICENSE.txt`.
Built by this repository's `.github/workflows/stt-binaries.yml` workflow, with the Vulkan backend.

## Microsoft Visual C++ runtime (`bin/`)

`msvcp140*.dll`, `vcruntime140*.dll`, `vcomp140.dll`, `concrt140.dll` and `vccorlib140.dll` are Microsoft Visual C++ redistributable files, shipped next to the program (application-local deployment) under the Visual Studio license terms for redistributable code.

## Parakeet TDT 0.6B v3 (`ggml-parakeet-tdt-0.6b-v3-q8_0.bin`), downloaded on request

- It is not distributed with the installer: the app downloads it unmodified from a pinned revision of [ggml-org/parakeet-GGUF](https://huggingface.co/ggml-org/parakeet-GGUF), checks its SHA-256 (`4d64e9e96c2792186d072fde0034df0ad670cf680a2f53069052ead827fd600e`) and stores it in `%LOCALAPPDATA%\HarnessAcademico\dictado`.
- Original model: [nvidia/parakeet-tdt-0.6b-v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), by NVIDIA, licensed under [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- Modification: conversion to the GGUF format and 8-bit quantization (`q8_0`) by ggml-org, published in [ggml-org/parakeet-GGUF](https://huggingface.co/ggml-org/parakeet-GGUF) under the MIT License.

HarnessAcademico neither hosts nor modifies the file: it downloads it as is from that repository, and the MIT License of the conversion and the CC BY 4.0 license of the original model apply to it, with the attribution and modification notice given above.
