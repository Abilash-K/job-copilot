/**
 * Canonical dedup key for a job posting.
 *
 * Ported from ai-job-search tools/job_key.py (MIT, © 2026 Mads Lorentzen).
 * Only the pure key logic is ported (slugify / make_key / is_canonical /
 * is_legacy_shape); the seen_jobs.json load / migrate / audit / CLI parts are not.
 *
 * Keys MUST be byte-identical to the Python reference (CPython 3.12, Unicode
 * 15.0.0). Python and JS differ in several places, handled here explicitly:
 *
 *  - `ch.isalpha()` + `unicodedata.name(ch, "LATIN").startswith("LATIN")` (the
 *    "lost letters" test) has no JS equivalent: `\p{L}` minus `\p{Script=Latin}`
 *    disagrees on ~16k code points (modifier letters, fullwidth Latin, the
 *    unnamed Tangut ideographs that Python defaults to "LATIN", and everything
 *    added after Unicode 15.0). The exact set Python considers lossy is embedded
 *    below as a generated range table.
 *  - Python `re` `\d` on str is Unicode category Nd *as of Python's UCD*, so the
 *    Nd ranges are embedded too instead of relying on the runtime's `\p{Nd}`.
 *  - `str.casefold()` is full, context-free case folding; JS `toLowerCase()`
 *    differs on ~350 code points (ß→ss, ligatures, Cherokee, final sigma, ...).
 *    We lowercase one code point at a time and patch the exceptions from a table.
 *  - `str.strip()` strips Python's `isspace()` set, not JS `trim()`'s set.
 *  - Python `re.match` with `$` also matches before a single trailing "\n".
 *  - Slices / lengths only ever apply to ASCII slugs, so code-point vs UTF-16
 *    indexing cannot diverge.
 *
 * NFKD / NFC come from the runtime's ICU; normalization is stable for every
 * code point assigned in Unicode 15.0, so results agree for all such input.
 * Code points first assigned after Unicode 15.0 are outside the reference.
 *
 * Tables below are generated from CPython 3.12's `unicodedata` (casefold
 * exceptions relative to Node 22 / V8 `String.prototype.toLowerCase`).
 * Encoding: space-separated base-36 code points; "a+n" is the range a..a+n;
 * casefold entries are "cp:cp1.cp2..." (the folded code points).
 */
import { createHash } from "node:crypto";

export const COMPANY_MAX = 40;
export const TITLE_MAX = 60;
export const HASH_LEN = 6;

