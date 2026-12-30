// Loader configuration.
var MINIMUM_SCREEN_TIME_MS = 2000;
var ENABLED_DESIGNS = ["redline", "motorcycle", "gearShift", "corner"];
var SOUND_ENABLED = true;
var SOUND_VOLUME = 0.35;

(function () {
  var box = document.getElementById("loader");
  if (!box) return;

  var sound = null;
  var soundStarted = false;
  var soundFading = false;

  function fadeSound() {
    if (!sound || soundFading) return;
    soundFading = true;
    if (!soundStarted) {
      sound.pause();
      return;
    }

    var initialVolume = sound.volume;
    var fadeStartedAt = performance.now();
    var fadeTimer = setInterval(function () {
      var progress = Math.min(1, (performance.now() - fadeStartedAt) / 350);
      sound.volume = Math.max(0, initialVolume * (1 - progress));
      if (progress === 1) {
        clearInterval(fadeTimer);
        sound.pause();
        sound.currentTime = 0;
      }
    }, 25);
  }

  function startSound() {
    if (!SOUND_ENABLED) return;
    try {
      sound = new Audio("/loader/loader.mp3");
      sound.preload = "auto";
      sound.volume = Math.max(0, Math.min(1, SOUND_VOLUME));
      var playback = sound.play();
      if (playback && typeof playback.then === "function") {
        playback.then(
          function () {
            if (soundFading) {
              sound.pause();
              sound.currentTime = 0;
            } else {
              soundStarted = true;
            }
          },
          function () {
            sound = null;
          },
        );
      } else {
        soundStarted = true;
      }
    } catch (e) {
      sound = null;
    }
  }

  box.addEventListener("animationend", function (event) {
    if (event.animationName === "ld-gone") fadeSound();
  });
  startSound();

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
    fadeSound();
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
