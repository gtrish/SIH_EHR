const COLORS: Record<string, { bg: string; text: string }> = {
  'O+': { bg: '#FEF3C7', text: '#92400E' },
  'O-': { bg: '#FEE2E2', text: '#991B1B' },
  'A+': { bg: '#DBEAFE', text: '#1E40AF' },
  'A-': { bg: '#EDE9FE', text: '#5B21B6' },
  'B+': { bg: '#D1FAE5', text: '#065F46' },
  'B-': { bg: '#ECFDF5', text: '#047857' },
  'AB+': { bg: '#FCE7F3', text: '#9D174D' },
  'AB-': { bg: '#F5F3FF', text: '#6D28D9' },
}

export default function BloodGroupBadge({ group }: { group: string }) {
  const colors = COLORS[group] ?? { bg: '#F1F5F9', text: '#475569' }
  return (
    <span
      className="text-xs font-semibold px-2.5 py-1"
      style={{ backgroundColor: colors.bg, color: colors.text, fontFamily: 'JetBrains Mono, monospace', borderRadius: '20px' }}
    >
      {group}
    </span>
  )
}
