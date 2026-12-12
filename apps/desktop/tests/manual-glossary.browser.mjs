import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const browser = [
  process.env.VRCS_BROWSER_PATH,
  "/usr/bin/google-chrome", "/usr/bin/chromium",
  ...[process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"]].filter(Boolean).flatMap((root) => [
    join(root, "Google/Chrome/Application/chrome.exe"),
    join(root, "Microsoft/Edge/Application/msedge.exe"),
  ]),
].filter(Boolean).find(existsSync);

test("the manual glossary saves selected captions and filters saved notes", { skip: !browser, timeout: 60000 }, async () => {
  const fixture = await build({
    stdin: {
      resolveDir: join(dirname(fileURLToPath(import.meta.url)), ".."), loader: "tsx",
      contents: `
        import React, {useState} from "react";
        import {createRoot} from "react-dom/client";
        import i18next from "i18next";
        import {initReactI18next} from "react-i18next";
        import locale from "./src/i18n/locales/en-US.json";
        import {ManualGlossary, ManualGlossaryPage, useOpenGlossary} from "./src/glossary/ManualGlossary";
        await i18next.use(initReactI18next).init({lng:"en-US",resources:{"en-US":{translation:locale.translation}}});
        function Fixture({active, onLive}) {
          const open = useOpenGlossary();
          if (active) return <main><ManualGlossaryPage /><button id="live" onClick={onLive}>Live Subtitles</button></main>;
          return <><p className="bubble-original" lang="ja">月明かりが綺麗です。</p>
            <p className="bubble-translation" lang="es">Luz de luna.</p>
            <button id="glossary" onClick={open}>My glossary</button></>;
        }
        function Harness() {
          const [active, setActive] = useState(false);
          return <ManualGlossary active={active} onNavigate={()=>setActive(true)} showFullWindow={async()=>true}>
            <Fixture active={active} onLive={()=>setActive(false)} />
          </ManualGlossary>;
        }
        createRoot(document.querySelector("#root")).render(<Harness />);
        const until = async (predicate) => {
          for (let n=0;n<100;n++) { const value=predicate(); if (value) return value; await new Promise(r=>setTimeout(r,10)); }
          throw Error("Timed out waiting for glossary UI");
        };
        const expect = (condition, message) => { if (!condition) throw Error(message); };
        const select = (selector, count) => {
          const caption = document.querySelector(selector);
          const range = new Range();
          range.setStart(caption.firstChild,0); range.setEnd(caption.firstChild,count);
          getSelection().removeAllRanges(); getSelection().addRange(range);
          caption.dispatchEvent(new MouseEvent("contextmenu",{button:2,bubbles:true,cancelable:true,clientX:20,clientY:30}));
        };
        const change = (element, value) => {
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element),"value").set.call(element,value);
          element.dispatchEvent(new Event(element.tagName === "SELECT" ? "change" : "input",{bubbles:true}));
        };
        const add = async (selector,count,term,language,note) => {
          select(selector,count);
          (await until(()=>document.querySelector(".manual-glossary-context"))).click();
          const form=await until(()=>document.querySelector(".manual-glossary-form button[type=submit]:enabled")?.form);
          expect(form.querySelector("textarea").value === term,"The exact selection must prefill the term");
          expect(form.querySelector("input").value === language,"The caption language must be prefilled");
          change(form.querySelectorAll("textarea")[1],note);
          form.querySelector("button[type=submit]").click();
          await until(()=>document.querySelector(".manual-glossary-list")?.textContent.includes(note));
        };
        const close = async () => {
          document.querySelector("#live").click();
          await until(()=>!document.querySelector(".manual-glossary-page"));
        };
        try {
          await until(()=>document.querySelector(".bubble-original"));
          await add(".bubble-original",4,"月明かり","ja","Moonlight");
          await close();
          await add(".bubble-translation",11,"Luz de luna","es","Luz nocturna");
          await close();
          document.querySelector("#glossary").click();
          await until(()=>document.querySelectorAll(".manual-glossary-list li").length === 2);
          expect(document.querySelector("main .manual-glossary-page") && !document.querySelector("[role=dialog]"),"Glossary opens in the workspace");
          document.querySelector(".manual-glossary-filters .dropdown-trigger").click();
          (await until(()=>[...document.querySelectorAll("[role=option]")].find(option=>option.textContent.trim()==="ja"))).click();
          await until(()=>document.querySelectorAll(".manual-glossary-list li").length === 1);
          expect(document.querySelector(".manual-glossary-list li").textContent.includes("月明かり"),"Language filter");
          change(document.querySelector("input[type=search]"),"moonLIGHT");
          await until(()=>document.querySelectorAll(".manual-glossary-list li").length === 1);
          change(document.querySelector("input[type=search]"),"nocturna");
          await until(()=>document.querySelectorAll(".manual-glossary-list li").length === 0);
          document.querySelector("#result").textContent="PASS";
        } catch(error) { document.querySelector("#result").textContent="FAIL: "+error.message; }
      `,
    },
    bundle: true, write: false, outfile: "fixture.js", format: "esm", platform: "browser", jsx: "automatic",
  });
  const directory = mkdtempSync(join(tmpdir(), "yueyue-glossary-"));
  try {
    const html = join(directory, "index.html");
    const script = fixture.outputFiles.find((file) => file.path.endsWith(".js")).text;
    writeFileSync(html, '<meta charset="utf-8"><div id="root"></div><pre id="result">PENDING</pre>'
      + '<script type="module">' + script.replace(/<\/script/gi, "<\\/script") + '</script>');
    const result = spawnSync(browser, [
      "--headless=new", "--dump-dom", "--virtual-time-budget=8000", "--disable-gpu", "--no-first-run",
      "--disable-background-networking", "--no-sandbox", "--user-data-dir=" + join(directory, "profile"), pathToFileURL(html).href,
    ], { encoding: "utf8", timeout: 30000, maxBuffer: 8 * 1024 * 1024 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.match(/<pre id="result">([^<]*)<\/pre>/)?.[1], "PASS");
  } finally {
    rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
