import qrcode from 'qrcode-generator';

/** The empty border a QR code needs around it, in modules. */
const QUIET = 4;

/** A QR code as one path on a square of `size` modules, border included. */
export function qrPath(text: string): { size: number; path: string } {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  let path = '';
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      if (code.isDark(y, x)) path += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
    }
  }
  return { size: count + QUIET * 2, path };
}
