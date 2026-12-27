/**
 * Custom industrial line-art SVG illustrations & icons matching the uploaded PDA screenshots.
 */

interface IconProps {
  className?: string;
}

/** Warehouse building hero illustration for Login / Sign-in screens */
export function WarehouseHeroIllustration({ className = 'w-28 h-24' }: IconProps) {
  return (
    <svg
      viewBox="0 0 120 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Ground line */}
      <line x1="8" y1="84" x2="112" y2="84" stroke="#183457" strokeWidth="2.5" strokeLinecap="round" />
      {/* Roof body */}
      <polygon
        points="16,36 60,12 104,36 104,40 16,40"
        fill="#DCE6F2"
        stroke="#183457"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {/* Roof ridge accent */}
      <polyline
        points="22,35 60,16 98,35"
        stroke="#2C598F"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {/* Main building walls */}
      <rect
        x="20"
        y="40"
        width="80"
        height="44"
        fill="#FFFFFF"
        stroke="#183457"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {/* Small header sign / vent */}
      <rect x="48" y="29" width="24" height="6" rx="1" fill="#183457" />
      {/* Roll-up door frame */}
      <rect
        x="36"
        y="48"
        width="48"
        height="36"
        fill="#EDF2F8"
        stroke="#183457"
        strokeWidth="2"
      />
      {/* Roll-up door slats */}
      <line x1="36" y1="54" x2="84" y2="54" stroke="#5A7696" strokeWidth="1.5" />
      <line x1="36" y1="60" x2="84" y2="60" stroke="#5A7696" strokeWidth="1.5" />
      <line x1="36" y1="66" x2="84" y2="66" stroke="#5A7696" strokeWidth="1.5" />
      {/* Side windows */}
      <rect x="25" y="48" width="7" height="10" fill="#B6CBE3" stroke="#183457" strokeWidth="1.5" />
      <rect x="88" y="48" width="7" height="10" fill="#B6CBE3" stroke="#183457" strokeWidth="1.5" />
      {/* Stacked boxes inside bay */}
      <rect x="43" y="70" width="13" height="14" fill="#B6CBE3" stroke="#183457" strokeWidth="1.75" />
      <line x1="49.5" y1="70" x2="49.5" y2="75" stroke="#183457" strokeWidth="1.5" />
      <rect x="58" y="70" width="13" height="14" fill="#8FB0D4" stroke="#183457" strokeWidth="1.75" />
      <line x1="64.5" y1="70" x2="64.5" y2="75" stroke="#183457" strokeWidth="1.5" />
      <rect x="50" y="58" width="14" height="12" fill="#DCE6F2" stroke="#183457" strokeWidth="1.75" />
      <line x1="57" y1="58" x2="57" y2="62.5" stroke="#183457" strokeWidth="1.5" />
    </svg>
  );
}

/** White small warehouse mark used in the navy Login header */
export function WarehouseHeaderMark({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg
      viewBox="0 0 28 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path d="M2 10L14 3L26 10V22H2V10Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <rect x="7" y="13" width="14" height="9" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.6" />
      <line x1="7" y1="16" x2="21" y2="16" stroke="currentColor" strokeWidth="1.3" />
      <line x1="7" y1="19" x2="21" y2="19" stroke="currentColor" strokeWidth="1.3" />
    </svg>
  );
}

