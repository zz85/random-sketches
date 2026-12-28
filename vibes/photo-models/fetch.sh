#!/bin/bash
# 500 Flickr8k test photos with captions, from the Hugging Face datasets server (not committed)
set -e; mkdir -p img out; : > rows.jsonl
for o in 0 100 200 300 400; do
  curl -sf "https://datasets-server.huggingface.co/rows?dataset=jxie/flickr8k&config=default&split=test&offset=$o&length=100" |
    jq -c '.rows[]|{i:.row_idx,src:.row.image.src,c:.row.caption_0}' >> rows.jsonl
done
jq -r '"\(.src) \(.i)"' rows.jsonl | xargs -P 16 -L1 sh -c 'curl -sf -o img/$1.jpg "$0"'
