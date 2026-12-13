#!/usr/bin/env bash
# Prepara o projeto Android (rode uma única vez, com internet).
set -e
npm install
npm run build
[ -d android ] || npx cap add android
npx cap sync android
node scripts/patch-android.mjs
echo
echo "Pronto! Agora:"
echo "  npm run android:open   # abre no Android Studio (Run ▶ para testar)"
echo "  npm run android:apk    # ou gera o APK: android/app/build/outputs/apk/debug/app-debug.apk"
