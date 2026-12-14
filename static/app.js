"use strict";

const MAX_DIGITS = 3;
const TAP_SLOP = 45;       // px di movimento entro cui un pinch vale come "clic"
const SNAP_RADIUS = 80;    // px entro cui il puntatore della mano si aggancia a un elemento
const SNAP_STICK = 12;     // vantaggio di quello già agganciato, per non saltellare
const SWIPE_DONE = 220;    // px di scorrimento orizzontale per segnare "fatto"
const OTHER = { cucina: "bevande", bevande: "cucina" };
const NAME = { cucina: "Cucina", bevande: "Bevande" };
const MENU = {
  cucina: ["Carbonara", "Tagliere salumi", "Burger e patatine", "Insalatona", "Lasagne", "Cotoletta"],
  bevande: ["Acqua naturale", "Birra media", "Calice di rosso", "Coca-Cola", "Spritz", "Caffè"],
};

const $ = (id) => document.getElementById(id);
let orders = [];
let dep = "cucina";
let nextId = 1;
let picking = null;   // ordine a cui si sta assegnando il vassoio
let typed = "";       // numero di vassoio in composizione
let undo = null;
let toastTimer = null;

// ---------- ordini ----------

const sample = (list, n) => [...list].sort(() => Math.random() - 0.5).slice(0, n);

function newOrder(first = Math.random() < 0.6 ? "cucina" : "bevande") {
  const items = {};
  items[first] = sample(MENU[first], 1 + Math.floor(Math.random() * 2));
  if (Math.random() < 0.8) items[OTHER[first]] = sample(MENU[OTHER[first]], 1);
  orders.push({ id: nextId++, table: 1 + Math.floor(Math.random() * 20), tray: null,
                at: first, done: [], delivered: false });
  orders.at(-1).items = items;
  render();
}

function markDone(order) {
  const before = { at: order.at, done: [...order.done] };
  order.done.push(order.at);
  const next = OTHER[order.at];
  const goesOn = order.items[next] && !order.done.includes(next);
  order.at = goesOn ? next : "pronto";
  undo = () => Object.assign(order, before);
  toast(goesOn ? `Ordine #${order.id} passato a ${NAME[next]}` : `Ordine #${order.id} pronto, vassoio ${order.tray}`);
  render();
}

function toast(text) {
  $("toast-text").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; undo = null; }, 5000);
}

// ---------- disegno ----------

function card(order) {
  const next = OTHER[dep];
  const later = order.items[next] && !order.done.includes(next);
  const hint = order.tray
    ? `Trascina → FATTO<br><small>${later ? "poi va a " + NAME[next] : "poi è pronto"}</small>`
    : "Pinch per dare<br>il vassoio";
  return `<div class="card ${order.tray ? "assigned" : ""}" data-action="card" data-id="${order.id}">
    <div class="tray">${order.tray ? `Vassoio<strong>${order.tray}</strong>` : "Senza<br>vassoio"}</div>
    <div class="info"><h3>Ordine #${order.id} · Tavolo ${order.table}</h3>
      <ul>${order.items[dep].map((i) => `<li>${i}</li>`).join("")}</ul>
      ${later ? `<small>Anche ${NAME[next]}: ${order.items[next].join(", ")}</small>` : ""}
    </div>
    <div class="hint">${hint}</div>
  </div>`;
}

function render() {
  for (const d of ["cucina", "bevande"]) $("n-" + d).textContent = orders.filter((o) => o.at === d).length;
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.dep === dep));
  const mine = orders.filter((o) => o.at === dep);
  $("list").innerHTML = mine.length ? mine.map(card).join("") : `<p class="empty">Nessun ordine in ${NAME[dep]}</p>`;
  const ready = orders.filter((o) => o.at === "pronto" && !o.delivered);
  $("ready").innerHTML = "<b>Pronti:</b>" + ready.map((o) =>
    `<button data-action="deliver" data-id="${o.id}">Vassoio ${o.tray} · #${o.id} ✓ ritirato</button>`).join("");
}

