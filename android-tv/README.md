# Family Jeopardy — Google TV WebView App

Thin fullscreen Android TV / Google TV WebView launcher that opens the Mac's `/board` screen with D-pad support, `KEEP_SCREEN_ON`, audio autoplay enabled, and an in-app URL editor (press **Menu** on the TV remote).

## One-time Mac setup

```bash
brew install --cask temurin@21
brew install --cask android-commandlinetools
brew install gradle

export JAVA_HOME=$(/usr/libexec/java_home -v 21)
export ANDROID_HOME=/opt/homebrew/share/android-commandlinetools
sdkmanager "platform-tools" "platforms;android-35" "build-tools;35.0.0"
```

## Build & sideload

Replace `192.168.x.x` with your Mac's LAN IP (printed when you run `npm start`):

```bash
cd android-tv
gradle assembleDebug -PBOARD_URL=http://192.168.x.x:3000/board
```

Then enable **Network debugging** on Google TV (*Settings → System → About → tap Build 7× → Developer options → Network debugging*) and install:

```bash
adb connect <tv-ip>:5555
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

If the Mac's IP ever changes later, press **Menu** on the TV remote inside the app to update the URL without rebuilding.
