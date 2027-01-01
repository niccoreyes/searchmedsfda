#!/bin/sh
# Trial: builds the Helios terminology server and its database for the function behind /fhir.
set -eu
out="$PWD/expo-app/hts"
cache="$PWD/expo-app/node_modules/.cache/hts"
mkdir -p "$out" "$cache"
base="$(mktemp -d)"
hts_version=0.2.15
if [ ! -x "$cache/hts-$hts_version" ]; then
    test "$(uname -sm)" = "Linux x86_64"
    version=1.100.1
    release=2026-11-27
    prefix="$base/rust"
    install_component() {
        name="$1-$version-x86_64-unknown-linux-gnu"
        curl --proto '=https' --fail --silent --show-error --location --retry 3 --max-time 180 \
          "https://static.rust-lang.org/dist/$release/$name.tar.xz" -o "$base/$name.tar.xz"
        echo "$2  $base/$name.tar.xz" | sha256sum -c -
        tar -xJf "$base/$name.tar.xz" -C "$base"
        "$base/$name/install.sh" --prefix="$prefix" --disable-ldconfig
    }
    install_component rustc e8e8f0a79da23a7526aea34f2da59e96ea8f51e4ef5e5a3831f71f41e63a495e
    install_component rust-std 27c6ff8ce7d6a968dc98c74e0c214a92a1e7b61d7c2b027189040bc649a4bdc1
    install_component cargo f0a81f7ea2e3238e85fadb3b9f5bc03111ed368697a04dd350567f6ed836d638
    started=$(date +%s)
    # The build machine is small: little optimisation, or it does not finish in time.
    PATH="$prefix/bin:$PATH" CARGO_HOME="$base/cargo" \
    CARGO_PROFILE_RELEASE_OPT_LEVEL=1 CARGO_PROFILE_RELEASE_CODEGEN_UNITS=64 CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_STRIP=true \
      cargo install helios-hts --version "=$hts_version" --locked --no-default-features --features sqlite,R4 --root "$base/hts" --target-dir "$base/target"
    echo "Helios compiled in $(($(date +%s) - started)) s"
    cp "$base/hts/bin/hts" "$cache/hts-$hts_version"
fi
cp "$cache/hts-$hts_version" "$out/hts"
node expo-app/scripts/bundle-terminology.mjs "$base/bundle.json"
"$out/hts" import "$base/bundle.json" --format fhir-bundle --database-url "$base/hts.db" --log-level warn
# The concepts are in their own tables; a second copy in the resource only takes room.
node --disable-warning=ExperimentalWarning -e '
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(process.argv[1]);
  db.exec("update code_systems set resource_json = json_remove(resource_json, \x27$.concept\x27)");
  db.exec("vacuum into \x27" + process.argv[2] + "\x27");
' "$base/hts.db" "$base/slim.db"
gzip -9 -c "$base/slim.db" > "$out/hts.db.gz"
ls -l "$out"
