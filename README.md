# GOD'S FAM SION

**S.I.O.N.**: Servicio Inteligente de Operaciones y Necesidades. Asistente para Windows de la familia GOD'S FAM.
By Feray Asanov.

Estado: **fase 0 (base)**. Especificación completa en [`docs/ESPECIFICACION.md`](docs/ESPECIFICACION.md);
diseño en [`docs/maquetas/maqueta.html`](docs/maquetas/maqueta.html).

## Principios

- Coste 0 €: solo cerebros online gratuitos, sin facturación.
- Nunca más del 10 % de procesador, memoria o gráfica (medido en los procesos de S.I.O.N.).
- La IA propone, el **guardián** decide (`src/shared/guardian.ts`). Nunca compra ni paga. Borrar o enviar mensajes
  pide doble confirmación. La cámara y el micrófono, permiso.
- Las claves de API se guardan cifradas en el equipo; nunca en el repositorio.

## Comandos

```
npm install
npm run dev          # desarrollo
npm test             # pruebas unitarias
npm run typecheck
npm run build
node tests/e2e/smoke.mjs   # prueba real de la app compilada
```

Datos del usuario en `%APPDATA%\GodsFamSion`.
