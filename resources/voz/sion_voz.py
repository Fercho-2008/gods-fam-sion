"""Voz de S.I.O.N.: recibe peticiones JSON por la entrada estándar (una por línea) y devuelve el audio MP3 en base64.

Usa edge-tts (voces neuronales de Microsoft Edge, sin coste). Se queda abierto para no tardar en cada frase;
la app lo cierra si pasa un rato sin usarse.

Petición:  {"id": 1, "text": "Hola", "voice": "es-ES-AlvaroNeural", "rate": "-6%", "pitch": "-10Hz"}
Respuesta: {"id": 1, "ok": true, "mp3": "<base64>"}  |  {"id": 1, "ok": false, "error": "..."}
"""
import asyncio
import base64
import json
import sys

import edge_tts


async def speak(req):
    com = edge_tts.Communicate(req["text"], req.get("voice", "es-ES-AlvaroNeural"), rate=req.get("rate", "+0%"), pitch=req.get("pitch", "+0Hz"))
    audio = bytearray()
    async for chunk in com.stream():
        if chunk["type"] == "audio":
            audio.extend(chunk["data"])
    return bytes(audio)


def main():
    # en Windows la entrada llegaba en cp1252: rompía comillas “ ” y acentos. Siempre UTF-8.
    sys.stdin.reconfigure(encoding="utf-8", errors="replace")
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps({"ready": True}), flush=True)
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        rid = None
        try:
            req = json.loads(line)
            rid = req.get("id")
            data = asyncio.run(speak(req))
            if not data:
                raise RuntimeError("sin audio")
            out = {"id": rid, "ok": True, "mp3": base64.b64encode(data).decode("ascii")}
        except Exception as e:  # noqa: BLE001 - se devuelve el error a la app
            out = {"id": rid, "ok": False, "error": str(e)[:300]}
        print(json.dumps(out), flush=True)


if __name__ == "__main__":
    main()
