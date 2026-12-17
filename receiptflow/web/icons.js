const paths = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  files:
    '<path d="M6 17V5a2 2 0 0 1 2-2h8l5 5v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2ZM15 3v6h6M3 7v12a3 3 0 0 0 3 3h10M10 12h6m-6 3h4"/>',
  chart: '<path d="M4 21v-8m6 8V4m6 17V9m5 12H2"/>',
  help: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14M12 17h.01"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  date: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  upload: '<path d="M12 16V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  wallet: '<path d="M19 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14v10H6a3 3 0 0 1-3-3V7m17 6h-5v4h5"/>',
  uptrend: '<path d="m3 17 6-6 4 4 8-9m-7 0h7v7"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  verified: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 5V3H4v13h1"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7"/>',
  export: '<path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  doc: '<path d="M6 3h8l5 5v13H5V3h1Zm8 0v6h5M9 12h6m-6 4h4"/>',
  warning: '<path d="M12 3 2 21h20L12 3Zm0 6v5m0 3h.01"/>',
  print: '<path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11h.5"/>',
  filter: '<path d="M3 6h18M6 12h12M9 18h6"/>',
  bag: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V4h8v3M3 12q9 4 18 0M12 12v3"/>',
};
export const icon = (name, size = 18) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;

const marks = {
  Figma:
    '<path fill="#f24e1e" d="M12 0h6v12h-6a6 6 0 0 1 0-12"/><path fill="#ff7262" d="M18 0h6a6 6 0 1 1 0 12h-6"/><path fill="#a259ff" d="M12 12h6v12h-6a6 6 0 0 1 0-12"/><circle cx="24" cy="18" r="6" fill="#1abcfe"/><path fill="#0acf83" d="M12 24h6v6a6 6 0 1 1-6-6"/>',
  Amazon:
    '<text x="9" y="25" font-family="Georgia" font-size="30" font-weight="bold">a</text><path d="M5 26q12 9 26-1l-3 6 1-3Q17 38 5 26" fill="#ff9900"/>',
  Uber: '<rect width="36" height="36" rx="9"/><text x="18" y="22" text-anchor="middle" font-size="12" fill="white" letter-spacing="-.65">Uber</text>',
  Swiggy:
    '<rect width="36" height="36" rx="9" fill="#ff6700"/><path fill="white" d="M18 5A10 10 0 0 0 8 15h13v-4l7 5A10 10 0 0 0 18 5M8 17c.8 5 6 10 10 14 5-5 9-10 10-14H16v4z"/>',
  Notion:
    '<path fill="white" stroke="#111" stroke-width="2" d="m4 6 23-2 5 5v21L10 32l-6-5zM4 6l6 5 22-2M10 11v21"/><text x="12" y="28" font-size="19" font-family="Georgia" font-weight="bold">N</text>',
};
export function logo(name, sample) {
  const mark = sample && marks[name];
  return mark && typeof mark === 'string'
    ? `<span class="vendorMark ${['Figma', 'Amazon', 'Notion'].includes(name) ? 'plain' : ''}"><svg viewBox="0 0 36 36" aria-hidden="true">${mark}</svg></span>`
    : `<span class="vendorMark initial">${(name.trim().match(/[A-Za-z0-9]/)?.[0] || '?').toUpperCase()}</span>`;
}
