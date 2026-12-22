#!/usr/bin/env bash
# Publica o APLICATIVO nas lojas a partir deste Mac, sem o Expo pago (EAS): o build é local (Xcode e Gradle) e o envio
# vai direto para a App Store Connect e o Google Play (infra/lojas.mjs).
#
# Uso:  ./infra/publicar-app.sh preparar [ios|android]      guarda as chaves (uma vez só)
#       ./infra/publicar-app.sh teste [ios|android]         build novo -> TestFlight e teste interno do Google Play
#       ./infra/publicar-app.sh producao [ios|android]      promove o ÚLTIMO build de teste para as lojas (não compila de novo)
#       ./infra/publicar-app.sh estado [ios|android]        mostra o que está em cada loja
#       ./infra/publicar-app.sh fichas [ios|android]        preenche textos e imagens das lojas (docs/lojas); não envia para revisão
#       ./infra/publicar-app.sh compilar [ios|android]      só confere se compila; não usa a chave das lojas nem envia
# Sem a plataforma, vale para as duas. Texto para os testadores e as lojas: NOTAS="..." ./infra/publicar-app.sh teste
#
# Compila sempre a main do GitHub, numa cópia à parte: não mexe na sua pasta e não depende de git pull.
# As chaves ficam em ~/.talhio-lojas, FORA do repositório (que é público). Nunca pôr chave aqui dentro.
set -euo pipefail

ACAO="${1:-}"
ONDE="${2:-tudo}"
case "$ACAO" in preparar | teste | producao | estado | fichas | compilar) ;; *) sed -n '5,11p' "$0" | cut -c3-; exit 1 ;; esac
case "$ONDE" in ios | android | tudo) ;; *) echo "Plataforma: ios, android ou nada (as duas)"; exit 1 ;; esac

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
LOJAS="$RAIZ/infra/lojas.mjs"
CHAVES="$HOME/.talhio-lojas"
TIME_APPLE=2VZ33KXTBJ
NOTAS="${NOTAS:-Melhorias e correções.}"
export EXPO_PUBLIC_API_URL=https://api.talhio.com.br/v1
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 CI=1

diga() { printf '\n== %s\n' "$*"; }
erro() { echo "ERRO: $*" >&2; exit 1; }
quer() { [[ "$ONDE" == tudo || "$ONDE" == "$1" ]]; }

# Pede um arquivo (dá para arrastar para o Terminal) e o copia para a pasta das chaves.
guardar_arquivo() {
  read -r -e -p "$1 (arraste o arquivo para cá e tecle Enter): " ARQUIVO
  # O Terminal cola um espaço no fim e põe barra antes dos espaços do nome.
  ARQUIVO="$(printf '%s' "$ARQUIVO" | sed -E 's/[[:space:]]+$//; s/\\(.)/\1/g')"
  [[ -f "$ARQUIVO" ]] || erro "não achei $ARQUIVO"
  cp "$ARQUIVO" "$CHAVES/$2"
}

