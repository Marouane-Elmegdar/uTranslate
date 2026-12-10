# uTranslate Mobile

This folder is independent from `uTranslate-github-ready`. Changes here do not
affect the GitHub Pages version.

## Mobile review gestures

- Swipe right: accept (or mark checked in double-check mode)
- Swipe left: reject in Pending review
- Swipe down: mark Unable to translate
- Swipe up: move the card to the end of the current 10/20-card deck
- Tap a non-control area: edit the final translation

On touchscreens, start swipes from the card's **Swipe from here** handle. This
keeps long cards vertically scrollable.

## Native builds

Install dependencies, then synchronize the native projects:

```text
npm install
npm run sync:android
```

Android builds require Android Studio, an Android SDK, and a JDK. iOS builds
require macOS and Xcode; run `npm run sync:ios` on that Mac before opening the
Xcode project. Use `npm run cap:sync` on a Mac when synchronizing both native
platforms together. The same `public/` application is used by Android, iOS,
GitHub Pages, and the installable PWA.

Final-transfer JSON can be saved to the device or shared through the native
share sheet. WeChat appears there when installed and available as a share target.

## APK without a local Android installation

Pushing mobile-related files to `main` runs the **Build Android APK** GitHub
Actions workflow. Download its `uTranslate-debug-apk` artifact and sideload the
contained `app-debug.apk`. The workflow can also be started manually from the
repository's Actions tab.