const LOSSY_RANGES = [
  "4q 51 56 j4+h jq+b kg+4 ks ku og+4 om+1 oq+3 ov p2 p4+2 p8 pa+j pv+2a s7+3u wa+4l 10x+11",
  "121 128+14 15c+q 167+3 17k+16 19q+1 19t+2q 1cl 1d1+1 1da+1 1dm+2 1dr 1e8 1ea+t 1fx+2g",
  "1ip 1je+w 1kk+1 1kq 1kw+l 1lm 1lw 1m0 1mo+o 1nk+a 1o0+n 1op+5 1pc+15 1s4+1h 1tp 1u8",
  "1ug+9 1v5+f 1vp+7 1vz+1 1w3+l 1wq+6 1wy 1x2+3 1x9 1xq 1y4+1 1y7+2 1yo+1 1z0 1z9+5 1zj+1",
  "1zn+l 20a+6 20i+1 20l+1 20o+1 21l+3 21q 22a+2 22t+8 233+2 237+l 23u+6 242+1 245+4 24d",
  "24w 25c+1 261 26d+7 26n+1 26r+l 27e+6 27m+1 27p+4 27x 28s+1 28v+2 29d 29v 29x+5 2a6+2",
  "2aa+3 2ah+1 2ak 2am+1 2ar+1 2aw+2 2b2+b 2c0 2dh+7 2dq+2 2du+m 2ei+f 2f1 2fs+2 2fx 2g0+1",
  "2gw 2h1+7 2ha+2 2he+m 2i2+9 2id+4 2il 2jh+1 2jk+1 2k1+1 2kk+8 2ku+2 2ky+14 2m5 2mm 2ms+2",
  "2n3+2 2nu+5 2o5+h 2oq+n 2pf+8 2pp 2ps+6 2rl+1b 2sy+1 2tc+6 2v5+1 2v8 2va+4 2vg+n 2w5",
  "2w7+9 2wi+1 2wt 2ww+4 2x2 2xo+3 2yo 30g+7 30p+z 32g+4 35s+16 37j 380+5 38a+3 38h 38l+1",
  "38u+2 391+c 39q 3a8+11 3bb 3bh 3bk+16 3cs+98 3m2+3 3m8+6 3mg 3mi+3 3mo+14 3nu+3 3o0+w",
  "3oy+3 3p4+6 3pc 3pe+3 3pk+e 3q0+1k 3rm+3 3rs+1u 3uo+f 3vk+2d 3y0+5 3y9+h7 4fj+g 4g1+p",
  "4gw+22 4j5+7 4jk+h 4kf+i 4lc+h 4m8+c 4mm+2 4n4+1f 4pj 4po 4rk+2g 4u8+4 4uf+x 4ve 4vk+1x",
  "4xs+u 500+t 50w+4 51c+17 52o+p 54w+m 55s+1g 59j 5c5+1a 5dx+7 5fn+t 5gu+1 5h6+17 5j4+z",
  "5l9+2 5lm+z 5mo+8 5n4+16 5od+2 5pl+3 5pq+5 5px+1 5q2 5ra+1n 5t2+4 5tk 5uj+10 64g+l 654+5",
  "65c+11 66g+5 66o+7 66x 66z 671 673+u 680+1g 69i+6 69q 69u+2 69y+6 6a8+3 6ae+5 6ao+c",
  "6b6+2 6ba+6 6ep 6f3 6iq 6iv 6iy+9 6j9 6jd+4 6jo 6jq 6js 6ju+3 6jz+a 6kc+3 6kl+4 6ku 6mb",
  "8ow+2n 8sd 8sg+2s 8vf+3 8vm+1 8w0+11 8x3 8x9 8xc+1j 8z3 8zk+m 90g+6 90o+6 90w+6 914+6",
  "91c+6 91k+6 91s+6 920+6 94f 9hh+1 9ip+4 9iz+1 9j5+2d 9lp+2 9lt+2h 9oc+3 9ol+16 9pt+2l",
  "9sw+v 9v4+f a9s+533 feo+h3g wk0+19 wlc+7g wsw+f wtm+1 wu8+1a wvz+u www+1x x07+8 x2o x3c",
  "x6a+2 x6g+1 x6o+1 x6r+2 x6v+3 x70+m x8g+1f xaa+1d xde+5 xdn xdp+1 xe2+r xf4+m xgg+s",
  "xhg+1a xjj xk0+4 xk6+9 xkq+4 xkw+14 xmo+2 xms+7 xnk+m xoa xoe+1d xpt xpx+1 xq1+4 xq8 xqa",
  "xqz+2 xr4+a xrm+2 xs1+5 xs9+5 xsh+5 xsw+6 xt4+6 xuk+3 xut xux xv4+36 xz4+8mb 16ls+m",
  "16mj+1c 1d6o+a5 1dgw+2x 1dlf+4 1dlp 1dlr+9 1dm2+c 1dmg+4 1dmm 1dmo+1 1dmr+1 1dmu+2z",
  "1dqr+a2 1e1c+1r 1e36+1h 1e5s+b 1e9c+4 1e9i+3q 1ee9+p 1ef5+p 1eg6+2g 1eiq+5 1eiy+5 1ej6+5",
  "1eje+2 1ekg+b 1ekt+p 1elk+i 1em4+1 1em7+e 1emo+d 1eo0+3e 1f28+s 1f34+1c 1f5s+v 1f71+j",
  "1f7m+7 1f80+11 1f9c+t 1fa8+z 1fbc+7 1fcw+4d 1fhs+z 1fiw+z 1fk0+13 1flc+1f 1fn4+a 1fng+e",
  "1fnw+6 1fo4+1 1fo7+a 1foj+e 1foz+6 1fp7+1 1fr4+8m 1g00+l 1g0w+7 1g1s+5 1g1z+15 1g36+8",
  "1g5c+5 1g5k 1g5m+17 1g6v+1 1g70 1g73+m 1g80+m 1g8w+u 1gbk+i 1gc4+1 1gcg+l 1gdc+p 1gg0+1j",
  "1ghq+1 1gjk 1gk0+3 1gk5+2 1gk9+s 1gm8+s 1gn4+s 1gow+7 1gp5+r 1gqo+1h 1gsg+l 1gtc+i",
  "1gu8+h 1gxs+20 1h1c+1e 1h34+1e 1h4w+z 1hfk+15 1hgw+1 1hj4+s 1hk7 1hkg+l 1hm8+h 1ho0+k",
  "1hpc+m 1hqb+1g 1htd+1 1hth 1htv+18 1hw0+o 1hxf+z 1hz8 1hzb 1hzk+y 1i0m 1i0z+1b 1i2p+3",
  "1i3e 1i3g 1i4g+h 1i4z+o 1i67+1 1i80+6 1i88 1i8a+3 1i8f+e 1i8v+9 1i9c+1a 1ibp+7 1ibz+1",
  "1ic3+l 1icq+6 1icy+1 1id1+4 1id9 1ids 1ie5+4 1iio+1g 1ikn+3 1ilb+2 1im8+1b 1io4+1 1io7",
  "1itc+1a 1ivs+3 1iww+1b 1iys 1j0g+16 1j20 1j40+q 1j5s+6 1jb4+17 1jfk+1r 1ji7+7 1jih",
  "1jik+7 1jit+1 1jiw+n 1jjz 1jk1 1jmo+7 1jmy+12 1joh 1joj 1jpc 1jpn+13 1jqy 1jrk 1jrw+19",
  "1jtp 1ju8+20 1k3k+8 1k3u+10 1k5c 1k6q+t 1kao+6 1kaw+1 1kaz+11 1kcm 1kdc+5 1kdj+1 1kdm+v",
  "1kew 1ko0+i 1koy 1kp0+c 1kpe+x 1kts 1kw0+pl 1ls0+5f 1nyo+2o 1o1s+tr 1ow1+5 1s00+g6",
  "1z40+fs 1zk0+u 1zlc+26 1zo0+t 1zpc+1b 1zr4+3 1zs3+k 1zst+i 20cg+1r 20hs+22 20k0 20lv+c",
  "20o0+1 20o3 25fk+yd 2dbk+3 2dbp+6 2dbx+1 2dc0+82 2dki 2dlc+2 2dlh 2dlw+3 2dm8+az 2fpc+2y",
  "2fsg+c 2fsw+8 2ftc+9 2kg0+2c 2kie+1y 2kke+1 2kki 2kkl+1 2kkp+3 2kku+b 2kl7 2kl9+6",
  "2klh+1s 2knb+3 2knh+7 2knq+6 2kny+r 2kor+3 2kow+4 2kp2 2kp6+6 2kpe+9f 2kyw+o 2kzm+o",
  "2l0c+u 2l18+o 2l1y+u 2l2u+o 2l3k+u 2l4g+o 2l56+u 2l62+o 2l6s+7 2muo+1p 2n0g+18 2n1z+6",
  "2n2m 2nbk+t 2ncw+17 2nrk+r 2odc+6 2odk+3 2odp+1 2ods+e 2oe8+5g 2olc+1v 2onf 2pkw+3",
  "2pl1+q 2plt+1 2plw 2plz 2pm1+9 2pmc+3 2pmh 2pmj 2pmq 2pmv 2pmx 2pmz 2pn1+2 2pn5+1 2pn8",
  "2pnb 2pnd 2pnf 2pnh 2pnj 2pnl+1 2pno 2pnr+3 2pnw+6 2po4+3 2po9+3 2poe 2pog+9 2por+g",
  "2ppd+2 2pph+4 2ppn+g 2t4w+wyn 3q4g+37d 3tc0+65 3ti8+4g1 3xyo+5rk 464g+f1 47pc+3t6",
  "4bio+38f",
].join(" ");

