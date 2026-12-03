#!/usr/bin/env bash
# One-shot bootstrap: install the Pi packages this project needs, then link its resources.
# Package installation runs first; linking stays delegated to the offline installer.
set -euo pipefail
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
PI_SUBAGENTS_SPEC='npm:pi-subagents@0.90.0'
SPARK_SPEC='npm:@adityaaria/spark'
FRONTEND_DESIGN_SPEC='npm:@sentiolabs/pi-frontend-design'
OLLAMA_CLOUD_SPEC='npm:pi-ollama-cloud'
fail() { printf '%s\n' "$1" >&2; exit "${2:-1}"; }

CHECK=0; SKIP_VERIFY=0
while [[ $# -gt 0 ]]; do
    case "$1" in
        --check) CHECK=1; shift ;;
        --skip-verify) SKIP_VERIFY=1; shift ;;
        --help|-h)
            printf '%s\n' 'Usage: bash setup.sh [--check] [--skip-verify]' \
                'Installs the pinned Pi packages (pi-subagents, SPARK, frontend design' \
                'and Ollama Cloud), then links this checkout' \
                '(skills, agent profiles and the delivery extension) through install.sh.' \
                'Packages install before linking, so a link conflict never blocks installation.' \
                '--check prints planned actions only: no installs, no links, no loading check;' \
                'it still reports a pinned-version mismatch and a missing TypeBox peer read-only.' \
                '--skip-verify skips the disposable Pi loading check.' \
                'Nothing is ever replaced; a conflicting path must be removed or moved by hand and' \
                'this script rerun. Requires pi, Node.js, Bash and GNU coreutils.'
            exit 0 ;;
        *) fail "Unknown argument: $1" 2 ;;
    esac
done

AGENT_DIR="${PI_CODING_AGENT_DIR:-$HOME/.pi/agent}"
if [[ "$CHECK" == 0 ]]; then
    { ln --version >/dev/null 2>&1 || gln --version >/dev/null 2>&1; } || fail 'GNU coreutils ln (or gln) is required for no-clobber linking.'
    command -v pi >/dev/null 2>&1 || fail 'Install pi first (for example: mise use --global pi@latest), then rerun this script.'
fi

# Version pinned by a spec such as npm:pi-subagents@0.90.0 (empty for unpinned and scoped-without-version specs).
spec_version() { local name="${1#npm:}"; name="${name#@}"; [[ "$name" == *@* ]] && printf '%s' "${name##*@}"; return 0; }
spec_name() { local name="${1#npm:}" version; version="$(spec_version "$1")"; printf '%s' "${name%@"$version"}"; }

# The version actually installed: the settings entry pi records, else the package.json in the agent npm tree.
installed_version() {
    local name="$1"
    node -e '
const fs=require("node:fs"),path=require("node:path"),[dir,name]=process.argv.slice(1);
let settings={};try{settings=JSON.parse(fs.readFileSync(path.join(dir,"settings.json"),"utf8"));}catch{}
const entry=(settings.packages||[]).map(p=>typeof p==="string"?p:p?.source).find(p=>typeof p==="string"&&p.startsWith(`npm:${name}@`));
if(entry){process.stdout.write(entry.slice(`npm:${name}@`.length));process.exit(0);}
try{process.stdout.write(String(JSON.parse(fs.readFileSync(path.join(dir,"npm","node_modules",name,"package.json"),"utf8")).version||""));}catch{}' "$AGENT_DIR" "$name" 2>/dev/null || true
}

package_installed() {
    local spec="$1" name base
    name="${spec#npm:}"
    if [[ -f "$AGENT_DIR/settings.json" ]] && grep -qF -- "\"$spec\"" "$AGENT_DIR/settings.json"; then return 0; fi
    # Strip the version from the package basename only: '@adityaaria/spark' has a leading '@'.
    base="${name##*/}"; base="${base%%@*}"
    [[ -n "$base" ]] || return 1
    if [[ -d "$AGENT_DIR/npm" ]]; then
        if [[ -e "$AGENT_DIR/npm/$base" || -e "$AGENT_DIR/npm/node_modules/$base" ]]; then return 0; fi
        if [[ -n "$(find "$AGENT_DIR/npm" -maxdepth 3 -name "$base" -print -quit 2>/dev/null)" ]]; then return 0; fi
    fi
    return 1
}

install_package() {
    local spec="$1" pinned name installed
    pinned="$(spec_version "$spec")"
    if [[ -n "$pinned" ]]; then
        name="$(spec_name "$spec")"; installed="$(installed_version "$name")"
        # A different installed version is reported, never replaced: workers may be running on it.
        if [[ -n "$installed" && "$installed" != "$pinned" ]]; then
            printf '%s\n' "Version mismatch: $name $installed is installed, but this release is pinned to $pinned." \
                "To align it after active workers settle: pi remove npm:$name@$installed && pi install npm:$name@$pinned, then fully restart Pi." >&2
            return 0
        fi
    fi
    if package_installed "$spec"; then printf 'Already installed: %s\n' "$spec"; return 0; fi
    if [[ "$CHECK" == 1 ]]; then printf 'Would install: %s\n' "$spec"; return 0; fi
    printf 'Installing: %s\n' "$spec"
    npm_config_ignore_scripts=true pi install "$spec" \
        || fail "Package installation failed: $spec. Fix the reported error and rerun; nothing was linked."
}

