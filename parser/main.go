package main

import (
	"encoding/json"
	"fmt"
	"github.com/axel0806/openrating"
	demo "github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs"
	c "github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs/common"
	e "github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs/events"
	"github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs/msg"
	"io"
	"math"
	"os"
	"sort"
)

type Match struct {
	VoiceSkipped int `json:",omitempty"`
	Map          string
	Rounds       []*Round
}
type Round struct {
	// Only the first round carries the map totals, aligned with its opening slots.
	Ratings         []openrating.Splits `json:",omitempty"`
	Impact          []openrating.Score  `json:",omitempty"`
	scoring         openrating.Round
	Voice           []Packet `json:",omitempty"`
	IDs             []string `json:",omitempty"`
	Start, Duration float64
	Teams           [2]string
	Score, Value    [2]int
	Players         []string
	Damage          []int
	Contacts        []Contact
	Frames          []Frame
	Events          []*Event
	Winner, CT      int
}
type Contact struct {
	Time           float64
	Player, Victim string
}
type Frame struct {
	Time    float64
	P       []State
	Bomb    [2]int
	Carrier string
}
type State struct {
	Boosted                                               bool `json:",omitempty"`
	Pitch                                                 float64
	Place                                                 string `json:",omitempty"`
	X, Y, Z, Yaw, HP, Armor, Cash, Kills, Deaths, Assists int
	Gun, Active                                           string
	Items                                                 []string
	Kit, Helmet                                           bool
}
type Event struct {
	ThrowView                                                     []float64 `json:",omitempty"`
	Site, Assister                                                string    `json:",omitempty"`
	Headshot                                                      bool      `json:",omitempty"`
	Wallbang, ThroughSmoke, NoScope, AttackerBlind, AssistedFlash bool      `json:",omitempty"`
	Time, Land                                                    float64
	Kind, Player, Victim, Weapon                                  string
	Path                                                          [][2]int
	Samples                                                       []float64 `json:",omitempty"`
}

// Keep the time of each movement. An entity may persist long after it stops.
func (ev *Event) sample(t, x, y float64) {
	last := ev.Path[len(ev.Path)-1]
	if t <= ev.Land || math.Hypot(float64(last[0])-x, float64(last[1])-y) < 3 {
		return
	}
	ev.Path = append(ev.Path, pos(x, y))
	ev.Samples = append(ev.Samples, t)
	ev.Land = t
}

func name(p *c.Player) string {
	if p != nil {
		return p.Name
	}
	return ""
}
func pos(x, y float64) [2]int { return [2]int{int(x), int(y)} }
func state(p *c.Player) State {
	v := p.Position()
	s := State{X: int(v.X), Y: int(v.Y), Z: int(v.Z), Yaw: int(p.ViewDirectionX()), HP: p.Health(), Armor: p.Armor(), Cash: p.Money(), Kills: p.Kills(), Deaths: p.Deaths(), Assists: p.Assists(), Kit: p.HasDefuseKit(), Helmet: p.HasHelmet()}
	s.Pitch = float64(p.ViewDirectionY())
	if !p.IsAlive() {
		s.HP = 0
		return s
	}
	s.Place = p.LastPlaceName()
	if w := p.ActiveWeapon(); w != nil {
		s.Active = w.String()
	}
	var high c.EquipmentClass
	for _, w := range p.Weapons() {
		if w == nil {
			continue
		}
		class := w.Class()
		if class >= c.EqClassPistols && class <= c.EqClassRifle && class > high {
			s.Gun = w.String()
			high = class
		}
		if class == c.EqClassGrenade {
			s.Items = append(s.Items, w.String())
		}
	}
	sort.Strings(s.Items)
	return s
}

var browserRun func()

