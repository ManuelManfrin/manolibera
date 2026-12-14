#!/bin/zsh
# Doppio clic per avviare la demo (la prima volta crea l'ambiente Python).
cd "${0:A:h}"
if [[ ! -x .venv/bin/python ]]; then
  python3.11 -m venv .venv && .venv/bin/pip install -r requirements.txt || exit 1
fi
(sleep 3; open http://localhost:8765) &
exec .venv/bin/python app.py "$@"
