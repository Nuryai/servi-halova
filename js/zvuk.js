// Звук зала: воздушный проход при полёте, тихий «дзинь» у картины.
// Включается после клика «Войти в зал» (браузеры не дают звук без клика). Кнопка 🔊 — вкл/выкл, выбор запоминается.
export function createZvuk(btn) {
  let ctx = null, master = null, buf = {}, amb = null, on = localStorage.getItem("zvuk") !== "0";
  const draw = () => { btn.classList.toggle("off", !on); btn.setAttribute("aria-pressed", on); };
  draw();

  async function start() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = on ? 1 : 0; master.connect(ctx.destination);
    await Promise.all(["polyot", "zvon"].map(async n => {
      const r = await fetch(`zvuk/${n}.mp3`); buf[n] = await ctx.decodeAudioData(await r.arrayBuffer());
    }));
    // фоновая музыка зала выключена по просьбе Нуры (06.12); остались только звуки полёта и колокольчик
  }
  function play(name, vol, rate = 1) {
    if (!ctx || !buf[name] || !on) return;
    const s = ctx.createBufferSource(); s.buffer = buf[name]; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = vol; s.connect(g).connect(master); s.start();
  }
  btn.addEventListener("click", () => {
    on = !on; localStorage.setItem("zvuk", on ? "1" : "0"); draw();
    if (!ctx) { if (on) start(); return; }
    if (on) ctx.resume();
    master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.15);
  });
  return {
    start() { if (on) start(); },
    fly(sec) { play("polyot", Math.min(0.7, 0.25 + sec * 0.08), Math.max(0.6, Math.min(1.3, 3 / Math.max(sec, 0.5)))); },
    arrive() { play("zvon", 0.22, 0.9 + Math.random() * 0.2); },
  };
}