const DECIMAL_DIGIT_RANGES = [
  "1c+9 19c+9 1dc+9 1j4+9 1uu+9 1ye+9 21y+9 25i+9 292+9 2cm+9 2g6+9 2jq+9 2na+9 2qu+9 2ts+9",
  "2xc+9 2zk+9 37k+9 39s+9 4ps+9 4r4+9 4zq+9 53k+9 58g+9 58w+9 5e8+9 5gw+9 5kw+9 5lc+9",
  "wtc+9 xcg+9 xds+9 xjk+9 xkg+9 xn4+9 xyo+9 1eds+9 1fhc+9 1h68+9 1ht2+9 1hww+9 1hyu+9",
  "1i34+9 1ib4+9 1ikw+9 1iog+9 1iz4+9 1j28+9 1j5c+9 1jhc+9 1jkg+9 1k5s+9 1kcw+9 1kf4+9",
  "1kr4+9 1zkw+9 1znk+9 1zrk+9 2l72+1d 2n28+9 2ne8+9 2nsg+9 2onk+9 2sc0+9",
].join(" ");

const CASEFOLD_EXCEPTIONS = [
  "51:qk 67:37.37 95:jg.32 an:37 ds:2y.lo n9:qh pc:qh.lk.ld q8:qt.lk.ld qq:qr r4:qa r5:qg",
  "r9:qu ra:qo s0:qi s1:qp s5:qd 13b:12d.136 3vk:3vk 3vl:3vl 3vm:3vm 3vn:3vn 3vo:3vo",
  "3vp:3vp 3vq:3vq 3vr:3vr 3vs:3vs 3vt:3vt 3vu:3vu 3vv:3vv 3vw:3vw 3vx:3vx 3vy:3vy 3vz:3vz",
  "3w0:3w0 3w1:3w1 3w2:3w2 3w3:3w3 3w4:3w4 3w5:3w5 3w6:3w6 3w7:3w7 3w8:3w8 3w9:3w9 3wa:3wa",
  "3wb:3wb 3wc:3wc 3wd:3wd 3we:3we 3wf:3wf 3wg:3wg 3wh:3wh 3wi:3wi 3wj:3wj 3wk:3wk 3wl:3wl",
  "3wm:3wm 3wn:3wn 3wo:3wo 3wp:3wp 3wq:3wq 3wr:3wr 3ws:3ws 3wt:3wt 3wu:3wu 3wv:3wv 3ww:3ww",
  "3wx:3wx 3wy:3wy 3wz:3wz 3x0:3x0 3x1:3x1 3x2:3x2 3x3:3x3 3x4:3x4 3x5:3x5 3x6:3x6 3x7:3x7",
  "3x8:3x8 3x9:3x9 3xa:3xa 3xb:3xb 3xc:3xc 3xd:3xd 3xe:3xe 3xf:3xf 3xg:3xg 3xh:3xh 3xi:3xi",
  "3xj:3xj 3xk:3xk 3xl:3xl 3xm:3xm 3xn:3xn 3xo:3xo 3xp:3xp 3xq:3xq 3xr:3xr 3xs:3xs 3xt:3xt",
  "3xu:3xu 3xv:3xv 3xw:3xw 3xx:3xx 3y0:3xs 3y1:3xt 3y2:3xu 3y3:3xv 3y4:3xw 3y5:3xx 5mo:tu",
  "5mp:tw 5mq:u6 5mr:u9 5ms:ua 5mt:ua 5mu:ui 5mv:v7 5mw:wuj 5mx:5mx 61i:2w.mp 61j:38.lk",
  "61k:3b.lm 61l:3d.lm 61m:2p.ji 61n:601 61q:37.37 66o:qt.lv 66q:qt.lv.lc 66s:qt.lv.ld",
  "66u:qt.lv.n6 680:64g.qh 681:64h.qh 682:64i.qh 683:64j.qh 684:64k.qh 685:64l.qh",
  "686:64m.qh 687:64n.qh 688:64g.qh 689:64h.qh 68a:64i.qh 68b:64j.qh 68c:64k.qh 68d:64l.qh",
  "68e:64m.qh 68f:64n.qh 68g:65c.qh 68h:65d.qh 68i:65e.qh 68j:65f.qh 68k:65g.qh 68l:65h.qh",
  "68m:65i.qh 68n:65j.qh 68o:65c.qh 68p:65d.qh 68q:65e.qh 68r:65f.qh 68s:65g.qh 68t:65h.qh",
  "68u:65i.qh 68v:65j.qh 68w:674.qh 68x:675.qh 68y:676.qh 68z:677.qh 690:678.qh 691:679.qh",
  "692:67a.qh 693:67b.qh 694:674.qh 695:675.qh 696:676.qh 697:677.qh 698:678.qh 699:679.qh",
  "69a:67a.qh 69b:67b.qh 69e:67k.qh 69f:q9.qh 69g:q4.qh 69i:q9.n6 69j:q9.n6.qh 69o:q9.qh",
  "69q:qh 69u:67o.qh 69v:qf.qh 69w:q6.qh 69y:qf.n6 69z:qf.n6.qh 6a4:qf.qh 6aa:qh.lk.lc",
  "6ab:qh.lk.ld 6ae:qh.n6 6af:qh.lk.n6 6aq:qt.lk.lc 6ar:qt.lk.ld 6as:qp.lv 6au:qt.n6",
  "6av:qt.lk.n6 6b6:67w.qh 6b7:qx.qh 6b8:r2.qh 6ba:qx.n6 6bb:qx.n6.qh 6bg:qx.qh x57:x57",
  "x58:x58 x5a:x5a x5e:x5e x5g:x5g x5m:x5m x5o:x5o xv4:3vk xv5:3vl xv6:3vm xv7:3vn xv8:3vo",
  "xv9:3vp xva:3vq xvb:3vr xvc:3vs xvd:3vt xve:3vu xvf:3vv xvg:3vw xvh:3vx xvi:3vy xvj:3vz",
  "xvk:3w0 xvl:3w1 xvm:3w2 xvn:3w3 xvo:3w4 xvp:3w5 xvq:3w6 xvr:3w7 xvs:3w8 xvt:3w9 xvu:3wa",
  "xvv:3wb xvw:3wc xvx:3wd xvy:3we xvz:3wf xw0:3wg xw1:3wh xw2:3wi xw3:3wj xw4:3wk xw5:3wl",
  "xw6:3wm xw7:3wn xw8:3wo xw9:3wp xwa:3wq xwb:3wr xwc:3ws xwd:3wt xwe:3wu xwf:3wv xwg:3ww",
  "xwh:3wx xwi:3wy xwj:3wz xwk:3x0 xwl:3x1 xwm:3x2 xwn:3x3 xwo:3x4 xwp:3x5 xwq:3x6 xwr:3x7",
  "xws:3x8 xwt:3x9 xwu:3xa xwv:3xb xww:3xc xwx:3xd xwy:3xe xwz:3xf xx0:3xg xx1:3xh xx2:3xi",
  "xx3:3xj xx4:3xk xx5:3xl xx6:3xm xx7:3xn xx8:3xo xx9:3xp xxa:3xq xxb:3xr 1dkw:2u.2u",
  "1dkx:2u.2x 1dky:2u.30 1dkz:2u.2u.2x 1dl0:2u.2u.30 1dl1:37.38 1dl2:37.38 1dlf:12s.12u",
  "1dlg:12s.12d 1dlh:12s.12j 1dli:132.12u 1dlj:12s.12l 1h74:1h74 1h75:1h75 1h76:1h76",
  "1h77:1h77 1h78:1h78 1h79:1h79 1h7a:1h7a 1h7b:1h7b 1h7c:1h7c 1h7d:1h7d 1h7e:1h7e",
  "1h7f:1h7f 1h7g:1h7g 1h7h:1h7h 1h7i:1h7i 1h7j:1h7j 1h7k:1h7k 1h7l:1h7l 1h7m:1h7m",
  "1h7n:1h7n 1h7o:1h7o 1h7p:1h7p 20f4:20f4 20f5:20f5 20f6:20f6 20f7:20f7 20f8:20f8",
  "20f9:20f9 20fa:20fa 20fb:20fb 20fc:20fc 20fd:20fd 20fe:20fe 20ff:20ff 20fg:20fg",
  "20fh:20fh 20fi:20fi 20fj:20fj 20fk:20fk 20fl:20fl 20fm:20fm 20fn:20fn 20fo:20fo",
  "20fp:20fp 20fq:20fq 20fr:20fr 20fs:20fs",
].join(" ");

