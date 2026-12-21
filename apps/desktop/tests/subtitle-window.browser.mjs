import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build } from "esbuild";

const directory = dirname(fileURLToPath(import.meta.url));
const browser = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA]
  .filter(Boolean).flatMap(root => [join(root, "Google/Chrome/Application/chrome.exe"), join(root, "Microsoft/Edge/Application/msedge.exe")]).find(existsSync);

test("subtitle window restores native geometry and appearance after restarting", { timeout: 45000, skip: !browser && "Chrome or Edge is required" }, async () => {
  const bundle = await build({
    stdin: { resolveDir: join(directory, ".."), loader: "tsx", contents: String.raw`
      import React from "react";
      import { createRoot } from "react-dom/client";
      import { flushSync } from "react-dom";
      import { emit } from "@tauri-apps/api/event";
      import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
      import { useCompactWindow } from "./src/shell/useCompactWindow";
      import { saveCompactRestorePreferences, flushCompactWindowPreferences, loadCompactWindowState, DEFAULT_COMPACT_RESTORE_PREFERENCES } from "./src/shell/compact-window-preferences";
      import "./src/styles.css";

      window.requestAnimationFrame = callback => setTimeout(() => callback(performance.now()), 16);
      window.cancelAnimationFrame = clearTimeout;
      mockWindows("main");
      let size = { width: 1180, height: 760 };
      let position = { x: 20, y: 50 };
      let shortcut;
      let lockCalls = 0;
      let monitors = [
        { name: "Main", scaleFactor: 1, position: { x: 0, y: 0 }, size: { width: 1920, height: 1080 },
          workArea: { position: { x: 0, y: 0 }, size: { width: 1920, height: 1040 } } },
        { name: "Left", scaleFactor: 1, position: { x: -1920, y: 0 }, size: { width: 1920, height: 1080 },
          workArea: { position: { x: -1920, y: 0 }, size: { width: 1920, height: 1040 } } },
      ];
      const disk = new Map();
      const failures = [];
      mockIPC(async (cmd, args) => {
        switch (cmd) {
          case "plugin:window|inner_size": return size;
          case "plugin:window|outer_position": return position;
          case "plugin:window|scale_factor": return 1;
          case "plugin:window|current_monitor": return monitors[0];
          case "plugin:window|available_monitors": return monitors;
          case "plugin:window|set_position": position = JSON.parse(JSON.stringify(args.value)).Physical; return;
          case "plugin:window|set_size": size = JSON.parse(JSON.stringify(args.value)).Logical; return;
          case "plugin:store|load": return 1;
          case "plugin:store|get": return [disk.get(args.key), disk.has(args.key)];
          case "plugin:store|set": disk.set(args.key, args.value); return;
          case "plugin:store|save": return;
          case "resize_compact_window": {
            const { baseHeight, previousNativeHeight, syncUserHeight, chatboxHeight } = args.args;
            const base = syncUserHeight ? baseHeight + size.height - previousNativeHeight : baseHeight;
            size = { width: size.width, height: base + chatboxHeight };
            return { ...size, baseHeight: base };
          }
          case "configure_compact_lock": shortcut = args.shortcut; return;
          case "lock_compact_window":
            if (!shortcut) throw new Error("Lock shortcut was not registered");
            lockCalls++;
            await emit("compact-lock-changed", { locked: true });
            return;
        }
      }, { shouldMockEvents: true });
      const check = (value, message) => { if (!value) throw new Error(message); };
      const wait = async (predicate, message) => {
        for (let i = 0; i < 150; i++) {
          if (predicate()) return;
          await new Promise(resolve => setTimeout(resolve, 20));
        }
        throw new Error("Timed out: " + message + " " + JSON.stringify({ size, position, height: windowMode?.height, failures }));
      };
      const noop = () => {};
      const reportError = (reason, key) => failures.push(key + " " + reason);
      let windowMode;
      function TestWindow() {
        windowMode = useCompactWindow({ desktopOs: "windows", alwaysOnTopAvailable: false, clearErrorFrom: noop, reportError });
        return null;
      }
      let root;
      const restart = () => {
        if (root) flushSync(() => root.unmount());
        localStorage.clear();
        size = { width: 1180, height: 760 };
        position = { x: 20, y: 50 };
        root = createRoot(document.getElementById("root"));
        flushSync(() => root.render(<TestWindow />));
      };
      try {
        restart();
        check(await windowMode.enterCompact(), "Initial entry succeeds");
        await wait(() => windowMode.compact, "initial compact mode");
        check(size.width === 720 && size.height === 160 && !windowMode.transparentBackground && lockCalls === 0, "Defaults applied");
        await new Promise(resolve => setTimeout(resolve, 100));
        position = { x: -1200, y: 300 };
        size = { width: 920, height: 260 };
        await emit("tauri://move", position);
        await emit("tauri://resize", size);
        window.dispatchEvent(new Event("resize"));
        flushSync(() => { windowMode.setBackgroundOpacity(58); windowMode.toggleCompactBackground(); });
        await wait(() => windowMode.height === 260, "native user resize");
        await windowMode.resizeCompactWindow(70);
        check(size.height === 330 && (await loadCompactWindowState()).size.height === 260, "Temporary Chatbox space is not saved");
        await windowMode.resizeCompactWindow(false);
        await flushCompactWindowPreferences();
        check((await loadCompactWindowState()).size.width === 920, "Width saved before exiting compact mode");
        restart();
        check(await windowMode.enterCompact(), "Reopened compact mode");
        await wait(() => windowMode.compact, "restored compact mode");
        check(size.width === 920 && size.height === 260 && position.x === -1200 && position.y === 300, "Geometry restored from native store");
        check(windowMode.transparentBackground && windowMode.backgroundOpacity === 58 && lockCalls === 0, "Appearance restored and default lock disabled");
        check(await windowMode.exitCompact(), "Restore main mode");
        check(size.width === 1180 && size.height === 760 && position.x === 20, "Main geometry remains independent");
        saveCompactRestorePreferences({ ...DEFAULT_COMPACT_RESTORE_PREFERENCES, lockOnEntry: true });
        await flushCompactWindowPreferences();
        check(await windowMode.enterCompact(), "Enter with auto-lock");
        await wait(() => windowMode.locked, "automatic lock");
        check(lockCalls === 1 && shortcut === "Ctrl+Alt+L", "Auto-lock follows geometry and shortcut registration");
        check(await windowMode.exitCompact(), "Exit locked mode");
        saveCompactRestorePreferences({ rememberPosition: false, rememberSize: false, rememberBackground: false, lockOnEntry: false });
        await flushCompactWindowPreferences();
        restart();
        check(await windowMode.enterCompact(), "Enter with restore disabled");
        await wait(() => windowMode.compact, "compact defaults");
        check(size.width === 720 && size.height === 160 && position.x === 20 && position.y === 50, "Opting out restores defaults");
        check(!windowMode.transparentBackground && windowMode.backgroundOpacity === 100 && lockCalls === 1 && !windowMode.locked, "Background and lock switches apply independently");
        await windowMode.exitCompact();
        monitors = monitors.slice(0, 1);
        const { saveCompactWindowState } = await import("./src/shell/compact-window-preferences");
        saveCompactRestorePreferences(DEFAULT_COMPACT_RESTORE_PREFERENCES);
        saveCompactWindowState({ position: { x: -1200, y: 300 }, size: { width: 2500, height: 260 }, background: { transparent: true, opacity: 58 } });
        await flushCompactWindowPreferences();
        restart();
        check(await windowMode.enterCompact(), "Enter after disconnecting the saved monitor");
        check(position.x === 0 && position.y === 50 && size.width === 1920 && size.height === 260, "Disconnected monitor falls back to the visible work area");
        check(failures.length === 0, failures.join(" | "));
        document.getElementById("result").textContent = "PASS";
      } catch (error) { document.getElementById("result").textContent = "FAIL: " + error.message; }
      parent.postMessage(document.getElementById("result").textContent, "*");
    ` },
    bundle: true, write: false, outfile: "subtitle-window.js", format: "esm", platform: "browser", jsx: "automatic",
    define: { "import.meta.env": "{}" }, loader: { ".md": "text", ".png": "dataurl", ".svg": "dataurl" }, logLevel: "silent",
  });
  const folder = mkdtempSync(join(directory, ".subtitle-window-browser-"));
  try {
    const js = bundle.outputFiles.find(file => file.path.endsWith(".js")).text;
    const css = bundle.outputFiles.find(file => file.path.endsWith(".css")).text;
    writeFileSync(join(folder, "content.html"), '<!doctype html><style>' + css + '</style><div id="root"></div><pre id="result">PENDING</pre><script>globalThis.isTauri=true;window.addEventListener("error", e=>parent.postMessage("FAIL: "+e.message,"*")); window.addEventListener("unhandledrejection",e=>parent.postMessage("FAIL: "+e.reason,"*"));</script><script type="module">' + js.replace(/<\/script/gi, "<\\/script") + '</script>');
    const html = join(folder, "test.html");
    writeFileSync(html, '<iframe src="content.html" style="width:' + 1180 + 'px;height:760px;border:0"></iframe><pre id="result">PENDING</pre><script>window.addEventListener("message", e => document.getElementById("result").textContent=e.data)</script>');
    const result = spawnSync(browser, ["--headless=new", "--no-sandbox", "--dump-dom", "--virtual-time-budget=18000", "--disable-gpu", "--no-first-run", "--disable-background-networking", "--disable-extensions", "--window-size=" + 1200 + ",800", "--user-data-dir=" + join(folder, "profile"), pathToFileURL(html).href], { encoding: "utf8", timeout: 35000, maxBuffer: 8 * 1024 * 1024 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.match(/<pre id="result">([^<]*)<\/pre>/)?.[1], "PASS", result.stdout.match(/<pre id="result">([^<]*)<\/pre>/)?.[1]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