report_conflict() {
    local out="$1" target
    printf '%s\n' "$out"
    target="$(printf '%s\n' "$out" | sed -n 's/^Refusing conflicting path: \(.*\) (remove or move it, then rerun)$/\1/p' | head -n 1)"
    [[ -z "$target" ]] || printf 'Conflicting path: %s\n' "$target"
}

link_resources() {
    local out
    if ! out="$(bash "$ROOT/install.sh" --check 2>&1)"; then
        report_conflict "$out"
        fail 'Delivery resources were not linked. Remove or move the conflicting path above, then rerun this script; the packages are already installed.'
    fi
    if [[ "$CHECK" == 1 ]]; then printf '%s\n' "$out"; return 0; fi
    if ! out="$(bash "$ROOT/install.sh" 2>&1)"; then
        report_conflict "$out"
        fail 'Delivery resources were not linked. Resolve the path named above by hand, then rerun this script; the packages are already installed.'
    fi
    printf '%s\n' "$out"
}

# pi-subagents validates every worker report with TypeBox, an optional peer it does not install. A Pi installed through npm brings
# TypeBox in its own tree; a Pi shipped as one binary does not, and then every worker fails structured output.
# Read-only: also runs under --check, where it reports the fix instead of failing.
check_validator_peer() {
    local pkg="$AGENT_DIR/npm/node_modules/pi-subagents/package.json" pi_path result version fix
    [[ -f "$pkg" ]] || return 0
    pi_path="$(command -v pi 2>/dev/null || true)"
    # Prints "ok", or the TypeBox version this Pi was built with (empty when unknown).
    result="$(node -e '
const {createRequire}=require("node:module"),fs=require("node:fs"),path=require("node:path");
const can=from=>{try{createRequire(from).resolve("typebox/compile");return true;}catch{return false;}};
let ok=can(process.argv[1]),dir="",version="";
try{dir=path.dirname(fs.realpathSync(process.argv[2]));}catch{}
for(let i=0;!ok&&dir&&i<8;i++){
  const pkg=path.join(dir,"package.json");ok=can(pkg);
  if(!version)try{const j=JSON.parse(fs.readFileSync(pkg,"utf8"));version=j.dependencies?.typebox||j.devDependencies?.typebox||"";}catch{}
  const up=path.dirname(dir);if(up===dir)break;dir=up;}
process.stdout.write(ok?"ok":String(version).replace(/^[\^~=]/,""));' "$pkg" "$pi_path" 2>/dev/null || true)"
    [[ "$result" == ok ]] && return 0
    version="$result"
    [[ "$version" =~ ^[0-9][0-9A-Za-z.+-]*$ ]] || version=""
    fix="npm install --prefix \"$AGENT_DIR/npm\" typebox${version:+@$version}"
    if [[ "$CHECK" == 1 ]]; then
        printf '%s\n' 'pi-subagents cannot load its report validator (typebox is missing; this Pi does not bring one).' \
            'Workers would fail with "Cannot load typebox/compile for structured output validation" (validator unavailable).' \
            "Would need: $fix, then fully restart Pi."
        return 0
    fi
    STATUS=1
    printf '%s\n' 'pi-subagents cannot load its report validator: the package typebox is missing next to it and this Pi does not bring one.' \
        'Every delivery worker would fail with "Cannot load typebox/compile for structured output validation" (validator unavailable).' \
        "Install it once, then rerun this script: $fix" >&2
}

STATUS=0
install_package "$PI_SUBAGENTS_SPEC"
install_package "$SPARK_SPEC"
install_package "$FRONTEND_DESIGN_SPEC"
install_package "$OLLAMA_CLOUD_SPEC"
link_resources
check_validator_peer
if [[ "$CHECK" == 1 ]]; then
    printf '%s\n' 'Check only; nothing was installed, linked or verified.'
elif [[ "$SKIP_VERIFY" == 1 ]]; then
    printf '%s\n' 'Skipped the disposable Pi loading check (--skip-verify).'
elif [[ ! -f "$ROOT/tests/check-installed.mjs" ]]; then
    printf '%s\n' 'Loading check skipped: tests/check-installed.mjs is not part of this release.'
else
    if ! node "$ROOT/tests/check-installed.mjs" "$ROOT"; then
        STATUS=1
        printf 'Loading check failed. Inspect its output before starting Pi; installed packages and links were left as they are.\n' >&2
    fi
fi
if [[ "$CHECK" == 0 && ! -e "$AGENT_DIR/delivery.json" ]]; then
    printf '%s\n' 'No delivery routes configured yet: run /delivery setup in a Git repository you trust.'
fi
if [[ "$CHECK" == 1 ]]; then exit 0; fi
printf '%s\n' 'Delivery bootstrap finished. Fully exit Pi and start it again with pi --continue.'
exit "$STATUS"
