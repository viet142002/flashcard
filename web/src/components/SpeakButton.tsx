// Round speaker button; the label is for screen readers and the tooltip.
export function SpeakButton({ label, onSpeak }: { label: string; onSpeak(): void }) {
  return (
    <button type="button" className="speak" aria-label={label} title={label} onClick={(e) => { e.stopPropagation(); onSpeak(); }}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M11 5 6 9H3v6h3l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
      </svg>
    </button>
  );
}
