import React from "react";

/**
 * SVG filter definitions for the Liquid Glass material (index.css .lg).
 *
 * Chromium/WebView run SVG filters inside backdrop-filter, so this filter
 * operates on the LIVE page content behind each glass surface:
 *  - feTurbulence is the glass "thickness" map (a slightly wavy pane),
 *  - each RGB channel is displaced by a different amount (red bends most,
 *    blue least) and the channels are recombined with screen blending.
 * Where the pane is flat the channels land on top of each other (no
 * colour), where the pane bends they split - real refraction with a
 * rainbow prism fringe, the same dispersion iOS 26 Liquid Glass shows.
 */
export default function GlassDefs() {
  return (
    <svg width="0" height="0" className="fixed pointer-events-none" aria-hidden="true" focusable="false">
      <defs>
        <filter id="lg-prism" x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.011 0.014" numOctaves="2" seed="11" result="noise" />
          <feGaussianBlur in="noise" stdDeviation="9" result="thickness" />

          <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red" />
          <feDisplacementMap in="red" in2="thickness" scale="34" xChannelSelector="R" yChannelSelector="G" result="redBent" />

          <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="green" />
          <feDisplacementMap in="green" in2="thickness" scale="24" xChannelSelector="R" yChannelSelector="G" result="greenBent" />

          <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="blue" />
          <feDisplacementMap in="blue" in2="thickness" scale="14" xChannelSelector="R" yChannelSelector="G" result="blueBent" />

          <feBlend in="redBent" in2="greenBent" mode="screen" result="rg" />
          <feBlend in="rg" in2="blueBent" mode="screen" />
        </filter>
      </defs>
    </svg>
  );
}
