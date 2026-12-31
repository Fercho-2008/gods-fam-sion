# Instalador de S.I.O.N. para otro PC: qué tiene que llevar

Petición del usuario (31-12-2026): «deberás meter todo lo que se necesita en el instalador que haremos para el otro PC con sus updates».
Esta lista se actualiza cada vez que se añade algo que el programa necesite en el otro ordenador.
Antes de publicar el instalador, se repasa punto por punto.

## Dentro del programa (va solo al compilar, no hay que hacer nada)
- Interfaz, esfera, logos (`src/renderer/public/`).
- **Fuente Sora** (`src/renderer/fonts/Sora-VF.ttf`, licencia OFL en `Sora-OFL.txt`). Va dentro del programa: el otro PC no necesita tenerla instalada.
- Librerías de npm (react, zod, vosk-browser).

## Recursos que hay que copiar junto al programa (`extraResources` de electron-builder)
| Archivo | Para qué | Tamaño |
|---|---|---|
| `resources/win/SionWin.cs` | ventanas, escribir en programas | 6 KB |
| `resources/win/sion-tools.ps1` | PDF por OCR, brillo, wifi, Bluetooth, batería | 5 KB |
| `resources/voz/sion_voz.py` | voz de Álvaro (edge-tts) | 2 KB |
| `resources/sion/modelo-es.tar.gz` | «Oye Sion» sin Internet (modelo Vosk español) | 40 MB |
| `resources/icon.png`, `resources/logo-sion.png` | iconos | 0,4 MB |

OJO: el código usa `app.getAppPath()/resources/...`. En el programa instalado los recursos están en `process.resourcesPath`.
Al hacer el instalador hay que cambiar esas rutas y probarlas con el programa instalado, no solo en desarrollo.

## Lo que el otro PC necesita y el instalador debe resolver
- **Voz (edge-tts)**: hace falta Python. Opciones:
  - incluir un Python portátil, de unos 25 MB, con edge-tts ya instalado (preferible: funciona a la primera);
  - o que el botón «Preparar la voz» lo descargue la primera vez.

  Decidirlo al hacer el instalador.
- **Componentes de Windows**: Windows 10/11 ya trae el OCR en español, Windows.Data.Pdf, PowerShell 5.1 y csc.exe (.NET Framework 4).
  En el instalador se comprueba igualmente que existen.
- **Claves de los cerebros**: NO viajan (decisión del 31-12-2026). En el otro PC se ponen otra vez con la guía de Ajustes.

## Actualizaciones
- Actualizador propio con firma Ed25519, como GOD'S FAM UPDATE, con una clave NUEVA distinta.
  La clave privada va fuera del repositorio, en un secreto de GitHub.
- Los datos del usuario viven en `%APPDATA%\GodsFamSion`: ajustes, claves cifradas, registro y notas en Documentos.
  Nunca se tocan al actualizar. Se hace una copia antes de cada actualización y de cada cambio de formato.
- Las actualizaciones sustituyen también los recursos de la tabla de arriba (fuentes, scripts, modelo) cuando cambian.
- Instalador generado en GitHub Actions, en Windows real, como el de GOD'S FAM.
