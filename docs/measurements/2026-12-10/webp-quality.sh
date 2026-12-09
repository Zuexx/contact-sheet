#!/bin/bash
K=$1; O=$2; mkdir -p "$O"; cd "$O"
for cfg in "60 4" "70 4" "75 4" "82 4" "82 6" "88 4" "92 4"; do
  set -- $cfg; q=$1; m=$2; tot=0; scores=""
  for f in "$K"/*.png; do
    b=$(basename "$f" .png)
    cwebp -quiet -q $q -m $m "$f" -o $b.webp
    dwebp -quiet $b.webp -o $b.dec.png
    scores="$scores $(ssimulacra2 "$f" $b.dec.png | tail -1)"
    tot=$((tot + $(stat -f %z $b.webp)))
  done
  python3 -c "
import statistics,sys
q,m,tot=sys.argv[1],sys.argv[2],int(sys.argv[3]); v=[float(x) for x in sys.argv[4:]]
print(f'q{q} m{m}: {tot/len(v)/1024:6.1f} KB/img  ssimulacra2 mean {statistics.mean(v):5.1f}  median {statistics.median(v):5.1f}  min {min(v):5.1f}')
" $q $m $tot $scores
done
