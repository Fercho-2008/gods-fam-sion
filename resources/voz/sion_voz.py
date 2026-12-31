"""Voz de S.I.O.N.: recibe peticiones JSON por la entrada estándar (una por línea) y devuelve el audio MP3 en base64.

Usa edge-tts (voces neuronales de Microsoft Edge, sin coste). Se queda abierto para no tardar en cada frase;
la app lo cierra si pasa un rato sin usarse. Atiende varias frases A LA VEZ (cada una tarda ~1 s en conectarse
con Microsoft): así la segunda frase ya está lista cuando acaba la primera.

Petición:  {"id": 1, "text": "Hola", "voice": "es-ES-AlvaroNeural", "rate": "-6%", "pitch": "-10Hz"}
Respuesta: {"id": 1, "ok": true, "mp3": "<base64>"}  |  {"id": 1, "ok": false, "error": "..."}
"""
import asyncio
import base64
import json
import sys
import threading

import edge_tts

out_lock = threading.Lock()


def send(obj):
    with out_lock:
        print(json.dumps(obj), flush=True)


async def speak(req):
    com = edge_tts.Communicate(req["text"], req.get("voice", "es-ES-AlvaroNeural"), rate=req.get("rate", "+0%"), pitch=req.get("pitch", "+0Hz"))
    audio = bytearray()
    async for chunk in com.stream():
        if chunk["type"] == "audio":
            audio.extend(chunk["data"])
    return bytes(audio)


async def handle(req):
    rid = req.get("id")
    try:
        data = await speak(req)
        if not data:
            raise RuntimeError("sin audio")
        send({"id": rid, "ok": True, "mp3": base64.b64encode(data).decode("ascii")})
    except Exception as e:  # noqa: BLE001 - se devuelve el error a la app
        send({"id": rid, "ok": False, "error": str(e)[:300]})


def main():
    # en Windows la entrada llegaba en cp1252: rompía comillas “ ” y acentos. Siempre UTF-8.
    sys.stdin.reconfigure(encoding="utf-8", errors="replace")
    sys.stdout.reconfigure(encoding="utf-8")
    loop = asyncio.new_event_loop()
    threading.Thread(target=loop.run_forever, daemon=True).start()
    send({"ready": True})
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except ValueError:
            continue
        asyncio.run_coroutine_threadsafe(handle(req), loop)


if __name__ == "__main__":
    main()