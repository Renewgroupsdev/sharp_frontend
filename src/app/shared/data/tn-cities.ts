/** Tamil Nadu cities and towns (all 38 district headquarters plus other large towns), A to Z. Used for the institute City filter and its auto-suggest. */
export const TN_CITIES: readonly string[] = [
  'Ambur', 'Ariyalur', 'Arakkonam', 'Aruppukkottai', 'Attur', 'Chengalpattu', 'Chennai', 'Chidambaram', 'Coimbatore', 'Coonoor',
  'Cuddalore', 'Dharmapuri', 'Dindigul', 'Erode', 'Gobichettipalayam', 'Hosur', 'Kallakurichi', 'Kanchipuram', 'Kanyakumari',
  'Karaikudi', 'Karur', 'Kovilpatti', 'Krishnagiri', 'Kumbakonam', 'Madurai', 'Mayiladuthurai', 'Mettupalayam', 'Mettur',
  'Nagapattinam', 'Nagercoil', 'Namakkal', 'Neyveli', 'Ooty', 'Palani', 'Paramakudi', 'Pattukkottai', 'Perambalur', 'Pollachi',
  'Pudukkottai', 'Rajapalayam', 'Ramanathapuram', 'Ranipet', 'Salem', 'Sivakasi', 'Sivaganga', 'Tenkasi', 'Thanjavur', 'Theni',
  'Thoothukudi', 'Tiruchendur', 'Tiruchirappalli', 'Tirunelveli', 'Tirupathur', 'Tiruppur', 'Tiruvallur', 'Tiruvannamalai',
  'Tiruvarur', 'Udhagamandalam', 'Vellore', 'Villupuram', 'Virudhunagar',
];

/** The TN cities plus any other city already in use, sorted, without repeats (case-insensitive). */
export function cityOptions(used: readonly string[] = []): string[] {
  const seen = new Map<string, string>();
  for (const c of [...TN_CITIES, ...used]) {
    const name = (c ?? '').trim();
    if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}
