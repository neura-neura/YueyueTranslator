<p align="center">
  <img src="branding/readme-night-sky.webp" width="100%" alt="The 月月Translator logo floating among golden stars and lavender clouds">
</p>

# 月月Translator (Formerly Yueyue Translator)

Live captions and translation for your microphone and desktop audio, with a floating subtitle window, screen OCR, a SteamVR overlay, and a personal glossary.

**[Download 月月Translator 0.5.1 for Windows x64](https://github.com/neura-neura/YueyueTranslator/releases/download/0.5.1/YueyueTranslator-0.5.1-windows-x64.exe)** · [Release notes](https://github.com/neura-neura/YueyueTranslator/releases/tag/0.5.1)

🌙 [Floating subtitles](#floating-subtitles) · ✦ [My Glossary](#my-glossary) · 🎧 [Recognition and VR](#recognition-translation-and-vr) · [Migration](#settings-and-migration-from-vrcs)

## Install and start translating

1. Download and run the Windows x64 installer. Close 月月Translator before installing over an earlier personal build.
2. Choose your microphone or desktop audio in **Audio**. Configure speech recognition under **Recognition**, then choose your target languages under **Translation**.
3. Start capture from **Live Subtitles**. Use **Subtitle mode** in the bottom dock for a floating window, or turn on the **VR Overlay** for captions in your headset.

The Windows installer is unsigned. This release installs manually from [GitHub Releases](https://github.com/neura-neura/YueyueTranslator/releases). **Software Updates** points to this fork, and in-app installation requires a signed update package.

## Floating subtitles

- Move the overlay where you want it. Subtitle mode restores its last position when you switch back from the main window.
- Click the open padlock or press **Ctrl + Alt + L** to lock it. Mouse input passes through the overlay to the game or app underneath, and the overlay stays in place without taking focus. The speaker and captions remain visible while the toolbar, capture controls, VRChat message composer, and resize handle are hidden.
- Press **Ctrl + Alt + L** again to restore the controls. Change the shortcut under **Settings → System → Subtitle window lock shortcut**.
- Use **Aa** to enter a numeric font size. The **underlined A** previews **None**, **Outline**, **Depressed**, **Drop shadow**, and **Raised**. Your choice is saved. The toolbar also lets you adjust background opacity, use a transparent background, and toggle always-on-top.

<p align="center">
  <img src="branding/readme-moon-garland.webp" width="520" alt="">
</p>

| ✦ Subtitle styles | 🌙 Locked overlay |
| :---: | :---: |
| <img src="docs/screenshots/subtitle-edge-styles.png" alt="Dark lavender subtitle overlay with all five text-edge previews visible" width="420"> | <img src="docs/screenshots/subtitle-mode-locked.png" alt="Locked overlay showing the speaker and captions" width="420"> |
| Preview the five text edges. | Keep the captions in view while you play. |

## My Glossary

Select a word or phrase in the original or translated captions, right-click, and choose **Add to glossary**. The selected text and its language are carried into the editor. Add your own definition or note, then save it.

Open **My glossary** from the bottom dock to add terms manually, edit or delete entries, search words and notes, or filter by language. Entries are stored locally.

| ✦ My Glossary |
| :---: |
| <img src="docs/screenshots/my-glossary.png" width="820" alt="The dedicated My Glossary page with example English, Spanish, and Japanese entries"> |
| Your words, phrases, and notes in one place. |

## Recognition, translation, and VR

- **Separate recognition models on Windows x64.** In **Recognition → Speech-to-text models**, choose Parakeet English Unified for an English-speaking microphone or output source and leave the other source on multilingual Qwen or your selected recognition provider. Live speech-to-speech services use their own recognition. The live status bar lists transcription and translation separately for each audio source.
- **Separate text translation.** In **API and Models → Model Assignments**, use the two subtitle model dropdowns to choose the default translator or detected Ollama models independently for your voice and other voices. **Refresh models** updates the list. On Windows x64, the **Set up local HY-MT2** option prepares the local translator for the selected source and reuses Transcord and Ollama models when available.
- **Local and cloud models.** Use **API and Models → Model Assignments** to configure subtitle translation and OCR recognition and translation.
- **One continuous subtitle history (experimental).** The main window and compact subtitle mode share the same conversation across capture sessions and VRChat world changes. Press **Ctrl+F** to search original or translated text. Clear records from the history toolbar or set the rolling storage limit under **Settings → System → Storage**. Existing subtitle records are consolidated on upgrade.
- **Long pauses.** For managed local Qwen ASR, enable **Keep Qwen ASR loaded** in **Recognition** to keep the model in memory during silence. With that option off, idle unloading frees memory and the existing capture session can resume when audio returns.
- **Headset and screen features.** The VR overlay, screen OCR, VRChat audio, Chatbox, and OSC controls are available in the personal edition.
- **Focused feature set.** This edition removes the Learning AI dictionary workflow, Anki, Visual Questions, MCP Server, External API, and VRCX integration from the user interface. The square moon logo and lavender accents are used across the light and dark themes and the VR overlay.

<details>
<summary>🌙 About 月月Translator</summary>

![The About screen with the moon logo, version number, maintainer, and VRCS credit](docs/screenshots/about.png)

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
git clone https://github.com/neura-neura/YueyueTranslator.git
cd YueyueTranslator
npm install
npm run dev
```

Use `npm run dev:vulkan` for the Vulkan desktop build or `npm run dev:core` for the standalone Core. See the [contribution guide](docs/CONTRIBUTING.md) for development checks.

Maintained by [neura](https://github.com/neura-neura). Based on [Dreaminko/VRCS](https://github.com/Dreaminko/VRCS) and its contributors. The source is licensed under [AGPL-3.0](LICENSE).
