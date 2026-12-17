// First visit in a session: the MIRROR mark assembles, then folds into the sidebar logo.
// Runs before first paint so the desk never flashes underneath. Any key or click skips it.
// Never shown with reduced motion or to automated browsers; ?intro forces it.
(function () {
  var root = document.documentElement;
  var force = /[?&]intro\b/.test(location.search);
  var seen = false;
  try { seen = sessionStorage.getItem("mirror.intro") === "1"; } catch (e) {}
  var reduced = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!force && (seen || reduced || navigator.webdriver)) return;
  try { sessionStorage.setItem("mirror.intro", "1"); } catch (e) {}
  root.classList.add("intro");

  var done = false;
  function finish() {
    if (done) return;
    done = true;
    root.classList.add("intro-out");
    setTimeout(function () {
      root.classList.remove("intro", "intro-out");
      var el = document.getElementById("intro");
      if (el) el.remove();
    }, 900);
  }
  var timer = setTimeout(finish, 2900);
  function skip() { clearTimeout(timer); finish(); }
  addEventListener("keydown", skip, { once: true });
  addEventListener("pointerdown", skip, { once: true });
})();
