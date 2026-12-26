# ChatBridge

<img src="icons/icon128.png" width="72" alt="ChatBridge logo">

Translates Instagram DMs both ways, in desktop Chrome.

- **English and Spanish** are built in. They work offline, and messages stay on your computer.
- **39 more languages** use [MyMemory](https://mymemory.translated.net), a free online translator. ChatBridge asks before sending anything.

![Translations shown under Spanish messages in a demo chat](docs/screenshot-1-read.png)

## Install
1. On this page, click **Code**, then **Download ZIP**, and unzip it somewhere permanent.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the folder that contains `manifest.json`.
4. Open a chat on instagram.com, pick your languages and tick **Translate this chat**.

## Use
- Their messages show the translation underneath.
- Type your reply, press **Alt+T** (Option+T on Mac), check the "They'll read it as" line, then press Enter.
- Press **Alt+T** again to get your original text back.
- The setting is saved for each chat.

## Online languages
- Messages on screen, and replies you translate, are sent to MyMemory. Don't use it for anything private. See the [privacy policy](PRIVACY.md).
- MyMemory allows about 5,000 characters a day for free. ChatBridge only translates messages you can see, so the limit lasts longer.
- Quality varies by language, and some short messages have no translation.

## Good to know
- ChatBridge never sends a chat message for you.
- Hindi and others typed in English letters ("kya kar rahe ho") are not translated.
- Spanish slang hints and chat shorthand are in `slang.js`. The language list is in `languages.js`.
- The built-in engine and models are open source from Mozilla and the Bergamot project. See `engine/NOTICE.md`.
- If Instagram changes its page layout, `COMPOSER` and `isMessage` in `content.js` are the parts to update.
- ChatBridge is not affiliated with, endorsed by or sponsored by Instagram, Meta or MyMemory.
