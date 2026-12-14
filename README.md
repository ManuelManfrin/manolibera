# Mano Libera

Demo: gestione ordini in cucina senza toccare lo schermo, con riconoscimento della mano
(Python + MediaPipe) e una pagina web.

## Avvio

Doppio clic su `avvia.command`, oppure:

```bash
./avvia.command
```

Poi http://localhost:8765. Al primo avvio macOS chiede il permesso per la fotocamera.
Opzioni: `--camera 1` (altra webcam), `--no-camera` (solo mouse).

## Gesti

| Cosa | Gesto |
|---|---|
| Muovere il puntatore | mano davanti alla camera |
| Premere | unisci pollice e indice e rilascia |
| Assegnare il vassoio | pinch sull'ordine, componi il numero (fino a 3 cifre), pinch su Invio |
| Fatto | tieni il pinch sull'ordine, trascina a destra, rilascia |
| Scorrere la lista | tieni il pinch e muovi su/giù |

Un ordine con cibo e bevande, segnato "fatto" in un reparto, passa all'altro; quando entrambi
hanno finito compare tra i "Pronti". Il "fatto" si può annullare per 5 secondi.

## Limiti (è una demo)

- Arriva un ordine ogni 20 secondi (massimo 6 in lavorazione). Il pulsante Reset, premuto due
  volte, riparte da due ordini.
- Gli ordini sono finti e stanno nella pagina: ricaricando si azzera tutto.
- La camera è quella del computer su cui gira Python. Per un tablet vero servirebbe
  riconoscere la mano sul tablet (MediaPipe per web o app nativa).
- Regolazioni: soglie del pinch in `gestures.py`, distanze di clic e scorrimento in `static/app.js`.

## Test

```bash
.venv/bin/python -m unittest
```
