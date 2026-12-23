package main

import (
	"encoding/json"
	"fmt"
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
	p.RegisterEventHandler(func(e.RoundStart) { r = nil })
	p.RegisterEventHandler(func(e.RoundFreezetimeEnd) {
		gs := p.GameState()
		if gs.IsWarmupPeriod() {
			return
		}
		teams := [2]*c.TeamState{gs.TeamCounterTerrorists(), gs.TeamTerrorists()}
		players = nil
		grenades = map[*c.GrenadeProjectile]*Event{}
		r = &Round{Start: now(), Winner: -1, Events: []*Event{}}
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
		if r != nil {
			site := ""
			if b.Site == e.BombsiteA || b.Site == e.BombsiteB {
				site = string(b.Site)
			}
			r.Events = append(r.Events, &Event{Time: elapsed(), Kind: "Plant", Player: name(b.Player), Site: site})
		}
	})
	p.RegisterEventHandler(func(b e.BombDefused) {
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
		if n < len(m.Rounds) {
			m.Rounds = m.Rounds[:n]
		}
		m.Rounds = append(m.Rounds, r)
		r = nil
	})
	if err := p.ParseToEnd(); err != nil {
		return nil, err
	}
	return &m, nil
}
