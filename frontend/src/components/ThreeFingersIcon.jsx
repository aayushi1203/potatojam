// A yellow three-fingers-up hand to match the emoji on the other pads.
// The outline is the Tabler "hand-three-fingers" icon (the same one as TbHandThreeFingers in react-icons),
// and we draw yellow shapes underneath it to fill it in like an emoji

const YELLOW = "#FFC83D";
const OUTLINE = "#B57A12";

export default function ThreeFingersIcon() {
  return (
    <svg width="1em" height="1em" viewBox="0 0 24 24" aria-hidden="true" style={{ display: "block" }}>
      {/* The yellow fill: one rounded bar per finger, the folded pinky, and the palm */}
      <g fill={YELLOW}>
        <rect x="8" y="3" width="3" height="11" rx="1.5" />
        <rect x="11" y="2" width="3" height="11" rx="1.5" />
        <rect x="14" y="4" width="3" height="9" rx="1.5" />
        <rect x="17" y="10" width="3" height="6" rx="1.5" />
        <path d="M8 11 H20 V16 A6 6 0 0 1 14 22 H12.2 A6 6 0 0 1 7.2 19.3 L3.6 13.4 A1.5 1.5 0 0 1 4.1 11.4 A1.87 1.87 0 0 1 6.4 11.7 L8 13.2 Z" />
      </g>

      {/* The outline, copied from the Tabler icon so it has the same shape as TbHandThreeFingers */}
      <g fill="none" stroke={OUTLINE} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 13v-8.5a1.5 1.5 0 0 1 3 0v7.5" />
        <path d="M17 11.5a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1 -6 6h-2h.208a6 6 0 0 1 -5.012 -2.7a69.74 69.74 0 0 1 -.196 -.3c-.312 -.479 -1.407 -2.388 -3.286 -5.728a1.5 1.5 0 0 1 .536 -2.022a1.867 1.867 0 0 1 2.28 .28l1.47 1.47" />
        <path d="M11 5.5v-2a1.5 1.5 0 1 1 3 0v8.5" />
        <path d="M14 5.5a1.5 1.5 0 0 1 3 0v6.5" />
      </g>
    </svg>
  );
}
