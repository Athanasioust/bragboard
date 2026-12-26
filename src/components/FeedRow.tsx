import { Link } from 'react-router-dom'
import type { FeedItem } from '../lib/achievementFeed'
import { formatTime, relativeDay } from '../lib/date'
import { Avatar } from './ui'

/** One unlock: who, what, in which game and when. `showDay` is for lists without day headings. */
export function FeedRow({ item, showDay = false }: { item: FeedItem; showDay?: boolean }) {
  const { achievement: a, player, game, session, loggedAt } = item
  const when = [showDay ? relativeDay(item.date) : '', loggedAt ? formatTime(loggedAt) : ''].filter(Boolean).join(', ')
  return (
    <li className="flex min-w-0 items-start gap-3 py-3 first:pt-0 last:pb-0" data-testid="feed-row">
      <Link to={`/players/${player.id}`} className="shrink-0" aria-label={player.name}>
        <Avatar player={player} size={36} />
      </Link>
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-snug break-words">
          <Link to={`/players/${player.id}`} className="font-bold" style={{ color: player.color }}>
            {player.name}
          </Link>{' '}
          unlocked <span className="font-bold">{a.name}</span>
        </p>
        <p className="muted text-xs leading-snug">{a.description}</p>
        <Link to={`/session/${session.id}`} className="muted mt-1 inline-block text-xs font-semibold underline-offset-2 hover:underline">
          {game.name}
          {when && <> · <span className="whitespace-nowrap tabular-nums">{when}</span></>}
        </Link>
      </div>
      <span className="shrink-0 text-2xl leading-none" aria-hidden="true">{a.icon}</span>
    </li>
  )
}
