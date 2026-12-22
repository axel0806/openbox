import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ArrowUpRight,
  BarChart3,
  Bomb,
  ChevronDown,
  ChevronRight,
  Crosshair,
  Layers,
  ListVideo,
  Play,
  Shield,
  Swords,
  Users,
  WalletCards,
} from 'lucide-react'
import { clock, mapName } from './model'
import {
  analyzeClips,
  buildReview,
  buyTypes,
  playerTotals,
  reviewQueue,
  roundResults,
  scopeRounds,
  tradeSeconds,
} from './statsEngine'
import type { Clip, ReviewFilter, ReviewItem, Scope, Side, TeamRound } from './statsEngine'
import './stats.css'
import Tendencies from './Tendencies'

type Props = {
  report: (name: string) => void
  clips: Clip[]
  current: number
  player?: string
  onJump: (index: number, time: number) => void
  onQueue: (items: { index: number; time: number }[]) => void
  onOverlay: (indexes: number[]) => void
}

type Section = 'Overview' | 'Players' | 'Review' | 'Tendencies'
type Drill = (filter: ReviewFilter) => void
type Totals = ReturnType<typeof playerTotals>

const missing = '—'
const sides: Side[] = ['CT', 'T']
const sideName = { CT: 'Counter-Terrorist', T: 'Terrorist' }
const sections = { Overview: BarChart3, Players: Users, Tendencies: Crosshair, Review: ListVideo }
const ratio = (value: number, total: number) => (total ? value / total : 0)
const percent = (value: number, total: number) => (total ? `${Math.round((100 * value) / total)}%` : missing)
const average = (value: number, total: number) => (total ? (value / total).toFixed(1) : missing)
const fraction = (covered: number, total: number, unit = 'rounds') => `${covered}/${total} ${unit} recorded`
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label className="st-field">
      <span>{label}</span>
      <span className="st-select">
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {children}
        </select>
        <ChevronDown size={13} aria-hidden="true" />
      </span>
    </label>
  )
}

function Stat({
  label,
  value,
  detail,
  action,
}: {
  label: string
  value: ReactNode
  detail: string
  action?: () => void
}) {
  const contents = (
    <>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </>
  )
  return action ? (
    <button className="st-metric" type="button" onClick={action}>
      {contents}
      <ArrowUpRight size={14} />
    </button>
  ) : (
    <div className="st-metric">{contents}</div>
  )
}

function Panel({
  title,
  icon,
  tools,
  children,
}: {
  title: string
  icon: ReactNode
  tools?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="st-panel">
      <header>
        <h3>
          {icon}
          {title}
        </h3>
        {tools}
      </header>
      {children}
    </section>
  )
}

function Bar({
  label,
  value,
  fill,
  onClick,
  color,
}: {
  label: string
  value: string
  fill: number
  onClick: () => void
  color?: string
}) {
  return (
    <button className="st-bar" type="button" onClick={onClick} disabled={!fill}>
      <span>
        <span>{label}</span>
        <strong>{value}</strong>
      </span>
      <meter min={0} max={1} value={fill} aria-hidden="true" data-color={color} />
    </button>
  )
}

function ResultRows({ entries, onDrill }: { entries: TeamRound[]; onDrill: Drill }) {
  return (
    <div className="st-results">
      {sides.map((side) => {
        const { wins, losses, unknown } = roundResults(
          entries.filter(({ sample, team }) => sample.teams[team].side === side),
        )
        return (
          <div className="st-result-row" key={side} data-side={side}>
            <span className="st-side" title={sideName[side]}>
              {side}
            </span>
            <strong>{percent(wins, wins + losses)}</strong>
            <meter min={0} max={1} value={ratio(wins, wins + losses)} aria-hidden="true" data-color={side} />
            <button type="button" disabled={!wins} onClick={() => onDrill({ kind: 'win', side })}>
              {wins} W
            </button>
            <button type="button" disabled={!losses} onClick={() => onDrill({ kind: 'loss', side })}>
              {losses} L
            </button>
            {!!unknown && <small>{unknown} unknown</small>}
          </div>
        )
      })}
    </div>
  )
}

