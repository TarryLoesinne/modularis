// Ajustes no projeto Android gerado pelo Capacitor (idempotente: pode rodar várias vezes).
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const manifestPath = 'android/app/src/main/AndroidManifest.xml'
const stylesPath = 'android/app/src/main/res/values/styles.xml'

if (!existsSync(manifestPath)) {
  console.log('[patch-android] pasta android/ não encontrada — rode "npx cap add android" primeiro.')
  process.exit(0)
}

let m = readFileSync(manifestPath, 'utf8')
let changed = false

// 1) Teclado: a tela se ajusta quando o teclado abre (campos de observações).
if (!m.includes('android:windowSoftInputMode')) {
  m = m.replace(/<activity\b/, '<activity\n            android:windowSoftInputMode="adjustResize"')
  changed = true
}

// 2) Permite localizar apps de e-mail (envio do relatório via mailto:).
if (!m.includes('<queries>')) {
  m = m.replace(/<application\b/, `<queries>
        <intent>
            <action android:name="android.intent.action.SENDTO" />
            <data android:scheme="mailto" />
        </intent>
    </queries>

    <application`)
  changed = true
}
if (changed) writeFileSync(manifestPath, m)

// 3) Android 15+: mantém o conteúdo abaixo da barra de status (sem edge-to-edge forçado).
if (existsSync(stylesPath)) {
  let s = readFileSync(stylesPath, 'utf8')
  if (!s.includes('windowOptOutEdgeToEdgeEnforcement')) {
    s = s.replace(
      /(<style name="AppTheme\.NoActionBar"[^>]*>)/,
      '$1\n        <item name="android:windowOptOutEdgeToEdgeEnforcement">true</item>',
    )
    writeFileSync(stylesPath, s)
    changed = true
  }
}
console.log(changed ? '[patch-android] ajustes aplicados.' : '[patch-android] nada a alterar.')
