import type { Notice } from '../notification-text'

export function NoticeItem({ notice }: { notice: Notice }) {
  return (
    <li>
      <p>
        <strong>{notice.title}</strong> — {notice.at}
      </p>
      {notice.shifts.length > 0 && (
        <ul>
          {notice.shifts.map((shift) => (
            <li key={shift}>{shift}</li>
          ))}
        </ul>
      )}
    </li>
  )
}
