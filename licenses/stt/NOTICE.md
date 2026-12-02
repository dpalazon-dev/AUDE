# Dictado local: componentes de terceros

HarnessAcademico incluye, en `resources/stt`, un motor de reconocimiento de voz que funciona sin conexión. El modelo de voz no va en el instalador: la app lo descarga de Hugging Face solo cuando quien la usa lo pide.

## whisper.cpp (`bin/`)

Programa `parakeet-cli` y bibliotecas `parakeet` y `ggml`, de [whisper.cpp](https://github.com/ggml-org/whisper.cpp), versión `b5907`.
Copyright (c) 2023-2026 The ggml authors. Licencia MIT: ver `whisper.cpp-LICENSE.txt`.
Compilados con el workflow `.github/workflows/stt-binaries.yml` de este repositorio, con el backend Vulkan.

## Runtime de Microsoft Visual C++ (`bin/`)

`msvcp140*.dll`, `vcruntime140*.dll`, `vcomp140.dll`, `concrt140.dll` y `vccorlib140.dll` son archivos redistribuibles de Microsoft Visual C++, incluidos junto al programa (despliegue local de la aplicación) según los términos de licencia de Visual Studio para el código redistribuible.

## Parakeet TDT 0.6B v3 (`ggml-parakeet-tdt-0.6b-v3-q8_0.bin`), descargado a petición

- No se distribuye con el instalador: la app lo descarga sin cambios de una revisión fija de [ggml-org/parakeet-GGUF](https://huggingface.co/ggml-org/parakeet-GGUF), comprueba su SHA-256 (`4d64e9e96c2792186d072fde0034df0ad670cf680a2f53069052ead827fd600e`) y lo guarda en `%LOCALAPPDATA%\HarnessAcademico\dictado`.
- Modelo original: [nvidia/parakeet-tdt-0.6b-v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), de NVIDIA, con licencia [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
- Modificación: conversión al formato GGUF y cuantización a 8 bits (`q8_0`) por ggml-org, publicada en [ggml-org/parakeet-GGUF](https://huggingface.co/ggml-org/parakeet-GGUF) con licencia MIT.

HarnessAcademico no aloja ni modifica el archivo: lo descarga tal cual de ese repositorio, y a él se aplican la licencia MIT de la conversión y la CC BY 4.0 del modelo original, con su atribución y el aviso de modificación indicados arriba.