func main() {
	if browserRun != nil {
		browserRun()
		return
	}
	if len(os.Args) == 5 && os.Args[1] == "--extract" {
		if err := extract(os.Args[2], os.Args[3], os.Args[4]); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	f, err := os.Open(os.Args[1])
	if err != nil {
		panic(err)
	}
	defer f.Close()
	m, err := parseDemo(f)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if len(m.Rounds) == 0 {
		fmt.Fprintln(os.Stderr, "No complete rounds in this recording")
		os.Exit(1)
	}
	out, err := os.Create(os.Args[2])
	if err != nil {
		panic(err)
	}
	defer out.Close()
	if err = json.NewEncoder(out).Encode(m); err != nil {
		panic(err)
	}
}

func parseDemo(f io.Reader) (*Match, error) {
	p := demo.NewParser(f)
	defer p.Close()
	var m Match
	var r *Round
	var players []*c.Player
	grenades := map[*c.GrenadeProjectile]*Event{}
	now := func() float64 { return math.Round(p.CurrentTime().Seconds()*1000) / 1000 }
	elapsed := func() float64 { return math.Round((now()-r.Start)*1000) / 1000 }
	var budget voiceBudget
	p.RegisterNetMessageHandler(func(v *msg.CSVCMsg_VoiceData) {
		if r != nil && !v.GetCaster() && !budget.capture(r, elapsed(), v) {
			m.VoiceSkipped++
		}
	})
	p.RegisterNetMessageHandler(func(h *msg.CDemoFileHeader) { m.Map = h.GetMapName() })
	// Continue collecting exit kills for OpenRating after the replay round ends.
	var score *openrating.Round
	var damage map[string]map[string]int
	var taken map[string]int
	var ids map[*c.Player]string
	var kit, defusing bool
	tick := func() int { return p.GameState().IngameTick() }
	p.RegisterEventHandler(func(e.RoundStart) { r = nil; score = nil })
	p.RegisterEventHandler(func(e.RoundEndOfficial) { score = nil })
	p.RegisterEventHandler(func(e.RoundFreezetimeEnd) {
		gs := p.GameState()
		if gs.IsWarmupPeriod() {
			return
		}
		teams := [2]*c.TeamState{gs.TeamCounterTerrorists(), gs.TeamTerrorists()}
		players = nil
		grenades = map[*c.GrenadeProjectile]*Event{}
		r = &Round{Start: now(), Winner: -1, Events: []*Event{}}
		score = &r.scoring
		score.Teams = map[string]map[string]int{"ct": {}, "t": {}}
		score.Dealt = map[string]int{}
		damage = map[string]map[string]int{}
		taken = map[string]int{}
		ids = map[*c.Player]string{}
		kit, defusing = false, false
		for i, t := range teams {
			r.Teams[i] = t.ClanName()
			r.Score[i] = t.Score()
			r.Value[i] = t.CurrentEquipmentValue()
			if r.Teams[i] == "" {
				r.Teams[i] = []string{"Counter-Terrorists", "Terrorists"}[i]
			}
			members := t.Members()
			sort.Slice(members, func(i, j int) bool { return members[i].SteamID64 < members[j].SteamID64 })
			for _, q := range members {
				if q.IsConnected {
					id := fmt.Sprint(q.SteamID64)
					ids[q] = id
					score.Teams[[2]string{"ct", "t"}[i]][id] = q.EquipmentValueCurrent()
					damage[id] = map[string]int{}
					players = append(players, q)
					r.Players = append(r.Players, q.Name)
					r.IDs = append(r.IDs, fmt.Sprint(q.SteamID64))
				}
			}

			if i == 0 {
				r.CT = len(players)
			}
		}
		r.Damage = make([]int, len(players))
		r.Contacts = []Contact{}
	})
	p.RegisterEventHandler(func(h e.PlayerHurt) {
		if score != nil && ids[h.Player] != "" {
			v, a := ids[h.Player], ids[h.Attacker]
			n := max(0, min(h.HealthDamageTaken, 100-taken[v]))
			taken[v] += n
			if a != "" && h.Attacker.Team != h.Player.Team {
				damage[v][a] += n
				score.Dealt[a] += n
			}
		}
		if r == nil || h.Attacker == nil || h.Player == nil || h.Attacker.Team == h.Player.Team {
			return
		}
		for i, player := range players {
			if player == h.Attacker {
				r.Damage[i] += h.HealthDamageTaken
				if h.HealthDamageTaken > 0 {
					r.Contacts = append(r.Contacts, Contact{elapsed(), name(h.Attacker), name(h.Player)})
				}
				break
			}
		}
	})
	p.RegisterEventHandler(func(e.FrameDone) {
		if score != nil {
			kit, defusing = false, false
			for _, q := range players {
				if q.Team == c.TeamCounterTerrorists && q.IsAlive() {
					kit = kit || q.HasDefuseKit()
					defusing = defusing || q.IsDefusing
				}
			}
		}
		if r == nil {
			return
		}
		t := elapsed()
		if len(r.Frames) > 0 && t-r.Frames[len(r.Frames)-1].Time < 0.124 {
			return
		}
		for _, g := range p.GameState().GrenadeProjectiles() {
			if ev := grenades[g]; ev != nil && g.Entity != nil {
				at := g.Position()
				ev.sample(t, at.X, at.Y)
			}
		}
		b := p.GameState().Bomb()
		v := b.Position()
		frame := Frame{Time: t, Bomb: pos(v.X, v.Y), Carrier: name(b.Carrier)}
		for i, q := range players {
			s := state(q)
			// Ground handles distinguish a live teammate boost from an elevated ledge.
			if pawn := q.PlayerPawnEntity(); s.HP > 0 && pawn != nil {
				if handle, ok := pawn.PropertyValue("m_hGroundEntity"); ok && handle.Any != nil && handle.UInt64() != 0 {
					if ground := p.GameState().EntityByHandle(handle.UInt64()); ground != nil {
						for _, other := range players {
							if other != q && other.Team == q.Team && other.PlayerPawnEntity() == ground && other.IsAlive() {
								s.Boosted = true
								break
							}
						}
					}
				}
			}
			if s.HP <= 0 && len(r.Frames) > 0 {
				prev := r.Frames[len(r.Frames)-1].P[i]
				s.X = prev.X
				s.Y = prev.Y
				s.Z = prev.Z
			}
			frame.P = append(frame.P, s)
		}
		r.Frames = append(r.Frames, frame)
	})
	p.RegisterEventHandler(func(k e.Kill) {
		if score != nil {
			d := openrating.Death{Tick: tick(), Victim: ids[k.Victim], Damage: damage[ids[k.Victim]], Kit: kit, Defusing: defusing}
			d.World = k.Weapon != nil && k.Weapon.String() == "World"
			if k.Killer != nil && k.Victim != nil && k.Killer.Team != k.Victim.Team {
				d.Killer = ids[k.Killer]
			} else if !d.World {
				d.Friendly = ids[k.Killer]
			}
			if k.AssistedFlash {
				d.Flash = ids[k.Assister]
			} else {
				d.Assist = ids[k.Assister]
			}
			score.Events = append(score.Events, d)
		}
		if r == nil {
			return
		}
		w := "World"
		if k.Weapon != nil {
			w = k.Weapon.String()
		}
		r.Events = append(r.Events, &Event{
			Time: elapsed(), Kind: "Kill", Player: name(k.Killer), Victim: name(k.Victim), Weapon: w,
			Headshot: k.IsHeadshot, Assister: name(k.Assister), Wallbang: k.IsWallBang(),
			ThroughSmoke: k.ThroughSmoke, NoScope: k.NoScope, AttackerBlind: k.AttackerBlind, AssistedFlash: k.AssistedFlash,
		})
	})
	p.RegisterEventHandler(func(b e.BombPlanted) {
		if r != nil && score != nil {
			score.Plant = tick()
		}
		if r != nil {
			site := ""
			if b.Site == e.BombsiteA || b.Site == e.BombsiteB {
				site = string(b.Site)
			}
			r.Events = append(r.Events, &Event{Time: elapsed(), Kind: "Plant", Player: name(b.Player), Site: site})
		}
	})
	p.RegisterEventHandler(func(b e.BombDefused) {
		if score != nil {
			score.Defuser = ids[b.Player]
		}
		if r != nil {
			r.Events = append(r.Events, &Event{Time: elapsed(), Kind: "Defuse", Player: name(b.Player)})
		}
	})
	p.RegisterEventHandler(func(b e.GrenadeProjectileThrow) {
		g := b.Projectile
		if r == nil || g.Thrower == nil || g.WeaponInstance == nil {
			return
		}
		v := g.Thrower.Position()
		ev := &Event{Time: elapsed(), Kind: "Utility", Player: name(g.Thrower), Weapon: g.WeaponInstance.String(), Path: [][2]int{pos(v.X, v.Y)}}
		ev.Land = ev.Time
		ev.ThrowView = []float64{v.X, v.Y, v.Z, float64(g.Thrower.ViewDirectionY()), float64(g.Thrower.ViewDirectionX())}
		ev.Samples = []float64{ev.Time}
		grenades[g] = ev
		r.Events = append(r.Events, ev)
	})
	p.RegisterEventHandler(func(b e.GrenadeProjectileDestroy) {
		g := b.Projectile
		ev := grenades[g]
		if r == nil || ev == nil {
			return
		}
		if len(g.Trajectory) > 0 {
			pt := g.Trajectory[len(g.Trajectory)-1]
			ev.sample(math.Min(elapsed(), pt.Time.Seconds()-r.Start), pt.Position.X, pt.Position.Y)
		}
		delete(grenades, g)
	})
	p.RegisterEventHandler(func(b e.RoundEnd) {
		if r == nil || len(r.Frames) < 2 || len(players) == 0 || b.WinnerState == nil {
			return
		}
		r.Duration = elapsed()
		r.Winner = 0
		if b.Winner == c.TeamTerrorists {
			r.Winner = 1
		}
		n := r.Score[0] + r.Score[1]
		r.scoring.Winner = [2]string{"ct", "t"}[r.Winner]
		r.scoring.End = tick()
		if n < len(m.Rounds) {
			m.Rounds = m.Rounds[:n]
		}
		m.Rounds = append(m.Rounds, r)
		r = nil
	})
	if err := p.ParseToEnd(); err != nil {
		return nil, err
	}
	if len(m.Rounds) > 0 {
		input := make([]openrating.Round, len(m.Rounds))
		for i, round := range m.Rounds {
			input[i] = round.scoring
			round.scoring = openrating.Round{}
			valid := len(round.IDs) == 10 && round.CT == 5
			for _, id := range round.IDs {
				if id == "0" {
					valid = false
				}
			}
			if !valid {
				input[i] = openrating.Round{}
				continue
			}
			if scores, err := openrating.Analyze(m.Map, input[i:i+1]); err == nil {
				for _, id := range round.IDs {
					round.Impact = append(round.Impact, scores[id].All)
				}
			}
		}
		if scores, err := openrating.Analyze(m.Map, input); err == nil {
			first := m.Rounds[0]
			for _, id := range first.IDs {
				first.Ratings = append(first.Ratings, scores[id])
			}
		}
	}
	return &m, nil
}
