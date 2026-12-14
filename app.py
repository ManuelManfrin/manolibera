"""Mano Libera: legge la webcam, riconosce la mano e serve la schermata ordini."""
import argparse
import json
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from gestures import GestureTracker

STATIC = Path(__file__).parent / "static"


class Shared:
    """Ultimo stato della mano e ultimo fotogramma, condivisi tra camera e server."""

    def __init__(self):
        self.cond = threading.Condition()
        self.seq = 0
        self.state = {"hand": False, "pinch": False, "x": 0, "y": 0, "camera": "avvio"}
        self.jpeg = None

    def publish(self, state, jpeg=None):
        with self.cond:
            self.seq += 1
            self.state = state
            if jpeg is not None:
                self.jpeg = jpeg
            self.cond.notify_all()

    def wait(self, last_seq):
        with self.cond:
            self.cond.wait_for(lambda: self.seq != last_seq, timeout=1.0)
            return self.seq, self.state, self.jpeg


shared = Shared()


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(STATIC), **kwargs)

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        try:
            if self.path == "/events":
                self._events()
            elif self.path == "/video":
                self._video()
            else:
                super().do_GET()
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _events(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        seq = -1
        while True:
            seq, state, _ = shared.wait(seq)
            self.wfile.write(f"data: {json.dumps(state)}\n\n".encode())
            self.wfile.flush()

    def _video(self):
        self.send_response(200)
        self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
        self.end_headers()
        seq = -1
        while True:
            seq, _, jpeg = shared.wait(seq)
            if jpeg:
                self.wfile.write(b"--frame\r\nContent-Type: image/jpeg\r\n\r\n" + jpeg + b"\r\n")


def camera_loop(index):
    """Gira nel thread principale: su macOS il permesso camera va chiesto da lì."""
    import cv2
    import mediapipe as mp

    hands = mp.solutions.hands.Hands(max_num_hands=1, model_complexity=0,
                                     min_detection_confidence=0.6,
                                     min_tracking_confidence=0.5)
    draw = mp.solutions.drawing_utils
    tracker = GestureTracker()
    cap = None
    while True:
        if cap is None or not cap.isOpened():
            cap = cv2.VideoCapture(index)
        ok, frame = cap.read()
        if not ok:
            shared.publish({"hand": False, "pinch": False, "x": 0, "y": 0, "camera": "errore"})
            print("Camera non disponibile: controlla Impostazioni > Privacy e sicurezza > "
                  "Fotocamera. Riprovo tra 3 secondi.")
            cap.release()
            cap = None
            time.sleep(3)
            continue

        frame = cv2.flip(frame, 1)  # effetto specchio
        result = hands.process(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        points = None
        if result.multi_hand_landmarks:
            hand = result.multi_hand_landmarks[0]
            points = [(p.x, p.y) for p in hand.landmark]
            draw.draw_landmarks(frame, hand, mp.solutions.hands.HAND_CONNECTIONS)

        height, width = frame.shape[:2]
        state = tracker.update(points, time.monotonic(), width / height)
        state["camera"] = "ok"
        small = cv2.resize(frame, (320, 320 * height // width))
        _, buf = cv2.imencode(".jpg", small, [cv2.IMWRITE_JPEG_QUALITY, 70])
        shared.publish(state, buf.tobytes())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--camera", type=int, default=0, help="indice della webcam")
    parser.add_argument("--no-camera", action="store_true", help="solo interfaccia, con il mouse")
    args = parser.parse_args()

    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    server.daemon_threads = True
    print(f"Apri http://localhost:{args.port}  (Ctrl+C per uscire)")
    try:
        if args.no_camera:
            shared.publish({"hand": False, "pinch": False, "x": 0, "y": 0, "camera": "spenta"})
            server.serve_forever()
        else:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            camera_loop(args.camera)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