function Overview({ entries, scope, onDrill }: { entries: TeamRound[]; scope: Scope; onDrill: Drill }) {
  const [enemy, setEnemy] = useState(false)
  const [defending, setDefending] = useState(false)
  const totals = playerTotals(entries.flatMap(({ players }) => players))
  const { wins, losses, unknown } = roundResults(entries)
  const { openWins, openLosses, tradedDeaths, enemyDeaths } = totals
  const damageEntries = entries.filter(
    ({ players }) => players.length && players.every(({ damage }) => damage !== null),
  )
  const damage = damageEntries.reduce(
    (sum, { players }) => sum + players.reduce((roundTotal, player) => roundTotal + (player.damage ?? 0), 0),
    0,
  )
  const buying = enemy ? 'enemyBuy' : 'buy'
  const planting = scope.side === 'CT' || (!scope.side && defending) ? 'plantAgainst' : 'plant'
  const throws = buildReview(entries, scope.player, { kind: 'utility' })
  const plants = buildReview(entries, scope.player, { kind: planting })
  const defuses = buildReview(entries, scope.player, { kind: 'defuse' }).length
  const grenades = [...new Set(throws.map(({ moment }) => moment!.utility))].sort((a, b) =>
    a.localeCompare(b),
  )
  const teamLabels = [...new Set(entries.map(({ sample, team }) => sample.teams[team].label))]
  const combined = teamLabels.length > 1
  const resultUnit = combined && !scope.side ? 'team rounds' : 'rounds'
  const damageValue = average(damage, damageEntries.length)
  return (
    <>
      <div className="st-metrics">
        <Stat
          label="Round win rate"
          value={percent(wins, wins + losses)}
          detail={`${wins} W / ${losses} L${unknown ? ` · ${unknown} unknown` : combined ? ` · ${resultUnit}` : ''}`}
          action={entries.length ? () => onDrill({ kind: 'rounds' }) : undefined}
        />
        <Stat
          label="Opening duel win rate"
          value={percent(openWins, openWins + openLosses)}
          detail={`${openWins} won / ${openLosses} lost`}
          action={
            openWins || openLosses ? () => onDrill({ kind: openWins ? 'opening' : 'openingLoss' }) : undefined
          }
        />
        {scope.player ? (
          <Stat
            label="KAST"
            value={percent(totals.kast, totals.kastRounds)}
            detail={`${totals.kast}/${totals.kastRounds} eligible rounds${
              totals.kastRounds < totals.rounds ? ` · ${totals.rounds - totals.kastRounds} unknown` : ''
            }`}
          />
        ) : (
          <Stat
            label="Team deaths traded"
            value={percent(tradedDeaths, enemyDeaths)}
            detail={`${tradedDeaths}/${enemyDeaths} within ${tradeSeconds}s`}
            action={tradedDeaths ? () => onDrill({ kind: 'tradedDeath' }) : undefined}
          />
        )}
        <Stat
          label={scope.player ? 'ADR' : 'Team damage / round'}
          value={damageValue}
          detail={
            damageEntries.length
              ? `${damage.toLocaleString()} damage · ${fraction(damageEntries.length, entries.length, resultUnit)}`
              : 'Damage unavailable'
          }
        />
      </div>

      <div className="st-grid">
        <Panel title="Results by side" icon={<Shield size={15} />}>
          <ResultRows entries={entries} onDrill={onDrill} />
        </Panel>
        <Panel title="Opening & trades" icon={<Crosshair size={15} />}>
          <div className="st-duels">
            {(
              [
                ['Opening wins', openWins, 'opening'],
                ['Opening losses', openLosses, 'openingLoss'],
                ['Trade kills', totals.tradeKills, 'trade'],
                ['Traded deaths', tradedDeaths, 'tradedDeath'],
              ] as const
            ).map(([label, amount, kind]) => (
              <button type="button" key={kind} disabled={!amount} onClick={() => onDrill({ kind })}>
                <span>{label}</span>
                <strong>{amount}</strong>
                <ChevronRight size={13} />
              </button>
            ))}
          </div>
        </Panel>
        <Panel
          title="Utility thrown"
          icon={<Swords size={15} />}
          tools={<small>{count(throws.length, 'throw')}</small>}
        >
          {grenades.length ? (
            grenades.map((grenade) => {
              const amount = throws.filter(({ moment }) => moment?.utility === grenade).length
              return (
                <Bar
                  key={grenade}
                  label={grenade}
                  value={String(amount)}
                  fill={ratio(amount, throws.length)}
                  onClick={() => onDrill({ kind: 'utility', value: grenade })}
                />
              )
            })
          ) : (
            <p className="st-empty-inline">No recorded throws in this selection.</p>
          )}
        </Panel>
        <Panel
          title="Buy rounds"
          icon={<WalletCards size={15} />}
          tools={
            <div className="st-segment" role="group" aria-label="Buy side">
              <button type="button" aria-pressed={!enemy} onClick={() => setEnemy(false)}>
                Own
              </button>
              <button type="button" aria-pressed={enemy} onClick={() => setEnemy(true)}>
                Opponent
              </button>
            </div>
          }
        >
          {buyTypes.map((type) => {
            const matching = entries.filter(
              ({ sample, team }) => sample.teams[enemy ? 1 - team : team].buy === type,
            )
            if (type === 'Unknown' && !matching.length) return null
            const { wins, losses } = roundResults(matching)
            const value = matching.length ? `${matching.length} · ${wins} W / ${losses} L` : '0'
            return (
              <Bar
                key={type}
                label={type}
                value={value}
                fill={ratio(matching.length, entries.length)}
                onClick={() => onDrill({ kind: buying, value: type })}
              />
            )
          })}
        </Panel>
        <Panel
          title="Plant sites"
          icon={<Bomb size={15} />}
          tools={
            !scope.side && (
              <div className="st-segment" role="group" aria-label="Plant side">
                <button type="button" aria-pressed={!defending} onClick={() => setDefending(false)}>
                  T plants
                </button>
                <button type="button" aria-pressed={defending} onClick={() => setDefending(true)}>
                  CT faced
                </button>
              </div>
            )
          }
        >
          {plants.length ? (
            <>
              <p className="st-note">
                {count(plants.length, 'plant')} ·{' '}
                {fraction(
                  plants.filter(({ moment }) => moment?.site !== 'Unknown').length,
                  plants.length,
                  'sites',
                )}
              </p>
              {['A', 'B', 'Unknown'].map((site) => {
                const amount = plants.filter(({ moment }) => moment?.site === site).length
                if (!amount && site === 'Unknown') return null
                return (
                  <Bar
                    key={site}
                    label={site === 'Unknown' ? 'Unknown site' : `Site ${site}`}
                    value={`${amount} · ${percent(amount, plants.length)}`}
                    fill={ratio(amount, plants.length)}
                    onClick={() => onDrill({ kind: planting, value: site })}
                  />
                )
              })}
            </>
          ) : (
            <p className="st-empty-inline">
              No recorded {planting === 'plantAgainst' ? 'plants faced' : 'plants'} in this selection.
            </p>
          )}
          {!!defuses && (
            <button className="st-text-button" type="button" onClick={() => onDrill({ kind: 'defuse' })}>
              {count(defuses, 'defuse')} <ChevronRight size={13} />
            </button>
          )}
        </Panel>
      </div>
    </>
  )
}

