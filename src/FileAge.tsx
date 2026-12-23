export function recentFile(modified: number, days: number, now = Date.now()) {
  return !days || (modified > 0 && modified <= now && modified >= now - days * 86400000)
}
export function FileAge({ days, set }: { days: number; set: (days: number) => void }) {
  return (
    <select
      aria-label="File modified"
      title="Filter by file modification date, which can differ from match date"
      value={days}
      onChange={(e) => set(Number(e.target.value))}
    >
      <option value="0">All dates</option>
      {[7, 14, 30, 90].map((d) => (
        <option key={d} value={d}>
          Last {d} days
        </option>
      ))}
    </select>
  )
}
