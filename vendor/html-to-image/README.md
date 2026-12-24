# html-to-image 1.11.11

`html-to-image.js` is `dist/html-to-image.js` from the npm package `html-to-image@1.11.11` (MIT, see LICENSE).

One local change: the rule that rewrote every cloned `font-size` to `floor(size) - 0.1` px was removed.
It made PNG text about 2% smaller than the same page in Print / PDF. Re-apply when upgrading.

Removed code:

    if("font-size"===i&&o.endsWith("px")){var u=Math.floor(parseFloat(o.substring(0,o.length-2)))-.1;o="".concat(u,"px")}
