// Unified flat-vector illustrations for the "Show the waiter" allergy card (all 9 allergens + halal + vegetarian).
// Every icon shares one 48x48 rounded-tile design system so the card looks cohesive in both the UI and the exported PNG.
const WRAP_AL = (inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" fill="none">` +
  `<rect x="1.5" y="1.5" width="45" height="45" rx="12" fill="#FDECEA" stroke="#F4C7C3" stroke-width="1.5"/>` +
  `<g stroke="#8F1D14" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</g>` +
  `<circle cx="38" cy="10" r="6" fill="#B42318"/>` +
  `<path d="M35.5 7.5l5 5m0-5l-5 5" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>` +
  `</svg>`;

const WRAP_DIET = (inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48" fill="none">` +
  `<rect x="1.5" y="1.5" width="45" height="45" rx="12" fill="#E3F3EF" stroke="#B9E3D9" stroke-width="1.5"/>` +
  `<g stroke="#0B4F47" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</g>` +
  `</svg>`;

const SVGS = {
  peanut: WRAP_AL(
    `<path d="M18.5 13c3.5 0 5.5 2.5 5 5.8-.3 1.8.8 3.2 2.4 4.2 2.7 1.7 4 4.6 2.8 7.5-1.2 3-4.6 4.5-7.7 3.7-2.6-.7-4-2.5-4.3-4.8-.2-1.8-1.4-3-2.9-3.9-2.8-1.7-3.8-5-2.3-7.9C12.8 14.8 15.6 13 18.5 13z" fill="#F2B63F" fill-opacity=".45"/>` +
    `<path d="M16 18.5c1.8 0 3.2 1.2 3.2 2.8M21.5 27.5c1.8 0 3.2 1.2 3.2 2.8"/>`
  ),
  shellfish: WRAP_AL(
    `<path d="M30 17c-5.5-2-12 .5-14.5 6-2 4.4-.5 9.5 3.5 11.8 2.8 1.6 6.2 1.2 8.2-.8 1.5-1.5 1.5-4-.2-5.3-1.4-1-3.3-.6-4 .8" fill="#F29B7B" fill-opacity=".5"/>` +
    `<path d="M30 17c2.5-1.5 5.5-1.2 7.5.5M31.5 20.5c2.2-.3 4.2.5 5.5 2M15.5 23l4.5 2M15 27.5l4.8.5M18 32l3.5-1.5"/>` +
    `<circle cx="27.5" cy="19.5" r="1.2" fill="#8F1D14" stroke="none"/>`
  ),
  fish: WRAP_AL(
    `<path d="M13 24c4-5.5 10.5-8 16.5-5.5 3 1.2 5.2 3.4 6.5 5.5-1.3 2.1-3.5 4.3-6.5 5.5C23.5 32 17 29.5 13 24z" fill="#F29B7B" fill-opacity=".45"/>` +
    `<path d="M13 24l-4.5-4.5v9L13 24z" fill="#F29B7B" fill-opacity=".45"/>` +
    `<path d="M23.5 19.5c-1.5 3-1.5 6 0 9"/>` +
    `<circle cx="30" cy="23" r="1.3" fill="#8F1D14" stroke="none"/>`
  ),
  egg: WRAP_AL(
    `<path d="M24 12c-5.5 0-9.5 6.8-9.5 13.2 0 5.4 4.2 9.3 9.5 9.3s9.5-3.9 9.5-9.3C33.5 18.8 29.5 12 24 12z" fill="#FFFDF8"/>` +
    `<circle cx="24" cy="26.5" r="4.8" fill="#F2B63F" fill-opacity=".75"/>`
  ),
  dairy: WRAP_AL(
    `<path d="M17 17h14l-1.8 17.5a2 2 0 0 1-2 1.8h-6.4a2 2 0 0 1-2-1.8L17 17z" fill="#FFFDF8"/>` +
    `<path d="M17.8 23.5c2.2 1 4.2 1 6.2 0s4-1 6.2 0" fill="#F2B63F" fill-opacity=".2"/>` +
    `<path d="M15.5 17h17"/>`
  ),
  gluten: WRAP_AL(
    `<path d="M24 36V14"/>` +
    `<path d="M24 16c-3-1.5-4.5-4-3.5-6.5 2.5 1 4 3.5 3.5 6.5zM24 22c-3.5-1-5.5-3.2-5-5.8 2.6.5 4.6 2.7 5 5.8zM24 22c3.5-1 5.5-3.2 5-5.8-2.6.5-4.6 2.7-5 5.8zM24 28.5c-3.5-1-5.5-3.2-5-5.8 2.6.5 4.6 2.7 5 5.8zM24 28.5c3.5-1 5.5-3.2 5-5.8-2.6.5-4.6 2.7-5 5.8z" fill="#F2B63F" fill-opacity=".55"/>`
  ),
  soy: WRAP_AL(
    `<path d="M13 31c1.5-8.5 7.5-14.5 16-16 3-.5 5.5 1.2 5 4.2-1.5 8.5-7.5 14.5-16 16-3 .5-5.5-1.2-5-4.2z" fill="#A3C9A8" fill-opacity=".55"/>` +
    `<circle cx="19.5" cy="28.5" r="2.6" fill="#F2B63F" fill-opacity=".6"/>` +
    `<circle cx="24" cy="24" r="2.6" fill="#F2B63F" fill-opacity=".6"/>` +
    `<circle cx="28.5" cy="19.5" r="2.6" fill="#F2B63F" fill-opacity=".6"/>`
  ),
  tree_nut: WRAP_AL(
    `<path d="M16 22c0 7 3.6 12.5 8 13.5 4.4-1 8-6.5 8-13.5H16z" fill="#F2B63F" fill-opacity=".5"/>` +
    `<path d="M14.5 22c0-4.8 4.2-8.5 9.5-8.5s9.5 3.7 9.5 8.5h-19z" fill="#D98A6C" fill-opacity=".55"/>` +
    `<path d="M24 13.5V10.5"/>`
  ),
  sesame: WRAP_AL(
    `<path d="M20 15c2.2 2.4 2.5 5.2.8 6.8-1.7 1.6-4.5 1.2-6.5-1.2-1.3-1.6-1-4.8.6-6.2 1.6-1.4 3.8-1 5.1.6z" fill="#F2B63F" fill-opacity=".55"/>` +
    `<path d="M31 19c-2 2.4-2.2 5.2-.5 6.8 1.7 1.6 4.4 1.1 6.2-1.3 1.2-1.6.9-4.7-.7-6.1-1.6-1.4-3.7-.9-5 .6z" fill="#F2B63F" fill-opacity=".55"/>` +
    `<path d="M24 25c2.3 2.4 2.6 5.2.9 6.8-1.7 1.6-4.5 1.2-6.5-1.2-1.3-1.6-1-4.8.6-6.2 1.6-1.4 3.7-1 5 .6z" fill="#F2B63F" fill-opacity=".55"/>`
  ),
  halal: WRAP_DIET(
    `<path d="M27.5 14.5a10 10 0 1 0 6.8 16.5 8.2 8.2 0 0 1-6.8-16.5z" fill="#79D39D" fill-opacity=".55"/>` +
    `<path d="M30.5 19.5l1.2 2.5 2.7.4-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.4 1.2-2.5z" fill="#0B4F47" stroke="none"/>`
  ),
  veg: WRAP_DIET(
    `<path d="M15 32c0-10 7.5-17 18-17 0 10.5-7 17-18 17z" fill="#79D39D" fill-opacity=".55"/>` +
    `<path d="M15 32c4-5 9-9 14-12"/>`
  ),
};

export function iconUri(code) {
  const svg = SVGS[code];
  return svg ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg) : null;
}

export function allergenImg(code, alt = "") {
  const src = iconUri(code);
  if (!src) return null;
  const img = document.createElement("img");
  img.className = "wc-ico";
  img.src = src;
  img.width = 48;
  img.height = 48;
  img.alt = alt;
  img.decoding = "async";
  return img;
}

export function loadIconImage(code) {
  const src = iconUri(code);
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
