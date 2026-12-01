# Licensing notice

This project is **MIT licensed** (see `LICENSE`), **with two exceptions**:

- `src/main/uv5r.ts`
- `src/codeplug/bff8hp.ts`

These two files implement the Baofeng UV-5R / BF-F8HP serial protocol and codeplug
map, and are **derived from [CHIRP](https://chirpmyradio.com)'s `chirp/drivers/uv5r.py`**
(© Dan Smith and the CHIRP contributors), which is licensed **GPLv3**. As derivative
works of GPLv3 code, **these two files are licensed under GPLv3** (see
<https://www.gnu.org/licenses/gpl-3.0.html>), not MIT.

Because the distributed application links these GPLv3 files with the rest of the code,
the **combined binary distribution is effectively GPLv3** (MIT is GPL-compatible, so the
MIT portions may be conveyed under GPLv3). The individual non-exception files remain
available under MIT.

If you want the whole project under a single permissive license, the UV-5R files would
need to be re-implemented independently from a non-GPL source (the UV-5R memory map is
publicly documented in several places), or removed.
