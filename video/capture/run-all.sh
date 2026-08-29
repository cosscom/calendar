#!/bin/sh
set -e
cd "$(dirname "$0")/../.."
for f in "$@"; do echo "== $f"; node video/capture/$f.mjs; done