preparar() {
  umask 077
  mkdir -p "$CHAVES"
  chmod 700 "$CHAVES"
  if quer ios; then
    local id issuer
    guardar_arquivo "Chave .p8 da Apple" apple.p8
    id="$(basename "$ARQUIVO" | sed -nE 's/^AuthKey_([A-Z0-9]+)\.p8$/\1/p')"
    [[ -n "$id" ]] || read -r -p "Key ID da Apple: " id
    read -r -p "Issuer ID da Apple: " issuer
    printf 'APPLE_KEY_ID=%q\nAPPLE_ISSUER_ID=%q\n' "$id" "$issuer" > "$CHAVES/apple.env"
  fi
  if quer android; then
    local senha apelido senha_chave
    guardar_arquivo "Conta de serviço .json do Google Play" google-play.json
    local exportado="$RAIZ/apps/mobile/credentials.json"
    if [[ -f "$exportado" ]]; then
      # Baixado do Expo (eas credentials > Download credentials): já traz o arquivo e as senhas. Muda de lugar, para as
      # chaves não ficarem dentro do repositório.
      campo() { node -p 'JSON.parse(fs.readFileSync(process.argv[1], "utf8")).android.keystore[process.argv[2]]' "$exportado" "$1"; }
      senha="$(campo keystorePassword)"; apelido="$(campo keyAlias)"; senha_chave="$(campo keyPassword)"
      cp "$RAIZ/apps/mobile/$(campo keystorePath)" "$CHAVES/android.keystore"
      cp "$exportado" "$CHAVES/credentials-do-expo.json"
      cmp -s "$RAIZ/apps/mobile/$(campo keystorePath)" "$CHAVES/android.keystore" || erro "a cópia do keystore falhou"
      rm "$RAIZ/apps/mobile/$(campo keystorePath)"
      rm "$exportado"
      echo "Keystore baixado do Expo: guardado."
    else
      guardar_arquivo "Keystore do Android" android.keystore
      read -r -s -p "Senha do keystore (não aparece): " senha; echo
      read -r -p "Apelido da chave (key alias): " apelido
      read -r -s -p "Senha da chave (vazio = a mesma): " senha_chave; echo
    fi
    printf 'ANDROID_SENHA=%q\nANDROID_APELIDO=%q\nANDROID_SENHA_DA_CHAVE=%q\n' "$senha" "$apelido" "${senha_chave:-$senha}" > "$CHAVES/android.env"
  fi
  chmod 600 "$CHAVES"/*
  echo "Guardado em $CHAVES. Confira com: ./infra/publicar-app.sh estado"
}

ler_chaves() {
  local falta="faltam as chaves. Rode antes: ./infra/publicar-app.sh preparar"
  if quer ios && [[ ! -f "$CHAVES/apple.env" ]]; then erro "$falta ios"; fi
  if quer android && [[ ! -f "$CHAVES/android.env" ]]; then erro "$falta android"; fi
  set -a
  # A chave da Apple também serve ao Android, quando existe: a versão é a mesma nas duas lojas.
  if [[ -f "$CHAVES/apple.env" ]]; then source "$CHAVES/apple.env"; APPLE_P8="$CHAVES/apple.p8"; fi
  if [[ -f "$CHAVES/android.env" ]]; then
    source "$CHAVES/android.env"
    GOOGLE_PLAY_JSON="$CHAVES/google-play.json"
    ANDROID_KEYSTORE="$CHAVES/android.keystore"
  fi
  # Contato e login de demonstração para os revisores da Apple (só a ação fichas usa).
  if [[ -f "$CHAVES/revisor.env" ]]; then source "$CHAVES/revisor.env"; fi
  set +a
}

abrir_copia() {
  TEMP="$(mktemp -d)"
  COPIA="$TEMP/talhio"
  trap 'git -C "$RAIZ" worktree remove --force "$COPIA" >/dev/null 2>&1 || true; rm -rf "$TEMP"' EXIT
  git -C "$RAIZ" fetch -q origin main
  git -C "$RAIZ" worktree add -q --detach "$COPIA" origin/main
  diga "Compilando a main: $(git -C "$COPIA" log -1 --format='%h %s')"
  (cd "$COPIA" && pnpm install --frozen-lockfile && pnpm pacotes)
  APP="$COPIA/apps/mobile"
}

# Escreve no app.json da cópia o próximo número que a loja aceita e guarda em NUMERO.
numerar() {
  local saida
  saida="$(node "$LOJAS" numerar "$1" "$APP/app.json")" || exit 1
  NUMERO="${saida##* }"
  diga "$1: versão ${saida% *}, build $NUMERO"
}

# O Xcode deixa uma cópia do envio (uns 138 MB) na pasta temporária dele. Só sai a deste envio: mais nova que o
# envio.plist e com este aplicativo dentro (outro projeto pode estar enviando ao mesmo tempo).
limpar_sobras_do_xcode() {
  local pasta sobra
  pasta="$(getconf DARWIN_USER_TEMP_DIR 2>/dev/null)" || return 0
  [[ -d "$pasta" ]] || return 0
  while IFS= read -r sobra; do
    if [[ -n "$(find "$sobra" -name "$1.*" -print -quit 2>/dev/null)" ]]; then rm -rf "$sobra"; fi
  done < <(find "$pasta" -maxdepth 1 -type d -name 'XcodeDistPipeline.*' -newer "$TEMP/envio.plist" 2>/dev/null)
  return 0
}

# $1 = enviar | conferir
ios() {
  [[ "$1" == enviar ]] && numerar ios
  cd "$APP"
  npx expo prebuild --platform ios --clean --no-install
  (cd ios && pod install)
  local espaco esquema
  espaco="$(ls -d ios/*.xcworkspace)"
  esquema="$(basename "$espaco" .xcworkspace)"
  if [[ "$1" == conferir ]]; then
    xcodebuild build -quiet -workspace "$espaco" -scheme "$esquema" -configuration Release \
      -destination 'generic/platform=iOS' -derivedDataPath "$TEMP/dados" CODE_SIGNING_ALLOWED=NO
    diga "iOS compila."
    return
  fi
  local conta=(-allowProvisioningUpdates -authenticationKeyPath "$APPLE_P8" -authenticationKeyID "$APPLE_KEY_ID" -authenticationKeyIssuerID "$APPLE_ISSUER_ID")
  xcodebuild archive -quiet -workspace "$espaco" -scheme "$esquema" -configuration Release \
    -destination 'generic/platform=iOS' -derivedDataPath "$TEMP/dados" -archivePath "$TEMP/Talhio.xcarchive" \
    DEVELOPMENT_TEAM="$TIME_APPLE" CODE_SIGN_STYLE=Automatic "${conta[@]}"
  cat > "$TEMP/envio.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>teamID</key><string>$TIME_APPLE</string>
  <key>signingStyle</key><string>automatic</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
  diga "Enviando à Apple"
  xcodebuild -exportArchive -archivePath "$TEMP/Talhio.xcarchive" -exportOptionsPlist "$TEMP/envio.plist" -exportPath "$TEMP/ios" "${conta[@]}"
  limpar_sobras_do_xcode "$esquema"
  node "$LOJAS" teste-ios "$NUMERO" "$NOTAS"
}

android() {
  [[ "$1" == enviar ]] && numerar android
  export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
  local java="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
  [[ -z "${JAVA_HOME:-}" && -d "$java" ]] && export JAVA_HOME="$java"
  cd "$APP"
  npx expo prebuild --platform android --clean --no-install
  if [[ "$1" == enviar ]]; then
    # O projeto gerado assina com a chave de desenvolvimento; as senhas vêm do ambiente, nunca do arquivo.
    cat >> android/app/build.gradle <<'GRADLE'

android {
    signingConfigs {
        lojas {
            storeFile file(System.getenv('ANDROID_KEYSTORE'))
            storePassword System.getenv('ANDROID_SENHA')
            keyAlias System.getenv('ANDROID_APELIDO')
            keyPassword System.getenv('ANDROID_SENHA_DA_CHAVE')
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.lojas
        }
    }
}
GRADLE
  fi
  (cd android && ./gradlew --no-daemon -q :app:bundleRelease)
  local aab=android/app/build/outputs/bundle/release/app-release.aab
  [[ -f "$aab" ]] || erro "o Gradle terminou sem gerar o .aab"
  if [[ "$1" == conferir ]]; then diga "Android compila."; return; fi
  diga "Enviando ao Google Play"
  node "$LOJAS" teste-android "$aab" "$NOTAS"
}

case "$ACAO" in
  preparar) preparar ;;
  compilar | teste)
    MODO=conferir
    [[ "$ACAO" == teste ]] && { ler_chaves; MODO=enviar; }
    abrir_copia
    # Cada plataforma num subshell separado: a falha de uma não impede a outra, e o erro aparece no fim.
    FALHOU=""
    for p in ios android; do
      quer "$p" || continue
      diga "$p"
      set +e; (set -e; "$p" "$MODO"); r=$?; set -e
      [[ $r == 0 ]] || FALHOU="$FALHOU $p"
    done
    [[ -z "$FALHOU" ]] || erro "não terminou:$FALHOU (motivo acima)"
    ;;
  producao | estado | fichas)
    ler_chaves
    FALHOU=""
    for p in ios android; do
      quer "$p" || continue
      # COM_FICHA=1: no Google Play, a ficha e a versão vão juntas (a primeira publicação só aceita assim).
      if [[ "$ACAO" == producao && "$p" == android && -n "${COM_FICHA:-}" ]]; then node "$RAIZ/infra/fichas-das-lojas.mjs" estreia-android "$NOTAS" || FALHOU="$FALHOU $p"
      elif [[ "$ACAO" == producao ]]; then node "$LOJAS" "producao-$p" "$NOTAS" || FALHOU="$FALHOU $p"
      elif [[ "$ACAO" == fichas ]]; then node "$RAIZ/infra/fichas-das-lojas.mjs" "$p" || FALHOU="$FALHOU $p"
      else node "$LOJAS" "estado-$p" || FALHOU="$FALHOU $p"; fi
    done
    [[ -z "$FALHOU" ]] || erro "não terminou:$FALHOU (motivo acima)"
    ;;
esac