/** Zone 01 / Zone 02 shelving rack with boxes */
export function ZoneRackIcon({ className = 'w-11 h-11' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      {/* Uprights */}
      <line x1="8" y1="8" x2="8" y2="41" stroke="#183457" strokeWidth="2.4" strokeLinecap="round" />
      <line x1="40" y1="8" x2="40" y2="41" stroke="#183457" strokeWidth="2.4" strokeLinecap="round" />
      {/* Shelves */}
      <line x1="8" y1="22" x2="40" y2="22" stroke="#183457" strokeWidth="2.2" />
      <line x1="8" y1="36" x2="40" y2="36" stroke="#183457" strokeWidth="2.2" />
      {/* Top boxes */}
      <rect x="13" y="11" width="10" height="11" fill="#DCE6F2" stroke="#183457" strokeWidth="1.8" />
      <line x1="18" y1="11" x2="18" y2="15" stroke="#183457" strokeWidth="1.4" />
      <rect x="25" y="13" width="10" height="9" fill="#B6CBE3" stroke="#183457" strokeWidth="1.8" />
      <line x1="30" y1="13" x2="30" y2="16.5" stroke="#183457" strokeWidth="1.4" />
      {/* Bottom boxes */}
      <rect x="12" y="26" width="9" height="10" fill="#B6CBE3" stroke="#183457" strokeWidth="1.8" />
      <rect x="23" y="25" width="12" height="11" fill="#DCE6F2" stroke="#183457" strokeWidth="1.8" />
      <line x1="29" y1="25" x2="29" y2="29" stroke="#183457" strokeWidth="1.4" />
    </svg>
  );
}

/** Tower tall multi-level warehouse icon */
export function TowerIcon({ className = 'w-11 h-11' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <line x1="6" y1="42" x2="42" y2="42" stroke="#183457" strokeWidth="2.2" strokeLinecap="round" />
      {/* Side wings */}
      <rect x="8" y="22" width="10" height="20" fill="#EDF2F8" stroke="#183457" strokeWidth="1.8" />
      <rect x="30" y="22" width="10" height="20" fill="#EDF2F8" stroke="#183457" strokeWidth="1.8" />
      {/* Central tower */}
      <rect x="16" y="10" width="16" height="32" fill="#FFFFFF" stroke="#183457" strokeWidth="2.2" />
      <rect x="19" y="6" width="10" height="4" fill="#183457" />
      {/* Windows grid */}
      <rect x="19" y="14" width="4" height="4" fill="#8FB0D4" stroke="#183457" strokeWidth="1.2" />
      <rect x="25" y="14" width="4" height="4" fill="#8FB0D4" stroke="#183457" strokeWidth="1.2" />
      <rect x="19" y="21" width="4" height="4" fill="#8FB0D4" stroke="#183457" strokeWidth="1.2" />
      <rect x="25" y="21" width="4" height="4" fill="#8FB0D4" stroke="#183457" strokeWidth="1.2" />
      <rect x="19" y="28" width="4" height="4" fill="#B6CBE3" stroke="#183457" strokeWidth="1.2" />
      <rect x="25" y="28" width="4" height="4" fill="#B6CBE3" stroke="#183457" strokeWidth="1.2" />
      {/* Door */}
      <rect x="21" y="35" width="6" height="7" fill="#183457" />
      {/* Side windows */}
      <rect x="11" y="27" width="3" height="3" fill="#8FB0D4" />
      <rect x="11" y="33" width="3" height="3" fill="#8FB0D4" />
      <rect x="34" y="27" width="3" height="3" fill="#8FB0D4" />
      <rect x="34" y="33" width="3" height="3" fill="#8FB0D4" />
    </svg>
  );
}

