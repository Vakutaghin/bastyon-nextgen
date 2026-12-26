#!/bin/sh
# Run inside the extracted Codec2 1.2.0 source tree. cc + Emscripten 4.0.23.
set -eu
export LC_ALL=C
mkdir -p codec2
sed -e 's/@CODEC2_VERSION_MAJOR@/1/g;s/@CODEC2_VERSION_MINOR@/2/g;s/@CODEC2_VERSION_PATCH@/0/g;s/@CODEC2_VERSION@/1.2.0/g;s/^#cmakedefine/#define/' cmake/version.h.in > codec2/version.h
cc src/generate_codebook.c -lm -o generate
generate_table() {
  name="$1"
  shift
  ./generate "$name" "$@" > "table_$name.c"
}
generate_table lsp_cb src/codebook/lsp[1-9].txt src/codebook/lsp10.txt
generate_table lsp_cbd src/codebook/dlsp[1-9].txt src/codebook/dlsp10.txt
generate_table lsp_cbjmv src/codebook/lspjmv[123].txt
generate_table ge_cb src/codebook/gecb.txt
generate_table newamp1vq_cb src/codebook/train_120_[12].txt
generate_table newamp1_energy_cb src/codebook/newamp1_energy_q.txt
emcc -I. -Isrc -O3 -flto -DNDEBUG --no-entry -sFILESYSTEM=0 -sMALLOC=emmalloc \
  -sEXPORTED_FUNCTIONS=_codec2_create,_codec2_destroy,_codec2_samples_per_frame,_codec2_bytes_per_frame,_codec2_encode,_codec2_decode,_malloc,_free \
  src/codec2.c src/codec2_fft.c src/lpc.c src/nlp.c src/postfilter.c src/sine.c \
  src/kiss_fft.c src/kiss_fftr.c src/interp.c src/lsp.c src/mbest.c src/newamp1.c \
  src/phase.c src/quantise.c src/pack.c table_*.c -o codec2.wasm
