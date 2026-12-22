package main

import (
	"encoding/binary"
	"github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs/msg"
	"strconv"
)

type Packet struct {
	T    float64
	P    int
	Data []byte
}
type voiceBudget struct{ count, bytes int }

func (b *voiceBudget) capture(r *Round, t float64, v *msg.CSVCMsg_VoiceData) bool {
	a := v.GetAudio()
	data := a.GetVoiceData()
	if len(data) == 0 {
		return true
	}
	if len(data) > 65536 || b.count >= 300000 || b.bytes+len(data) > 64<<20 || len(r.Voice) >= 20000 {
		return false
	}
	id := v.GetXuid()
	if id == 0 && a.GetFormat() == 0 && len(data) > 8 {
		id = binary.LittleEndian.Uint64(data)
	}
	speaker := -1
	for i, x := range r.IDs {
		if id != 0 && x == strconv.FormatUint(id, 10) {
			speaker = i
			break
		}
	}
	if speaker < 0 {
		return false
	}
	appendPacket := func(raw []byte) bool {
		if len(raw) == 0 || len(raw) > 1275 || b.count >= 300000 || len(r.Voice) >= 20000 {
			return false
		}
		r.Voice = append(r.Voice, Packet{t, speaker, append([]byte(nil), raw...)})
		b.bytes += len(raw)
		b.count++
		return true
	}
	switch a.GetFormat() {
	case msg.VoiceDataFormatT_VOICEDATA_FORMAT_OPUS:
		offsets := a.GetPacketOffsets()
		if a.GetNumPackets() <= 1 || len(offsets) == 0 {
			return appendPacket(data)
		}
		start := 0
		for _, offset := range offsets {
			end := int(offset)
			if end == 0 && start == 0 {
				continue
			}
			if end <= start || end > len(data) || !appendPacket(data[start:end]) {
				return false
			}
			start = end
		}
		return start == len(data) || appendPacket(data[start:])
	case msg.VoiceDataFormatT_VOICEDATA_FORMAT_STEAM:
		// Steam Voice wraps sequence-numbered Opus frames in a sample-rate envelope.
		if len(data) < 18 || data[8] != 11 {
			return false
		}
		if data[11] == 0 {
			return true
		}
		if data[11] != 6 {
			return false
		}
		n := int(binary.LittleEndian.Uint16(data[12:]))
		if n > len(data)-18 {
			return false
		}
		payload := data[14 : 14+n]
		for len(payload) > 0 {
			if len(payload) < 2 {
				return false
			}
			size := int(binary.LittleEndian.Uint16(payload))
			if size == 65535 {
				return true
			}
			if size+4 > len(payload) || !appendPacket(payload[4:4+size]) {
				return false
			}
			payload = payload[4+size:]
		}
		return true
	}
	return false
}
