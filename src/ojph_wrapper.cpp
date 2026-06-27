/****************************************************************************/
// openjph-wasm: Emscripten wrapper exposing OpenJPH decode AND encode,
// with full multi-component support (unlike the stale @cornerstonejs build).
//
// Decode functions are ported from OpenJPH's own subprojects/js wrapper
// (BSD-2-Clause, (c) 2019 Aous Naman / Kakadu Software / UNSW). The encode
// functions are modelled on src/apps/ojph_compress/ojph_compress.cpp.
/****************************************************************************/

#include <exception>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <emscripten.h>

#include "ojph_arch.h"
#include "ojph_file.h"
#include "ojph_mem.h"
#include "ojph_params.h"
#include "ojph_codestream.h"

using namespace ojph;

//////////////////////////////////////////////////////////////////////////////
// Decode
//////////////////////////////////////////////////////////////////////////////
struct j2k_struct
{
  codestream cs;
  mem_infile mem_file;
  ui32 last_comp = 0;
};

extern "C"
{
  EMSCRIPTEN_KEEPALIVE
  j2k_struct* create_j2c_data(void) { return new j2k_struct; }

  EMSCRIPTEN_KEEPALIVE
  void init_j2c_data(j2k_struct* j2c, const uint8_t* data, size_t size)
  {
    try {
      j2c->mem_file.open(data, size);
      j2c->cs.read_headers(&j2c->mem_file);
    }
    catch (const std::exception& e) {
      printf("openjph-wasm: decode header error: %s\n", e.what());
    }
  }

  EMSCRIPTEN_KEEPALIVE
  int get_j2c_num_components(j2k_struct* j2c)
  { return (int)j2c->cs.access_siz().get_num_components(); }

  EMSCRIPTEN_KEEPALIVE
  int get_j2c_width(j2k_struct* j2c, int comp_num)
  { return (int)j2c->cs.access_siz().get_recon_width((ui32)comp_num); }

  EMSCRIPTEN_KEEPALIVE
  int get_j2c_height(j2k_struct* j2c, int comp_num)
  { return (int)j2c->cs.access_siz().get_recon_height((ui32)comp_num); }

  EMSCRIPTEN_KEEPALIVE
  int get_j2c_bit_depth(j2k_struct* j2c, int comp_num)
  {
    param_siz siz = j2c->cs.access_siz();
    if (comp_num >= 0 && comp_num < (int)siz.get_num_components())
      return (int)siz.get_bit_depth((ui32)comp_num);
    return -1;
  }

  EMSCRIPTEN_KEEPALIVE
  int get_j2c_is_signed(j2k_struct* j2c, int comp_num)
  {
    param_siz siz = j2c->cs.access_siz();
    if (comp_num >= 0 && comp_num < (int)siz.get_num_components())
      return siz.is_signed((ui32)comp_num) ? 1 : 0;
    return -1;
  }

  EMSCRIPTEN_KEEPALIVE
  int get_j2c_downsampling_x(j2k_struct* j2c, int comp_num)
  {
    param_siz siz = j2c->cs.access_siz();
    if (comp_num >= 0 && comp_num < (int)siz.get_num_components())
      return siz.get_downsampling((ui32)comp_num).x;
    return -1;
  }

  EMSCRIPTEN_KEEPALIVE
  int get_j2c_downsampling_y(j2k_struct* j2c, int comp_num)
  {
    param_siz siz = j2c->cs.access_siz();
    if (comp_num >= 0 && comp_num < (int)siz.get_num_components())
      return siz.get_downsampling((ui32)comp_num).y;
    return -1;
  }

  EMSCRIPTEN_KEEPALIVE
  void parse_j2c_data(j2k_struct* j2c)
  {
    try {
      j2c->cs.set_planar(false); // line-interleaved across components
      j2c->cs.create();
    }
    catch (const std::exception& e) {
      printf("openjph-wasm: decode create error: %s\n", e.what());
    }
  }

  // Returns a pointer to an i32 line buffer of length get_j2c_width(comp).
  // The component the line belongs to is available via get_curr_comp().
  EMSCRIPTEN_KEEPALIVE
  signed int* pull_j2c_line(j2k_struct* j2c)
  {
    try {
      ui32 comp_num;
      line_buf* line = j2c->cs.pull(comp_num);
      j2c->last_comp = comp_num;
      return line->i32;
    }
    catch (const std::exception& e) {
      printf("openjph-wasm: decode pull error: %s\n", e.what());
    }
    return NULL;
  }

  EMSCRIPTEN_KEEPALIVE
  int get_curr_comp(j2k_struct* j2c) { return (int)j2c->last_comp; }

  EMSCRIPTEN_KEEPALIVE
  void restrict_input_resolution(j2k_struct* j2c,
                                 int skipped_res_for_read,
                                 int skipped_res_for_recon)
  { j2c->cs.restrict_input_resolution(skipped_res_for_read, skipped_res_for_recon); }

  EMSCRIPTEN_KEEPALIVE
  void enable_resilience(j2k_struct* j2c) { j2c->cs.enable_resilience(); }

  EMSCRIPTEN_KEEPALIVE
  void release_j2c_data(j2k_struct* j2c) { if (j2c) delete j2c; }

  //////////////////////////////////////////////////////////////////////////
  // Encode
  //////////////////////////////////////////////////////////////////////////
  struct enc_struct
  {
    codestream cs;
    mem_outfile out;
  };

  EMSCRIPTEN_KEEPALIVE
  enc_struct* enc_create(void) { return new enc_struct; }

  EMSCRIPTEN_KEEPALIVE
  void enc_destroy(enc_struct* e) { if (e) delete e; }

  // Encode planar, component-major int32 samples (no subsampling) into a J2K
  // codestream held in the encoder's mem_outfile. Returns codestream byte size
  // (or -1 on error). bit_depths / is_signed are int arrays of length num_comps.
  EMSCRIPTEN_KEEPALIVE
  int enc_encode(enc_struct* e, const int32_t* data,
                 int width, int height, int num_comps,
                 const int* bit_depths, const int* is_signed,
                 int reversible, float quant,
                 int num_decomps, int block_w, int block_h)
  {
    try {
      param_siz siz = e->cs.access_siz();
      siz.set_num_components((ui32)num_comps);
      siz.set_image_extent(point(width, height));
      for (int c = 0; c < num_comps; ++c)
        siz.set_component((ui32)c, point(1, 1),
                          (ui32)bit_depths[c], is_signed[c] != 0);
      siz.set_image_offset(point(0, 0));
      siz.set_tile_size(size());          // (0,0) => single tile over the image
      siz.set_tile_offset(point(0, 0));

      param_cod cod = e->cs.access_cod();
      cod.set_num_decomposition((ui32)num_decomps);
      cod.set_block_dims((ui32)block_w, (ui32)block_h);
      cod.set_progression_order("RPCL");
      cod.set_color_transform(false);
      cod.set_reversible(reversible != 0);
      if (reversible == 0 && quant > 0.0f)
        e->cs.access_qcd().set_irrev_quant(quant);

      e->cs.set_planar(true);             // component-major I/O
      e->out.open();
      e->cs.write_headers(&e->out);

      const int32_t* src = data;
      ui32 next_comp;
      line_buf* cur = e->cs.exchange(NULL, next_comp);
      for (int c = 0; c < num_comps; ++c)
        for (int row = 0; row < height; ++row)
        {
          for (int x = 0; x < width; ++x)
            cur->i32[x] = *src++;
          cur = e->cs.exchange(cur, next_comp);
        }
      e->cs.flush();
      return (int)e->out.get_used_size();
    }
    catch (const std::exception& ex) {
      printf("openjph-wasm: encode error: %s\n", ex.what());
      return -1;
    }
  }

  EMSCRIPTEN_KEEPALIVE
  const uint8_t* enc_get_data(enc_struct* e) { return e->out.get_data(); }

  EMSCRIPTEN_KEEPALIVE
  int enc_get_size(enc_struct* e) { return (int)e->out.get_used_size(); }
}
