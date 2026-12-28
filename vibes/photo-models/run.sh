#!/bin/bash
# One model split over 7 groups of 8 cores: ./run.sh siglip:base-patch16-224:q4
# Fast, but the times it prints are inflated by contention. For a clean time: SHARD=0/25 taskset -c 0-7 node embed.mjs MODEL
for s in 0 1 2 3 4 5 6; do SHARD=$s/7 taskset -c $((s*8))-$((s*8+7)) node embed.mjs "$1" & done; wait
node score.mjs "${TOK:+t${TOK}_}${1//:/_}"
