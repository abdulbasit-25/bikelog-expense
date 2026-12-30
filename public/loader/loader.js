// Loader configuration.
var MINIMUM_SCREEN_TIME_MS = 1800;
var ENABLED_DESIGNS = ["redline", "motorcycle", "gearShift", "corner"];

(function () {
  var box = document.getElementById("loader");
  if (!box) return;

  var designs = window.BikeLogLoaderDesigns || {};
  var available = ENABLED_DESIGNS.filter(function (name) {
    return typeof designs[name] === "string";
  });
  if (!available.length) return;

  var last = "";
  try {
    last = localStorage.getItem("bikelog.loader") || "";
    if (/^\d+$/.test(last))
      last = ["redline", "motorcycle", "gearShift", "corner"][Number(last)] || "";
  } catch (e) {}

  var next = Math.floor(Math.random() * available.length);
  if (available.length > 1 && available[next] === last)
    next = (next + 1) % available.length;
  try {
    localStorage.setItem("bikelog.loader", available[next]);
  } catch (e) {}

  box.innerHTML = designs[available[next]];
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    var moving = box.querySelector("animateMotion");
    if (moving) moving.parentNode.remove();
  }

  var root = document.getElementById("root");
  if (!root) return;

  var startedAt = performance.now();
  var appRendered = root.childNodes.length > 0;
  var minimumElapsed = false;
  var finished = false;
  var observer;

  function finishIfReady() {
    if (finished || !appRendered || !minimumElapsed) return;
    finished = true;
    if (observer) observer.disconnect();
    box.classList.add("ld-done");
    setTimeout(function () {
      box.remove();
    }, 400);
  }

  if (!appRendered && window.MutationObserver) {
    observer = new MutationObserver(function () {
      appRendered = root.childNodes.length > 0;
      finishIfReady();
    });
    observer.observe(root, { childList: true, subtree: true });
  }

  setTimeout(function () {
    minimumElapsed = true;
    finishIfReady();
  }, Math.max(0, MINIMUM_SCREEN_TIME_MS - (performance.now() - startedAt)));

  finishIfReady();
})();
