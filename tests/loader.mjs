import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const names = ["redline", "motorcycle", "gearShift", "corner"];
const designContext = { window: {} };
vm.runInNewContext(
  fs.readFileSync("public/loader/designs.js", "utf8"),
  designContext,
);
const designs = designContext.window.BikeLogLoaderDesigns;
const loaderSource = fs.readFileSync("public/loader/loader.js", "utf8");

async function runLoader(designIndex, playback, renderAfterMinimum = false) {
  let now = 0;
  let mutation;
  let playCalls = 0;
  let paused = false;
  let volumeAtStart;
  let removed = false;
  const timers = [];
  const intervals = [];
  const classes = [];
  const root = { childNodes: renderAfterMinimum ? [] : [{}] };
  const audio = {
    preload: "",
    volume: 1,
    currentTime: 0,
    play() {
      playCalls++;
      volumeAtStart = this.volume;
      return playback === "allowed"
        ? Promise.resolve()
        : Promise.reject(new Error(playback));
    },
    pause() {
      paused = true;
    },
  };
  const box = {
    innerHTML: "",
    classList: { add: (name) => classes.push(name) },
    querySelector: () => null,
    remove: () => {
      removed = true;
    },
    addEventListener() {},
  };
  const math = Object.create(Math);
  math.random = () => (designIndex + 0.1) / names.length;
  const context = {
    document: {
      getElementById: (id) =>
        id === "loader" ? box : id === "root" ? root : null,
    },
    window: {},
    localStorage: {
      getItem: () => names[(designIndex + names.length - 1) % names.length],
      setItem: (_, value) => assert.equal(value, names[designIndex]),
    },
    matchMedia: () => ({ matches: false }),
    Audio: function (src) {
      assert.equal(src, "/loader/loader.mp3");
      return audio;
    },
    performance: { now: () => now },
    setTimeout: (callback, delay) => timers.push({ callback, delay }),
    setInterval: (callback, delay) => {
      intervals.push({ callback, delay });
      return intervals.length;
    },
    clearInterval() {},
    MutationObserver: function (callback) {
      mutation = callback;
      this.observe = () => {};
      this.disconnect = () => {};
    },
    Math: math,
  };
  context.window = context;
  context.BikeLogLoaderDesigns = designs;
  vm.runInNewContext(loaderSource, context);

  assert.equal(playCalls, 1, "play is attempted once immediately");
  assert.equal(volumeAtStart, 0.35);
  assert.equal(box.innerHTML, designs[names[designIndex]]);
  const minimum = timers.find((timer) => timer.delay === 2000);
  assert.ok(minimum, "minimum loader time is 2000ms");
  await new Promise(setImmediate);

  now = 2000;
  minimum.callback();
  if (renderAfterMinimum) {
    assert.deepEqual(classes, [], "loader waits for the app render");
    root.childNodes.push({});
    mutation();
  }
  assert.deepEqual(classes, ["ld-done"]);

  if (playback === "allowed") {
    assert.equal(intervals.length, 1, "active sound fades with the loader");
    now += 350;
    intervals[0].callback();
    assert.equal(audio.volume, 0);
    assert.equal(paused, true);
  } else {
    assert.equal(intervals.length, 0, "playback failure is silent");
  }

  timers.find((timer) => timer.delay === 400).callback();
  assert.equal(removed, true, "loader is removed after fade");
}

for (let index = 0; index < names.length; index++) {
  await runLoader(index, "allowed");
  console.log(`PASS ${names[index]} design renders and fades with sound`);
}
for (const mode of ["blocked", "missing", "offline"]) {
  await runLoader(0, mode, mode === "offline");
  console.log(`PASS ${mode} audio failure stays silent and does not delay the loader`);
}

async function runServiceWorker(precacheStatus) {
  const handlers = {};
  const cachesByName = new Map();
  const writes = [];
  let offline = false;
  let audioStatus = precacheStatus;
  const appShell = '<html><body><div id="root"></div></body></html>';
  const context = {
    self: {
      addEventListener: (name, handler) => {
        handlers[name] = handler;
      },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    },
    caches: {
      open: async (name) => {
        if (!cachesByName.has(name)) cachesByName.set(name, new Map());
        const cache = cachesByName.get(name);
        return {
          addAll: async (urls) =>
            urls.forEach((url) =>
              cache.set(url, url === "/" ? appShell : `cached:${url}`),
            ),
          put: async (url, response) => {
            writes.push({ url, response });
            cache.set(url, response);
          },
        };
      },
      keys: async () => [...cachesByName.keys()],
      delete: async (name) => cachesByName.delete(name),
      match: async (url) => {
        for (const cache of cachesByName.values()) {
          if (cache.has(url)) return cache.get(url);
        }
      },
    },
    fetch: async (input) => {
      if (offline) throw new Error("offline");
      const url =
        typeof input === "string" ? input : new URL(input.url).pathname;
      if (url === "/")
        return {
          status: 200,
          ok: true,
          text: async () => appShell,
          clone() {
            return this;
          },
        };
      if (url === "/loader/loader.mp3")
        return {
          status: audioStatus,
          ok: audioStatus >= 200 && audioStatus < 300,
          clone() {
            return this;
          },
        };
      return {
        status: 200,
        ok: true,
        clone() {
          return this;
        },
      };
    },
    URL,
    location: { origin: "http://localhost" },
    Response: { error: () => "offline-error" },
  };
  vm.runInNewContext(fs.readFileSync("public/sw.js", "utf8"), context);

  let installation;
  handlers.install({ waitUntil: (promise) => (installation = promise) });
  await installation;
  await new Promise(setImmediate);
  const cache = cachesByName.get("bikelog-shell-v8");
  assert.ok(cache?.has("/"), "app shell is cached");
  for (const url of [
    "/loader/loader.css",
    "/loader/designs.js",
    "/loader/loader.js",
  ]) {
    assert.ok(cache.has(url), `${url} is cached`);
  }
  assert.equal(
    writes.some((write) => write.url === "/loader/loader.mp3"),
    precacheStatus === 200,
    "only full 200 audio responses are precached",
  );

  const writesBeforePartial = writes.length;
  audioStatus = 206;
  let partialResponse;
  handlers.fetch({
    request: {
      method: "GET",
      url: "http://localhost/loader/loader.mp3",
      mode: "cors",
    },
    respondWith: (promise) => (partialResponse = promise),
  });
  assert.equal((await partialResponse).status, 206);
  await new Promise(setImmediate);
  assert.equal(writes.length, writesBeforePartial, "206 is not cached");

  offline = true;
  let fallback;
  handlers.fetch({
    request: { method: "GET", url: "http://localhost/", mode: "navigate" },
    respondWith: (promise) => (fallback = promise),
  });
  assert.ok(
    (await fallback).includes('<div id="root"></div>'),
    "the cached app shell opens offline",
  );
}

for (const status of [200, 206, 404]) await runServiceWorker(status);
console.log("PASS service worker caches 200 audio, skips 206/404, and serves offline shell");
