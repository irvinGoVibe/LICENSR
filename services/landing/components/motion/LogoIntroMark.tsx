/*
 * M7 logo intro overlay. Put it inside the header lockup link next to the lockup <img>s and mark
 * the link with data-motion="logo-intro":
 *   <Link href="/" className="lockup" data-motion="logo-intro"><Brand .../><LogoIntroMark/></Link>
 * The overlay repeats only the Licensr mark (frame, asterisk, seal) in the lockup's own viewBox,
 * so it sits pixel-on-pixel over the img. During the intro the img hides only the mark area
 * (clip-path), the wordmark and "by EvalLens" stay visible from the first frame.
 * Colours are theme tokens (--ink, --accent), equal to the brand file fills in both themes.
 * Plays only when an ancestor has data-m-intro="play" (set by MotionRoot's inline script).
 */
const VIEWBOX = {lockup: "4 8 495.47 85", horizontal: "4 8 333.38 85"} as const;

export function LogoIntroMark({variant = "lockup"}: {variant?: keyof typeof VIEWBOX}) {
  return (
    <svg className="m-logo-mark" viewBox={VIEWBOX[variant]} aria-hidden="true" focusable="false">
      <path className="m-logo-a m-logo-accent" d="M28 12 H64 A12 12 0 0 1 76 24 V44 H68 V24 Q68 18 64 18 H28 A3 3 0 0 1 28 12Z" />
      <path className="m-logo-b m-logo-ink" d="M4 28 Q4 24 8 24 Q12 24 12 28 V68 Q12 74 16 74 H56 A3 3 0 0 1 56 80 H16 A12 12 0 0 1 4 68Z" />
      <path className="m-logo-c m-logo-accent" d="M4 8 L20 15 4 22Z M66 44 H80 L72 56Z" />
      <path className="m-logo-d m-logo-ink-stroke" fill="none" strokeWidth="6" strokeLinecap="butt" strokeLinejoin="round" d="M28 51 20 46 33 38 40 24 47 38 60 46 47 54 40 68 35 59" />
      <g className="m-logo-e">
        <g transform="translate(-4 0)">
          <g transform="rotate(-15 80 72)">
            <path className="m-logo-ink-stroke" fill="none" strokeWidth="2.5" strokeLinecap="butt" strokeLinejoin="round" d="M73.6 82.1 72 90 76 88 79 92 80.1 83.3 M81.4 82.9 84 91 87 87 91 88 88.2 81.2" />
            <path className="m-logo-ink-stroke" fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" d="M80 60 C83 60 83 62 86 62 S90 63 90 66 S92 69 92 72 S90 75 90 78 S88 82 85 82 S83 84 80 84 S77 82 74 82 S70 81 70 78 S68 75 68 72 S70 69 70 66 S72 62 74 62 S77 60 80 60Z" />
          </g>
          <path className="m-logo-accent" d="M80 65 Q82 70 87 72 Q82 74 80 79 Q78 74 73 72 Q78 70 80 65Z" />
        </g>
      </g>
    </svg>
  );
}