function openPicker(order) {
  picking = order;
  typed = "";
  $("picker-title").textContent = `Vassoio per l'ordine #${order.id} (tavolo ${order.table})`;
  showTyped();
  $("picker").hidden = false;
}

function showTyped() {
  const busy = orders.some((o) => !o.delivered && o !== picking && o.tray === Number(typed));
  $("typed").textContent = typed || "–";
  $("typed-warn").textContent = busy ? `Il vassoio ${typed} è già in uso` : "";
  $("enter").disabled = !typed || busy;
}

function activate(el) {
  const order = orders.find((o) => o.id === Number(el.dataset.id));
  switch (el.dataset.action) {
    case "dep": dep = el.dataset.dep; break;
    case "new": newOrder(dep); return;
    case "reset": reset(); return;
    case "snap":
      snapOn = !snapOn;
      el.textContent = `Snap: ${snapOn ? "sì" : "no"}`;
      return;
    case "card": openPicker(order); return;   // anche per cambiare vassoio
    case "digit":
      if (typed.length < MAX_DIGITS && (typed || el.dataset.n !== "0")) typed += el.dataset.n;
      showTyped(); return;
    case "erase": typed = typed.slice(0, -1); showTyped(); return;
    case "enter": picking.tray = Number(typed); $("picker").hidden = true; break;
    case "close": $("picker").hidden = true; break;
    case "deliver": order.delivered = true; break;
    case "undo": if (undo) undo(); undo = null; $("toast").hidden = true; break;
  }
  render();
}

// ---------- puntatore (mano o mouse) ----------

let press = null;   // {x, y, el, mode, scroll}
let hovered = null;

const target = (x, y) => document.elementFromPoint(x, y)?.closest("[data-action]:not(:disabled)") || null;

function hover(el) {
  if (hovered === el) return;
  hovered?.classList.remove("hover");
  el?.classList.add("hover");
  hovered = el;
}

// elemento premibile sotto il puntatore o, con lo snap, quello più vicino
let snapOn = true;

function snap(x, y) {
  const direct = target(x, y);
  if (direct || !snapOn) return { el: direct, x, y };
  let best = { el: null, x, y }, bestScore = Infinity;
  const scope = $("picker").hidden ? document : $("picker");
  for (const el of scope.querySelectorAll("[data-action]:not(:disabled)")) {
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    // punto dell'elemento più vicino, un po' all'interno del bordo
    const inset = Math.min(14, r.width / 2, r.height / 2);
    const px = Math.min(r.right - inset, Math.max(r.left + inset, x));
    const py = Math.min(r.bottom - inset, Math.max(r.top + inset, y));
    const distance = Math.hypot(px - x, py - y);
    const score = distance - (el === hovered ? SNAP_STICK : 0);
    if (distance <= SNAP_RADIUS && score < bestScore && target(px, py) === el) {
      best = { el, x: px, y: py };
      bestScore = score;
    }
  }
  return best;
}

function down(x, y, el = target(x, y)) {
  press = { x, y, el, mode: null, scroll: $("list").scrollTop };
}

function move(x, y) {
  if (!press) return hover(target(x, y));
  const dx = x - press.x, dy = y - press.y;
  if (!press.mode && Math.hypot(dx, dy) > TAP_SLOP) {
    const onCard = press.el?.dataset.action === "card";
    const order = onCard && orders.find((o) => o.id === Number(press.el.dataset.id));
    if (order?.tray && dx > Math.abs(dy)) press.mode = "swipe";
    else press.mode = Math.abs(dy) > Math.abs(dx) ? "scroll" : "none";
  }
  if (press.mode === "scroll") $("list").scrollTop = press.scroll - dy * 1.5;
  if (press.mode === "swipe") {
    press.el.style.transform = `translateX(${Math.max(0, dx)}px)`;
    press.el.classList.toggle("done-ready", dx > SWIPE_DONE);
  }
}

