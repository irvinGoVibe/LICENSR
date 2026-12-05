// Inline copies of logobook masters (logobook/files/elements/licensr-star-*.svg and
// logobook/files/svg/licensr-mark-color-*.svg). Colours come from theme tokens, so one
// SVG serves light, dark and ink bands.

/** Open four-point star from the star element master, drawn as an orange outline. */
export function StarOutline({className}:{className?:string}){
 return <svg className={className} viewBox="-1 -1 16 16" aria-hidden="true" focusable="false"><path d="M7 0q2 5 7 7-5 2-7 7-2-5-7-7 5-2 7-7" fill="none" vectorEffect="non-scaling-stroke" strokeLinejoin="round"/></svg>;
}

/** Full Licensr mark, colour version (accent + ink). */
export function LicensrMark({className}:{className?:string}){
 return <svg className={className} viewBox="0 0 96 96" role="img" aria-label="Licensr" focusable="false">
  <path className="sc-mark-accent" d="M28 12h36a12 12 0 0 1 12 12v20h-8V24q0-6-4-6H28a3 3 0 0 1 0-6"/>
  <path className="sc-mark-ink" d="M4 28q0-4 4-4t4 4v40q0 6 4 6h40a3 3 0 0 1 0 6H16A12 12 0 0 1 4 68Z"/>
  <path className="sc-mark-accent" d="m4 8 16 7-16 7Zm62 36h14l-8 12Z"/>
  <path className="sc-mark-line" strokeWidth="6" d="m28 51-8-5 13-8 7-14 7 14 13 8-13 8-7 14-5-9"/>
  <g className="sc-mark-line" strokeWidth="2.5"><path d="m72.432 83.412.5 8.045 3.345-2.967 3.933 3.087-1.189-8.688m1.152-.723 4.608 7.151 1.863-4.64 4.122-.07-4.464-5.843"/><path strokeLinecap="round" d="M72.894 60.409c2.898-.777 3.416 1.155 6.313.379s4.123-.07 4.9 2.828 2.708 2.38 3.484 5.278-1.155 3.416-.379 6.313-.896 4.382-3.794 5.158-1.414 2.45-4.312 3.226-3.416-1.155-6.313-.379-4.123.07-4.9-2.828-2.708-2.38-3.484-5.278 1.155-3.416.379-6.313.896-4.382 2.828-4.9 2.38-2.708 5.278-3.484"/></g>
  <path className="sc-mark-accent" d="M76 65q2 5 7 7-5 2-7 7-2-5-7-7 5-2 7-7"/>
 </svg>;
}
