import argparse
import os
import random
import sys
import time

import socketio


NAMESPACE = "/posiciones"
PLANTILLAS = {
    "FUTBOL": {"largo_m": 105.0, "ancho_m": 68.0},
    "BALONCESTO": {"largo_m": 28.0, "ancho_m": 15.0},
    "TENIS": {
        "largo_m": 23.77,
        "ancho_m": 10.97,
        "ancho_individuales_m": 8.23,
        "lineas_individuales_y_m": (1.37, 9.60),
    },
}


def parse_args():
    parser = argparse.ArgumentParser(
        description="Envía posiciones aleatorias al seguimiento espacial de LigaHub."
    )
    parser.add_argument(
        "--partido-id",
        required=True,
        help="UUID del partido que está en juego.",
    )
    parser.add_argument(
        "--plantilla-cancha",
        required=True,
        choices=sorted(PLANTILLAS),
        help="Plantilla seleccionada en el deporte del torneo.",
    )
    parser.add_argument(
        "--jugador-id",
        action="append",
        default=[],
        help="UUID de un jugador del partido. Puede repetirse.",
    )
    parser.add_argument(
        "--pelota-id",
        action="append",
        default=[],
        help="UUID de una pelota asignada al partido. Puede repetirse.",
    )
    parser.add_argument(
        "--url",
        default=os.getenv("LIGAHUB_MS_BUSINESS_URL", "http://localhost:3030"),
        help="URL base de ms_business (por defecto http://localhost:3030).",
    )
    parser.add_argument(
        "--intervalo",
        type=float,
        default=1.0,
        help="Segundos entre muestras por sujeto (por defecto 1).",
    )
    args = parser.parse_args()
    if not args.jugador_id and not args.pelota_id:
        parser.error("indica al menos un --jugador-id o --pelota-id")
    if args.intervalo <= 0:
        parser.error("--intervalo debe ser mayor que cero")
    args.token = os.getenv("LIGAHUB_TOKEN")
    if not args.token:
        parser.error("define LIGAHUB_TOKEN con un token autorizado")
    return args


def comprobar_ack(ack):
    if not isinstance(ack, dict) or not ack.get("ok"):
        detail = ack.get("message", "respuesta inválida") if isinstance(ack, dict) else ack
        raise RuntimeError(f"ms_business rechazó la operación: {detail}")
    return ack.get("data")


def main():
    args = parse_args()
    sujetos = [
        {"jugador_id": jugador_id}
        for jugador_id in args.jugador_id
    ] + [
        {"pelota_id": pelota_id}
        for pelota_id in args.pelota_id
    ]
    cliente = socketio.Client(reconnection=False)
    inicio = time.monotonic()
    dimensiones = PLANTILLAS[args.plantilla_cancha]

    try:
        cliente.connect(
            args.url,
            auth={"token": args.token},
            namespaces=[NAMESPACE],
            transports=["websocket"],
        )
        comprobar_ack(
            cliente.call(
                "partido:unirse",
                {"partido_id": args.partido_id},
                namespace=NAMESPACE,
                timeout=10,
            )
        )
        print("SEGUIMIENTO_LISTO", flush=True)
        print(f"Enviando posiciones aleatorias para el partido {args.partido_id}. Ctrl+C para terminar.")
        while True:
            for sujeto in sujetos:
                payload = {
                    "partido_id": args.partido_id,
                    "x": round(random.uniform(0, dimensiones["largo_m"]), 2),
                    "y": round(random.uniform(0, dimensiones["ancho_m"]), 2),
                    "tiempo_segundos": int(time.monotonic() - inicio),
                    **sujeto,
                }
                posicion = comprobar_ack(
                    cliente.call(
                        "posicion:publicar",
                        payload,
                        namespace=NAMESPACE,
                        timeout=10,
                    )
                )
                print(
                    f"{posicion['tiempo_segundos']}s "
                    f"x={posicion['x']} y={posicion['y']} "
                    f"jugador={posicion['jugador_id']} pelota={posicion['pelota_id']}"
                )
                time.sleep(args.intervalo)
    except KeyboardInterrupt:
        print("\nSimulación detenida.")
    finally:
        if cliente.connected:
            cliente.disconnect()


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, socketio.exceptions.SocketIOError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
