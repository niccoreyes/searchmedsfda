/** The prescription page: a fixed 1545 x 1999 sheet with the proportions of Letter paper. */
export const PAGE = { width: 1545, height: 1999 };
/** Pictures have twice as many pixels each way. */
export const PICTURE_SCALE = 2;

export const FONT = {
  head: { family: 'RxHead', weight: 900 },
  sans: { family: 'RxSans', weight: 400 },
  bold: { family: 'RxSans', weight: 700 },
  body: { family: 'RxBody', weight: 400 },
} as const;
export type Font = (typeof FONT)[keyof typeof FONT];

/** One line of text. `x` is its start, middle or end, and `baseline` the line it stands on. */
export interface TextMark {
  part: 'demo' | 'label' | 'header' | 'patient' | 'line' | 'quantity' | 'licence' | 'signer' | 'number';
  text: string;
  x: number;
  baseline: number;
  align: 'start' | 'middle' | 'end';
  font: Font;
  size: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Everything on one sheet. The screen, paper, PDF and picture are all drawn from this. */
export interface Page {
  texts: TextMark[];
  /** Horizontal lines, given by their top edge. */
  rules: { x: number; y: number; width: number }[];
  /** Nothing on a lab request, which starts with words instead. */
  symbolTop: number | null;
  signature: Box | null;
}

export const RULE_THICKNESS = 2;

/** The prescription symbol, drawn so that it looks the same everywhere. */
export const SYMBOL = {
  x: 102,
  width: 98.7,
  height: 104.7,
  viewBox: { x: 72, y: 79, width: 592, height: 628 },
  path: 'M78 80H315C420 80 481 130 481 205C481 262 432 303 352 318L495 490L549 415C554 399 543 390 523 389V379H635V388C612 391 596 402 580 421L508 513C550 575 595 632 632 674C642 685 652 690 663 692V706H513V693C538 692 552 678 545 658L467 560L383 661C376 678 390 692 415 692V706H300V692C318 688 331 678 345 664C382 627 418 583 452 540L282 327H222L221 490C223 520 246 536 298 536V545H72V531C116 531 146 518 147 488L152 150C152 108 138 90 78 90ZM224 112L222 307H290C356 296 397 255 397 205C397 145 350 100 290 100C266 100 246 105 224 112Z',
};

/** The largest space a signature takes. It sits centred, its foot overlapping the printed name. */
export const SIGNATURE = { centre: 1143, maxWidth: 340, maxHeight: 178, overlap: 35 };