function decodeRanges(table: string): Uint32Array {
  const tokens = table.split(" ");
  const out = new Uint32Array(tokens.length * 2);
  tokens.forEach((token, i) => {
    const [start = "", span = "0"] = token.split("+");
    const lo = parseInt(start, 36);
    out[i * 2] = lo;
    out[i * 2 + 1] = lo + parseInt(span, 36);
  });
  return out;
}

function inRanges(ranges: Uint32Array, cp: number): boolean {
  let lo = 0;
  let hi = ranges.length / 2 - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cp < (ranges[mid * 2] as number)) hi = mid - 1;
    else if (cp > (ranges[mid * 2 + 1] as number)) lo = mid + 1;
    else return true;
  }
  return false;
}

const LOSSY = decodeRanges(LOSSY_RANGES);
const DECIMAL_DIGITS = decodeRanges(DECIMAL_DIGIT_RANGES);
const CASEFOLD = new Map<number, string>(
  CASEFOLD_EXCEPTIONS.split(" ").map((entry) => {
    const [from = "", to = ""] = entry.split(":");
    const folded = to
      .split(".")
      .map((c) => String.fromCodePoint(parseInt(c, 36)))
      .join("");
    return [parseInt(from, 36), folded];
  }),
);

// Python str.isspace(): bidi WS/B/S or category Zs.
const PY_WHITESPACE = new Set(
  [
    0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x1c, 0x1d, 0x1e, 0x1f, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2001,
    0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f,
    0x205f, 0x3000,
  ].map((cp) => String.fromCharCode(cp)),
);

