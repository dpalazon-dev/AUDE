#!/bin/sh
# usage: LANG=es|en sh shots.sh <scene> <ms> [<ms> ...]
# Renders one PNG per time into out/<lang>/still-<scene>-<ms>.png, for review.
s=$1; shift
for t in "$@"; do node render.mjs still "$s" "$t"; done