/** AC1 / AC2 air-conditioned floor area icon */
export function AcAreaIcon({ className = 'w-11 h-11' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      {/* Floor pallet / bay */}
      <polygon points="8,36 24,42 40,36 24,30" fill="#DCE6F2" stroke="#183457" strokeWidth="1.8" strokeLinejoin="round" />
      <line x1="8" y1="39" x2="24" y2="45" stroke="#183457" strokeWidth="2" strokeLinecap="round" />
      <line x1="40" y1="39" x2="24" y2="45" stroke="#183457" strokeWidth="2" strokeLinecap="round" />
      {/* AC unit housing */}
      <rect x="14" y="10" width="20" height="12" rx="2" fill="#FFFFFF" stroke="#183457" strokeWidth="2.1" />
      <line x1="17" y1="18" x2="31" y2="18" stroke="#183457" strokeWidth="1.5" />
      <circle cx="29" cy="14" r="1.5" fill="#1F68D8" />
      {/* Cold airflow waves */}
      <path d="M18 25C18 28 16 28.5 16 31" stroke="#1F68D8" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M24 25C24 28 22 28.5 22 31" stroke="#1F68D8" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M30 25C30 28 28 28.5 28 31" stroke="#1F68D8" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/** Ground / Massed pallet grid icon */
export function GroundPalletIcon({ className = 'w-11 h-11' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <rect x="7" y="34" width="34" height="5" fill="#B6CBE3" stroke="#183457" strokeWidth="2" />
      <line x1="14" y1="34" x2="14" y2="39" stroke="#183457" strokeWidth="1.8" />
      <line x1="24" y1="34" x2="24" y2="39" stroke="#183457" strokeWidth="1.8" />
      <line x1="34" y1="34" x2="34" y2="39" stroke="#183457" strokeWidth="1.8" />
      <rect x="10" y="21" width="13" height="13" fill="#DCE6F2" stroke="#183457" strokeWidth="1.8" />
      <rect x="25" y="21" width="13" height="13" fill="#EDF2F8" stroke="#183457" strokeWidth="1.8" />
      <rect x="17" y="9" width="14" height="12" fill="#FFFFFF" stroke="#183457" strokeWidth="1.8" />
      <line x1="24" y1="9" x2="24" y2="14" stroke="#183457" strokeWidth="1.5" />
    </svg>
  );
}

/** Damaged / Expired / RTV warning box icon */
export function DamagedBoxIcon({ className = 'w-11 h-11' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <rect x="9" y="16" width="24" height="22" fill="#FEE2E2" stroke="#B91C1C" strokeWidth="2" />
      <line x1="21" y1="16" x2="21" y2="23" stroke="#B91C1C" strokeWidth="1.8" />
      <polygon points="32,12 42,30 22,30" fill="#FEF3C7" stroke="#D97706" strokeWidth="2" strokeLinejoin="round" />
      <line x1="32" y1="18" x2="32" y2="23" stroke="#92400E" strokeWidth="2" strokeLinecap="round" />
      <circle cx="32" cy="26.5" r="1.2" fill="#92400E" />
    </svg>
  );
}

/** Dock / Unmapped icon */
export function DockIcon({ className = 'w-11 h-11' }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
      <rect x="8" y="12" width="32" height="26" rx="2" fill="#EDF2F8" stroke="#183457" strokeWidth="2" />
      <rect x="13" y="18" width="22" height="20" fill="#FFFFFF" stroke="#183457" strokeWidth="1.8" />
      <line x1="13" y1="24" x2="35" y2="24" stroke="#5A7696" strokeWidth="1.4" />
      <line x1="13" y1="30" x2="35" y2="30" stroke="#5A7696" strokeWidth="1.4" />
      <line x1="6" y1="38" x2="42" y2="38" stroke="#183457" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

/** Aisle rack icon centered inside the 2-column SELECT AISLE grid */
export function AisleRackIcon({ className = 'w-12 h-10' }: IconProps) {
  return (
    <svg viewBox="0 0 56 44" fill="none" className={className} aria-hidden="true">
      <line x1="6" y1="4" x2="6" y2="40" stroke="#183457" strokeWidth="2.6" strokeLinecap="round" />
      <line x1="50" y1="4" x2="50" y2="40" stroke="#183457" strokeWidth="2.6" strokeLinecap="round" />
      <line x1="6" y1="19" x2="50" y2="19" stroke="#183457" strokeWidth="2.4" />
      <line x1="6" y1="35" x2="50" y2="35" stroke="#183457" strokeWidth="2.4" />
      {/* Upper shelf boxes */}
      <rect x="12" y="7" width="14" height="12" fill="#DCE6F2" stroke="#183457" strokeWidth="1.8" />
      <line x1="19" y1="7" x2="19" y2="11" stroke="#183457" strokeWidth="1.5" />
      <rect x="29" y="8" width="15" height="11" fill="#B6CBE3" stroke="#183457" strokeWidth="1.8" />
      <line x1="36.5" y1="8" x2="36.5" y2="12" stroke="#183457" strokeWidth="1.5" />
      {/* Lower shelf boxes */}
      <rect x="11" y="23" width="11" height="12" fill="#B6CBE3" stroke="#183457" strokeWidth="1.8" />
      <rect x="24" y="22" width="10" height="13" fill="#EDF2F8" stroke="#183457" strokeWidth="1.8" />
      <rect x="36" y="24" width="10" height="11" fill="#DCE6F2" stroke="#183457" strokeWidth="1.8" />
    </svg>
  );
}

/** Small rack micro-icon shown under location rows */
export function MiniRackIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" className={className} aria-hidden="true">
      <line x1="3" y1="3" x2="3" y2="17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="17" y1="3" x2="17" y2="17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="3" y1="10" x2="17" y2="10" stroke="currentColor" strokeWidth="1.5" />
      <line x1="3" y1="15" x2="17" y2="15" stroke="currentColor" strokeWidth="1.5" />
      <rect x="6" y="5" width="4" height="5" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.2" />
      <rect x="11" y="6" width="4" height="4" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.2" />
      <rect x="6" y="11" width="8" height="4" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

/** Pallet (LP) stack icon used on Select Batch & Pallet screen */
export function PalletStackIcon({ className = 'w-6 h-6' }: IconProps) {
  return (
    <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="20" width="22" height="3.5" rx="0.5" fill="#183457" />
      <rect x="5" y="12" width="8" height="8" fill="#B6CBE3" stroke="#183457" strokeWidth="1.5" />
      <rect x="15" y="12" width="8" height="8" fill="#DCE6F2" stroke="#183457" strokeWidth="1.5" />
      <rect x="9" y="5" width="10" height="7" fill="#FFFFFF" stroke="#183457" strokeWidth="1.5" />
      <line x1="14" y1="5" x2="14" y2="8" stroke="#183457" strokeWidth="1.2" />
    </svg>
  );
}

/** Clean product thumbnail / fallback illustration for Show Image modal */
export function ItemPlaceholderIllustration({ className = 'w-20 h-20' }: IconProps) {
  return (
    <svg viewBox="0 0 96 96" fill="none" className={className} aria-hidden="true">
      <rect x="8" y="8" width="80" height="80" rx="10" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="2" />
      <polygon points="48,22 72,34 48,46 24,34" fill="#DCE6F2" stroke="#183457" strokeWidth="2" strokeLinejoin="round" />
      <polygon points="24,34 48,46 48,72 24,60" fill="#B6CBE3" stroke="#183457" strokeWidth="2" strokeLinejoin="round" />
      <polygon points="72,34 48,46 48,72 72,60" fill="#EDF2F8" stroke="#183457" strokeWidth="2" strokeLinejoin="round" />
      <line x1="36" y1="28" x2="60" y2="40" stroke="#1F68D8" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

/** Picks the right zone icon from a zone label */
export function ZoneIconByName({ zoneName, className = 'w-11 h-11' }: { zoneName: string; className?: string }) {
  const upper = zoneName.trim().toUpperCase();
  if (upper.includes('TOWER')) return <TowerIcon className={className} />;
  if (upper.startsWith('AC')) return <AcAreaIcon className={className} />;
  if (upper.includes('GROUND') || upper.includes('MASSED')) return <GroundPalletIcon className={className} />;
  if (upper.includes('DAMAGED') || upper.includes('EXPIRED') || upper.includes('RTV')) {
    return <DamagedBoxIcon className={className} />;
  }
  if (upper.includes('UNMAPPED') || upper.includes('DOCK')) return <DockIcon className={className} />;
  return <ZoneRackIcon className={className} />;
}
