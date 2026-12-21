import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build } from "esbuild";

const directory = dirname(fileURLToPath(import.meta.url));
const browser = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA]
  .filter(Boolean).flatMap(root => [join(root, "Google/Chrome/Application/chrome.exe"), join(root, "Microsoft/Edge/Application/msedge.exe")]).find(existsSync);

for (const [mode, width] of [["system", 1180], ["vrchat_players", 860]]) test("single history survives compact transitions, search, world markers and clearing (" + mode + ")", { timeout: 45000, skip: !browser && "Chrome or Edge is required" }, async () => {
  const bundle = await build({
    stdin: { resolveDir: join(directory, ".."), loader: "tsx", contents: String.raw`
      import React from "react";
      import { createRoot } from "react-dom/client";
      import { flushSync } from "react-dom";
      import i18next from "i18next";
      import { initReactI18next } from "react-i18next";
      import locale from "./src/i18n/locales/en-US.json";
      import App from "./src/app/App";
      import "./src/styles.css";

      await i18next.use(initReactI18next).init({ lng: "en-US", resources: { "en-US": locale } });
      localStorage.setItem("vrcs.onboarding", JSON.stringify({ version: 1, status: "completed", currentStep: 0 }));
      document.documentElement.dataset.reducedMotion = "true";
      const failures = [];
      window.addEventListener("error", e => failures.push(e.message + " " + (e.error?.stack ?? "")));
      const check = (value, label) => { if (!value) throw new Error(label); };
      const wait = async (condition, label) => {
        for (let attempt = 0; attempt < 100; attempt++) {
          if (condition()) return;
          await new Promise(resolve => setTimeout(resolve, 25));
        }
        throw new Error("Timed out: " + label + " " + failures.join(" | "));
      };
      const select = selector => document.querySelector(selector);
      const click = selector => flushSync(() => select(selector).click());
      const contains = (selector, text) => select(selector)?.textContent.includes(text);
      let conversationId = "single-history";
      let records = [];
      let socket;
      let createRequests = 0;
      let captureRunning = false;
      let captureStarts = 0;
      let captureStops = 0;
      const available = { supported: true, available: true, reason_code: null };
      const capabilities = { os: "windows", arch: "x86_64",
        audio: { microphone: available, system_output: available, application_output: available, player_audio: available },
        inference: { qwen_cpu: available, local_translation: available },
        chatbox: { osc_send: available, network_receive: available }, credentials: available };
      const settings = { audio: { output: { mode: ${JSON.stringify(mode)}, player_audio: { enabled: false, max_visible_players: 4 } }, microphone: { mode: "default" } },
        asr: { backend: "qwen_local_managed", managed_qwen: { package_id: "qwen3-asr-0.6b-q8_0" }, service_settings: {} },
        translation: { mode: "disabled", microphone_targets: [], speaker_targets: [] },
        osc: { enabled: false }, unitext: { enabled: false }, features: { vr_overlay: false },
        vrchat_chatbox: { enabled: false }, ocr: { targets: [], hand_gesture_enabled: false }, vision: { enabled: false }, vr_overlay: { enabled: false, wrist: { enabled: false }, headset: { enabled: false } } };
      let deleted = 0;
      const now = () => new Date().toISOString();
      function add(text, source = "speaker", publish = true) {
        const subtitle = { id: records.length + 1, conversation_id: conversationId, text, source,
          language: "en", speaker: null, started_at: null, ended_at: null, created_at: now(), translations: [] };
        records.push(subtitle);
        if (publish) {
          socket.receive({ type: "subtitle", subtitle });
          socket.receive({ type: "conversation_catalog", catalog: catalog() });
        }
        return subtitle;
      }
      const catalog = () => ({ conversations: [{ id: conversationId, started_at: now(), ended_at: null,
        automatic_title: null, summary_title: null, title_generation_status: "idle",
        title_generation_error_code: null, custom_title: null, icon: null, subtitle_count: records.length,
        updated_at: now(), active: true }] });
      const old = add("Old searchable sentence", "speaker", false);
      for (let i = 0; i < 120; i++) add("Conversation message " + i, "speaker", false);
      const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
      window.WebSocket = class {
        constructor() { socket = this; queueMicrotask(() => this.onopen?.()); }
        close() {}
        receive(message) { this.onmessage?.({ data: JSON.stringify(message) }); }
      };
      window.fetch = async (url, init = {}) => {
        const path = new URL(url).pathname;
        if (path === "/health") return json({ capture_requested: captureRunning, capture_running: captureRunning, network_capture_requested: false, network_capture_running: false });
        if (path === "/api/settings") return json(settings);
        if (path === "/api/capabilities") return json(capabilities);
        if (path === "/api/capture/start") { captureRunning = true; captureStarts++; return json({ running: true, device: null, microphone_device: null }); }
        if (path === "/api/capture/stop") { captureRunning = false; captureStops++; return json({ running: false }); }
        if (path === "/api/profile") return json({ profiles: [] });
        if (path === "/api/providers") return json({ providers: [] });
        if (path === "/api/conversations") {
          if (init.method === "POST") createRequests++;
          return json(catalog());
        }
        if (path === "/api/conversations/" + conversationId && init.method === "DELETE") {
          records = []; conversationId = "cleared-history"; deleted++;
          queueMicrotask(() => socket.receive({ type: "conversation_catalog", catalog: catalog() }));
          return json(catalog());
        }
        if (path.includes("/subtitles/") && path.endsWith("/context")) return json({ items: [old], target_id: old.id, has_older: false });
        if (path.startsWith("/api/conversations/") && path.endsWith("/subtitles")) {
          const items = [...records].reverse().slice(0, 100);
          return json({ items, has_more: records.length > items.length, next_before_id: items.at(-1)?.id ?? null });
        }
        if (path === "/api/subtitles/search") return json({ items: [{ subtitle: old, matched_field: "original", matched_text: old.text }], has_more: false });
        return json({ detail: "Unused fixture endpoint" }, 503);
      };
      const root = createRoot(select("#root"));
      try {
        flushSync(() => root.render(<App />));
        await wait(() => contains(".workspace-live", "Conversation message 119"), "main live history");
        check(!select(".conversation-sidebar"), "Conversation sidebar removed");
        await wait(() => select(".bottom-dock .dock-button.primary:not(:disabled)"), "capture ready");
        click(".bottom-dock .dock-button.primary");
        await wait(() => captureStarts === 1 && captureRunning, "start capture");
        await wait(() => select(".bottom-dock .dock-button.primary:not(:disabled)"), "capture can stop");
        click(".bottom-dock .dock-button.primary");
        await wait(() => captureStops === 1 && !captureRunning, "stop capture");
        await wait(() => select(".bottom-dock .dock-button.primary:not(:disabled)"), "capture ready again");
        click(".bottom-dock .dock-button.primary");
        await wait(() => captureStarts === 2 && captureRunning, "restart capture");
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "f", ctrlKey: true, bubbles: true }));
        await wait(() => select(".live-history-search input"), "Ctrl+F opens search");
        const input = select(".live-history-search input");
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "searchable");
        flushSync(() => input.dispatchEvent(new Event("input", { bubbles: true })));
        await wait(() => contains(".conversation-search-result", old.text), "search finds earlier transcript");
        click(".conversation-search-result");
        await wait(() => contains(".workspace-live", old.text), "search result opens context");
        add("Speech while viewing an old result");
        click(".bottom-dock .dock-button.tonal");
        await wait(() => contains(".compact-root", "Speech while viewing an old result"), "compact restores newest live speech");
        await wait(() => select(".compact-capture-button:not(:disabled)"), "compact capture ready");
        click(".compact-capture-button");
        await wait(() => captureStops === 2 && !captureRunning, "compact capture stop");
        await wait(() => select(".compact-capture-button:not(:disabled)"), "compact capture ready again");
        click(".compact-capture-button");
        await wait(() => captureStarts === 3 && captureRunning, "compact capture restart");
        for (let cycle = 0; cycle < 3; cycle++) {
          add("Entered world " + cycle, "world");
          add("VRChat speech " + cycle);
          await wait(() => contains(".compact-root", "VRChat speech " + cycle), "compact receives VRChat subtitles");
          if (select(".compact-display-mode-toggle")) {
            click(".compact-display-mode-toggle");
            await wait(() => contains(".compact-root", "VRChat speech " + cycle), "switching caption display style preserves latest speech");
          }
          add("Speech after leaving VRChat " + cycle);
          await wait(() => contains(".compact-root", "Speech after leaving VRChat " + cycle), "compact stays live after leaving");
          const restore = [...document.querySelectorAll(".compact-root button")].find(button => button.querySelector(".lucide-maximize-2"));
          check(restore, "Restore control exists");
          flushSync(() => restore.click());
          await wait(() => contains(".workspace-live", "Speech after leaving VRChat " + cycle), "main retains current history");
          click(".bottom-dock .dock-button.tonal");
          await wait(() => select(".compact-root"), "reenter compact");
        }
        const restore = [...document.querySelectorAll(".compact-root button")].find(button => button.querySelector(".lucide-maximize-2"));
        flushSync(() => restore.click());
        await wait(() => select(".live-history-actions"), "main again");
        click(".live-history-actions button:last-child");
        await wait(() => select(".confirm-dialog .api-danger-button"), "clear confirmation");
        click(".confirm-dialog .api-danger-button");
        await wait(() => deleted === 1 && !contains(".workspace-live", "Speech after leaving VRChat"), "history cleared");
        add("First speech after clearing");
        await wait(() => contains(".workspace-live", "First speech after clearing"), "clear remains live");
        click(".bottom-dock .dock-button.tonal");
        await wait(() => contains(".compact-root", "First speech after clearing"), "cleared history visible in compact");
        check(createRequests === 0, "Mode switches never request a new conversation");
        flushSync(() => root.unmount());
        const reopened = createRoot(select("#root"));
        flushSync(() => reopened.render(<App />));
        await wait(() => contains(".workspace-live", "First speech after clearing"), "reopening the app restores its single history");
        check(!select(".conversation-sidebar") && createRequests === 0, "Reopening creates no new conversation");
        select("#result").textContent = "PASS";
      } catch (error) { select("#result").textContent = "FAIL: " + error.message; }
      parent.postMessage(select("#result").textContent, "*");
    ` },
    bundle: true, write: false, outfile: "single-history.js", format: "esm", platform: "browser", jsx: "automatic",
    plugins: [{ name: "locale-glob", setup(build) {
      build.onLoad({ filter: /i18n[\\/]catalog\.ts$/ }, (args) => ({
        contents: readFileSync(args.path, "utf8").replace(/import\.meta\.glob\([\s\S]*?\) as Record/, '({"./locales/en-US.json": () => import("./locales/en-US.json").then(module => module.default)}) as Record'),
        loader: "ts", resolveDir: dirname(args.path),
      }));
    } }],
    define: { "import.meta.env": "{}" }, loader: { ".md": "text", ".png": "dataurl", ".svg": "dataurl" }, logLevel: "silent",
  });
  const folder = mkdtempSync(join(directory, ".single-history-browser-"));
  try {
    const js = bundle.outputFiles.find(file => file.path.endsWith(".js")).text;
    const css = bundle.outputFiles.find(file => file.path.endsWith(".css")).text;
    writeFileSync(join(folder, "content.html"), '<!doctype html><style>' + css + '</style><div id="root"></div><pre id="result">PENDING</pre><script>window.addEventListener("error", e=>parent.postMessage("FAIL: "+e.message,"*")); window.addEventListener("unhandledrejection",e=>parent.postMessage("FAIL: "+e.reason,"*"));</script><script type="module">' + js.replace(/<\/script/gi, "<\\/script") + '</script>');
    const html = join(folder, "test.html");
    writeFileSync(html, '<iframe src="content.html" style="width:' + width + 'px;height:760px;border:0"></iframe><pre id="result">PENDING</pre><script>window.addEventListener("message", e => document.getElementById("result").textContent=e.data)</script>');
    const result = spawnSync(browser, ["--headless=new", "--no-sandbox", "--dump-dom", "--virtual-time-budget=18000", "--disable-gpu", "--no-first-run", "--disable-background-networking", "--disable-extensions", "--window-size=" + (width + 20) + ",800", "--user-data-dir=" + join(folder, "profile"), pathToFileURL(html).href], { encoding: "utf8", timeout: 35000, maxBuffer: 8 * 1024 * 1024 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.match(/<pre id="result">([^<]*)<\/pre>/)?.[1], "PASS", result.stdout.match(/<pre id="result">([^<]*)<\/pre>/)?.[1]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