const statColumns: {
  label: string
  title: string
  read: (s: Totals) => number
  format: (s: Totals) => string
  coverage?: (s: Totals) => string
}[] = [
  { label: 'R', title: 'Rounds played', read: (s) => s.rounds, format: (s) => String(s.rounds) },
  { label: 'K', title: 'Enemy kills', read: (s) => s.kills, format: (s) => String(s.kills) },
  {
    label: 'A',
    title: 'Assists',
    read: (s) => (s.assistRounds ? s.assists : -1),
    format: (s) => (s.assistRounds ? `${s.estimatedAssists ? '~' : ''}${s.assists}` : missing),
    coverage: (s) => fraction(s.assistRounds, s.rounds),
  },
  { label: 'D', title: 'Deaths from all causes', read: (s) => s.deaths, format: (s) => String(s.deaths) },
  {
    label: 'KAST',
    title: 'Rounds with a kill, assist, survival or traded death',
    read: (s) => (s.kastRounds ? s.kast / s.kastRounds : -1),
    format: (s) => percent(s.kast, s.kastRounds),
    coverage: (s) => fraction(s.kastRounds, s.rounds),
  },
  {
    label: 'ADR',
    title: 'Average enemy damage per recorded round',
    read: (s) => (s.damageRounds ? s.damage / s.damageRounds : -1),
    format: (s) => average(s.damage, s.damageRounds),
    coverage: (s) => fraction(s.damageRounds, s.rounds),
  },
  {
    label: 'HS%',
    title: 'Headshots among kills with headshot data',
    read: (s) => (s.recordedHeadshots ? s.headshots / s.recordedHeadshots : -1),
    format: (s) => percent(s.headshots, s.recordedHeadshots),
    coverage: (s) => fraction(s.recordedHeadshots, s.kills, 'kills'),
  },
  {
    label: 'Op. W–L',
    title: 'Opening duels won and lost',
    read: (s) => s.openWins - s.openLosses,
    format: (s) => `${s.openWins}–${s.openLosses}`,
  },
  {
    label: 'TK / TD',
    title: 'Trade kills and traded deaths',
    read: (s) => s.tradeKills,
    format: (s) => `${s.tradeKills} / ${s.tradedDeaths}`,
  },
]

