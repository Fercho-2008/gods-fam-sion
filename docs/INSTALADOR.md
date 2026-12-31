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

## Hecho (31-12-2026)
- `npm run dist` genera en ESTE PC `release/<versión>/GodsFamSion-<versión>-instalar.exe` (unos 168 MB, 1–2 min).
  Instala por usuario, sin permisos de administrador, en `%LOCALAPPDATA%\Programs\gods-fam-sion`.
  Accesos directos «S.I.O.N.» en el escritorio y el menú Inicio (petición del usuario).
- Recursos en `resources/res` del programa instalado (`resDir()` en `src/main/paths.ts`).
- Python 3.12.10 portátil oficial con edge-tts 7.4.3 (`scripts/preparar-python.mjs`, `build/python`, MD5 comprobado con python.org):
  la voz funciona sin instalar nada.
- Actualizador (`src/main/updater.ts`, `src/shared/update.ts`, `src/main/updateVerify.ts`): busca a los 20 s y cada 6 h en
  `releases/latest/download/sion-update.json`, comprueba firma Ed25519 y SHA-256, descarga en segundo plano y aplica al cerrar.
  Pequeña (`app-<v>.asar.gz`, ~4 MB) si `res-key.txt` (huella de `res/` + Electron, `build/afterPack.cjs`) coincide; si no, instalador con `/S`.
  Ajustes > Actualizaciones: estado y «Buscar ahora».
- Clave privada: `C:\Users\82sev\Desktop\APP\claves-gods-fam-sion\sion-update-private.pem` (NUNCA al repositorio; copia en USB).
- Publicar: `node scripts/publicar.mjs 0.2.0 "Novedades"` (pruebas, compila, firma, commit, etiqueta y GitHub Release con `gh`).
  `--local` = todo menos subir. Necesita GitHub CLI con `gh auth login` hecho una vez.

## Probado
- ✅ Programa empaquetado: voz con el Python incluido, «Oye Sion», órdenes y ayudante de Windows.
- ✅ Actualización pequeña real: 0.1.0 → 0.1.1 descargada, aplicada al cerrar, al abrir dice 0.1.1 y «al día».
- ❔ Actualización completa (instalador en silencio) sin probar de punta a punta: el usuario tenía abierto su S.I.O.N. instalado.
- Sin vuelta atrás automática si una actualización pequeña no arranca: queda `app.asar.anterior` y se puede reinstalar.