package main

import (
	"encoding/binary"
	"github.com/markus-wa/demoinfocs-golang/v5/pkg/demoinfocs/msg"
	"testing"
)

func TestVoiceCapture(t *testing.T) {
	id := uint64(42)
	format := msg.VoiceDataFormatT_VOICEDATA_FORMAT_OPUS
	v := &msg.CSVCMsg_VoiceData{Xuid: &id, Audio: &msg.CMsgVoiceAudio{Format: &format, VoiceData: []byte{0xf8, 0xff, 0xfe}}}
	r := &Round{IDs: []string{"33", "42"}}
	var b voiceBudget
	if !b.capture(r, 1.5, v) || r.Voice[0].P != 1 || r.Voice[0].T != 1.5 {
		t.Fatal("missing raw packet")
	}
	format = msg.VoiceDataFormatT_VOICEDATA_FORMAT_STEAM
	packet := make([]byte, 25)
	binary.LittleEndian.PutUint64(packet, id)
	packet[8] = 11
	packet[11] = 6
	packet[12] = 7
	packet[14] = 3
	copy(packet[18:], v.Audio.VoiceData)
	v.Audio.VoiceData = packet
	v.Xuid = nil
	if !b.capture(r, 2, v) || len(r.Voice) != 2 || string(r.Voice[0].Data) != string(r.Voice[1].Data) {
		t.Fatal("missing steam packet")
	}
	for i := 1; i < len(packet); i++ {
		v.Audio.VoiceData = packet[:i]
		if b.capture(r, 3, v) {
			t.Fatal("accepted truncated packet")
		}
	}
	b.count = 300000
	v.Audio.VoiceData = packet
	if b.capture(r, 3, v) {
		t.Fatal("ignored budget")
	}
}