function PlayerTable({ entries, onPlayer }: { entries: TeamRound[]; onPlayer: (name: string) => void }) {
  const [sort, setSort] = useState({ column: 1, ascending: false })
  const rows = useMemo(() => {
    const groups = new Map<string, { players: TeamRound['players']; teams: Set<string> }>()
    for (const { sample, team, players } of entries) {
      for (const player of players) {
        const group = groups.get(player.name) ?? { players: [], teams: new Set<string>() }
        group.players.push(player)
        group.teams.add(sample.teams[team].label)
        groups.set(player.name, group)
      }
    }
    return [...groups].map(([name, group]) => ({
      name,
      teams: [...group.teams].join(' · '),
      stats: playerTotals(group.players),
    }))
  }, [entries])
  const { read } = statColumns[sort.column]
  const sorted = rows.toSorted((a, b) => {
    const left = read(a.stats),
      right = read(b.stats)
    if (left === -1 && right !== -1) return 1
    if (right === -1 && left !== -1) return -1
    return (left - right) * (sort.ascending ? 1 : -1) || a.name.localeCompare(b.name)
  })
  return (
    <>
      <div className="st-table-wrap">
        <table className="st-table">
          <caption className="st-sr">Player statistics</caption>
          <thead>
            <tr>
              <th scope="col">Player</th>
              {statColumns.map(({ label, title }, i) => (
                <th
                  key={label}
                  scope="col"
                  aria-sort={sort.column === i ? (sort.ascending ? 'ascending' : 'descending') : undefined}
                >
                  <button
                    type="button"
                    title={title}
                    aria-label={title}
                    onClick={() =>
                      setSort({
                        column: i,
                        ascending: sort.column === i && !sort.ascending,
                      })
                    }
                  >
                    {label}
                    {sort.column === i && <ChevronDown size={12} data-up={sort.ascending} />}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map(({ name, teams, stats }) => (
              <tr key={name}>
                <th scope="row">
                  <button type="button" onClick={() => onPlayer(name)} title={[name, teams].join(' · ')}>
                    <span>{name}</span>
                    <small>{teams}</small>
                  </button>
                </th>
                {statColumns.map(({ label, format, coverage }) => (
                  <td key={label} title={coverage?.(stats)}>
                    {format(stats)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="st-note">
        KAST includes kills, assists, survival and traded deaths. ~ marks assists estimated from older
        scoreboards. A dash indicates missing data or an empty denominator.
      </p>
    </>
  )
}

const reviewOptions: { filter: ReviewFilter; label: string }[] = [
  { filter: { kind: 'rounds' }, label: 'All rounds' },
  { filter: { kind: 'win' }, label: 'Round wins' },
  { filter: { kind: 'loss' }, label: 'Round losses' },
  { filter: { kind: 'opening' }, label: 'Opening wins' },
  { filter: { kind: 'openingLoss' }, label: 'Opening losses' },
  { filter: { kind: 'trade' }, label: 'Trade kills' },
  { filter: { kind: 'tradedDeath' }, label: 'Traded deaths' },
  { filter: { kind: 'utility' }, label: 'Utility throws' },
  { filter: { kind: 'plant' }, label: 'T plants' },
  { filter: { kind: 'plantAgainst' }, label: 'Plants faced on CT' },
  { filter: { kind: 'defuse' }, label: 'Defuses' },
  { filter: { kind: 'buy' }, label: 'Own buy rounds' },
  { filter: { kind: 'enemyBuy' }, label: 'Opponent buy rounds' },
]

function momentLabel(item: ReviewItem) {
  const { moment, sample } = item
  if (!moment) return sample.teams.map(({ label }) => label).join(' vs ')
  const { event, site, utility } = moment
  const actor = event.Player || 'Unknown player'
  if (event.Kind === 'Kill') return `${actor} → ${event.Victim || 'Unknown'}`
  if (event.Kind === 'Utility') return `${actor} · ${utility}`
  if (event.Kind === 'Plant')
    return `${actor} · Plant · ${site === 'Unknown' ? 'Unknown site' : `Site ${site}`}`
  return `${actor} · ${event.Kind}`
}

const filterKey = (filter: ReviewFilter) => JSON.stringify(filter)

function Review({
  items,
  filter,
  setFilter,
  current,
  currentMap,
  onJump,
  onQueue,
  onOverlay,
}: {
  items: ReviewItem[]
  filter: ReviewFilter
  setFilter: Drill
  current: number
  currentMap: string
  onJump: Props['onJump']
  onQueue: Props['onQueue']
  onOverlay: Props['onOverlay']
}) {
  const [page, setPage] = useState(0)
  const pageSize = 12
  const pages = Math.ceil(items.length / pageSize)
  const queue = reviewQueue(items)
  const overlays = [
    ...new Set(
      items
        .filter(({ index, sample }) => index !== current && sample.clip.game.Map === currentMap)
        .map(({ index }) => index),
    ),
  ]
  const key = filterKey(filter)
  const option = reviewOptions.find(({ filter: choice }) => filterKey(choice) === key)
  const value = 'value' in filter ? filter.value : 'side' in filter ? filter.side : undefined
  const filterLabel = reviewOptions.find(({ filter: choice }) => choice.kind === filter.kind)?.label
  return (
    <section className="st-review" aria-label="Review matches">
      <header>
        <Select label="Show" value={key} onChange={(next) => setFilter(JSON.parse(next) as ReviewFilter)}>
          {!option && (
            <option value={key}>
              {filterLabel} · {value}
            </option>
          )}
          {reviewOptions.map(({ filter: choice, label }) => (
            <option key={label} value={filterKey(choice)}>
              {label}
            </option>
          ))}
        </Select>
        <div className="st-review-actions">
          <span role="status">
            {count(items.length, 'match')}
            {items.length === 1 ? '' : ' found'}
          </span>
          <button
            type="button"
            className="st-action"
            title={`Overlay ${count(overlays.length, 'matching round')} on the current map`}
            disabled={!overlays.length}
            onClick={() => onOverlay(overlays)}
          >
            <Layers size={15} /> Overlay {overlays.length || ''}
          </button>
          <button
            type="button"
            className="st-action st-primary"
            disabled={!queue.length}
            onClick={() => onQueue(queue)}
          >
            <ListVideo size={15} /> Queue {queue.length || ''}
          </button>
        </div>
      </header>
      {items.length ? (
        <>
          <ul className="st-moments">
            {items.slice(page * pageSize, (page + 1) * pageSize).map((item) => {
              const {
                index,
                sample: { clip, round, teams },
                team,
                time,
                moment,
              } = item
              const selected = team === undefined ? undefined : teams[team]
              const result =
                team === undefined || ![0, 1].includes(round.Winner)
                  ? ''
                  : round.Winner === team
                    ? 'Win'
                    : 'Loss'
              return (
                <li key={`${index}/${moment?.order ?? 'round'}`}>
                  <button type="button" className="st-moment" onClick={() => onJump(index, time)}>
                    <span className="st-round-ref">
                      <strong>
                        {mapName(clip.game.Map)} · R{clip.n + 1}
                      </strong>
                      <small>
                        {clock(time)} elapsed{index === current ? ' · Current' : ''}
                      </small>
                    </span>
                    <span className="st-event" title={momentLabel(item)}>
                      <strong>{momentLabel(item)}</strong>
                      <small>{moment?.event.Weapon || selected?.buy || round.Score.join('–')}</small>
                    </span>
                    {selected && (
                      <span className="st-side" data-side={selected.side}>
                        {selected.side}
                      </span>
                    )}
                    {result && (
                      <span className="st-outcome" data-result={result}>
                        {result}
                      </span>
                    )}
                    <Play size={14} />
                  </button>
                </li>
              )
            })}
          </ul>
          {pages > 1 && (
            <footer className="st-pagination">
              <button type="button" className="st-action" disabled={!page} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              <span>
                Page {page + 1} of {pages}
              </span>
              <button
                type="button"
                className="st-action"
                disabled={page >= pages - 1}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </footer>
          )}
        </>
      ) : (
        <p className="st-empty">No rounds or moments match this selection.</p>
      )}
    </section>
  )
}

export default function Stats({ report, clips, current, player, onJump, onQueue, onOverlay }: Props) {
  const data = useMemo(() => analyzeClips(clips), [clips])
  const active = data.rounds.find(({ index }) => index === current) ?? data.rounds[0]
  const [team, setTeam] = useState(() => {
    if (player)
      return (
        active?.teams.find((_, i) =>
          active.players.some(({ name, slot }) => name === player && Number(slot >= active.round.CT) === i),
        )?.id ?? ''
      )
    return active?.teams[0].id ?? ''
  })
  const [name, setName] = useState(player ?? '')
  const [side, setSide] = useState<Side | ''>('')
  const [section, setSection] = useState<Section>('Overview')
  const [filter, setFilter] = useState<ReviewFilter>({ kind: 'rounds' })
  const selectedTeam = data.teams.has(team) ? team : ''
  const teamEntries = useMemo(
    () => scopeRounds(data.rounds, { team: selectedTeam, player: '', side: '' }),
    [data.rounds, selectedTeam],
  )
  const roster = useMemo(
    () =>
      [...new Set(teamEntries.flatMap(({ players }) => players.map(({ name }) => name)))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [teamEntries],
  )
  const selectedPlayer = roster.includes(name) ? name : ''
  const scope = { team: selectedTeam, player: selectedPlayer, side }
  const entries = useMemo(
    () => scopeRounds(data.rounds, { team: selectedTeam, player: selectedPlayer, side }),
    [data.rounds, selectedTeam, selectedPlayer, side],
  )
  const items = useMemo(
    () => (section === 'Review' ? buildReview(entries, selectedPlayer, filter) : []),
    [entries, selectedPlayer, filter, section],
  )

  function drill(next: ReviewFilter) {
    setFilter(next)
    setSection('Review')
  }

  if (!data.rounds.length)
    return (
      <div className="ob-stats">
        <p className="st-empty">
          <BarChart3 size={22} /> No rounds match the viewer filters.
        </p>
      </div>
    )

  return (
    <div className="ob-stats">
      <div className="st-scope">
        <Select label="Team" value={selectedTeam} onChange={setTeam}>
          <option value="">All teams</option>
          {[...data.teams].map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
        <Select label="Player" value={selectedPlayer} onChange={setName}>
          <option value="">All players</option>
          {roster.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
        <div className="st-field">
          <span>Side</span>
          <div className="st-segment st-side-filter" role="group" aria-label="Side">
            {(['', ...sides] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={value === side}
                data-side={value}
                onClick={() => setSide(value)}
              >
                {value || 'Both'}
              </button>
            ))}
          </div>
        </div>
        <p className="st-source" title="All loaded rounds after viewer filters">
          <strong>{count(data.rounds.length, 'round')}</strong>
          <span> / {count(data.games, 'demo')}</span>
        </p>
      </div>
      <nav className="st-nav" aria-label="Statistics sections">
        {(Object.keys(sections) as Section[]).map((name) => {
          const Icon = sections[name]
          return (
            <button key={name} type="button" aria-pressed={name === section} onClick={() => setSection(name)}>
              <Icon size={15} />
              {name}
            </button>
          )
        })}
        <button type="button" onClick={() => report(selectedPlayer)}>
          <ArrowUpRight size={15} />
          Player report
        </button>
      </nav>
      {section === 'Review' ? (
        <Review
          key={JSON.stringify([scope, filter, items.length])}
          items={items}
          filter={filter}
          setFilter={setFilter}
          current={current}
          currentMap={active?.clip.game.Map || ''}
          onJump={onJump}
          onQueue={onQueue}
          onOverlay={onOverlay}
        />
      ) : !entries.length ? (
        <p className="st-empty">No rounds for this team, player and side.</p>
      ) : section === 'Tendencies' ? (
        selectedTeam ? (
          <Tendencies key={JSON.stringify(scope)} {...{ entries, current, onQueue, onOverlay, onJump }} />
        ) : (
          <p className="st-empty">Choose a team to see its tendencies.</p>
        )
      ) : section === 'Players' ? (
        <PlayerTable
          entries={entries}
          onPlayer={(name) => {
            setName(name)
            setSection('Overview')
          }}
        />
      ) : (
        <Overview entries={entries} scope={scope} onDrill={drill} />
      )}
    </div>
  )
}
