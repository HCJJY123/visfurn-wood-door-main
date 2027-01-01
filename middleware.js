// Vercel Routing Middleware: sets non-HttpOnly vf_geo_mode cookie based on x-vercel-ip-country.
// Strict opt-in regions: EEA (27 EU + IS, LI, NO) + UK (GB) + CH.
// Missing/unknown country defaults conservatively to strict.
const STRICT_COUNTRIES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR',
  'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL',
  'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
  'IS', 'LI', 'NO', 'GB', 'CH',
]);

export const config = {
  matcher: [
    '/((?!_media/|assets/|images/|downloads/|factory-media/|api/|sitemap\\.xml|robots\\.txt|favicon\\.ico).*)',
  ],
};

export default function middleware(request) {
  const raw = (request.headers.get('x-vercel-ip-country') || '').trim().toUpperCase();
  const isValidIso = /^[A-Z]{2}$/.test(raw);
  const mode = !isValidIso || STRICT_COUNTRIES.has(raw) ? 'strict' : 'open';

  const headers = new Headers();
  headers.set('x-middleware-next', '1');
  headers.append('Set-Cookie', `vf_geo_mode=${mode}; Path=/; SameSite=Lax; Secure`);
  return new Response(null, { status: 200, headers });
}
