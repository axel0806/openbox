package main

import (
	"compress/bzip2"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"strings"
	"syscall/js"
)

type stream struct{}

func (stream) Read(buf []byte) (int, error) {
	if len(buf) == 0 {
		return 0, nil
	}
	chunk := js.Global().Call("readDemo", len(buf))
	n := js.CopyBytesToGo(buf, chunk)
	if n == 0 {
		return 0, io.EOF
	}
	return n, nil
}
func init() {
	browserRun = func() {
		fail := func(message string) { js.Global().Call("demoError", message) }
		defer func() {
			if r := recover(); r != nil {
				fail(fmt.Sprint(r))
			}
		}()
		var raw io.Reader = stream{}
		if strings.HasSuffix(strings.ToLower(js.Global().Get("demoName").String()), ".bz2") {
			raw = bzip2.NewReader(raw)
		}
		digest := sha256.New()
		input := io.TeeReader(io.LimitReader(raw, (2<<30)+1), digest)
		m, err := parseDemo(input)
		if err != nil {
			fail(err.Error())
			return
		}
		if len(m.Rounds) == 0 {
			fail("No complete rounds in this recording")
			return
		}
		if _, err = io.Copy(io.Discard, input); err != nil {
			fail(err.Error())
			return
		}
		for _, round := range m.Rounds {
			data, err := json.Marshal(round)
			if err != nil {
				fail(err.Error())
				return
			}
			dest := js.Global().Get("Uint8Array").New(len(data))
			js.CopyBytesToJS(dest, data)
			js.Global().Call("demoRound", dest)
		}
		js.Global().Call("demoDone", m.Map, m.VoiceSkipped, fmt.Sprintf("%x", digest.Sum(nil)))
	}
}