function pyStrip(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && PY_WHITESPACE.has(text[start] as string)) start++;
  while (end > start && PY_WHITESPACE.has(text[end - 1] as string)) end--;
  return text.slice(start, end);
}

function pyCasefold(text: string): string {
  let out = "";
  for (const ch of text) {
    const cp = ch.codePointAt(0) as number;
    out += CASEFOLD.get(cp) ?? ch.toLowerCase();
  }
  return out;
}

/** Python `re.search(r"(\d{6,})", text)` with Unicode `\d`; returns group 1. */
function findJobId(text: string): string | null {
  let runStart = -1;
  let runLen = 0;
  let index = 0;
  for (const ch of text) {
    if (inRanges(DECIMAL_DIGITS, ch.codePointAt(0) as number)) {
      if (runLen === 0) runStart = index;
      runLen++;
    } else {
      if (runLen >= 6) return text.slice(runStart, index);
      runLen = 0;
    }
    index += ch.length;
  }
  return runLen >= 6 ? text.slice(runStart, index) : null;
}

function sha1Hex(text: string): string {
  return createHash("sha1").update(text, "utf8").digest("hex");
}

// Latin letters with no NFKD decomposition, which the ASCII fold would otherwise
// drop ("Ørsted" keyed as "rsted", "Mærsk" as "mrsk", "Kılıç" as "klc"). Values
// follow Unidecode 1.4.0. "å" is deliberately absent: it decomposes to "a" + ring.
// prettier-ignore
const LATIN_FOLD: Readonly<Record<string, string>> = {
  ø: "o", Ø: "O",
  æ: "ae", Æ: "AE",
  œ: "oe", Œ: "OE",
  ß: "ss", ẞ: "SS",
  þ: "th", Þ: "TH",
  ð: "d", Ð: "D",
  đ: "d", Đ: "D",
  ł: "l", Ł: "L",
  ı: "i",
  ħ: "h", Ħ: "H",
  ĸ: "k",
  ŋ: "ng", Ŋ: "NG",
  ŧ: "t", Ŧ: "T",
};
const LATIN_FOLD_RE = new RegExp(`[${Object.keys(LATIN_FOLD).join("")}]`, "g");

