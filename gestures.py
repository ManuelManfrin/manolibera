"""Da 21 punti della mano a puntatore + stato del pinch. Nessuna dipendenza esterna."""
from math import hypot

WRIST, THUMB_TIP, INDEX_TIP, INDEX_MCP, MIDDLE_MCP = 0, 4, 8, 5, 9

# Distanza pollice-indice rapportata alla grandezza della mano (indipendente dalla distanza
# dalla camera). Due soglie diverse per evitare che il pinch "sfarfalli".
PINCH_ON = 0.30
PINCH_OFF = 0.45
FRAMES_TO_CHANGE = 2      # fotogrammi consecutivi per cambiare stato
LOST_GRACE = 0.25         # secondi di mano persa tollerati
RANGE_X = (0.20, 0.80)    # zona dell'inquadratura che copre tutto lo schermo
RANGE_Y = (0.28, 0.82)

# Stabilità del puntatore
SMOOTH_MIN, SMOOTH_MAX = 0.08, 0.5  # più bassi = più fermo ma più lento
SMOOTH_GAIN = 3           # quanto accelera quando la mano si muove in fretta
PINCH_NEAR = 0.60         # dita che si stanno chiudendo: il puntatore rallenta
DRAG_UNLOCK = 0.04        # spostamento (frazione di schermo) per iniziare a trascinare


def _stretch(value, limits):
    low, high = limits
    return min(1.0, max(0.0, (value - low) / (high - low)))


class GestureTracker:
    def __init__(self):
        self.reset()

    def reset(self):
        self.pinch = False
        self.pos = None        # posizione filtrata della mano
        self._lock = None      # punto in cui è iniziato il pinch
        self._offset = None    # valorizzato quando il pinch diventa trascinamento
        self._out = None       # posizione comunicata allo schermo
        self._count = 0
        self._last_seen = 0.0

    def update(self, points, now, aspect=4 / 3):
        """points: lista di (x, y) normalizzati e già specchiati, oppure None."""
        if points is None:
            if self.pos is None or now - self._last_seen > LOST_GRACE:
                self.reset()
                return {"hand": False, "pinch": False, "x": 0.0, "y": 0.0}
            return self._state()

        self._last_seen = now

        def dist(a, b):
            return hypot((points[a][0] - points[b][0]) * aspect, points[a][1] - points[b][1])

        ratio = dist(THUMB_TIP, INDEX_TIP) / max(dist(WRIST, MIDDLE_MCP), 1e-6)
        wanted = ratio < (PINCH_OFF if self.pinch else PINCH_ON)
        self._count = self._count + 1 if wanted != self.pinch else 0
        was_pinch = self.pinch
        if self._count >= FRAMES_TO_CHANGE:
            self.pinch, self._count = wanted, 0

        # Il puntatore segue le nocche, che restano ferme quando pollice e indice si chiudono.
        x = _stretch((points[INDEX_MCP][0] + points[MIDDLE_MCP][0]) / 2, RANGE_X)
        y = _stretch((points[INDEX_MCP][1] + points[MIDDLE_MCP][1]) / 2, RANGE_Y)
        if self.pos is None:
            self.pos = (x, y)
        else:
            # Filtro adattivo: fermo = molto stabile, in movimento = reattivo.
            moved = hypot(x - self.pos[0], y - self.pos[1])
            alpha = min(SMOOTH_MAX, SMOOTH_MIN + moved * SMOOTH_GAIN)
            if not self.pinch and ratio < PINCH_NEAR:
                alpha *= 0.3
            self.pos = (self.pos[0] + (x - self.pos[0]) * alpha,
                        self.pos[1] + (y - self.pos[1]) * alpha)

        if self.pinch and not was_pinch:
            # Appena chiuso il pinch il puntatore resta dov'era.
            self._lock, self._offset = self._out or self.pos, None
        if self.pinch:
            dx, dy = self.pos[0] - self._lock[0], self.pos[1] - self._lock[1]
            moved = hypot(dx, dy)
            if self._offset is None and moved > DRAG_UNLOCK:
                # Si scarta solo la zona morta, non tutto lo spostamento già fatto.
                self._offset = (dx * DRAG_UNLOCK / moved, dy * DRAG_UNLOCK / moved)
            if self._offset is None:
                self._out = self._lock
            else:
                self._out = (min(1.0, max(0.0, self.pos[0] - self._offset[0])),
                             min(1.0, max(0.0, self.pos[1] - self._offset[1])))
        elif was_pinch:
            self.pos = self._out  # il rilascio avviene sul punto mostrato
        else:
            self._out = self.pos
        return self._state()

    def _state(self):
        return {"hand": True, "pinch": self.pinch,
                "x": round(self._out[0], 4), "y": round(self._out[1], 4)}
