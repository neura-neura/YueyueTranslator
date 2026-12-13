<p align="center">
  <img src="apps/desktop/public/logos/yueyue-wordmark.png" width="168" height="168" alt="月月Translator logo, with lavender lettering and a pastel yellow moon">
</p>

# 月月Translator (Formerly Yueyue Translator)

Live captions and translation for your microphone and desktop audio, with a floating subtitle window, screen OCR, a SteamVR overlay, and a personal glossary. This edition is maintained on [`personal/main`](https://github.com/neura-neura/VRCS/tree/personal/main).

**[Download 月月Translator 0.5.0 for Windows x64](https://github.com/neura-neura/VRCS/releases/download/yueyue-v0.5.0/YueyueTranslator-0.5.0-windows-x64.exe)** · [Release notes](https://github.com/neura-neura/VRCS/releases/tag/yueyue-v0.5.0)

## Install and start translating

1. Download and run `YueyueTranslator-0.5.0-windows-x64.exe`. Close 月月Translator before installing over an earlier personal build.
2. Choose your microphone or desktop audio in **Audio**. Configure speech recognition under **Recognition**, then choose your target languages under **Translation**.
3. Start capture from **Live Subtitles**. Use **Subtitle mode** in the bottom dock for a floating window, or turn on the **VR Overlay** for captions in your headset.

The Windows installer is unsigned. This release installs manually from [GitHub Releases](https://github.com/neura-neura/VRCS/releases). **Software Updates** points to this fork, and in-app installation requires a signed update package.

## Floating subtitles

- Move the overlay where you want it. Subtitle mode restores its last position when you switch back from the main window.
- Click the open padlock or press **Ctrl + Alt + L** to lock it. Mouse input passes through the overlay to the game or app underneath, and the overlay stays in place without taking focus. The speaker and captions remain visible while the toolbar, capture controls, VRChat message composer, and resize handle are hidden.
- Press **Ctrl + Alt + L** again to restore the controls. Change the shortcut under **Settings → System → Subtitle window lock shortcut**.
- Use **Aa** to enter a numeric font size. The **underlined A** previews **None**, **Outline**, **Depressed**, **Drop shadow**, and **Raised**. Your choice is saved. The toolbar also lets you adjust background opacity, use a transparent background, and toggle always-on-top.

![Dark lavender subtitle overlay with all five text-edge previews visible](docs/screenshots/subtitle-edge-styles.png)

![Locked subtitle overlay showing the speaker and captions](docs/screenshots/subtitle-mode-locked.png)

## My Glossary

Select a word or phrase in the original or translated captions, right-click, and choose **Add to glossary**. The selected text and its language are carried into the editor. Add your own definition or note, then save it.

Open **My glossary** from the bottom dock to add terms manually, edit or delete entries, search words and notes, or filter by language. Entries are stored locally.

![The dedicated My glossary page with example English, Spanish, and Japanese entries](docs/screenshots/my-glossary.png)

## Recognition, translation, and VR

- **Local and cloud models.** Use **API and Models → Model Assignments** to configure subtitle translation, OCR recognition and translation, and conversation titles.
- **Long pauses.** For managed local Qwen ASR, enable **Keep Qwen ASR loaded** in **Recognition** to keep the model in memory during silence. With that option off, idle unloading frees memory and the existing capture session can resume when audio returns.
- **Headset and screen features.** The VR overlay, screen OCR, VRChat audio, Chatbox, and OSC controls are available in the personal edition.
- **Focused feature set.** This edition removes the Learning AI dictionary workflow, Anki, Visual Questions, MCP Server, External API, and VRCX integration from the user interface. The square moon logo and lavender accents are used across the light and dark themes and the VR overlay.

<details>
<summary>About screen and project identity</summary>

![About screen with the square logo, version 0.5.0, and the personal branch link](docs/screenshots/about.png)

</details>

## Settings and migration from VRCS

On first run, 月月Translator can copy settings, local models, and runtimes from an existing VRCS profile. A fresh installation creates its own profile. Translation history created in 月月Translator uses a separate database. Earlier conversations stay in the original VRCS database.

| Windows folder | Contents |
| --- | --- |
| `%LOCALAPPDATA%\app.yueyue.translator` | Core settings, models, runtimes, translation history, and WebView data |
| `%APPDATA%\app.yueyue.translator` | Desktop preferences and the personal glossary |

## Development

Install Node.js 24+, Rustup, CMake, and Visual Studio Build Tools with the **Desktop development with C++** workload to run the app from source on Windows.

```powershell
git clone --branch personal/main https://github.com/neura-neura/VRCS.git
cd VRCS
npm install
npm run dev
```

Use `npm run dev:vulkan` for the Vulkan desktop build or `npm run dev:core` for the standalone Core. See the [contribution guide](docs/CONTRIBUTING.md) for development checks.

Based on [Dreaminko/VRCS](https://github.com/Dreaminko/VRCS). The source is licensed under [AGPL-3.0](LICENSE).
