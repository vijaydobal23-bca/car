// Camera keyframes: [angle (deg), distanceFactor, heightOffset, lens (fov), name]
// distanceFactor multiplies the responsive fit distance (far at 0°/360°, close while scrolling).
export const CAMERA_KEYS = [
  [0, 1.05, 0.82, 45, 'Far away'],
  [70, 0.82, 0.38, 45, 'Moving in'],
  [120, 0.74, 0.26, 40, 'Front'],
  [180, 0.84, 0.74, 45, 'Side'],
  [260, 0.8, 1.34, 48, 'Back'],
  [360, 1.05, 1.18, 45, 'Pulling away'],
];

export const PAINT_SWATCHES = [
  { id: '#dc2626', label: 'Red', color: '#dc2626' },
  { id: '#16a34a', label: 'Green', color: '#16a34a' },
  { id: '#facc15', label: 'Yellow', color: '#facc15' },
];

export const HEADLIGHT_OPTIONS = [
  { id: 'white', label: 'White', color: '#f8fbff', emissive: '#e8f4ff', halo: '#dceeff' },
  { id: 'red', label: 'Red', color: '#ff2a2a', emissive: '#ff1a1a', halo: '#ff1e1e' },
  { id: 'blue', label: 'Blue', color: '#38bdf8', emissive: '#1e90ff', halo: '#2596ff' },
];

export const WHEEL_FINISHES = [
  { id: '#cfd4dc', label: 'Silver' },
  { id: '#18181b', label: 'Black' },
  { id: '#b08d57', label: 'Bronze' },
];

export const CALIPER_SWATCHES = [
  { id: '#84cc16', label: 'Acid Green', color: '#84cc16' },
  { id: '#dc2626', label: 'Guards Red', color: '#dc2626' },
  { id: '#eab308', label: 'Racing Yellow', color: '#eab308' },
];

export const CHAPTERS = [
  {
    id: 1,
    align: 'left',
    accent: 'emerald',
    eyebrow: '01 / 70°',
    tag: 'MOVING IN · FRONT 3/4',
    title: 'Sculpted Wedge Profile',
    description:
      'Sweeping inward from the opening side reveal toward the low-slung front splitter, sharp fender creases, and studio reflections.',
  },
  {
    id: 2,
    align: 'right',
    accent: 'sky',
    eyebrow: '02 / 120°',
    tag: 'FRONT VIEW',
    title: 'Precision Optical Signature',
    description:
      'Low eye-level hero framing highlighting the aggressive nose cone, air intakes, and crisp overhead softbox highlights.',
  },
  {
    id: 3,
    align: 'left',
    accent: 'emerald',
    eyebrow: '03 / 180°',
    tag: 'SIDE PROFILE',
    title: 'Carbon Monocoque Proportions',
    description:
      'Full 70%-width studio stance resting on the obsidian turntable with forged center-lock wheels and sculpted side intakes.',
  },
  {
    id: 4,
    align: 'right',
    accent: 'sky',
    eyebrow: '04 / 260°',
    tag: 'REAR VIEW',
    title: 'Rear Aero & Diffuser',
    description:
      'Elevated rear angle showcasing the wide haunches, engine deck louvers, rear diffuser geometry, and taillight signature.',
  },
];

export const SCRUBBER_MARKERS = [
  { left: '19.44%', color: 'bg-emerald-400/80', title: '70° — Moving in' },
  { left: '33.33%', color: 'bg-sky-400/80', title: '120° — Front' },
  { left: '50%', color: 'bg-emerald-400/80', title: '180° — Side' },
  { left: '72.22%', color: 'bg-sky-400/80', title: '260° — Back' },
];

export const MENU_JUMPS = [
  { progress: 0, label: '0° — Far away' },
  { progress: 70 / 360, label: '70° — Moving in' },
  { progress: 120 / 360, label: '120° — Front' },
  { progress: 180 / 360, label: '180° — Side' },
  { progress: 260 / 360, label: '260° — Back' },
  { progress: 1, label: '360° — Pulling away' },
];

export const MODAL_CONTENT = {
  specs: {
    title: 'Lamborghini — Factory vs. turbotweak Stage 2',
    type: 'specs',
  },
  faq: {
    title: 'Frequently Asked Questions',
    items: [
      {
        q: 'Are modifications reversible?',
        a: 'Yes. Every carbon aero piece and suspension calibration uses factory mounting points and preserves original collector provenance.',
      },
      {
        q: 'How long does a Stage 2 build take?',
        a: 'Typical turnaround is 3 to 4 weeks including dyno verification and paint protection film.',
      },
      {
        q: 'Do you ship parts internationally?',
        a: 'We ship crated carbon aero and forged magnesium wheel sets worldwide with white-glove installation support.',
      },
    ],
  },
  contact: {
    title: 'Book a Private Studio Consultation',
    intro:
      'Connect with our bespoke engineering team in Sant’Agata or Los Angeles to commission your build.',
    rows: [
      { label: 'Concierge', value: 'studio@turbotweak.io' },
      { label: 'Direct Line', value: '+39 051 959 7611' },
    ],
  },
  about: {
    title: 'About turbotweak',
    paragraphs: [
      'Founded by motorsport aerodynamicists and powertrain engineers, turbotweak crafts limited-run aftermarket performance upgrades for flagship European supercars.',
      'Every component is modeled in CFD, autoclave-cured in pre-preg carbon fiber, and finished to OEM-plus tolerances.',
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    paragraphs: [
      'We respect collector discretion. Consultation inquiries and configuration preferences submitted to turbotweak Atelier are used solely to respond to your build request.',
      'We do not sell, rent, or share client details with third-party advertisers. Request deletion of your inquiry record anytime at studio@turbotweak.io.',
    ],
  },
  terms: {
    title: 'Terms & Conditions',
    paragraphs: [
      'All performance figures represent studio dyno projections for Stage 2 bespoke commissions. Final specifications, lead times, and regional compliance vary by chassis and market.',
      '3D studio previews are illustrative visualizations; exact paint, carbon weave, and finish samples are verified in person prior to production.',
    ],
  },
};