function up(x, y) {
  if (!press) return;
  const { el, mode, x: startX } = press;
  press = null;
  if (!el?.isConnected) return;
  if (mode === null) return activate(el);
  if (mode === "swipe") {
    if (x - startX > SWIPE_DONE) return markDone(orders.find((o) => o.id === Number(el.dataset.id)));
    cancel(el);
  }
}

function cancel(el = press?.el) {
  if (el) { el.style.transform = ""; el.classList.remove("done-ready"); }
  press = null;
}

// tastiera fisica, comoda per le prove
addEventListener("keydown", (e) => {
  if ($("picker").hidden) return;
  const key = /^[0-9]$/.test(e.key) ? `[data-n="${e.key}"]`
    : { Enter: "#enter", Backspace: '[data-action="erase"]', Escape: '[data-action="close"]' }[e.key];
  if (!key) return;
  e.preventDefault();
  const button = document.querySelector("#picker " + key);
  if (!button.disabled) activate(button);
});

// mouse / dito: per provare senza camera
let handActive = false;
addEventListener("pointerdown", (e) => { if (!handActive) down(e.clientX, e.clientY); });
addEventListener("pointermove", (e) => { if (!handActive) move(e.clientX, e.clientY); });
addEventListener("pointerup", (e) => { if (!handActive) up(e.clientX, e.clientY); });

// mano
let wasPinch = false;
let held = { x: 0, y: 0 };   // punto agganciato
const STATUS = { avvio: "Avvio camera…", errore: "⚠️ Camera non disponibile", spenta: "Camera spenta: usa il mouse" };

function onHand(s) {
  $("status").textContent = STATUS[s.camera] || (s.hand ? "✋ Mano rilevata" : "Mostra la mano");
  $("cursor").hidden = !s.hand;
  if (!s.hand) {
    if (handActive) { cancel(); hover(null); }
    handActive = wasPinch = false;
    return;
  }
  handActive = true;
  const x = s.x * (innerWidth - 1), y = s.y * (innerHeight - 1);
  if (s.pinch && !wasPinch) {
    const found = snap(x, y);
    hover(found.el);
    down(x, y, found.el);   // le coordinate restano quelle vere, per misurare il trascinamento
    held = found;
  } else if (!s.pinch && wasPinch) up(x, y);
  else if (s.pinch) move(x, y);
  else {
    held = snap(x, y);
    hover(held.el);
  }
  wasPinch = s.pinch;

  // durante il pinch fermo il cerchio resta agganciato; quando si trascina segue la mano
  const shown = !s.pinch || (press && !press.mode) ? held : { x, y };
  $("cursor").style.left = shown.x + "px";
  $("cursor").style.top = shown.y + "px";
  $("cursor").classList.toggle("pinch", s.pinch);
}

const events = new EventSource("/events");
events.onmessage = (e) => {
  const s = JSON.parse(e.data);
  if (s.camera === "ok" && !$("preview").src) $("preview").src = "/video";
  onHand(s);
};
events.onerror = () => { $("status").textContent = "Server non raggiungibile"; };

// ordini che arrivano
let arrivals = null;
let resetArmed = null;

function start() {
  orders = [];
  nextId = 1;
  dep = "cucina";
  picking = undo = null;
  $("picker").hidden = $("toast").hidden = true;
  newOrder("cucina");
  newOrder("bevande");
  clearInterval(arrivals);
  arrivals = setInterval(() => {
    if (orders.filter((o) => o.at !== "pronto").length < 6 && !press && $("picker").hidden) newOrder();
  }, 20000);
}

// due pressioni, per non azzerare tutto per sbaglio
function reset() {
  const armed = resetArmed !== null;
  clearTimeout(resetArmed);
  resetArmed = armed ? null : setTimeout(() => { resetArmed = null; $("reset").textContent = "Reset"; }, 3000);
  $("reset").textContent = armed ? "Reset" : "Confermi?";
  if (armed) start();
}

start();