/** Lowercase ASCII slug. Non-Latin scripts legitimately reduce to "". */
export function slugify(text: string): string {
  if (!text) return "";
  // Fold after NFKD so a letter that decomposes into a fold-table letter plus
  // a mark ("ǿ" -> "ø" + acute) is folded too.
  const decomposed = String(text).normalize("NFKD");
  const folded = decomposed.replace(LATIN_FOLD_RE, (ch) => LATIN_FOLD[ch] ?? ch);
  // encode("ascii", "ignore"): drop every non-ASCII UTF-16 unit (surrogates included).
  // eslint-disable-next-line no-control-regex
  let asciiOnly = folded.replace(/[^\x00-\x7f]/g, "");
  // Spell out "+" and "#" so "C++", "C#" and "C" titles keep distinct keys.
  asciiOnly = asciiOnly.replaceAll("+", "plus").replaceAll("#", "sharp");
  return asciiOnly
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** True when the ASCII fold dropped non-Latin letters, so the slug under-identifies. */
function lostLetters(text: string): boolean {
  if (!text) return false;
  for (const ch of String(text).normalize("NFKD")) {
    if (inRanges(LOSSY, ch.codePointAt(0) as number)) return true;
  }
  return false;
}

/** Cap length; append a hash of the full slug so truncation is deterministic. */
function cap(slug: string, limit: number): string {
  if (slug.length <= limit) return slug;
  const digest = sha1Hex(slug).slice(0, HASH_LEN);
  return `${slug.slice(0, limit).replace(/-+$/, "")}-${digest}`;
}

/** The canonical seen_jobs.json key for one posting. */
export function makeKey(
  company: string | null | undefined,
  title: string | null | undefined,
  url: string | null | undefined = "",
): string {
  const companyText = company ?? "";
  const titleText = title ?? "";
  const urlText = url ?? "";

  let companySlug = cap(slugify(companyText), COMPANY_MAX);
  if (!companySlug || lostLetters(companyText)) {
    const name = pyCasefold(pyStrip(companyText)).normalize("NFC");
    // An absent name stays unknown; a non-Latin name still has an identity.
    // A mixed-script name keeps its Latin fragment as a readable prefix, but
    // the identity is the hash: "Сбер AI" and "Яндекс AI" both fold to "ai".
    const digest = sha1Hex(name).slice(0, HASH_LEN);
    if (!name) companySlug = "unknown-company";
    else companySlug = companySlug ? `${companySlug}-${digest}` : `company-${digest}`;
  }

  let titleSlug = cap(slugify(titleText), TITLE_MAX);
  if (!titleSlug || lostLetters(titleText)) {
    // The portal's own numeric id is the stable handle; a surviving fragment
    // stays as a readable prefix only. Never emit a bare "company_" prefix.
    const fragment = titleSlug;
    const jobId = findJobId(urlText);
    if (jobId !== null) {
      titleSlug = fragment ? `${fragment}-${jobId}` : jobId;
    } else {
      const basis = slugify((titleText || urlText || "").normalize("NFKD"));
      // Hash the URL alone when there is one: the URL is the posting's identity,
      // the title is not. With no URL, the title is all that is left to key on.
      // Python hashes `str(title)`, which is the literal "None" for a missing title.
      const digestBasis = urlText ? urlText : title == null ? "None" : titleText;
      const digest = sha1Hex(digestBasis).slice(0, HASH_LEN);
      titleSlug = fragment ? `${fragment}-${digest}` : basis || `untitled-${digest}`;
    }
  }
  return `${companySlug}_${titleSlug}`;
}

// "<company-slug>_<title-slug>"; the trailing `\n?` mirrors Python's `$`, which
// also matches just before a final newline under re.match.
const CANONICAL = /^[a-z0-9][a-z0-9-]*_[a-z0-9][a-z0-9-]*\n?$/;
const LEGACY_PART = /^[a-z0-9][a-z0-9-]*$/;

/** Structurally safe as a dedup key and as an archive folder name. */
export function isCanonical(key: string): boolean {
  return Boolean(key) && CANONICAL.test(key);
}

/** Old three-part "company_title_location" keys. */
export function isLegacyShape(key: string): boolean {
  if (!key) return false;
  const parts = key.split("_");
  return parts.length - 1 > 1 && parts.filter((p) => p).every((p) => LEGACY_PART.test(p));
}
